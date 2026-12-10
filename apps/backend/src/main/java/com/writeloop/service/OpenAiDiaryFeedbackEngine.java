package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.config.HttpClientConfig;
import com.writeloop.dto.DiaryFeedbackResponseDto;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.http.HttpClient;

@Service
class OpenAiDiaryFeedbackEngine implements DiaryFeedbackLlmEngine {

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

    DiaryReview parseReview(String output, DiaryFeedbackPromptContext context) throws com.fasterxml.jackson.core.JsonProcessingException {
        var tree = objectMapper.readTree(output);
        var tags = new java.util.ArrayList<String>();
        for (var point : tree.path("fixPoints")) {
            tags.add(point.path("errorTag").asText(""));
            if (point instanceof com.fasterxml.jackson.databind.node.ObjectNode object) object.remove("errorTag");
        }
        var feedback = objectMapper.treeToValue(tree, DiaryFeedbackResponseDto.class)
                .withIdentity(context.entryId(), context.attemptNo());
        return new DiaryReview(feedback, LearningEvidence.diary(context.diaryText(), feedback, tags));
    }
}
