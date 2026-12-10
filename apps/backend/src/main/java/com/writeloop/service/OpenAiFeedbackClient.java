package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.config.HttpClientConfig;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.InlineFeedbackSegmentDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptHintDto;
import com.writeloop.exception.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.List;
import java.util.Set;

@Service
public class OpenAiFeedbackClient {

    static final String INTERNAL_AUTHORITATIVE_SESSION_ID = "__OPENAI_CANONICAL_FINAL__";
    private static final Logger LOGGER = LoggerFactory.getLogger(OpenAiFeedbackClient.class);
    private static final Set<Integer> TRANSIENT_PROVIDER_STATUS_CODES = Set.of(502, 503, 504);
    private static final long TRANSIENT_PROVIDER_RETRY_DELAY_MS = 500L;
    // 응답 없이 시간 초과된 호출을 기록하는 상태 코드. OpenAI가 보낸 값이 아니라 서버가 붙인 값이다.
    private static final int CLIENT_TIMEOUT_STATUS_CODE = 504;

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String apiKey;
    private final String model;
    private final String apiUrl;
    private final String reasoningEffort;
    private final int requestTimeoutSeconds;
    private final int requestBudgetSeconds;
    private final CanonicalFeedbackContract contract;
    private final CanonicalFeedbackAssembler assembler = new CanonicalFeedbackAssembler();
    private final ThreadLocal<FeedbackAnalysisSnapshot> latestAnalysisSnapshot = new ThreadLocal<>();
    private final ThreadLocal<FeedbackExecutionTrace> latestExecutionTrace = new ThreadLocal<>();

    @Autowired(required = false)
    private FeedbackTimingRecorder feedbackTimingRecorder;

    public OpenAiFeedbackClient(
            ObjectMapper objectMapper,
            String apiKey,
            String model,
            String apiUrl,
            String reasoningEffort,
            int requestTimeoutSeconds,
            int requestBudgetSeconds
    ) {
        this(HttpClientConfig.httpClient20s(), objectMapper, apiKey, model, apiUrl, reasoningEffort,
                requestTimeoutSeconds, requestBudgetSeconds);
    }

    @Autowired
    public OpenAiFeedbackClient(
            @Qualifier("httpClient20s") HttpClient httpClient,
            ObjectMapper objectMapper,
            @Value("${openai.api-key:}") String apiKey,
            @Value("${openai.feedback-model:${OPENAI_MODEL:gpt-6-luna}}") String model,
            @Value("${openai.api-url:https://api.openai.com/v1/responses}") String apiUrl,
            @Value("${openai.feedback-reasoning-effort:}") String reasoningEffort,
            @Value("${openai.feedback-attempt-timeout-seconds:40}") int requestTimeoutSeconds,
            @Value("${openai.feedback-request-budget-seconds:80}") int requestBudgetSeconds
    ) {
        this.httpClient = httpClient;
        this.objectMapper = objectMapper;
        this.apiKey = apiKey;
        this.model = model;
        this.apiUrl = apiUrl;
        this.reasoningEffort = reasoningEffort;
        this.requestTimeoutSeconds = requestTimeoutSeconds;
        this.requestBudgetSeconds = requestBudgetSeconds;
        this.contract = new CanonicalFeedbackContract(objectMapper);
    }

    public boolean isConfigured() {
        return apiKey != null && !apiKey.isBlank();
    }

    public FeedbackResponseDto review(PromptDto prompt, String answer) {
        return review(prompt, answer, List.of(), 1);
    }

    public FeedbackResponseDto review(PromptDto prompt, String answer, List<PromptHintDto> hints) {
        return review(prompt, answer, hints, 1);
    }

    // 첫 호출, 일시 오류 재시도, 계약 위반 재시도가 모두 이 요청의 마감(기본 80초) 안에서 나눠 쓴다.
    // 앱은 90초에서 끊으므로, 마감이 가까우면 재시도하지 않고 오류를 돌려준다.
    public FeedbackResponseDto review(
            PromptDto prompt,
            String answer,
            List<PromptHintDto> hints,
            int attemptIndex
    ) {
        return review(prompt, answer, hints, attemptIndex, null);
    }

    public FeedbackResponseDto review(
            PromptDto prompt,
            String answer,
            List<PromptHintDto> hints,
            int attemptIndex,
            PreviousAttemptContext previousAttempt
    ) {
        return LlmRequestDeadline.within(
                Duration.ofSeconds(requestBudgetSeconds),
                () -> reviewWithinBudget(prompt, answer, hints, attemptIndex, previousAttempt)
        );
    }

