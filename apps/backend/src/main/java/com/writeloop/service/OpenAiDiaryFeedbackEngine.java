package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.config.HttpClientConfig;
import com.writeloop.dto.DiaryFeedbackResponseDto;
import org.springframework.beans.factory.annotation.Autowired;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

@Service
class OpenAiDiaryFeedbackEngine implements DiaryFeedbackLlmEngine {

    private static final Logger LOGGER = LoggerFactory.getLogger(OpenAiDiaryFeedbackEngine.class);
    private static final int MAX_LOG_RESPONSE_BODY_LENGTH = 4000;

    private final ObjectMapper objectMapper;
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
        this(HttpClientConfig.httpClient20s(), objectMapper, apiKey, model, apiUrl, reasoningEffort,
                requestTimeoutSeconds);
    }

    @Autowired
    OpenAiDiaryFeedbackEngine(
            @Qualifier("httpClient20s") HttpClient httpClient,
            ObjectMapper objectMapper,
            @Value("${openai.api-key:}") String apiKey,
            @Value("${openai.diary-model:${openai.feedback-model:${OPENAI_MODEL:gpt-6-luna}}}") String model,
            @Value("${openai.api-url:https://api.openai.com/v1/responses}") String apiUrl,
            @Value("${openai.diary-reasoning-effort:${openai.feedback-reasoning-effort:}}") String reasoningEffort,
            @Value("${openai.diary-request-timeout-seconds:75}") int requestTimeoutSeconds
    ) {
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
        long startedAtNanos = System.nanoTime();
        boolean timingLogged = false;
        Integer statusCode = null;
        FeedbackTokenUsage tokenUsage = null;
        try {
            String requestBody = OpenAiStructuredOutputSupport.buildResponsesRequestBody(
                    objectMapper,
                    model,
                    DiaryFeedbackPromptSupport.buildPrompt(context),
                    "diary_feedback_response",
                    DiaryFeedbackPromptSupport.jsonSchema(context.includeFullDiaries()),
                    reasoningEffort
            );
            HttpRequest request = OpenAiStructuredOutputSupport.buildResponsesRequest(
                    apiUrl,
                    apiKey,
                    requestBody,
                    requestTimeoutSeconds
            );
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            statusCode = response.statusCode();
            tokenUsage = FeedbackTokenUsage.fromOpenAiResponse(objectMapper, response.body());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                logTiming(context, tokenUsage, response.statusCode(), false, null, startedAtNanos);
                timingLogged = true;
                LOGGER.warn("OpenAI diary feedback failed status={} body={}", response.statusCode(), truncate(response.body()));
                throw new IllegalStateException("OpenAI diary feedback request failed with status " + response.statusCode());
            }
            String outputText = OpenAiStructuredOutputSupport.extractStructuredOutputText(objectMapper, response.body());
            DiaryReview feedback = parseReview(outputText, context);
            logTiming(context, tokenUsage, statusCode, true, null, startedAtNanos);
            timingLogged = true;
            return feedback;
        } catch (Exception exception) {
            if (!timingLogged) {
                logTiming(context, tokenUsage, statusCode, false, exception, startedAtNanos);
            }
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

    private void logTiming(
            DiaryFeedbackPromptContext context,
            FeedbackTokenUsage tokenUsage,
            Integer statusCode,
            boolean success,
            Throwable exception,
            long startedAtNanos
    ) {
        long elapsedMs = elapsedMs(startedAtNanos);
        LOGGER.info(
                "Diary feedback LLM timing provider=openai entryId={} attemptNo={} model={} reasoningEffort={} success={} status={} exceptionClass={} elapsedMs={}",
                context.entryId(),
                context.attemptNo(),
                model,
                reasoningEffort == null || reasoningEffort.isBlank() ? "default" : reasoningEffort,
                success,
                statusCode,
                exception == null ? null : exception.getClass().getName(),
                elapsedMs
        );
        if (feedbackTimingRecorder != null) {
            feedbackTimingRecorder.recordDiaryLlmPhase(
                    "diary_feedback",
                    context.entryId(),
                    context.attemptNo(),
                    "openai",
                    model,
                    reasoningEffort,
                    tokenUsage,
                    success,
                    statusCode,
                    exception == null ? null : exception.getClass().getName(),
                    elapsedMs
            );
        }
    }

    private static long elapsedMs(long startedAtNanos) {
        return (System.nanoTime() - startedAtNanos) / 1_000_000;
    }

    private String truncate(String value) {
        if (value == null || value.length() <= MAX_LOG_RESPONSE_BODY_LENGTH) {
            return value;
        }
        return value.substring(0, MAX_LOG_RESPONSE_BODY_LENGTH) + "...";
    }
}
