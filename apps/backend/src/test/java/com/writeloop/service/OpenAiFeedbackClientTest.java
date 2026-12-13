package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptSlotContractDto;
import com.writeloop.dto.PromptTaskMetaDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.FeedbackTimingLogEntity;
import com.writeloop.persistence.FeedbackTimingLogRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

class OpenAiFeedbackClientTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void reportsWhetherApiKeyIsConfigured() {
        assertThat(client("").isConfigured()).isFalse();
        assertThat(client("test-key").isConfigured()).isTrue();
    }

    @Test
    void rejectsFeedbackGenerationWhenApiKeyIsMissing() {
        assertThatThrownBy(() -> client("").review(null, "I take a walk."))
                .isInstanceOfSatisfying(ApiException.class, exception -> {
                    assertThat(exception.getCode()).isEqualTo("FEEDBACK_GENERATION_UNAVAILABLE");
                    assertThat(exception.getStatus().value()).isEqualTo(502);
                });
    }

    @Test
    void buildsInlineDiffFromTheBackendCorrection() {
        assertThat(client("test-key")
                .buildPreciseInlineFeedback("I goes home.", "I go home."))
                .anySatisfy(segment -> assertThat(segment.type()).isEqualTo("REPLACE"));
    }

    @Test
    void retriesOneTransientProviderFailureAndReturnsTheRecoveredFeedback() throws Exception {
        try (TestResponseServer server = new TestResponseServer(
                new int[]{503, 200},
                providerError("server_is_overloaded"),
                validContractOutput()
        )) {
            OpenAiFeedbackClient client = client("test-key", server.url());

            FeedbackResponseDto feedback = client.review(prompt(), "I goes home because I am tired.");

            assertThat(feedback.sessionId()).isEqualTo(OpenAiFeedbackClient.INTERNAL_AUTHORITATIVE_SESSION_ID);
            assertThat(server.requestCount()).isEqualTo(2);
            assertThat(server.requestUserPrompt(1)).isEqualTo(server.requestUserPrompt(0));

            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.finalSuccess()).isTrue();
            assertThat(trace.initialResponseStatusCode()).isEqualTo(200);
            assertThat(trace.retryAttempted()).isFalse();
            assertThat(trace.providerRetry().attempted()).isTrue();
            assertThat(trace.providerRetry().succeeded()).isTrue();
            assertThat(trace.providerRetry().initialFailureStatusCode()).isEqualTo(503);
            assertThat(trace.providerRetry().initialFailureBodyJson())
                    .contains("server_is_overloaded");
            assertThat(trace.tokenUsage()).isEqualTo(
                    new FeedbackTokenUsage(110L, 25L, 40L, 15L, 150L)
            );
        }
    }

    @Test
    void carriesTheLearnerAnswerTranslationThroughReviewAndMetadataCleanup() throws Exception {
        String output = validContractOutput().replace(
                "\"modelAnswerKo\": \"저는 피곤해서 집에 가요.\"",
                "\"modelAnswerKo\": \"저는 피곤해서 집에 가요.\", \"answerKo\": \"저는 피곤해서 집에 가요(원문).\""
        );
        assertThat(output).contains("\"answerKo\"");
        try (TestResponseServer server = new TestResponseServer(output)) {
            OpenAiFeedbackClient client = client("test-key", server.url());

            FeedbackResponseDto feedback = client.review(prompt(), "I goes home because I am tired.");

            assertThat(feedback.answerKo()).isEqualTo("저는 피곤해서 집에 가요(원문).");
            assertThat(client.clearInternalMetadata(feedback).answerKo()).isEqualTo("저는 피곤해서 집에 가요(원문).");
        }
    }

    @Test
    void stopsAfterOneTransientProviderRetryWhenTheSecondResponseStillFails() throws Exception {
        try (TestResponseServer server = new TestResponseServer(
                new int[]{503, 503},
                providerError("server_is_overloaded"),
                providerError("server_is_overloaded")
        )) {
            OpenAiFeedbackClient client = client("test-key", server.url());

            assertThatThrownBy(() -> client.review(prompt(), "I goes home because I am tired."))
                    .isInstanceOfSatisfying(ApiException.class, exception ->
                            assertThat(exception.getCode()).isEqualTo("FEEDBACK_GENERATION_UNAVAILABLE"));

            assertThat(server.requestCount()).isEqualTo(2);
            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.finalSuccess()).isFalse();
            assertThat(trace.initialResponseStatusCode()).isEqualTo(503);
            assertThat(trace.providerRetry().attempted()).isTrue();
            assertThat(trace.providerRetry().succeeded()).isFalse();
            assertThat(trace.finalErrorReason()).isEqualTo("OpenAI returned HTTP 503");
        }
    }

    @Test
    void retriesOnceWhenTheProviderDoesNotAnswerBeforeTheAttemptTimeout() throws Exception {
        try (TestResponseServer server = new TestResponseServer(
                new int[]{STALLED_RESPONSE, 200},
                validContractOutput(),
                validContractOutput()
        )) {
            OpenAiFeedbackClient client = client("test-key", server.url(), 1);

            FeedbackResponseDto feedback = client.review(prompt(), "I goes home because I am tired.");

            assertThat(feedback.sessionId()).isEqualTo(OpenAiFeedbackClient.INTERNAL_AUTHORITATIVE_SESSION_ID);
            assertThat(server.requestCount()).isEqualTo(2);
            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.finalSuccess()).isTrue();
            assertThat(trace.providerRetry().attempted()).isTrue();
            assertThat(trace.providerRetry().succeeded()).isTrue();
            assertThat(trace.providerRetry().initialFailureStatusCode()).isEqualTo(504);
            assertThat(trace.providerRetry().initialFailureBodyJson()).contains("client_timeout");
        }
    }

    @Test
    void skipsTheTimeoutRetryWhenTheRequestDeadlineIsTooClose() throws Exception {
        try (TestResponseServer server = new TestResponseServer(
                new int[]{STALLED_RESPONSE, 200},
                validContractOutput(),
                validContractOutput()
        )) {
            // 첫 호출이 1초 뒤 시간 초과되고 재시도 전 0.5초를 쉬면 마감(6초)까지 4.5초가 남는다.
            // 최소 시도 시간(5초)보다 짧아 재시도하지 않는다.
            OpenAiFeedbackClient client = client("test-key", server.url(), 1, 6);

            assertThatThrownBy(() -> client.review(prompt(), "I goes home because I am tired."))
                    .isInstanceOf(ApiException.class);

            assertThat(server.requestCount()).isEqualTo(1);
            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.finalSuccess()).isFalse();
            assertThat(trace.finalErrorReason()).contains("deadline");
        }
    }

    @Test
    void doesNotRetryNonTransientProviderFailures() throws Exception {
        try (TestResponseServer server = new TestResponseServer(
                new int[]{400, 200},
                providerError("invalid_request_error"),
                validContractOutput()
        )) {
            OpenAiFeedbackClient client = client("test-key", server.url());

            assertThatThrownBy(() -> client.review(prompt(), "I goes home because I am tired."))
                    .isInstanceOfSatisfying(ApiException.class, exception ->
                            assertThat(exception.getCode()).isEqualTo("FEEDBACK_GENERATION_UNAVAILABLE"));

            assertThat(server.requestCount()).isEqualTo(1);
            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.initialResponseStatusCode()).isEqualTo(400);
            assertThat(trace.providerRetry().attempted()).isFalse();
        }
    }

    @Test
    void retriesOneContractViolationWithItsReasonAndKeepsTheRetryTrace() throws Exception {
        try (TestResponseServer server = new TestResponseServer(
                invalidContractOutput(),
                validContractOutput()
        )) {
            OpenAiFeedbackClient client = client("test-key", server.url());

            FeedbackResponseDto feedback = client.review(prompt(), "I goes home because I am tired.");

            assertThat(feedback.sessionId()).isEqualTo(OpenAiFeedbackClient.INTERNAL_AUTHORITATIVE_SESSION_ID);
            assertThat(server.requestCount()).isEqualTo(2);
            assertThat(server.requestUserPrompt(1))
                    .contains("CANONICAL_CONTRACT_RETRY")
                    .contains("Every configured slot must be assessed exactly once")
                    .contains("\"learnerAnswer\":\"I goes home because I am tired.\"")
                    .contains("\"revisionSteps\"");

            FeedbackAnalysisSnapshot snapshot = client.takeLastAnalysisSnapshot();
            assertThat(snapshot.contractRetry().attempted()).isTrue();
            assertThat(snapshot.contractRetry().succeeded()).isTrue();
            assertThat(snapshot.contractRetry().originalErrorReason())
                    .contains("Every configured slot must be assessed exactly once");
            assertThat(snapshot.contractRetry().originalResponseBodyJson())
                    .doesNotContain("\"REASON\"");
            assertThat(snapshot.contractRetry().retryResponseBodyJson())
                    .contains("\"kind\": \"GRAMMAR_LOCAL\"");

            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.contractViolationDetected()).isTrue();
            assertThat(trace.retryAttempted()).isTrue();
            assertThat(trace.retrySucceeded()).isTrue();
            assertThat(trace.finalSuccess()).isTrue();
            assertThat(trace.initialResponseBodyJson())
                    .doesNotContain("\"REASON\"");
            assertThat(trace.retryResponseBodyJson())
                    .contains("\"REASON\"");
            assertThat(trace.tokenUsage()).isEqualTo(
                    new FeedbackTokenUsage(210L, 45L, 70L, 25L, 280L)
            );
        }
    }

    @Test
    void stopsAfterOneContractRetryWhenTheSecondResponseIsStillInvalid() throws Exception {
        try (TestResponseServer server = new TestResponseServer(
                invalidContractOutput(),
                invalidContractOutput()
        )) {
            OpenAiFeedbackClient client = client("test-key", server.url());

            assertThatThrownBy(() -> client.review(prompt(), "I goes home because I am tired."))
                    .isInstanceOfSatisfying(ApiException.class, exception ->
                            assertThat(exception.getCode()).isEqualTo("FEEDBACK_GENERATION_UNAVAILABLE"));
            assertThat(server.requestCount()).isEqualTo(2);
            assertThat(client.takeLastAnalysisSnapshot()).isNull();

            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.retryAttempted()).isTrue();
            assertThat(trace.retrySucceeded()).isFalse();
            assertThat(trace.finalSuccess()).isFalse();
            assertThat(trace.initialResponseBodyJson())
                    .doesNotContain("\"REASON\"");
            assertThat(trace.retryResponseBodyJson())
                    .doesNotContain("\"REASON\"");
            assertThat(trace.finalErrorReason())
                    .contains("Every configured slot must be assessed exactly once");
            assertThat(trace.tokenUsage()).isEqualTo(
                    new FeedbackTokenUsage(210L, 45L, 70L, 25L, 280L)
            );
        }
    }

    @Test
    void keepsProviderAndContractRetriesIndependent() throws Exception {
        try (TestResponseServer server = new TestResponseServer(
                new int[]{200, 503, 200},
                invalidContractOutput(),
                providerError("server_is_overloaded"),
                validContractOutput()
        )) {
            OpenAiFeedbackClient client = client("test-key", server.url());
            var repository = attachTiming(client);

            FeedbackResponseDto feedback = client.review(prompt(), "I goes home because I am tired.");

            assertThat(feedback.sessionId()).isEqualTo(OpenAiFeedbackClient.INTERNAL_AUTHORITATIVE_SESSION_ID);
            assertThat(server.requestCount()).isEqualTo(3);
            var logs = ArgumentCaptor.forClass(FeedbackTimingLogEntity.class);
            verify(repository, times(2)).save(logs.capture());
            var retry = objectMapper.readTree(logs.getValue().getMetadataJson());
            assertThat(retry.required("attempts").asInt()).isEqualTo(2);
            assertThat(retry.required("providerRetry").asBoolean()).isTrue();
            assertThat(retry.required("contractRetry").asBoolean()).isTrue();
            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.contractViolationDetected()).isTrue();
            assertThat(trace.retryAttempted()).isTrue();
            assertThat(trace.retrySucceeded()).isTrue();
            assertThat(trace.providerRetry().attempted()).isTrue();
            assertThat(trace.providerRetry().succeeded()).isTrue();
            assertThat(trace.providerRetry().initialFailureStatusCode()).isEqualTo(503);
            assertThat(trace.finalSuccess()).isTrue();
        }
    }

    @Test
    void retriesAnInvalidLanguageRevisionStepOnce() throws Exception {
        String invalidLanguageOutput = validContractOutput().replace(
                "\"after\": \"I go\"",
                "\"after\": \"I goes\""
        );
        try (TestResponseServer server = new TestResponseServer(invalidLanguageOutput)) {
            OpenAiFeedbackClient client = client("test-key", server.url());

            assertThatThrownBy(() -> client.review(
                    prompt(),
                    "I goes home because I am tired."
            )).isInstanceOfSatisfying(ApiException.class, exception ->
                    assertThat(exception.getCode()).isEqualTo("FEEDBACK_GENERATION_UNAVAILABLE"));

            assertThat(server.requestCount()).isEqualTo(2);
            FeedbackExecutionTrace trace = client.takeLastExecutionTrace();
            assertThat(trace.contractViolationDetected()).isTrue();
            assertThat(trace.retryAttempted()).isTrue();
            assertThat(trace.retrySucceeded()).isFalse();
            assertThat(trace.finalErrorReason())
                    .contains("Every revision step must change");
            assertThat(trace.tokenUsage()).isEqualTo(
                    new FeedbackTokenUsage(210L, 45L, 70L, 25L, 280L)
            );
        }
    }

    @Test
    void completedAnswerReferenceRequestAllowsBasicGrammarTermsAtEveryLevel() throws Exception {
        String completeOutput = validContractOutput()
                .replace("""
                        [{
                          "kind": "GRAMMAR_LOCAL",
                          "before": "I goes", "after": "I go",
                          "reasonKo": "주어 I 뒤에는 동사 원형을 써야 해요."
                        }]""", "[]")
                .replace("\"evidence\": \"goes home\"", "\"evidence\": \"go home\"");
        assertThat(completeOutput).contains("\"revisionSteps\": []");
        try (TestResponseServer server = new TestResponseServer(completeOutput)) {
            OpenAiFeedbackClient client = client("test-key", server.url());

            client.review(prompt(), "I go home because I am tired.");

            assertThat(server.requestCount()).isEqualTo(2);
            String instructions = server.requestInstructions(1);
            assertThat(instructions).contains("Supply only missing reference material",
                    "Write guidanceKo in soft, warm Korean ending in \"~요\" (해요체)",
                    "contrasting 1:1 with the learner's",
                    "\"~습니다\"", "\"~하십시오\"", "반말",
                    "At every level, you may use basic grammar terms (" + KoreanCoachingTone.BASIC_TERMS + ")",
                    "never use academic jargon (" + KoreanCoachingTone.ACADEMIC_TERMS + ") or the tone of an exam answer key")
                    .doesNotContain("At I", "A, B or C", "without grammar terms", "terminology rules for difficulty",
                            "grammar jargon such as 동명사");
            assertThat(instructions).contains(CanonicalFeedbackContract.REFERENCE_RULES.strip());
        }
    }

    private String softPassOutput() {
        return """
                {
                  "topicAssessment": {"status": "ON_TOPIC", "reason": "Relevant answer"},
                  "structureAssessment": {"status": "COMPLETE"},
                  "languageAssessment": {
                    "revisionSteps": [{
                      "kind": "GRAMMAR_LOCAL",
                      "before": "buy apple",
                      "after": "buy an apple",
                      "reasonKo": "셀 수 있는 명사 앞에는 하나를 뜻하는 짧은 말이 필요해요.",
                      "errorTag": "ARTICLE"
                    }]
                  },
                  "slotAssessments": [
                    {"slot": "ACTION", "evidence": "buy apple", "verdict": "SATISFIED"},
                    {"slot": "REASON", "evidence": "because it is fresh", "verdict": "SATISFIED"}
                  ],
                  "missionSupport": [],
                  "enrichmentSupport": [],
                  "modelAnswer": "",
                  "modelAnswerKo": "",
                  "refinementExpressions": [],
                  "strengths": ["지난번에 빠졌던 이유를 구체적으로 잘 붙였어요."],
                  "answerKo": "신선해서 사과를 사요."
                }
                """;
    }

    private String completionReferences() {
        return """
                {
                  "modelAnswer": "I buy an apple after work because it is fresh.",
                  "modelAnswerKo": "신선해서 퇴근 후에 사과를 사요.",
                  "refinementExpressions": [
                    {
                      "expression": "pick up",
                      "meaningKo": "~을 들러서 사다",
                      "guidanceKo": "쓰신 'buy' 대신 쓰면 퇴근길에 잠깐 사 오는 느낌이 더 살아나요.",
                      "exampleEn": "I pick up an apple after work because it is fresh."
                    },
                    {
                      "expression": "since",
                      "meaningKo": "~이기 때문에",
                      "guidanceKo": "쓰신 'because' 대신 쓰면 이유를 한결 부드럽게 이어 줄 수 있어요.",
                      "exampleEn": "I buy an apple after work since it is fresh."
                    }
                  ]
                }
                """;
    }

    @Test
    void softPassKeepsEnrichmentAndMinorTipsInOneRequest() throws Exception {
        ObjectNode output = (ObjectNode) objectMapper.readTree(softPassOutput());
        output.setAll((ObjectNode) objectMapper.readTree(completionReferences()));
        output.withArray("slotAssessments").addObject()
                .put("slot", "PLACE").put("evidence", "").put("verdict", "MISSING");
        output.withArray("enrichmentSupport").add(objectMapper.readTree("""
                {"slot":"PLACE","title":"장소를 넣어 더 풍부하게 써 보세요",
                 "whyKo":"어디서 사는지 알면 장면이 더 잘 떠올라요.","instructionKo":"사는 곳을 덧붙여 보세요.",
                 "skeletonEn":"I buy an apple ____.","skeletonKo":"저는 ____ 사과를 사요.",
                 "suggestedPhrases":[{"phrase":"at the market","meaningKo":"시장에서"},
                                     {"phrase":"near my office","meaningKo":"회사 근처에서"}]}
                """));
        try (var server = new TestResponseServer(output.toString())) {
            var client = client("test-key", server.url());
            var feedback = client.review(enrichmentPrompt(), "I buy apple because it is fresh.", List.of(), 2,
                    new PreviousAttemptContext("I buy apple.", MissionKind.SLOT, "REASON", List.of()));

            assertThat(server.requestCount()).isOne();
            assertThat(server.requestUserPrompt(0)).contains("SINGLE_ARTICLE_OR_NOUN_NUMBER");
            assertThat(feedback.loopComplete()).isTrue();
            assertThat(feedback.modelAnswer()).isEqualTo(output.get("modelAnswer").asText());
            assertThat(feedback.modelAnswerKo()).isEqualTo(output.get("modelAnswerKo").asText());
            assertThat(feedback.refinementExpressions()).hasSize(2);
            assertThat(feedback.completion().enrichment().targetSlot()).isEqualTo("PLACE");
            assertThat(feedback.completion().minorTips()).singleElement().satisfies(tip ->
                    assertThat(tip.after()).isEqualTo("buy an apple"));
        }
    }

    @Test
    void softPassSupplementsMissingCompletionReferencesAndExposesMinorTips() throws Exception {
        var previousSlot = new PreviousAttemptContext(
                "I buy apple.", MissionKind.SLOT, "REASON", List.of(), 2, false, null
        );
        try (TestResponseServer server = new TestResponseServer(softPassOutput(), completionReferences())) {
            OpenAiFeedbackClient client = client("test-key", server.url());
            var repository = attachTiming(client);

            FeedbackResponseDto feedback = client.review(
                    prompt(),
                    "I buy apple because it is fresh.",
                    List.of(),
                    2,
                    previousSlot
            );

            assertThat(server.requestCount()).isEqualTo(2);
            assertThat(server.requestInstructions(1)).contains("Supply only missing reference material");
            var logs = ArgumentCaptor.forClass(FeedbackTimingLogEntity.class);
            verify(repository, times(2)).save(logs.capture());
            var main = logs.getAllValues().getFirst();
            assertThat(main.getPhase()).isEqualTo("canonical_feedback");
            assertThat(main.getLlmTotalTokens()).isEqualTo(130L);
            var supplement = logs.getValue();
            assertThat(supplement.getPhase()).isEqualTo("supplement_references");
            assertThat(supplement.getAttemptNo()).isEqualTo(2);
            assertThat(supplement.getSuccess()).isTrue();
            assertThat(supplement.getStatusCode()).isEqualTo(200);
            assertThat(supplement.getElapsedMs()).isNotNegative();
            assertThat(supplement.getLlmInputTokens()).isEqualTo(110L);
            assertThat(supplement.getLlmCachedInputTokens()).isEqualTo(25L);
            assertThat(supplement.getLlmOutputTokens()).isEqualTo(40L);
            assertThat(supplement.getLlmReasoningTokens()).isEqualTo(15L);
            assertThat(supplement.getLlmTotalTokens()).isEqualTo(150L);
            assertThat(objectMapper.readTree(supplement.getMetadataJson()).required("attempts").asInt()).isOne();
            assertThat(client.takeLastExecutionTrace().tokenUsage().totalTokens()).isEqualTo(280L);
            assertThat(feedback.loopComplete()).isTrue();
            assertThat(feedback.coachMove()).isNull();
            assertThat(feedback.revisedAnswer()).isNull();
            assertThat(feedback.modelAnswer()).isEqualTo("I buy an apple after work because it is fresh.");
            assertThat(feedback.modelAnswerKo()).isEqualTo("신선해서 퇴근 후에 사과를 사요.");
            assertThat(feedback.refinementExpressions()).hasSize(2);
            assertThat(feedback.completion().minorTips()).singleElement().satisfies(tip -> {
                assertThat(tip.kind()).isEqualTo("GRAMMAR_LOCAL");
                assertThat(tip.before()).isEqualTo("buy apple");
                assertThat(tip.after()).isEqualTo("buy an apple");
            });
        }
    }

    @Test
    void softCompletionRecordsFailedReferenceCallWithoutTraceOrRetry() throws Exception {
        try (var server = new TestResponseServer(new int[]{503}, providerError("server_is_overloaded"))) {
            var client = client("test-key", server.url());
            var repository = attachTiming(client);
            var empty = new GeneratedContent(List.of(), List.of(), null, null);
            assertThat(client.supplementReferences(prompt(), "I write.", empty)).isSameAs(empty);
            assertThat(server.requestCount()).isOne();
            var logs = ArgumentCaptor.forClass(FeedbackTimingLogEntity.class);
            verify(repository).save(logs.capture());
            var log = logs.getValue();
            assertThat(log.getPhase()).isEqualTo("soft_completion_references");
            assertThat(log.getPromptId()).isEqualTo(prompt().id());
            assertThat(log.getAttemptNo()).isNull();
            assertThat(log.getSuccess()).isFalse();
            assertThat(log.getStatusCode()).isEqualTo(503);
            assertThat(log.getExceptionClass()).isEqualTo("OpenAiHttpException");
            assertThat(objectMapper.readTree(log.getMetadataJson()).required("providerRetry").asBoolean()).isFalse();
        }
    }

    private FeedbackTimingLogRepository attachTiming(OpenAiFeedbackClient client) {
        var repository = mock(FeedbackTimingLogRepository.class);
        ReflectionTestUtils.setField(client, "feedbackTimingRecorder", new FeedbackTimingRecorder(repository, objectMapper));
        return repository;
    }

    private OpenAiFeedbackClient client(String apiKey) {
        return client(apiKey, "https://example.invalid/v1/responses");
    }

    private OpenAiFeedbackClient client(String apiKey, String apiUrl) {
        return client(apiKey, apiUrl, 5);
    }

    private OpenAiFeedbackClient client(String apiKey, String apiUrl, int attemptTimeoutSeconds) {
        return client(apiKey, apiUrl, attemptTimeoutSeconds, 80);
    }

    private OpenAiFeedbackClient client(
            String apiKey,
            String apiUrl,
            int attemptTimeoutSeconds,
            int requestBudgetSeconds
    ) {
        return new OpenAiFeedbackClient(
                objectMapper,
                apiKey,
                "gpt-test",
                apiUrl,
                "",
                attemptTimeoutSeconds,
                requestBudgetSeconds
        );
    }

    private PromptDto enrichmentPrompt() {
        var prompt = prompt();
        var meta = prompt.taskMeta();
        var contracts = new LinkedHashMap<>(meta.slotContracts());
        contracts.put("PLACE", new PromptSlotContractDto("Where the learner acts.", "The answer names a place.",
                "행동 장소", "장소를 말하면 충족한다."));
        var task = new PromptTaskMetaDto(meta.answerMode(), meta.requiredSlots(), List.of("REASON", "PLACE"),
                meta.expectedTense(), meta.expectedPov(), meta.minimumDepthSlots(), contracts);
        return new PromptDto(prompt.id(), prompt.topic(), prompt.topicCategory(), prompt.topicDetail(), prompt.difficulty(),
                prompt.questionEn(), prompt.questionKo(), prompt.tip(), prompt.coachProfile(), task);
    }

    private PromptDto prompt() {
        return new PromptDto(
                "prompt-1",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you usually do after work and why?",
                "퇴근 후에 보통 무엇을 하고, 왜 그렇게 하나요?",
                "",
                null,
                new PromptTaskMetaDto(
                        "ROUTINE",
                        List.of("ACTION"),
                        List.of("REASON"),
                        "PRESENT_SIMPLE",
                        "FIRST_PERSON",
                        1,
                        Map.of(
                                "ACTION", new PromptSlotContractDto(
                                        "The learner's usual action after work.",
                                        "The answer states an action the learner usually performs after work.",
                                        "퇴근 후 학습자가 평소에 하는 행동",
                                        "답변이 퇴근 후 평소 행동을 말하면 충족한다."
                                ),
                                "REASON", new PromptSlotContractDto(
                                        "The learner's reason for the usual action.",
                                        "The answer gives a concrete reason for the action.",
                                        "그 행동을 하는 이유",
                                        "답변이 행동의 구체적인 이유를 말하면 충족한다."
                                )
                        )
                )
        );
    }

    private String invalidContractOutput() {
        return canonicalOutput(false);
    }

    private String validContractOutput() {
        return canonicalOutput(true);
    }

    private String providerError(String code) {
        return """
                {"error":{"code":"%s","type":"service_unavailable_error","message":"Provider failure"}}
                """.formatted(code).trim();
    }

    private String canonicalOutput(boolean includeReasonSlot) {
        String revisionSteps = includeReasonSlot
                ? """
                    [{
                      "kind": "GRAMMAR_LOCAL",
                      "before": "I goes", "after": "I go",
                      "reasonKo": "주어 I 뒤에는 동사 원형을 써야 해요."
                    }]
                    """
                : "[]";
        String reasonSlot = includeReasonSlot
                ? """
                    ,
                    {"slot": "REASON", "evidence": "because I am tired", "verdict": "SATISFIED"}
                    """
                : "";
        return """
                {
                  "topicAssessment": {"status": "ON_TOPIC", "reasonKo": "질문에 맞는 답이에요."},
                  "structureAssessment": {"status": "COMPLETE"},
                  "languageAssessment": {
                    "revisionSteps": %s
                  },
                  "strengths": [],
                  "refinementExpressions": [],
                  "slotAssessments": [
                    {"slot": "ACTION", "evidence": "goes home", "verdict": "SATISFIED"}%s
                  ],
                  "missionSupport": [],
                  "modelAnswer": "I go home because I am tired.",
                  "modelAnswerKo": "저는 피곤해서 집에 가요."
                }
                """.formatted(revisionSteps, reasonSlot);
    }

    // 이 상태 코드를 받은 요청은 클라이언트 시간 제한보다 오래 응답하지 않는다.
    private static final int STALLED_RESPONSE = -1;

    private final class TestResponseServer implements AutoCloseable {

        private final HttpServer server;
        private final List<String> outputs;
        private final int[] statusCodes;
        private final List<String> requests = new ArrayList<>();
        private final AtomicInteger requestCount = new AtomicInteger();

        private TestResponseServer(String... outputs) throws IOException {
            this(null, outputs);
        }

        private TestResponseServer(int[] statusCodes, String... outputs) throws IOException {
            this.outputs = List.of(outputs);
            if (statusCodes != null && statusCodes.length != outputs.length) {
                throw new IllegalArgumentException("Every test output must have one status code");
            }
            this.statusCodes = new int[outputs.length];
            for (int index = 0; index < outputs.length; index++) {
                this.statusCodes[index] = statusCodes == null ? 200 : statusCodes[index];
            }
            this.server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            this.server.createContext("/v1/responses", this::handle);
            // 멈춘 요청을 처리하는 동안에도 재시도 요청에 응답하도록 요청마다 스레드를 쓴다.
            this.server.setExecutor(Executors.newCachedThreadPool());
            this.server.start();
        }

        private void handle(HttpExchange exchange) throws IOException {
            requests.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            int index = requestCount.getAndIncrement();
            int responseIndex = Math.min(index, outputs.size() - 1);
            int statusCode = statusCodes[responseIndex];
            if (statusCode == STALLED_RESPONSE) {
                try {
                    Thread.sleep(3000);
                } catch (InterruptedException exception) {
                    Thread.currentThread().interrupt();
                }
                exchange.close();
                return;
            }
            String output = outputs.get(responseIndex);
            Map<String, Object> usage = index == 0
                    ? Map.of(
                            "input_tokens", 100,
                            "input_tokens_details", Map.of("cached_tokens", 20),
                            "output_tokens", 30,
                            "output_tokens_details", Map.of("reasoning_tokens", 10),
                            "total_tokens", 130
                    )
                    : Map.of(
                            "input_tokens", 110,
                            "input_tokens_details", Map.of("cached_tokens", 25),
                            "output_tokens", 40,
                            "output_tokens_details", Map.of("reasoning_tokens", 15),
                            "total_tokens", 150
                    );
            byte[] body = statusCode >= 200 && statusCode < 300
                    ? objectMapper.writeValueAsBytes(Map.of(
                            "output_text", output,
                            "usage", usage
                    ))
                    : output.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("content-type", "application/json");
            exchange.sendResponseHeaders(statusCode, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        }

        private String url() {
            return "http://127.0.0.1:" + server.getAddress().getPort() + "/v1/responses";
        }

        private int requestCount() {
            return requestCount.get();
        }

        private String requestInstructions(int requestIndex) throws Exception {
            return objectMapper.readTree(requests.get(requestIndex))
                    .path("input")
                    .get(0)
                    .path("content")
                    .get(0)
                    .path("text")
                    .asText();
        }

        private String requestUserPrompt(int requestIndex) throws Exception {
            return objectMapper.readTree(requests.get(requestIndex))
                    .path("input")
                    .get(1)
                    .path("content")
                    .get(0)
                    .path("text")
                    .asText();
        }

        @Override
        public void close() {
            server.stop(0);
        }
    }
}