    private FeedbackResponseDto reviewWithinBudget(
            PromptDto prompt,
            String answer,
            List<PromptHintDto> hints,
            int attemptIndex,
            PreviousAttemptContext previousAttempt
    ) {
        latestAnalysisSnapshot.remove();
        latestExecutionTrace.remove();
        if (!isConfigured()) {
            throw feedbackGenerationUnavailable();
        }

        long startedAt = System.nanoTime();
        Integer initialStatusCode = null;
        Integer retryStatusCode = null;
        FeedbackContractException originalContractError = null;
        boolean retryAttempted = false;
        Boolean retrySucceeded = null;
        Exception finalException = null;
        boolean finalSuccess = false;
        String initialProviderBody = null;
        String initialStructuredText = null;
        String retryProviderBody = null;
        String retryStructuredText = null;
        FeedbackTokenUsage initialTokenUsage = FeedbackTokenUsage.empty();
        FeedbackTokenUsage retryTokenUsage = FeedbackTokenUsage.empty();
        FeedbackProviderRetryTrace providerRetry = FeedbackProviderRetryTrace.notAttempted();
        try {
            String userPrompt = contract.userPrompt(
                    prompt,
                    answer,
                    hints,
                    previousAttempt
            );
            ProviderResponse initialResponse = requestCanonicalFeedback(prompt, userPrompt);
            initialStatusCode = initialResponse.statusCode();
            initialProviderBody = initialResponse.body();
            initialTokenUsage = FeedbackTokenUsage.fromOpenAiResponse(
                    objectMapper,
                    initialProviderBody
            );
            if (isTransientProviderFailure(initialResponse)) {
                Integer initialFailureStatusCode = initialResponse.statusCode();
                String initialFailureBody = initialResponse.body();
                providerRetry = FeedbackProviderRetryTrace.attempted(
                        initialFailureStatusCode,
                        initialFailureBody,
                        false
                );
                LOGGER.warn(
                        "OpenAI returned transient HTTP {}; retrying canonical feedback once after {} ms",
                        initialFailureStatusCode,
                        TRANSIENT_PROVIDER_RETRY_DELAY_MS
                );
                Thread.sleep(TRANSIENT_PROVIDER_RETRY_DELAY_MS);

                ProviderResponse providerRetryResponse = requestCanonicalFeedback(prompt, userPrompt);
                initialResponse = providerRetryResponse;
                initialStatusCode = providerRetryResponse.statusCode();
                initialProviderBody = providerRetryResponse.body();
                initialTokenUsage = initialTokenUsage.plus(FeedbackTokenUsage.fromOpenAiResponse(
                        objectMapper,
                        initialProviderBody
                ));
                providerRetry = FeedbackProviderRetryTrace.attempted(
                        initialFailureStatusCode,
                        initialFailureBody,
                        isSuccessfulResponse(providerRetryResponse)
                );
            }
            requireSuccessfulResponse(initialResponse);

            AssembledFeedback assembled;
            try {
                initialStructuredText = extractCanonicalText(initialResponse.body());
                assembled = assemble(prompt, answer, attemptIndex, initialStructuredText, previousAttempt);
            } catch (FeedbackContractException exception) {
                originalContractError = exception;
                if (!exception.retryable()) {
                    throw exception;
                }
                String rejectedOutput = initialStructuredText == null
                        ? initialResponse.body()
                        : initialStructuredText;
                String retryPrompt = contract.contractRetryPrompt(
                        userPrompt,
                        rejectedOutput,
                        exception.getMessage()
                );
                retryAttempted = true;
                retrySucceeded = false;
                ProviderResponse retryResponse = requestCanonicalFeedback(prompt, retryPrompt);
                retryStatusCode = retryResponse.statusCode();
                retryProviderBody = retryResponse.body();
                retryTokenUsage = FeedbackTokenUsage.fromOpenAiResponse(
                        objectMapper,
                        retryProviderBody
                );
                if (!providerRetry.attempted() && isTransientProviderFailure(retryResponse)) {
                    Integer initialFailureStatusCode = retryResponse.statusCode();
                    String initialFailureBody = retryResponse.body();
                    providerRetry = FeedbackProviderRetryTrace.attempted(
                            initialFailureStatusCode,
                            initialFailureBody,
                            false
                    );
                    LOGGER.warn(
                            "OpenAI returned transient HTTP {} during contract retry; retrying once after {} ms",
                            initialFailureStatusCode,
                            TRANSIENT_PROVIDER_RETRY_DELAY_MS
                    );
                    Thread.sleep(TRANSIENT_PROVIDER_RETRY_DELAY_MS);

                    ProviderResponse providerRetryResponse = requestCanonicalFeedback(prompt, retryPrompt);
                    retryResponse = providerRetryResponse;
                    retryStatusCode = providerRetryResponse.statusCode();
                    retryProviderBody = providerRetryResponse.body();
                    retryTokenUsage = retryTokenUsage.plus(FeedbackTokenUsage.fromOpenAiResponse(
                            objectMapper,
                            retryProviderBody
                    ));
                    providerRetry = FeedbackProviderRetryTrace.attempted(
                            initialFailureStatusCode,
                            initialFailureBody,
                            isSuccessfulResponse(providerRetryResponse)
                    );
                }
                requireSuccessfulResponse(retryResponse);
                retryStructuredText = extractCanonicalText(retryResponse.body());
                assembled = assemble(prompt, answer, attemptIndex, retryStructuredText, previousAttempt);
                retrySucceeded = true;
            }

            Integer finalStatusCode = retrySucceeded == Boolean.TRUE ? retryStatusCode : initialStatusCode;
            String finalStructuredText = retrySucceeded == Boolean.TRUE
                    ? retryStructuredText
                    : initialStructuredText;
            FeedbackContractRetryTrace retryTrace = originalContractError == null
                    ? FeedbackContractRetryTrace.notAttempted()
                    : FeedbackContractRetryTrace.recovered(
                            originalContractError.getMessage(),
                            initialStatusCode,
                            initialStructuredText == null ? initialResponse.body() : initialStructuredText,
                            retryStatusCode,
                            retryStructuredText
                    );
            latestAnalysisSnapshot.set(new FeedbackAnalysisSnapshot(
                    "openai",
                    model,
                    finalStatusCode,
                    finalStructuredText,
                    assembled.diagnosis(),
                    assembled.sections(),
                    retryTrace, assembled.evidence()
            ));
            finalSuccess = true;
            recordTiming(prompt, attemptIndex, initialTokenUsage.plus(retryTokenUsage), true, finalStatusCode, null, startedAt);
            return assembled.response();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            finalException = exception;
            Integer finalStatusCode = retryStatusCode == null ? initialStatusCode : retryStatusCode;
            recordTiming(prompt, attemptIndex, initialTokenUsage.plus(retryTokenUsage), false, finalStatusCode, exception, startedAt);
            LOGGER.warn("OpenAI feedback request was interrupted", exception);
            throw feedbackGenerationUnavailable();
        } catch (Exception exception) {
            finalException = exception;
            Integer finalStatusCode = retryStatusCode == null ? initialStatusCode : retryStatusCode;
            recordTiming(prompt, attemptIndex, initialTokenUsage.plus(retryTokenUsage), false, finalStatusCode, exception, startedAt);
            LOGGER.warn("OpenAI canonical feedback failed", exception);
            throw feedbackGenerationUnavailable();
        } finally {
            latestExecutionTrace.set(new FeedbackExecutionTrace(
                    "openai",
                    model,
                    reasoningEffort,
                    initialStatusCode,
                    preferredOutput(initialStructuredText, initialProviderBody),
                    retryStatusCode,
                    preferredOutput(retryStructuredText, retryProviderBody),
                    originalContractError != null,
                    retryAttempted,
                    retrySucceeded,
                    finalSuccess,
                    originalContractError == null ? null : originalContractError.getMessage(),
                    finalException == null ? null : finalException.getMessage(),
                    providerRetry,
                    initialTokenUsage.plus(retryTokenUsage),
                    (System.nanoTime() - startedAt) / 1_000_000
            ));
        }
    }

