package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.writeloop.config.HttpClientConfig;
import com.writeloop.dto.DiaryAnswerBand;
import com.writeloop.dto.DiaryFeedbackResponseDto;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.http.HttpClient;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
class OpenAiDiaryFeedbackEngine implements DiaryFeedbackLlmEngine {

    private static final Pattern WHITESPACE = Pattern.compile("(?U)\\s+");
    private static final String EDGE_PUNCTUATION = "[.?!,;:…\"'()\\[\\]]";
    private static final Pattern OUTER_MARKS = Pattern.compile("^" + EDGE_PUNCTUATION + "+|" + EDGE_PUNCTUATION + "+$");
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
    public DiaryReview review(DiaryFeedbackPromptContext context) {
        String prompt = DiaryFeedbackPromptSupport.userPrompt(context);
        ParsedReview first;
        try {
            first = request(context, prompt, RetryPolicy.standardOnce);
        } catch (Exception exception) {
            throw new IllegalStateException("OpenAI diary feedback request failed", exception);
        }
        if (!first.needsSpanRepair() || LlmRequestDeadline.remaining().compareTo(LlmRequestDeadline.MINIMUM_ATTEMPT) < 0) {
            return first.review();
        }
        try {
            var repaired = request(context, """
                    Regenerate the review. Previous fixPoints could not be located in the diary.
                    Copy originalText verbatim from the current Learner diary for each genuine correction.

                    """ + prompt, RetryPolicy.none);
            if (!repaired.review().feedback().fixPoints().isEmpty()) return repaired.review();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        } catch (IOException | RuntimeException ignored) {
            // 보정 요청이 실패해도 이미 받은 피드백을 보존한다.
        }
        return first.review();
    }

    private ParsedReview request(DiaryFeedbackPromptContext context, String prompt, RetryPolicy retry)
            throws IOException, InterruptedException {
        var spec = new OpenAiRequestSpec(LlmOperation.DIARY_FEEDBACK, model, DiaryFeedbackPromptSupport.developerPrompt(),
                prompt, DiaryFeedbackPromptSupport.jsonSchema(), reasoningEffort, requestTimeoutSeconds, PromptCachePolicy.DEFAULT, retry);
        return executor.execute(httpClient, objectMapper, apiUrl, apiKey, spec, response -> parseCandidates(
                OpenAiStructuredOutputSupport.extractStructuredOutputText(objectMapper, response.body()), context),
                event -> {
                    if (feedbackTimingRecorder != null) feedbackTimingRecorder.recordDiaryLlmPhase("diary_feedback",
                            context.entryId(), context.attemptNo(), "openai", event.model(), reasoningEffort,
                            event.usage(), event.success(), event.status(), event.exceptionClass(), event.elapsedMs());
                });
    }

    DiaryReview parseReview(String output, DiaryFeedbackPromptContext context) throws JsonProcessingException {
        return parseCandidates(output, context).review();
    }

    private record ParsedReview(DiaryReview review, boolean needsSpanRepair) {}

    private ParsedReview parseCandidates(String output, DiaryFeedbackPromptContext context) throws JsonProcessingException {
        var tree = objectMapper.readValue(output, ObjectNode.class);
        var candidates = tree.path("fixPoints");
        var filtered = tree.putArray("fixPoints");
        var tags = new ArrayList<String>();
        var seen = new HashSet<String>();
        var duplicates = new HashSet<String>();
        String source = context.diaryText() == null ? "" : context.diaryText();
        String foldedSource = foldQuotes(source);
        boolean unmatched = false;
        for (var candidate : candidates) {
            if (!(candidate instanceof ObjectNode point)) continue;
            String original = normalize(point.path("originalText").textValue());
            String revision = normalize(point.path("revisedText").textValue());
            if (original.isEmpty() || revision.isEmpty() || original.equals(revision)) continue;

            String span = sourceSpan(source, foldedSource, original);
            if (span == null) {
                unmatched = true;
                continue;
            }
            if (normalize(span).equals(revision)) continue;
            if (!seen.add(span)) {
                duplicates.add(span);
                continue;
            }
            if (filtered.size() == DiaryFeedbackPromptSupport.MAX_FIX_POINTS) continue;
            tags.add(point.path("errorTag").textValue());
            point.remove("errorTag");
            point.put("originalText", span);
            filtered.add(point);
        }
        if (tree.path("rewriteIdeas") instanceof ArrayNode ideas) {
            int limit = DiaryAnswerBand.DIARY_NATURAL_COMPLETE.name().equals(tree.path("diaryAnswerBand").asText())
                    ? 1 : DiaryFeedbackPromptSupport.MAX_REWRITE_IDEAS;
            while (ideas.size() > limit) ideas.remove(ideas.size() - 1);
        }
        var feedback = objectMapper.treeToValue(tree, DiaryFeedbackResponseDto.class)
                .withIdentity(context.entryId(), context.attemptNo());
        var evidence = LearningEvidence.diary(context.diaryText(), feedback, tags);
        if (evidence != null && filtered.size() < candidates.size()) {
            // 공개 교정은 첫 항목을 보여 주되, 같은 원문에 여러 교정이 붙으면 그 항목의 태그는 확정할 수 없다.
            if (!duplicates.isEmpty()) {
                var unambiguousTags = new ArrayList<>(tags);
                for (int i = 0; i < feedback.fixPoints().size(); i++) {
                    if (duplicates.contains(feedback.fixPoints().get(i).originalText())) {
                        unambiguousTags.set(i, null);
                    }
                }
                evidence = LearningEvidence.diary(context.diaryText(), feedback, unambiguousTags);
            }
            // 탈락한 교정이 있으면 평가하지 못한 항목을 성공으로 집계하지 않는다.
            evidence = new LearningEvidence(evidence.version(), evidence.errors().keySet(), evidence.errors(),
                    null, evidence.visibleCorrectionTags(), null, null, null);
        }
        return new ParsedReview(new DiaryReview(feedback, evidence), unmatched && filtered.isEmpty()
                && feedback.diaryAnswerBand() == DiaryAnswerBand.DIARY_GRAMMAR_BLOCKING);
    }

    private static String foldQuotes(String text) {
        return text.replace('‘', '\'').replace('’', '\'').replace('“', '"').replace('”', '"');
    }

    private static String normalize(String text) {
        return text == null ? "" : WHITESPACE.matcher(foldQuotes(text)).replaceAll(" ").strip();
    }

    private static String sourceSpan(String source, String foldedSource, String original) {
        var match = Pattern.compile(spanPattern(original), Pattern.UNICODE_CHARACTER_CLASS).matcher(foldedSource);
        // 따옴표만 바꾼 문자열은 UTF-16 인덱스가 원문과 같다.
        if (match.find()) return source.substring(match.start(), match.end());

        String core = OUTER_MARKS.matcher(original).replaceAll("").strip();
        if (core.isEmpty()) return null;
        String pattern = "(?<!\\S)" + EDGE_PUNCTUATION + "*" + spanPattern(core) + EDGE_PUNCTUATION + "*(?!\\S)";
        var fallback = Pattern.compile(pattern, Pattern.UNICODE_CHARACTER_CLASS | Pattern.CASE_INSENSITIVE).matcher(foldedSource);
        if (!fallback.find()) return null;
        String span = source.substring(fallback.start(), fallback.end());
        return fallback.find() ? null : span;
    }

    private static String spanPattern(String text) {
        return Arrays.stream(text.split(" ")).map(Pattern::quote).collect(Collectors.joining("\\s++"));
    }
}
