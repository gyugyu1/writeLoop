package com.writeloop.service;

import com.writeloop.util.ClientPlatform;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.FeedbackCoachMoveDto;
import com.writeloop.dto.FeedbackFinishRequestDto;
import com.writeloop.dto.FeedbackRequestDto;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.FeedbackSuggestedPhraseDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptTaskMetaDto;
import com.writeloop.exception.ApiException;
import com.writeloop.exception.GuestLimitExceededException;
import com.writeloop.persistence.AnswerAttemptEntity;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionEntity;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.FeedbackDiagnosisExecutionStatus;
import com.writeloop.persistence.FeedbackDiagnosisLogEntity;
import com.writeloop.persistence.FeedbackDiagnosisLogRepository;
import com.writeloop.persistence.SessionStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FeedbackServiceTest {

    @Mock
    private PromptService promptService;

    @Mock
    private LlmFeedbackClient llmFeedbackClient;

    @Mock
    private AnswerSessionRepository answerSessionRepository;

    @Mock
    private AnswerAttemptRepository answerAttemptRepository;

    @Mock
    private FeedbackDiagnosisLogRepository diagnosisLogRepository;

    @Mock
    private FeedbackDiagnosisLogRecorder diagnosisLogRecorder;

    private FeedbackService service;
    private RecordingTransactionManager transactionManager;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        transactionManager = new RecordingTransactionManager();
        service = new FeedbackService(
                promptService,
                llmFeedbackClient,
                answerSessionRepository,
                answerAttemptRepository,
                objectMapper,
                new TransactionTemplate(transactionManager)
        );
        ReflectionTestUtils.setField(service, "feedbackDiagnosisLogRepository", diagnosisLogRepository);
        ReflectionTestUtils.setField(service, "feedbackDiagnosisLogRecorder", diagnosisLogRecorder);

        lenient().when(answerSessionRepository.findForUpdate(anyString()))
                .thenAnswer(call -> answerSessionRepository.findById(call.getArgument(0)));
        lenient().when(answerAttemptRepository.countBySessionId(anyString())).thenReturn(0);
        lenient().when(answerAttemptRepository.findBySessionIdAndAttemptNo(anyString(), anyInt()))
                .thenReturn(Optional.empty());
        lenient().when(answerAttemptRepository.findBySessionIdOrderByAttemptNoAsc(anyString()))
                .thenReturn(List.of());
        lenient().when(answerAttemptRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(answerSessionRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(diagnosisLogRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(promptService.findHintsByPromptId(anyString())).thenReturn(List.of());
        lenient().when(llmFeedbackClient.clearInternalMetadata(any()))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    private static final String GUEST = "guest-1234567890abcdef12";

    @Test
    void requiresGuestIdentityBeforeSessionLookupOrReview() {
        for (String missing : new String[]{null, "  "}) {
            assertThatThrownBy(() -> service.review(
                    new FeedbackRequestDto("prompt", "I walk.", null, "INITIAL", missing), null))
                    .isInstanceOfSatisfying(ApiException.class, this::assertMissingGuest);
            assertThatThrownBy(() -> service.finish("session", new FeedbackFinishRequestDto(missing), null))
                    .isInstanceOfSatisfying(ApiException.class, this::assertMissingGuest);
        }
        verifyNoInteractions(promptService, answerSessionRepository, llmFeedbackClient);
    }

    private void assertMissingGuest(ApiException exception) {
        assertThat(exception.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(exception.getCode()).isEqualTo("GUEST_ID_REQUIRED");
        assertThat(exception.getMessage()).isEqualTo("체험 식별 정보가 필요해요.");
    }

    @Test
    void guestIdentityFitsSessionColumnWithoutTruncation() {
        String max = "guest-" + "a".repeat(58);
        assertThat(GuestIdentitySupport.normalizeGuestId("  " + max.toUpperCase() + " ")).isEqualTo(max);
        assertThatThrownBy(() -> GuestIdentitySupport.normalizeGuestId(max + "b"))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(ex.getCode()).isEqualTo("INVALID_GUEST_ID");
                });
    }

    @Test
    void ownerlessSessionCannotBeReadOrClaimed() {
        var orphan = new AnswerSessionEntity("orphan", prompt().id(), null, null, SessionStatus.COMPLETED);
        when(answerSessionRepository.findById(orphan.getId())).thenReturn(Optional.of(orphan));
        for (Long user : new Long[]{null, 7L}) {
            assertThatThrownBy(() -> service.finish(orphan.getId(), new FeedbackFinishRequestDto(GUEST), user))
                    .isInstanceOfSatisfying(ApiException.class, ex -> {
                        assertThat(ex.getStatus()).isEqualTo(HttpStatus.FORBIDDEN);
                        assertThat(ex.getCode()).isEqualTo("SESSION_OWNERSHIP_MISMATCH");
                    });
        }
        assertThat(orphan.getUserId()).isNull();
    }

    @Test
    void guestMaySubmitExactlyTwoAttemptsInOneSession() {
        var prompt = prompt();
        var result = feedback(prompt, false);
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(llmFeedbackClient.review(any(), anyString(), anyList(), anyInt(), any(), isNull())).thenReturn(result);
        when(llmFeedbackClient.isAuthoritativeFeedback(result)).thenReturn(true);
        when(llmFeedbackClient.takeLastAnalysisSnapshot()).thenReturn(snapshot(false));
        var initial = new FeedbackRequestDto(prompt.id(), "I walk.", null, "INITIAL", GUEST);
        var first = service.review(initial, null, ClientPlatform.IOS_APP);
        var saved = ArgumentCaptor.forClass(AnswerSessionEntity.class);
        verify(answerSessionRepository, org.mockito.Mockito.atLeastOnce()).save(saved.capture());
        assertThat(saved.getValue().getClientPlatform()).isEqualTo("IOS_APP");
        assertThat(first.attemptNo()).isOne();
        when(answerSessionRepository.countByGuestId(GUEST)).thenReturn(1L);
        assertThatThrownBy(() -> service.review(initial, null)).isInstanceOf(GuestLimitExceededException.class);
        var session = saved.getValue();
        when(answerSessionRepository.findById(first.sessionId())).thenReturn(Optional.of(session));
        when(answerAttemptRepository.countBySessionId(first.sessionId())).thenReturn(1);
        var rewrite = new FeedbackRequestDto(prompt.id(), "I take a walk.", first.sessionId(), "REWRITE", GUEST);
        assertThat(service.review(rewrite, null, ClientPlatform.WEB_MOBILE).attemptNo()).isEqualTo(2);
        assertThat(session.getClientPlatform()).isEqualTo("IOS_APP");
        when(answerAttemptRepository.countBySessionId(first.sessionId())).thenReturn(2);
        assertThatThrownBy(() -> service.review(rewrite, null)).isInstanceOf(GuestLimitExceededException.class);
    }

    @Test
    void reservesGuestWhileFirstSubmissionIsInFlight() throws Exception {
        var prompt = prompt();
        var result = feedback(prompt, false);
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(llmFeedbackClient.isAuthoritativeFeedback(result)).thenReturn(true);
        when(llmFeedbackClient.takeLastAnalysisSnapshot()).thenReturn(snapshot(false));
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        when(llmFeedbackClient.review(any(), anyString(), anyList(), anyInt(), isNull(), isNull()))
                .thenAnswer(call -> {
                    if (started.getCount() > 0) {
                        started.countDown();
                        release.await(5, TimeUnit.SECONDS);
                    }
                    return result;
                });
        try (var executor = Executors.newSingleThreadExecutor()) {
            var first = executor.submit(() -> service.review(
                    new FeedbackRequestDto(prompt.id(), "I walk.", null, "INITIAL", GUEST, "first"), null));
            try {
                assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
                assertThatThrownBy(() -> service.review(new FeedbackRequestDto(prompt.id(), "I run.",
                        null, "INITIAL", " " + GUEST.toUpperCase(), "other"), null))
                        .isInstanceOf(GuestLimitExceededException.class);
            } finally {
                release.countDown();
            }
            assertThat(first.get(5, TimeUnit.SECONDS).attemptNo()).isOne();
            verify(answerAttemptRepository).save(any(AnswerAttemptEntity.class));
        }
    }

    @Test
    void rejectsOverlongAnswerBeforeCallingLlm() {
        PromptDto prompt = prompt();
        when(promptService.findById(prompt.id())).thenReturn(prompt);

        assertThatThrownBy(() -> service.review(
                new FeedbackRequestDto(prompt.id(), "a".repeat(4_001), null, null, null),
                7L
        )).isInstanceOfSatisfying(ApiException.class,
                exception -> assertThat(exception.getCode()).isEqualTo("ANSWER_TOO_LONG"));

        verifyNoInteractions(llmFeedbackClient);
    }

    @Test
    void rejectsRequestWhenConfiguredProviderIsUnavailable() {
        PromptDto prompt = prompt();
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(false);

        assertThatThrownBy(() -> service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", null, null, null),
                7L
        )).isInstanceOfSatisfying(ApiException.class,
                exception -> assertThat(exception.getCode()).isEqualTo("FEEDBACK_GENERATION_UNAVAILABLE"));

        verifyNoInteractions(answerAttemptRepository);
    }

    @Test
    void storesCanonicalDiagnosisAndPersistsNoFeedbackScore() throws Exception {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-1");
        FeedbackResponseDto internal = feedback(prompt, false);
        FeedbackAnalysisSnapshot snapshot = snapshot(false);
        stubSuccessfulReview(prompt, session, internal, snapshot);

        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", session.getId(), "INITIAL", null),
                7L
        );

        ArgumentCaptor<AnswerAttemptEntity> attemptCaptor = ArgumentCaptor.forClass(AnswerAttemptEntity.class);
        verify(answerAttemptRepository).save(attemptCaptor.capture());
        AnswerAttemptEntity savedAttempt = attemptCaptor.getValue();
        assertThat(objectMapper.readTree(savedAttempt.getFeedbackPayloadJson()).has("score")).isFalse();

        ArgumentCaptor<FeedbackDiagnosisLogEntity> logCaptor = ArgumentCaptor.forClass(FeedbackDiagnosisLogEntity.class);
        verify(diagnosisLogRepository).save(logCaptor.capture());
        assertThat(logCaptor.getValue().getExecutionStatus())
                .isEqualTo(FeedbackDiagnosisExecutionStatus.SUCCESS);
        assertThat(logCaptor.getValue().getInputFingerprint()).hasSize(64);
        assertThat(logCaptor.getValue().getDiagnosisTopicRelevance()).isEqualTo("ON_TOPIC");
        assertThat(logCaptor.getValue().getDiagnosisUtteranceForm()).isEqualTo("COMPLETE");
        assertThat(logCaptor.getValue().isRetryAttempted()).isFalse();
        assertThat(logCaptor.getValue().getContractRetrySucceeded()).isNull();
        assertThat(logCaptor.getValue().getContractFinalErrorReason()).isNull();
        assertThat(logCaptor.getValue().getLlmInputTokens()).isEqualTo(100L);
        assertThat(logCaptor.getValue().getLlmCachedInputTokens()).isEqualTo(20L);
        assertThat(logCaptor.getValue().getLlmOutputTokens()).isEqualTo(30L);
        assertThat(logCaptor.getValue().getLlmReasoningTokens()).isEqualTo(10L);
        assertThat(logCaptor.getValue().getLlmTotalTokens()).isEqualTo(130L);
        JsonNode diagnosisPayload = objectMapper.readTree(logCaptor.getValue().getDiagnosisPayloadJson());
        assertThat(diagnosisPayload.has("grammarImpact")).isFalse();
        assertThat(diagnosisPayload.has("utteranceForm")).isFalse();
        assertThat(diagnosisPayload.has("correctedAnswer")).isFalse();
        assertThat(diagnosisPayload.has("structureIssues")).isFalse();
        assertThat(diagnosisPayload.path("structureAssessment").path("status").asText())
                .isEqualTo("COMPLETE");
        assertThat(diagnosisPayload.path("structureAssessment").has("repair")).isFalse();
        assertThat(diagnosisPayload.has("grammarIssues")).isFalse();
        assertThat(diagnosisPayload.path("languageAssessment").path("revisionSteps")).isEmpty();
        assertThat(diagnosisPayload.path("languageAssessment").has("revisedAnswer")).isFalse();
        assertThat(diagnosisPayload.path("languageAssessment").has("issues")).isFalse();

        assertThat(response.sessionId()).isEqualTo(session.getId());
        assertThat(response.attemptNo()).isEqualTo(1);
        assertThat(response.loop()).isNotNull();
        assertThat(response.loopComplete()).isFalse();
    }

    @Test
    void storesOnlyUserVisibleCoachFieldsInTheVisibleSnapshot() throws Exception {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-visible-snapshot");
        FeedbackCoachMoveDto coachMove = new FeedbackCoachMoveDto(
                "Add a concrete method.",
                "SLOT",
                "The current answer does not explain how.",
                null,
                null,
                "Name one method you actually use.",
                "I use [a study method] to remember words.",
                "나는 단어를 기억하기 위해 [학습 방법]을 사용해요.",
                List.of(new FeedbackSuggestedPhraseDto("use flashcards", "플래시카드를 사용하다")),
                "The answer includes one concrete study method.",
                "DETAIL",
                List.of(), null, 2
        );
        FeedbackResponseDto internal = feedback(prompt, false)
                .withLoopExperience(null, coachMove, null, null, null);
        stubSuccessfulReview(prompt, session, internal, snapshot(false));

        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(prompt.id(), "I study English.", session.getId(), "INITIAL", null),
                7L
        );

        FeedbackCoachMoveDto visibleCoachMove = response.visibleFeedback().coachMove();
        assertThat(visibleCoachMove.skeletonEn()).isEqualTo(
                "I use [a study method] to remember words."
        );
        assertThat(visibleCoachMove.suggestedPhrases()).hasSize(1);
        assertThat(visibleCoachMove.successCheck()).isNull();

        ArgumentCaptor<AnswerAttemptEntity> attemptCaptor = ArgumentCaptor.forClass(AnswerAttemptEntity.class);
        verify(answerAttemptRepository).save(attemptCaptor.capture());
        JsonNode visibleSnapshot = objectMapper.readTree(
                attemptCaptor.getValue().getVisibleFeedbackSnapshotJson()
        );
        assertThat(visibleSnapshot.path("coachMove").has("successCheck")).isFalse();
        assertThat(visibleSnapshot.path("coachMove").path("deferredGrammarCount").asInt()).isEqualTo(2);
        assertThat(visibleSnapshot.path("coachMove").has("languageCorrections")).isFalse();

        JsonNode internalPayload = objectMapper.readTree(
                attemptCaptor.getValue().getFeedbackPayloadJson()
        );
        assertThat(internalPayload.path("coachMove").has("exampleEn")).isFalse();
        assertThat(internalPayload.path("coachMove").path("successCheck").asText())
                .isEqualTo("The answer includes one concrete study method.");
    }

    @Test
    void preservesMinorTipsInCompletionAndVisibleFeedbackSnapshotAndOmitsWhenRegularComplete() throws Exception {
        PromptDto prompt = prompt();
        AnswerSessionEntity softSession = session(prompt, "session-minor-tips");
        var tip = new com.writeloop.dto.FeedbackLanguageCorrectionDto(
                "GRAMMAR_LOCAL", "세부 교정", "buy apple", "buy an apple", "하나를 뜻하는 짧은 말이 필요해요."
        );
        var softInternal = feedback(prompt, true).withLoopExperience(
                null,
                null,
                null,
                new com.writeloop.dto.FeedbackCompletionDto(null, null, null, null, null, List.of(tip)),
                null
        );
        stubSuccessfulReview(prompt, softSession, softInternal, snapshot(true));

        FeedbackResponseDto softResponse = service.review(
                new FeedbackRequestDto(prompt.id(), "I buy apple because it is fresh.", softSession.getId(), "REWRITE", null),
                7L
        );

        assertThat(softResponse.loopComplete()).isTrue();
        assertThat(softResponse.completion().minorTips()).containsExactly(tip);
        assertThat(softResponse.visibleFeedback().completion().minorTips()).containsExactly(tip);

        ArgumentCaptor<AnswerAttemptEntity> attemptCaptor = ArgumentCaptor.forClass(AnswerAttemptEntity.class);
        verify(answerAttemptRepository).save(attemptCaptor.capture());
        JsonNode visibleSnapshot = objectMapper.readTree(attemptCaptor.getValue().getVisibleFeedbackSnapshotJson());
        assertThat(visibleSnapshot.at("/completion/minorTips")).hasSize(1);
        assertThat(visibleSnapshot.at("/completion/minorTips/0/before").asText()).isEqualTo("buy apple");
        assertThat(visibleSnapshot.at("/completion/minorTips/0/after").asText()).isEqualTo("buy an apple");

        AnswerSessionEntity regularSession = session(prompt, "session-regular-complete");
        stubSuccessfulReview(prompt, regularSession, feedback(prompt, true), snapshot(true));

        FeedbackResponseDto regularResponse = service.review(
                new FeedbackRequestDto(prompt.id(), "I buy an apple because it is fresh.", regularSession.getId(), "INITIAL", null),
                7L
        );

        assertThat(regularResponse.completion().minorTips()).isEmpty();
        assertThat(objectMapper.readTree(objectMapper.writeValueAsString(regularResponse))
                .path("completion").has("minorTips")).isFalse();
    }

    @Test
    void keepsTheLearnerAnswerTranslationInTheResponseAndBothStoredSnapshots() throws Exception {
        for (boolean complete : List.of(false, true)) {
            PromptDto prompt = prompt();
            AnswerSessionEntity session = session(prompt, "session-answer-ko-" + complete);
            FeedbackResponseDto internal = feedback(prompt, complete).withAnswerKo("저는 산책해요.");
            stubSuccessfulReview(prompt, session, internal, snapshot(complete));

            FeedbackResponseDto response = service.review(
                    new FeedbackRequestDto(prompt.id(), "I take walk.", session.getId(), "INITIAL", null),
                    7L
            );

            assertThat(response.answerKo()).isEqualTo("저는 산책해요.");
            assertThat(response.visibleFeedback().answerKo()).isEqualTo("저는 산책해요.");
            assertThat(objectMapper.readTree(objectMapper.writeValueAsString(response)).path("answerKo").asText())
                    .isEqualTo("저는 산책해요.");
        }

        ArgumentCaptor<AnswerAttemptEntity> attemptCaptor = ArgumentCaptor.forClass(AnswerAttemptEntity.class);
        verify(answerAttemptRepository, org.mockito.Mockito.times(2)).save(attemptCaptor.capture());
        for (AnswerAttemptEntity saved : attemptCaptor.getAllValues()) {
            assertThat(objectMapper.readTree(saved.getVisibleFeedbackSnapshotJson()).path("answerKo").asText())
                    .isEqualTo("저는 산책해요.");
            assertThat(objectMapper.readTree(saved.getFeedbackPayloadJson()).path("answerKo").asText())
                    .isEqualTo("저는 산책해요.");
        }
    }

    @Test
    void storesTheRejectedResponseAndRecoveredContractRetrySeparately() {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-contract-retry");
        FeedbackResponseDto internal = feedback(prompt, false);
        FeedbackAnalysisSnapshot baseSnapshot = snapshot(false);
        FeedbackAnalysisSnapshot retriedSnapshot = new FeedbackAnalysisSnapshot(
                baseSnapshot.provider(),
                baseSnapshot.model(),
                200,
                "{\"result\":\"accepted\"}",
                baseSnapshot.diagnosis(),
                baseSnapshot.finalSections(),
                FeedbackContractRetryTrace.recovered(
                        "Every grammar issue must quote an exact learner-answer span",
                        200,
                        "{\"result\":\"rejected\"}",
                        200,
                        "{\"result\":\"accepted\"}"
                )
        );
        stubSuccessfulReview(prompt, session, internal, retriedSnapshot);

        service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", session.getId(), "INITIAL", null),
                7L
        );

        ArgumentCaptor<FeedbackDiagnosisLogEntity> logCaptor =
                ArgumentCaptor.forClass(FeedbackDiagnosisLogEntity.class);
        verify(diagnosisLogRepository).save(logCaptor.capture());
        FeedbackDiagnosisLogEntity saved = logCaptor.getValue();
        assertThat(saved.isRetryAttempted()).isTrue();
        assertThat(saved.getContractRetrySucceeded()).isTrue();
        assertThat(saved.getContractOriginalErrorReason())
                .isEqualTo("Every grammar issue must quote an exact learner-answer span");
        assertThat(saved.getDiagnosisResponseBodyJson()).isEqualTo("{\"result\":\"rejected\"}");
        assertThat(saved.getRegenerationResponseBodyJson()).isEqualTo("{\"result\":\"accepted\"}");
        assertThat(saved.getDiagnosisResponseStatusCode()).isEqualTo(200);
        assertThat(saved.getRegenerationResponseStatusCode()).isEqualTo(200);
    }

    @Test
    void callsLlmOutsideOfDatabaseTransaction() {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-outside-transaction");
        FeedbackResponseDto internal = feedback(prompt, false);
        List<Boolean> transactionActiveDuringLlm = new java.util.ArrayList<>();
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(llmFeedbackClient.review(any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any()))
                .thenAnswer(invocation -> {
                    transactionActiveDuringLlm.add(transactionManager.inTransaction());
                    return internal;
                });
        when(llmFeedbackClient.isAuthoritativeFeedback(internal)).thenReturn(true);
        when(llmFeedbackClient.takeLastAnalysisSnapshot()).thenReturn(snapshot(false));

        service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", session.getId(), "INITIAL", null),
                7L
        );

        assertThat(transactionActiveDuringLlm).containsExactly(false);
        // 준비와 저장, 두 번의 짧은 트랜잭션
        assertThat(transactionManager.committedTransactions()).isEqualTo(2);
        verify(answerAttemptRepository).save(any());
    }

    @Test
    void doesNotCreateNewSessionWhenLlmFails() {
        PromptDto prompt = prompt();
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(llmFeedbackClient.review(any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any()))
                .thenThrow(new IllegalStateException("feedback failed"));

        var request = new FeedbackRequestDto(prompt.id(), "I take a walk.", null, "INITIAL", GUEST);
        assertThatThrownBy(() -> service.review(request, null)).isInstanceOf(IllegalStateException.class);
        // 첫 실패 후 예약이 풀려 다음 요청도 LLM까지 도달한다.
        assertThatThrownBy(() -> service.review(request, null))
                .isInstanceOf(IllegalStateException.class).hasMessage("feedback failed");

        // 빈 세션이 남으면 게스트가 다시 시도할 때 질문 수 제한에 걸린다.
        verify(answerSessionRepository, never()).save(any());
        verify(answerAttemptRepository, never()).save(any());
    }

    @Test
    void savesNewSessionBeforeItsFirstAttempt() {
        PromptDto prompt = prompt();
        FeedbackResponseDto internal = feedback(prompt, false);
        FeedbackAnalysisSnapshot snapshot = snapshot(false);
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(llmFeedbackClient.review(any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any())).thenReturn(internal);
        when(llmFeedbackClient.isAuthoritativeFeedback(internal)).thenReturn(true);
        when(llmFeedbackClient.takeLastAnalysisSnapshot()).thenReturn(snapshot);

        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", null, "INITIAL", null),
                7L
        );

        InOrder saveOrder = inOrder(answerSessionRepository, answerAttemptRepository);
        saveOrder.verify(answerSessionRepository).save(any(AnswerSessionEntity.class));
        saveOrder.verify(answerAttemptRepository).save(any(AnswerAttemptEntity.class));
        assertThat(response.sessionId()).isNotBlank();
        assertThat(response.attemptNo()).isEqualTo(1);
    }

    @Test
    void returnsAttemptSavedByConcurrentSameSubmissionWhileWaitingForLlm() throws Exception {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-concurrent-submission");
        FeedbackResponseDto internal = feedback(prompt, false);
        stubSuccessfulReview(prompt, session, internal, snapshot(false));
        FeedbackResponseDto storedFeedback = feedback(prompt, false);
        AnswerAttemptEntity storedAttempt = new AnswerAttemptEntity(
                session.getId(),
                1,
                com.writeloop.persistence.AttemptType.INITIAL,
                "I take a walk.",
                "Add one relevant detail.",
                objectMapper.writeValueAsString(storedFeedback),
                "submission-concurrent",
                null
        );
        // 준비 단계에서는 아직 없고, LLM을 기다리는 동안 같은 제출이 먼저 저장됐다.
        when(answerAttemptRepository.findBySessionIdAndSubmissionId(session.getId(), "submission-concurrent"))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(storedAttempt));

        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(
                        prompt.id(),
                        "I take a walk.",
                        session.getId(),
                        "INITIAL",
                        null,
                        "submission-concurrent"
                ),
                7L
        );

        assertThat(response.summary()).isEqualTo(storedFeedback.summary());
        verify(answerAttemptRepository, never()).save(any());
        verify(diagnosisLogRepository, never()).save(any());
    }

    @Test
    void rejectsResponseWithoutCanonicalSnapshot() {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-2");
        FeedbackResponseDto internal = feedback(prompt, false);
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(llmFeedbackClient.review(
                any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any()
        )).thenReturn(internal);
        when(llmFeedbackClient.isAuthoritativeFeedback(internal)).thenReturn(true);
        when(llmFeedbackClient.takeLastAnalysisSnapshot()).thenReturn(null);

        assertThatThrownBy(() -> service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", session.getId(), null, null),
                7L
        )).isInstanceOfSatisfying(ApiException.class,
                exception -> assertThat(exception.getCode()).isEqualTo("FEEDBACK_GENERATION_UNAVAILABLE"));

        verify(answerAttemptRepository, never()).save(any());
    }

    @Test
    void storesFailedLlmExecutionIndependentlyWithoutSavingAnAnswerAttempt() {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-failed-diagnosis");
        AnswerAttemptEntity previousAttempt = new AnswerAttemptEntity(
                session.getId(),
                1,
                com.writeloop.persistence.AttemptType.INITIAL,
                "I went home.",
                "Previous feedback",
                null
        );
        FeedbackExecutionTrace trace = new FeedbackExecutionTrace(
                "openai",
                "test-model",
                "medium",
                200,
                "{\"result\":\"rejected\"}",
                200,
                "{\"result\":\"still-rejected\"}",
                true,
                true,
                false,
                false,
                "Initial contract failure",
                "Final contract failure",
                321L
        );
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(answerAttemptRepository.countBySessionId(session.getId())).thenReturn(1);
        when(answerAttemptRepository.findBySessionIdAndAttemptNo(session.getId(), 1))
                .thenReturn(Optional.of(previousAttempt));
        when(llmFeedbackClient.review(
                any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any()
        )).thenThrow(new IllegalStateException("feedback failed"));
        when(llmFeedbackClient.takeLastExecutionTrace()).thenReturn(trace);

        assertThatThrownBy(() -> service.review(
                new FeedbackRequestDto(prompt.id(), "I goes home.", session.getId(), "INITIAL", null),
                7L
        )).isInstanceOf(IllegalStateException.class);

        ArgumentCaptor<FeedbackDiagnosisFailureEvent> eventCaptor =
                ArgumentCaptor.forClass(FeedbackDiagnosisFailureEvent.class);
        verify(diagnosisLogRecorder).recordFailure(eventCaptor.capture());
        assertThat(eventCaptor.getValue().executionTrace()).isEqualTo(trace);
        assertThat(eventCaptor.getValue().learnerAnswer()).isEqualTo("I goes home.");
        assertThat(eventCaptor.getValue().previousAnswer()).isEqualTo("I went home.");
        verify(answerAttemptRepository, never()).save(any());
        verify(diagnosisLogRepository, never()).save(any());
    }

    @Test
    void returnsStoredResponseForRepeatedSubmissionWithoutCallingLlm() throws Exception {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-idempotent");
        FeedbackResponseDto storedFeedback = feedback(prompt, false)
                .withVisibleFeedback(new com.writeloop.dto.VisibleFeedbackSnapshotDto(
                        1,
                        com.writeloop.dto.VisibleFeedbackState.NEEDS_REWRITE,
                        "The main action is clear.",
                        null,
                        null,
                        List.of(),
                        null,
                        null,
                        false
                ));
        AnswerAttemptEntity storedAttempt = new AnswerAttemptEntity(
                session.getId(),
                1,
                com.writeloop.persistence.AttemptType.INITIAL,
                "I take a walk.",
                "Add one relevant detail.",
                objectMapper.writeValueAsString(storedFeedback),
                "submission-idempotent",
                objectMapper.writeValueAsString(storedFeedback.visibleFeedback())
        );
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(answerAttemptRepository.findBySessionIdAndSubmissionId(
                session.getId(),
                "submission-idempotent"
        )).thenReturn(Optional.of(storedAttempt));

        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(
                        prompt.id(),
                        "I take a walk.",
                        session.getId(),
                        "INITIAL",
                        null,
                        "submission-idempotent"
                ),
                7L
        );

        assertThat(response.visibleFeedback().state())
                .isEqualTo(com.writeloop.dto.VisibleFeedbackState.NEEDS_REWRITE);
        verifyNoInteractions(llmFeedbackClient);
        verify(answerAttemptRepository, never()).save(any());
    }

    @Test
    void returnsStoredFirstAnswerForRepeatedFirstSubmissionWithoutCallingLlm() throws Exception {
        PromptDto prompt = prompt();
        FeedbackResponseDto storedFeedback = feedback(prompt, false);
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(answerAttemptRepository.findUserSubmissions(7L, prompt.id(), "submission-first"))
                .thenReturn(List.of(storedAttempt("session-first", storedFeedback, "submission-first")));

        // 첫 답변은 세션 id 없이 다시 온다(응답을 받지 못한 앱이 같은 제출 id로 다시 보냄).
        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", null, "INITIAL", null, "submission-first"),
                7L
        );

        assertThat(response.summary()).isEqualTo(storedFeedback.summary());
        verifyNoInteractions(llmFeedbackClient);
        verify(answerSessionRepository, never()).save(any());
        verify(answerAttemptRepository, never()).save(any());
    }

    @Test
    void returnsStoredFirstAnswerToAGuestBeforeTheGuestLimit() throws Exception {
        PromptDto prompt = prompt();
        String guestId = "guest-0123456789abcdefghij";
        FeedbackResponseDto storedFeedback = feedback(prompt, false);
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        lenient().when(answerSessionRepository.countByGuestId(guestId)).thenReturn(1L);
        when(answerAttemptRepository.findGuestSubmissions(guestId, prompt.id(), "submission-guest"))
                .thenReturn(List.of(storedAttempt("session-guest", storedFeedback, "submission-guest")));

        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", null, "INITIAL", guestId, "submission-guest"),
                null
        );

        // 이미 질문 하나를 쓴 게스트라도, 같은 첫 제출이면 한도 안내 대신 저장된 결과를 받는다.
        assertThat(response.summary()).isEqualTo(storedFeedback.summary());
        verifyNoInteractions(llmFeedbackClient);
    }

    @Test
    void doesNotCreateASecondSessionWhenTheSameFirstSubmissionWasSavedWhileWaiting() throws Exception {
        PromptDto prompt = prompt();
        FeedbackResponseDto internal = feedback(prompt, false);
        FeedbackResponseDto storedFeedback = feedback(prompt, false);
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(llmFeedbackClient.review(any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any())).thenReturn(internal);
        when(llmFeedbackClient.isAuthoritativeFeedback(internal)).thenReturn(true);
        when(llmFeedbackClient.takeLastAnalysisSnapshot()).thenReturn(snapshot(false));
        when(answerAttemptRepository.findUserSubmissions(7L, prompt.id(), "submission-race"))
                .thenReturn(List.of())
                .thenReturn(List.of(storedAttempt("session-race", storedFeedback, "submission-race")));

        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk.", null, "INITIAL", null, "submission-race"),
                7L
        );

        assertThat(response.sessionId()).isEqualTo(storedFeedback.sessionId());
        verify(answerSessionRepository, never()).save(any());
        verify(answerAttemptRepository, never()).save(any());
    }

    @Test
    void waitsForTheSameSubmissionInProgressInsteadOfCallingLlmAgain() throws Exception {
        PromptDto prompt = prompt();
        FeedbackResponseDto internal = feedback(prompt, false);
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(llmFeedbackClient.isAuthoritativeFeedback(internal)).thenReturn(true);
        when(llmFeedbackClient.takeLastAnalysisSnapshot()).thenReturn(snapshot(false));
        java.util.concurrent.CountDownLatch llmStarted = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch releaseLlm = new java.util.concurrent.CountDownLatch(1);
        when(llmFeedbackClient.review(any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any())).thenAnswer(invocation -> {
            llmStarted.countDown();
            releaseLlm.await(5, java.util.concurrent.TimeUnit.SECONDS);
            return internal;
        });
        FeedbackRequestDto request =
                new FeedbackRequestDto(prompt.id(), "I take a walk.", null, "INITIAL", null, "submission-inflight");

        java.util.concurrent.ExecutorService executor = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            java.util.concurrent.Future<FeedbackResponseDto> first = executor.submit(() -> service.review(request, 7L));
            assertThat(llmStarted.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            java.util.concurrent.Future<FeedbackResponseDto> retry = executor.submit(() -> service.review(request, 7L));
            Thread.sleep(200);
            releaseLlm.countDown();

            FeedbackResponseDto firstResponse = first.get(5, java.util.concurrent.TimeUnit.SECONDS);
            FeedbackResponseDto retryResponse = retry.get(5, java.util.concurrent.TimeUnit.SECONDS);

            assertThat(retryResponse.sessionId()).isEqualTo(firstResponse.sessionId());
            verify(llmFeedbackClient, org.mockito.Mockito.times(1))
                    .review(any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any());
            // 첫 요청만 답변을 저장한다. 기다린 요청은 저장하지 않는다.
            verify(answerAttemptRepository, org.mockito.Mockito.times(1)).save(any(AnswerAttemptEntity.class));
        } finally {
            executor.shutdownNow();
        }
    }

    private AnswerAttemptEntity storedAttempt(String sessionId, FeedbackResponseDto feedback, String submissionId)
            throws Exception {
        return new AnswerAttemptEntity(
                sessionId,
                1,
                com.writeloop.persistence.AttemptType.INITIAL,
                "I take a walk.",
                "Add one relevant detail.",
                objectMapper.writeValueAsString(feedback),
                submissionId,
                null
        );
    }

    @Test
    void keepsBackendDerivedCompletionReadyUntilUserFinishes() {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = session(prompt, "session-3");
        FeedbackResponseDto internal = feedback(prompt, true);
        stubSuccessfulReview(prompt, session, internal, snapshot(true));

        FeedbackResponseDto response = service.review(
                new FeedbackRequestDto(prompt.id(), "I take a walk after dinner.", session.getId(), null, null),
                7L
        );

        assertThat(response.loopComplete()).isTrue();
        assertThat(response.completion()).isNotNull();
        assertThat(response.visibleFeedback().state().name()).isEqualTo("READY_TO_FINISH");
        assertThat(session.getStatus()).isEqualTo(SessionStatus.READY_TO_FINISH);
        verify(promptService, never()).recordDailyPromptComplete(anyString(), any(), any(), anyString());
    }

    @Test
    void completesReadySessionOnlyAfterExplicitFinish() throws Exception {
        PromptDto prompt = prompt();
        AnswerSessionEntity session = new AnswerSessionEntity(
                "session-ready",
                prompt.id(),
                null,
                7L,
                SessionStatus.READY_TO_FINISH
        );
        FeedbackResponseDto readyFeedback = feedback(prompt, true)
                .withVisibleFeedback(new com.writeloop.dto.VisibleFeedbackSnapshotDto(
                        1,
                        com.writeloop.dto.VisibleFeedbackState.READY_TO_FINISH,
                        "The main action is clear.",
                        null,
                        null,
                        List.of(),
                        "I usually take a walk after work.",
                        "퇴근 후에는 보통 산책해요.",
                        false
                ));
        AnswerAttemptEntity latestAttempt = new AnswerAttemptEntity(
                session.getId(),
                1,
                com.writeloop.persistence.AttemptType.INITIAL,
                "I usually take a walk after work.",
                "Ready",
                objectMapper.writeValueAsString(readyFeedback),
                "submission-ready",
                objectMapper.writeValueAsString(readyFeedback.visibleFeedback())
        );
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(answerAttemptRepository.findFirstBySessionIdOrderByAttemptNoDesc(session.getId()))
                .thenReturn(Optional.of(latestAttempt));

        var result = service.finish(session.getId(), new FeedbackFinishRequestDto(null), 7L);

        assertThat(result.status()).isEqualTo("COMPLETED");
        assertThat(session.getStatus()).isEqualTo(SessionStatus.COMPLETED);
        verify(promptService).recordDailyPromptComplete(prompt.id(), 7L, null, session.getId());
    }

    @Test
    void finishingAGuestSessionAfterLoginRecordsCompletionForTheUser() throws Exception {
        PromptDto prompt = prompt();
        String guestId = "guest-1234567890abcdef12";
        AnswerSessionEntity guestSession = new AnswerSessionEntity(
                "session-guest-ready",
                prompt.id(),
                guestId,
                null,
                SessionStatus.READY_TO_FINISH
        );
        FeedbackResponseDto readyFeedback = feedback(prompt, true)
                .withVisibleFeedback(new com.writeloop.dto.VisibleFeedbackSnapshotDto(
                        1,
                        com.writeloop.dto.VisibleFeedbackState.READY_TO_FINISH,
                        "The main action is clear.",
                        null,
                        null,
                        List.of(),
                        "I usually take a walk after work.",
                        "퇴근 후에는 보통 산책해요.",
                        false
                ));
        AnswerAttemptEntity latestAttempt = new AnswerAttemptEntity(
                guestSession.getId(),
                1,
                com.writeloop.persistence.AttemptType.INITIAL,
                "I usually take a walk after work.",
                "Ready",
                objectMapper.writeValueAsString(readyFeedback),
                "submission-guest-ready",
                objectMapper.writeValueAsString(readyFeedback.visibleFeedback())
        );
        when(answerSessionRepository.findById(guestSession.getId())).thenReturn(Optional.of(guestSession));
        when(answerAttemptRepository.findFirstBySessionIdOrderByAttemptNoDesc(guestSession.getId()))
                .thenReturn(Optional.of(latestAttempt));

        // 게스트로 시작한 루프를 로그인한 뒤 완료한다. 앱은 토큰과 함께 이 기기의 guestId를 보낸다.
        service.finish(guestSession.getId(), new FeedbackFinishRequestDto(guestId), 7L);

        assertThat(guestSession.getUserId()).isEqualTo(7L);
        assertThat(guestSession.getGuestId()).isNull();
        verify(promptService).recordDailyPromptComplete(prompt.id(), 7L, null, guestSession.getId());
    }

    @Test
    void changedSlotRejectsSoftCompletionEvenWithStoredTierThree() throws Exception {
        var session = session(prompt(), "changed-slot");
        var attempts = List.of(scaffoldAttempt(session, 1, "SLOT", "REASON"),
                scaffoldAttempt(session, 2, "SLOT", "REASON"), scaffoldAttempt(session, 3, "SLOT", "DETAIL"));
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(answerAttemptRepository.findBySessionIdOrderByAttemptNoAsc(session.getId())).thenReturn(attempts);
        assertThatThrownBy(() -> service.finish(session.getId(), new FeedbackFinishRequestDto(null, true), 7L))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getCode()).isEqualTo("ANSWER_SESSION_NOT_READY"));
        verifyNoInteractions(llmFeedbackClient);
    }

    @Test
    void softFinishTracesReferencesUnderLatestAttemptAndClearsTrace() throws Exception {
        var timing = mock(FeedbackTimingRecorder.class);
        ReflectionTestUtils.setField(service, "feedbackTimingRecorder", timing);
        var session = session(prompt(), "soft-completion");
        var attempts = List.of(scaffoldAttempt(session, 1, "SLOT", "REASON"),
                scaffoldAttempt(session, 2, "SLOT", "REASON"), scaffoldAttempt(session, 3, "SLOT", "REASON"));
        ReflectionTestUtils.setField(attempts.getLast(), "id", 123L);
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(answerAttemptRepository.findBySessionIdOrderByAttemptNoAsc(session.getId())).thenReturn(attempts);
        when(promptService.findById(session.getPromptId())).thenReturn(prompt());
        when(llmFeedbackClient.supplementReferences(any(), anyString(), any()))
                .thenReturn(new GeneratedContent(List.of(), List.of(), "I write.", "나는 써요."));

        var result = service.finish(session.getId(), new FeedbackFinishRequestDto(null, true), 7L);

        assertThat(result.modelAnswer()).isEqualTo("I write.");
        var order = inOrder(timing, llmFeedbackClient);
        order.verify(timing).beginAnswerTrace(7L, null, session.getPromptId(), session.getId(), 3);
        order.verify(timing).setAnswerAttemptId(123L);
        order.verify(llmFeedbackClient).supplementReferences(any(), anyString(), any());
        order.verify(timing).recordServicePhase(eq("total"), anyLong());
        order.verify(timing).clearTrace();
    }

    @Test
    void taskResetRepeatsRegardlessOfSlotAndConcurrentRewriteInvalidatesPreparedReferences() throws Exception {
        var session = session(prompt(), "concurrent-rewrite");
        var attempts = List.of(scaffoldAttempt(session, 1, "TASK_RESET", "REASON"),
                scaffoldAttempt(session, 2, "TASK_RESET", "DETAIL"), scaffoldAttempt(session, 3, "TASK_RESET", "PLACE"));
        var advanced = new java.util.ArrayList<>(attempts);
        advanced.add(scaffoldAttempt(session, 4, "TASK_RESET", "REASON"));
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(answerAttemptRepository.findBySessionIdOrderByAttemptNoAsc(session.getId())).thenReturn(attempts, advanced);
        when(promptService.findById(session.getPromptId())).thenReturn(prompt());
        when(llmFeedbackClient.supplementReferences(any(), anyString(), any())).thenAnswer(call -> {
            assertThat(transactionManager.inTransaction()).isFalse();
            return new GeneratedContent(List.of(), List.of(), "I write.", "나는 써요.");
        });
        assertThatThrownBy(() -> service.finish(session.getId(), new FeedbackFinishRequestDto(null, true), 7L))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getCode()).isEqualTo("ANSWER_SESSION_NOT_READY"));
        verify(llmFeedbackClient).supplementReferences(any(), anyString(), any());
        assertThat(session.getStatus()).isEqualTo(SessionStatus.IN_PROGRESS);
        verify(answerSessionRepository, never()).save(any());
    }

    private AnswerAttemptEntity scaffoldAttempt(AnswerSessionEntity session, int number, String kind, String slot) throws Exception {
        String payload = objectMapper.writeValueAsString(Map.of("loopComplete", false, "scaffoldTier", 3,
                "softCompletable", true, "coachMove", Map.of("focusType", kind, "targetSlot", slot)));
        return new AnswerAttemptEntity(session.getId(), number, com.writeloop.persistence.AttemptType.REWRITE,
                "I write.", "Try again.", payload);
    }

    private void stubSuccessfulReview(
            PromptDto prompt,
            AnswerSessionEntity session,
            FeedbackResponseDto feedback,
            FeedbackAnalysisSnapshot snapshot
    ) {
        when(promptService.findById(prompt.id())).thenReturn(prompt);
        when(llmFeedbackClient.isConfigured()).thenReturn(true);
        when(answerSessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        when(llmFeedbackClient.review(
                any(PromptDto.class), anyString(), anyList(), anyInt(), isNull(), any()
        )).thenReturn(feedback);
        when(llmFeedbackClient.isAuthoritativeFeedback(feedback)).thenReturn(true);
        when(llmFeedbackClient.takeLastAnalysisSnapshot()).thenReturn(snapshot);
        when(llmFeedbackClient.takeLastExecutionTrace())
                .thenReturn(FeedbackExecutionTrace.successful(
                        snapshot,
                        new FeedbackTokenUsage(100L, 20L, 30L, 10L, 130L)
                ));
    }

    private PromptDto prompt() {
        return new PromptDto(
                "prompt-1",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you usually do after work?",
                "What do you usually do after work?",
                "",
                null,
                new PromptTaskMetaDto(
                        "ROUTINE",
                        List.of("ACTION"),
                        List.of("REASON"),
                        "PRESENT_SIMPLE",
                        "FIRST_PERSON",
                        0
                )
        );
    }

    private AnswerSessionEntity session(PromptDto prompt, String id) {
        return new AnswerSessionEntity(id, prompt.id(), null, 7L, SessionStatus.IN_PROGRESS);
    }

    // 실제 DB 없이 트랜잭션 경계만 기록한다. LLM 호출이 트랜잭션 밖에서 일어나는지 확인할 때 쓴다.
    private static final class RecordingTransactionManager implements PlatformTransactionManager {
        private int activeTransactions;
        private int committedTransactions;

        @Override
        public TransactionStatus getTransaction(TransactionDefinition definition) {
            activeTransactions += 1;
            return new SimpleTransactionStatus();
        }

        @Override
        public void commit(TransactionStatus status) {
            activeTransactions -= 1;
            committedTransactions += 1;
        }

        @Override
        public void rollback(TransactionStatus status) {
            activeTransactions -= 1;
        }

        boolean inTransaction() {
            return activeTransactions > 0;
        }

        int committedTransactions() {
            return committedTransactions;
        }
    }

    private FeedbackResponseDto feedback(PromptDto prompt, boolean complete) {
        return new FeedbackResponseDto(
                prompt.id(),
                "__CANONICAL_INTERNAL__",
                1,
                complete,
                complete ? "Complete" : null,
                complete ? "The answer meets the contract." : "Add one relevant detail.",
                List.of("The main action is clear."),
                List.of(),
                List.of(),
                List.of(),
                "I take a walk.",
                List.of(),
                "I usually take a walk after work.",
                "I usually take a walk after work.",
                complete ? null : "Add one detail.",
                null,
                null,
                null,
                null,
                null,
                null
        );
    }

    private FeedbackAnalysisSnapshot snapshot(boolean complete) {
        FeedbackDiagnosisResult diagnosis = new FeedbackDiagnosisResult(
                new TopicAssessment(TopicRelevance.ON_TOPIC, "The answer addresses the question."),
                new StructureAssessment(StructureStatus.COMPLETE),
                new LanguageAssessment(List.of())
        );
        MissionDecision decision = new MissionDecision(
                complete ? MissionKind.COMPLETE : MissionKind.SLOT,
                List.of(),
                complete ? List.of() : List.of("REASON"),
                complete ? null : "REASON",
                Map.of(),
                null,
                null
        );
        GeneratedSections sections = new GeneratedSections(
                List.of("The main action is clear."),
                List.of(),
                "I usually take a walk after work.",
                "I usually take a walk after work.",
                decision,
                null
        );
        return new FeedbackAnalysisSnapshot("openai", "test-model", 200, "{}", diagnosis, sections);
    }

    @Test
    void duplicateSubmissionPropagatesTheOriginalClientError() {
        var failure = new ApiException(HttpStatus.CONFLICT, "ANSWER_ATTEMPT_CHANGED", "최신 피드백을 확인해 주세요.");
        var request = duplicateOf(CompletableFuture.failedFuture(failure));

        assertThatThrownBy(() -> service.review(request, 7L)).isSameAs(failure);
        verifyNoInteractions(promptService, llmFeedbackClient);
    }

    @Test
    void duplicateSubmissionTimeoutDoesNotRestartReview() throws Exception {
        CompletableFuture<FeedbackResponseDto> pending = mock(CompletableFuture.class);
        when(pending.get(anyLong(), eq(TimeUnit.MILLISECONDS))).thenThrow(new TimeoutException());
        var request = duplicateOf(pending);

        assertThatThrownBy(() -> service.review(request, 7L))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
                    assertThat(ex.getCode()).isEqualTo("FEEDBACK_WAIT_TIMEOUT");
                    assertThat(ex.getMessage()).contains("잠시 후");
                });
        verifyNoInteractions(promptService, llmFeedbackClient);
    }

    @SuppressWarnings("unchecked")
    private FeedbackRequestDto duplicateOf(CompletableFuture<FeedbackResponseDto> running) {
        var inFlight = (Map<String, CompletableFuture<FeedbackResponseDto>>)
                ReflectionTestUtils.getField(service, "inFlightReviews");
        inFlight.put("user:7|prompt-1|same", running);
        return new FeedbackRequestDto("prompt-1", "I walk.", null, "INITIAL", null, "same");
    }
}