    boolean isAuthoritativeFeedback(FeedbackResponseDto feedback) {
        return feedback != null && INTERNAL_AUTHORITATIVE_SESSION_ID.equals(feedback.sessionId());
    }

    FeedbackResponseDto clearInternalMetadata(FeedbackResponseDto feedback) {
        if (!isAuthoritativeFeedback(feedback)) {
            return feedback;
        }
        return new FeedbackResponseDto(
                feedback.promptId(),
                null,
                feedback.attemptNo(),
                feedback.loopComplete(),
                feedback.completionMessage(),
                feedback.summary(),
                feedback.strengths(),
                feedback.corrections(),
                feedback.inlineFeedback(),
                feedback.grammarFeedback(),
                feedback.revisedAnswer(),
                feedback.refinementExpressions(),
                feedback.modelAnswer(),
                feedback.modelAnswerKo(),
                feedback.rewriteChallenge(),
                feedback.ui(),
                feedback.loop(),
                feedback.coachMove(),
                feedback.rewriteWorkspace(),
                feedback.completion(),
                feedback.revealLater()
        ).withAnswerKo(feedback.answerKo());
    }

    FeedbackAnalysisSnapshot takeLastAnalysisSnapshot() {
        FeedbackAnalysisSnapshot snapshot = latestAnalysisSnapshot.get();
        latestAnalysisSnapshot.remove();
        return snapshot;
    }

