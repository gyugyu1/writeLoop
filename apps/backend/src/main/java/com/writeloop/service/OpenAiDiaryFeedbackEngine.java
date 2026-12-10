package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.writeloop.config.HttpClientConfig;
import com.writeloop.dto.DiaryFeedbackResponseDto;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.http.HttpClient;
import java.util.Arrays;
import java.util.HashSet;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
class OpenAiDiaryFeedbackEngine implements DiaryFeedbackLlmEngine {

    private static final Pattern WHITESPACE = Pattern.compile("(?U)\\s+");
    private final ObjectMapper objectMapper;
    private final OpenAiHttpExecutor executor;
    private final HttpClient httpClient;
    private final String apiKey;
    private final String model;
    private final String apiUrl;
    private final String reasoningEffort;
    private final int requestTimeoutSeconds;
    @Autowired(required = false)
    private FeedbackTimingRecorder feedbackTimingRecorder;

    OpenAiDiaryFeedbackEngine(
            ObjectMapper objectMapper,
            String apiKey,
            String model,
            String apiUrl,
            String reasoningEffort,
            int requestTimeoutSeconds
    ) {
        this(OpenAiHttpExecutor.standalone(), HttpClientConfig.httpClient20s(), objectMapper, apiKey, model, apiUrl, reasoningEffort,
                requestTimeoutSeconds);
    }

    @Autowired
    OpenAiDiaryFeedbackEngine(
            OpenAiHttpExecutor executor, @Qualifier("httpClient20s") HttpClient httpClient,
            ObjectMapper objectMapper,
            @Value("${openai.api-key:}") String apiKey,
            @Value("${openai.diary-model}") String model,
            @Value("${openai.api-url:https://api.openai.com/v1/responses}") String apiUrl,
            @Value("${openai.diary-reasoning-effort:${openai.feedback-reasoning-effort:}}") String reasoningEffort,
            @Value("${openai.diary-request-timeout-seconds:38}") int requestTimeoutSeconds
    ) {
        this.executor = executor;
        this.httpClient = httpClient;
        this.objectMapper = objectMapper;
        this.apiKey = apiKey;
        this.model = model;
        this.apiUrl = apiUrl;
        this.reasoningEffort = reasoningEffort;
        this.requestTimeoutSeconds = requestTimeoutSeconds;
    }

    @Override
    public String provider() {
        return "openai";
    }

    @Override
    public String model() {
        return model;
    }

    @Override
    public boolean isConfigured() {
        return apiKey != null && !apiKey.isBlank();
    }

    @Override
    public DiaryFeedbackResponseDto review(DiaryFeedbackPromptContext context) {
        try {
            var spec = new OpenAiRequestSpec(LlmOperation.DIARY_FEEDBACK, model,
                    DiaryFeedbackPromptSupport.developerPrompt(context.includeFullDiaries()),
                    DiaryFeedbackPromptSupport.userPrompt(context), DiaryFeedbackPromptSupport.jsonSchema(context.includeFullDiaries()),
                    reasoningEffort, requestTimeoutSeconds, PromptCachePolicy.variant(context.includeFullDiaries() ? "full" : "compact"),
                    RetryPolicy.standardOnce);
            return executor.execute(httpClient, objectMapper, apiUrl, apiKey, spec, response -> parseReview(
                    OpenAiStructuredOutputSupport.extractStructuredOutputText(objectMapper, response.body()), context),
                    event -> {
                        if (feedbackTimingRecorder != null) feedbackTimingRecorder.recordDiaryLlmPhase("diary_feedback",
                                context.entryId(), context.attemptNo(), "openai", event.model(), reasoningEffort,
                                event.usage(), event.success(), event.status(), event.exceptionClass(), event.elapsedMs());
                    });
        } catch (Exception exception) {
            throw new IllegalStateException("OpenAI diary feedback request failed", exception);
        }
    }

    DiaryFeedbackResponseDto parseReview(String output, DiaryFeedbackPromptContext context) throws JsonProcessingException {
        var tree = objectMapper.readValue(output, ObjectNode.class);
        var candidates = tree.path("fixPoints");
        var filtered = tree.putArray("fixPoints");
        var seen = new HashSet<String>();
        String source = context.diaryText() == null ? "" : context.diaryText();
        String foldedSource = foldQuotes(source);
        for (var candidate : candidates) {
            if (!(candidate instanceof ObjectNode point)) continue;
            String original = normalize(point.path("originalText").textValue());
            String revision = normalize(point.path("revisedText").textValue());
            if (original.isEmpty() || revision.isEmpty() || original.equals(revision)) continue;

            String span = sourceSpan(source, foldedSource, original);
            if (span == null) continue;
            if (!seen.add(span)) {
                continue;
            }
            if (filtered.size() == DiaryFeedbackPromptSupport.MAX_FIX_POINTS) continue;
            point.put("originalText", span);
            filtered.add(point);
        }
        var feedback = objectMapper.treeToValue(tree, DiaryFeedbackResponseDto.class)
                .withIdentity(context.entryId(), context.attemptNo());
        return feedback;
    }

    private static String foldQuotes(String text) {
        return text.replace('‘', '\'').replace('’', '\'').replace('“', '"').replace('”', '"');
    }

    private static String normalize(String text) {
        return text == null ? "" : WHITESPACE.matcher(foldQuotes(text)).replaceAll(" ").strip();
    }

    private static String sourceSpan(String source, String foldedSource, String original) {
        String pattern = Arrays.stream(original.split(" ")).map(Pattern::quote).collect(Collectors.joining("\\s++"));
        var match = Pattern.compile(pattern, Pattern.UNICODE_CHARACTER_CLASS).matcher(foldedSource);
        // 따옴표만 바꾼 문자열은 UTF-16 인덱스가 원문과 같다.
        return match.find() ? source.substring(match.start(), match.end()) : null;
    }
}