    FeedbackExecutionTrace takeLastExecutionTrace() {
        FeedbackExecutionTrace trace = latestExecutionTrace.get();
        latestExecutionTrace.remove();
        return trace;
    }

    List<InlineFeedbackSegmentDto> buildInlineFeedbackFromRevisedAnswer(String learnerAnswer, String revisedAnswer) {
        return FeedbackInlineDiffSupport.diff(learnerAnswer, revisedAnswer);
    }

    List<InlineFeedbackSegmentDto> buildPreciseInlineFeedback(String learnerAnswer, String revisedAnswer) {
        return FeedbackInlineDiffSupport.diff(learnerAnswer, revisedAnswer);
    }

    private ApiException feedbackGenerationUnavailable() {
        return new ApiException(
                HttpStatus.BAD_GATEWAY,
                "FEEDBACK_GENERATION_UNAVAILABLE",
                "지금은 피드백을 생성할 수 없어요. 잠시 후 다시 시도해 주세요."
        );
    }

    private ProviderResponse requestCanonicalFeedback(
            PromptDto prompt,
            String userPrompt
    ) throws Exception {
        String requestBody = OpenAiStructuredOutputSupport.buildResponsesRequestBody(
                objectMapper,
                model,
                contract.developerPrompt(),
                userPrompt,
                "writeloop_feedback_canonical",
                contract.schema(prompt),
                reasoningEffort
        );
        HttpRequest request = OpenAiStructuredOutputSupport.buildResponsesRequest(
                apiUrl,
                apiKey,
                requestBody,
                requestTimeoutSeconds
        );
        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            return new ProviderResponse(response.statusCode(), response.body());
        } catch (HttpTimeoutException exception) {
            // OpenAI가 가끔 응답 없이 멈춘다. 앱은 90초에 요청을 끊으므로, 호출 한 번을 짧게 끊고
            // 일시적 게이트웨이 오류(504)와 같은 경로로 한 번 재시도해 그 안에 결과를 돌려준다.
            return new ProviderResponse(
                    CLIENT_TIMEOUT_STATUS_CODE,
                    "{\"error\":{\"type\":\"client_timeout\",\"message\":\"No OpenAI response within "
                            + requestTimeoutSeconds + " seconds\"}}"
            );
        }
    }

    private void requireSuccessfulResponse(ProviderResponse response) {
        if (!isSuccessfulResponse(response)) {
            throw new IllegalStateException("OpenAI returned HTTP " + response.statusCode());
        }
    }

    private boolean isTransientProviderFailure(ProviderResponse response) {
        return TRANSIENT_PROVIDER_STATUS_CODES.contains(response.statusCode());
    }

    private boolean isSuccessfulResponse(ProviderResponse response) {
        return response.statusCode() >= 200 && response.statusCode() < 300;
    }

    private String extractCanonicalText(String responseBody) {
        try {
            return OpenAiStructuredOutputSupport.extractStructuredOutputText(objectMapper, responseBody);
        } catch (java.io.IOException | IllegalStateException exception) {
            throw new FeedbackContractException(
                    "OpenAI response did not contain valid canonical structured output: "
                            + exception.getMessage()
            );
        }
    }

    private AssembledFeedback assemble(
            PromptDto prompt,
            String answer,
            int attemptIndex,
            String structuredText,
            PreviousAttemptContext previousAttempt
    ) {
        CanonicalLlmOutput output;
        try {
            output = contract.parse(structuredText);
        } catch (JsonProcessingException exception) {
            throw new FeedbackContractException(
                    "OpenAI canonical output could not be parsed: " + exception.getMessage()
            );
        }
        return assembler.assemble(
                INTERNAL_AUTHORITATIVE_SESSION_ID,
                prompt,
                answer,
                attemptIndex,
                output,
                previousAttempt
        );
    }

    private String preferredOutput(String structuredText, String providerBody) {
        if (structuredText != null && !structuredText.isBlank()) {
            return structuredText;
        }
        return providerBody == null || providerBody.isBlank() ? null : providerBody;
    }

    private void recordTiming(
            PromptDto prompt,
            int attemptIndex,
            FeedbackTokenUsage tokenUsage,
            boolean success,
            Integer statusCode,
            Exception exception,
            long startedAt
    ) {
        if (feedbackTimingRecorder == null) {
            return;
        }
        feedbackTimingRecorder.recordAnswerLlmPhase(
                "canonical_feedback",
                prompt == null ? null : prompt.id(),
                attemptIndex,
                "openai",
                model,
                reasoningEffort,
                tokenUsage,
                success,
                statusCode,
                exception == null ? null : exception.getClass().getSimpleName(),
                (System.nanoTime() - startedAt) / 1_000_000
        );
    }

    private record ProviderResponse(
            int statusCode,
            String body
    ) {
    }
}
