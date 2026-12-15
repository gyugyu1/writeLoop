package com.writeloop.service;

import com.writeloop.util.ClientPlatform;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.writeloop.dto.FeedbackCoachMoveDto;
import com.writeloop.dto.FeedbackCompletionDto;
import com.writeloop.dto.FeedbackFinishRequestDto;
import com.writeloop.dto.FeedbackLanguageCorrectionDto;
import com.writeloop.dto.FeedbackLoopDto;
import com.writeloop.dto.FeedbackRequestDto;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.FeedbackRevealLaterDto;
import com.writeloop.dto.FeedbackSessionStatusDto;
import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.PreviousMissionResultDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptHintDto;
import com.writeloop.dto.VisibleFeedbackSnapshotDto;
import com.writeloop.dto.VisibleFeedbackState;
import com.writeloop.exception.ApiException;
import com.writeloop.exception.GuestLimitExceededException;
import com.writeloop.persistence.AnswerAttemptEntity;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionEntity;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.AttemptType;
import com.writeloop.persistence.FeedbackDiagnosisExecutionStatus;
import com.writeloop.persistence.FeedbackDiagnosisLogEntity;
import com.writeloop.persistence.FeedbackDiagnosisLogRepository;
import com.writeloop.persistence.SessionStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

@Service
public class FeedbackService {
    @Autowired
    private ExpressionReviewService reviews;


    @Autowired
    private LearningObservationWriter growth;

    private static final Logger LOGGER = LoggerFactory.getLogger(FeedbackService.class);
    private static final int MAX_FEEDBACK_ANSWER_CHARS = 4_000;
    // 처리 중인 같은 제출을 기다리는 시간. 요청 마감(80초)보다 조금 길고 앱 제한(90초)보다 짧다.
    private static final Duration IN_FLIGHT_WAIT = Duration.ofSeconds(85);

    private final PromptService promptService;
    private final LlmFeedbackClient llmFeedbackClient;
    private final AnswerSessionRepository answerSessionRepository;
    private final AnswerAttemptRepository answerAttemptRepository;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;
    private final ConcurrentMap<String, CompletableFuture<FeedbackResponseDto>> inFlightReviews = new ConcurrentHashMap<>();
    private final Set<String> pendingGuestSessions = ConcurrentHashMap.newKeySet();

    @Autowired(required = false)
    private FeedbackDiagnosisLogRepository feedbackDiagnosisLogRepository;

    @Autowired(required = false)
    private FeedbackDiagnosisLogRecorder feedbackDiagnosisLogRecorder;

    @Autowired(required = false)
    private FeedbackTimingRecorder feedbackTimingRecorder;

    @Autowired(required = false)
    private LoopPointService loopPointService;

    public FeedbackService(
            PromptService promptService,
            LlmFeedbackClient llmFeedbackClient,
            AnswerSessionRepository answerSessionRepository,
            AnswerAttemptRepository answerAttemptRepository,
            ObjectMapper objectMapper,
            TransactionTemplate transactionTemplate
    ) {
        this.promptService = promptService;
        this.llmFeedbackClient = llmFeedbackClient;
        this.answerSessionRepository = answerSessionRepository;
        this.answerAttemptRepository = answerAttemptRepository;
        this.objectMapper = objectMapper;
        this.transactionTemplate = transactionTemplate;
    }

    // 같은 제출이 아직 처리 중일 때 다시 오면(앱이 연결을 잃고 다시 보낸 경우) LLM을 한 번 더 부르지 않고 첫 요청의 결과를 기다린다.
    // 첫 요청이 서버 오류로 끝났을 때만 대기 요청이 직접 한 번 더 처리한다.
    public FeedbackResponseDto review(FeedbackRequestDto request, Long currentUserId) {
        return review(request, currentUserId, ClientPlatform.UNKNOWN);
    }

    public FeedbackResponseDto review(FeedbackRequestDto request, Long currentUserId, ClientPlatform platform) {
        String guestId = GuestIdentitySupport.sessionGuestId(currentUserId, request.guestId());
        String key = inFlightKey(request, currentUserId, guestId);
        if (key == null) {
            return reviewOnce(request, currentUserId, guestId, platform);
        }
        CompletableFuture<FeedbackResponseDto> mine = new CompletableFuture<>();
        CompletableFuture<FeedbackResponseDto> running = inFlightReviews.putIfAbsent(key, mine);
        if (running != null) {
            FeedbackResponseDto joined = awaitInFlight(running);
            return joined != null ? joined : reviewOnce(request, currentUserId, guestId, platform);
        }
        try {
            FeedbackResponseDto response = reviewOnce(request, currentUserId, guestId, platform);
            mine.complete(response);
            return response;
        } catch (RuntimeException | Error exception) {
            mine.completeExceptionally(exception);
            throw exception;
        } finally {
            inFlightReviews.remove(key, mine);
        }
    }

    private String inFlightKey(FeedbackRequestDto request, Long currentUserId, String guestId) {
        String submissionId = request.submissionId() == null ? "" : request.submissionId().trim();
        if (submissionId.isEmpty()) {
            return null;
        }
        String owner = currentUserId != null ? "user:" + currentUserId : "guest:" + guestId;
        return owner + "|" + request.promptId() + "|" + submissionId;
    }

    private FeedbackResponseDto awaitInFlight(CompletableFuture<FeedbackResponseDto> running) {
        try {
            return running.get(IN_FLIGHT_WAIT.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.REQUEST_TIMEOUT, "FEEDBACK_WAIT_INTERRUPTED",
                    "피드백 대기가 중단됐어요. 잠시 후 다시 확인해 주세요.");
        } catch (TimeoutException exception) {
            throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, "FEEDBACK_WAIT_TIMEOUT",
                    "피드백을 만드는 데 시간이 걸리고 있어요. 잠시 후 다시 확인해 주세요.");
        } catch (ExecutionException exception) {
            if (exception.getCause() instanceof ApiException api && api.getStatus().is4xxClientError()) {
                throw api;
            }
            if (exception.getCause() instanceof GuestLimitExceededException limit) {
                throw limit;
            }
            return null;
        }
    }

    // 같은 제출의 재시도는 위에서 합치고, 서로 다른 첫 제출은 한 서버에서 한 건만 준비·저장한다.
    private FeedbackResponseDto reviewOnce(FeedbackRequestDto request, Long currentUserId, String guestId, ClientPlatform platform) {
        boolean firstGuest = currentUserId == null && (request.sessionId() == null || request.sessionId().isBlank());
        if (firstGuest && !pendingGuestSessions.add(guestId)) {
            throw new GuestLimitExceededException();
        }
        try {
            return generateReview(request, currentUserId, guestId, platform);
        } finally {
            if (firstGuest) pendingGuestSessions.remove(guestId);
        }
    }

    // LLM 호출(보통 십수 초, 길면 80초)을 DB 트랜잭션 밖에서 해서, 기다리는 동안 DB 연결을 붙잡지 않는다.
    // 준비(검증·조회)와 저장은 각각 짧은 트랜잭션이다. 새 세션은 LLM이 성공한 뒤 저장 단계에서 만든다.
    // 그래야 LLM이 실패해도 빈 세션이 남지 않는다(게스트 질문 수 제한에 걸리지 않는다).
    private FeedbackResponseDto generateReview(FeedbackRequestDto request, Long currentUserId, String guestId, ClientPlatform platform) {
        long startedAt = System.nanoTime();
        ReviewPreparation preparation = transactionTemplate.execute(
                status -> prepareReview(request, currentUserId, guestId, platform)
        );
        if (preparation.storedResponse() != null) {
            return preparation.storedResponse();
        }

        PromptDto prompt = preparation.prompt();
        AnswerSessionEntity session = preparation.session();
        String answer = preparation.answer();
        int attemptNo = preparation.attemptNo();
        String previousAnswer = preparation.previousAnswer();
        AttemptType attemptType = preparation.attemptType();
        List<PromptHintDto> hints = preparation.hints();

        beginTiming(currentUserId, guestId, prompt.id(), session.getId(), attemptNo);
        try {
            FeedbackResponseDto internalFeedback;
            // 다시 쓴 답이면 바로 앞 시도의 답·미션·판정을 LLM과 미션 선택에 넘긴다. 읽지 못하면 첫 답처럼 진단한다.
            List<AnswerAttemptEntity> history = attemptNo == 1 ? List.of()
                    : answerAttemptRepository.findBySessionIdOrderByAttemptNoAsc(session.getId());
            var previousAttempt = findPreviousAttemptContext(session.getId(), attemptNo, history);
            try {
                internalFeedback = llmFeedbackClient.review(prompt, answer, hints, attemptNo, previousAttempt, currentUserId);
            } catch (RuntimeException exception) {
                saveFailedDiagnosisLog(
                        session,
                        attemptType,
                        attemptNo,
                        prompt,
                        hints,
                        answer,
                        previousAnswer,
                        llmFeedbackClient.takeLastExecutionTrace()
                );
                throw exception;
            }
            FeedbackAnalysisSnapshot snapshot = llmFeedbackClient.takeLastAnalysisSnapshot();
            FeedbackExecutionTrace executionTrace = llmFeedbackClient.takeLastExecutionTrace();
            if (!llmFeedbackClient.isAuthoritativeFeedback(internalFeedback) || snapshot == null) {
                FeedbackExecutionTrace failedTrace = executionTrace == null
                        ? null
                        : executionTrace.asFailure("Canonical feedback snapshot was unavailable");
                saveFailedDiagnosisLog(
                        session,
                        attemptType,
                        attemptNo,
                        prompt,
                        hints,
                        answer,
                        previousAnswer,
                        failedTrace
                );
                throw new ApiException(
                        HttpStatus.BAD_GATEWAY,
                        "FEEDBACK_GENERATION_UNAVAILABLE",
                        "피드백 결과를 확인할 수 없어요. 잠시 후 다시 시도해 주세요."
                );
            }

            FeedbackResponseDto shapedFeedback = attachLoopExperience(
                    llmFeedbackClient.clearInternalMetadata(internalFeedback)
            );
            shapedFeedback = withSession(shapedFeedback, session.getId(), attemptNo)
                    .withPreviousMissionResult(evaluatePreviousMission(session.getId(), attemptNo, answer, snapshot));
            Integer tier = shapedFeedback.loopComplete() ? null : scaffoldTier(ScaffoldMission.of(shapedFeedback), attemptNo, history);
            shapedFeedback = shapedFeedback.withScaffolding(tier,
                    currentUserId != null && tier != null && tier >= 3 ? Boolean.TRUE : null);
            LearningEvidence evidence = applyReveal(snapshot.evidence(), request, history, attemptNo);
            FeedbackResponseDto feedback = shapedFeedback.withVisibleFeedback(buildVisibleFeedback(shapedFeedback));
            PersistedReview persisted = transactionTemplate.execute(
                    status -> persistReview(preparation, feedback, currentUserId, guestId, evidence)
            );
            if (persisted.storedResponse() != null) {
                return persisted.storedResponse();
            }
            // 학습 기록도 저장 트랜잭션이 연결을 반환한 뒤에 반영한다.
            if (currentUserId != null && evidence != null) {
                growth.committed(currentUserId, LearningSource.QUESTION, persisted.attempt().getId());
            }
            // 진단 로그는 답변 저장과 따로 저장한다. 로그 저장이 실패해도 학습자의 답변은 남는다.
            saveDiagnosisLog(
                    persisted.session(),
                    persisted.attempt(),
                    attemptType,
                    attemptNo,
                    prompt,
                    hints,
                    answer,
                    previousAnswer,
                    snapshot,
                    executionTrace == null
                            ? FeedbackExecutionTrace.successful(snapshot)
                            : executionTrace
            );
            recordServiceTiming("total", startedAt);
            if (currentUserId == null || reviews == null) return feedback;
            List<String> clues = new java.util.ArrayList<>();
            clues.add(previousAnswer);
            if (previousAttempt != null && previousAttempt.previousCoachMove() != null) {
                var move = previousAttempt.previousCoachMove();
                clues.add(move.after());
                clues.add(move.skeletonEn());
                move.suggestedPhrases().forEach(item -> clues.add(item.phrase()));
            }
            var examples = hints.stream().flatMap(hint -> hint.items().stream()).map(item -> item.exampleEn()).toList();
            return feedback.withPractice(reviews.practice(currentUserId, new ExpressionReviewService.Submission(
                    "QUESTION", String.valueOf(persisted.attempt().getId()), answer, request.reviewContext(), clues, examples)));
        } finally {
            clearTiming();
        }
    }

    private LearningEvidence applyReveal(LearningEvidence current, FeedbackRequestDto request,
                                         List<AnswerAttemptEntity> history, int attemptNo) {
        if (current == null || request.revealContext() == null || history.isEmpty()) return current;
        var previous = history.getLast();
        if (previous.getAttemptNo() != attemptNo - 1 || previous.getLearningEvidenceJson() == null) return current;
        try {
            return current.withReveal(request.revealContext(),
                    objectMapper.readValue(previous.getLearningEvidenceJson(), LearningEvidence.class));
        } catch (JsonProcessingException ex) {
            LOGGER.warn("Unreadable learning evidence for attempt {}", previous.getId());
            return current;
        }
    }

    private record ScaffoldMission(MissionKind kind, String slot) {
        static ScaffoldMission of(FeedbackResponseDto feedback) {
            if (feedback == null || feedback.loopComplete() || feedback.coachMove() == null) return null;
            var move = feedback.coachMove();
            var kind = missionKind(move.focusType());
            if (kind == MissionKind.LANGUAGE_FIX || kind == MissionKind.TASK_RESET) return new ScaffoldMission(kind, null);
            if (kind == MissionKind.SLOT && move.targetSlot() != null && !move.targetSlot().isBlank())
                return new ScaffoldMission(kind, move.targetSlot());
            return null;
        }
    }

    // Count the current mission and its immediately preceding matches, independently of stored UI flags.
    private int scaffoldTier(ScaffoldMission mission, int attemptNo, List<AnswerAttemptEntity> history) {
        int tier = 1;
        for (int i = history.size() - 1; mission != null && i >= 0 && tier < 3; i--) {
            var prior = history.get(i);
            if (prior.getAttemptNo() != attemptNo - tier || !mission.equals(storedMission(prior))) break;
            tier++;
        }
        return tier;
    }

    private FeedbackResponseDto readStoredFeedbackQuietly(AnswerAttemptEntity attempt) {
        try {
            return readStoredFeedback(attempt);
        } catch (IllegalStateException legacy) {
            return null;
        }
    }

    private ScaffoldMission storedMission(AnswerAttemptEntity attempt) {
        return ScaffoldMission.of(readStoredFeedbackQuietly(attempt));
    }

    private ReviewPreparation prepareReview(FeedbackRequestDto request, Long currentUserId, String guestId, ClientPlatform platform) {
        PromptDto prompt = promptService.findById(request.promptId());
        String answer = request.answer() == null ? "" : request.answer().trim();
        if (answer.length() > MAX_FEEDBACK_ANSWER_CHARS) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ANSWER_TOO_LONG",
                    "답변은 4,000자 이하로 작성해 주세요."
            );
        }
        boolean hasExistingSession = request.sessionId() != null && !request.sessionId().isBlank();
        String submissionId = normalizeSubmissionId(request.submissionId());
        // 앱이 보낸 제출 id만 재시도 확인에 쓴다. 없으면 서버가 새로 만든 id라 이전 제출과 겹칠 수 없다.
        String clientSubmissionId = request.submissionId() == null || request.submissionId().isBlank() ? null : submissionId;
        if (!hasExistingSession) {
            // 게스트 질문 수 제한보다 먼저 본다. 첫 답변이 저장됐는데 응답만 못 받은 게스트도 결과를 받아야 한다.
            FeedbackResponseDto firstSubmission = findFirstSubmissionResponse(
                    prompt.id(), currentUserId, guestId, clientSubmissionId
            );
            if (firstSubmission != null) {
                return ReviewPreparation.stored(firstSubmission);
            }
            assertFeedbackProviderConfigured();
        }
        AnswerSessionEntity session = resolveSession(request, prompt.id(), currentUserId, guestId, platform);
        FeedbackResponseDto existingResponse = findIdempotentResponse(session.getId(), submissionId);
        if (existingResponse != null) {
            return ReviewPreparation.stored(existingResponse);
        }
        assertFeedbackProviderConfigured();
        assertSubmissionAllowed(session);
        enforceGuestAttemptLimit(session, currentUserId);

        int attemptNo = answerAttemptRepository.countBySessionId(session.getId()) + 1;
        return new ReviewPreparation(
                prompt,
                answer,
                session,
                !hasExistingSession,
                submissionId,
                clientSubmissionId,
                attemptNo,
                findPreviousAnswer(session.getId(), attemptNo),
                resolveAttemptType(request),
                promptService.findHintsByPromptId(prompt.id()),
                null
        );
    }

    private PersistedReview persistReview(
            ReviewPreparation preparation,
            FeedbackResponseDto feedback,
            Long currentUserId,
            String guestId,
            LearningEvidence evidence
    ) {
        AnswerSessionEntity session;
        if (preparation.newSession()) {
            // LLM을 기다리는 동안 같은 첫 제출이 먼저 저장됐으면 세션을 하나 더 만들지 않는다.
            FeedbackResponseDto storedResponse = findFirstSubmissionResponse(
                    preparation.prompt().id(), currentUserId, guestId, preparation.clientSubmissionId()
            );
            if (storedResponse != null) {
                return new PersistedReview(null, null, storedResponse);
            }
            session = answerSessionRepository.save(preparation.session());
        } else {
            // LLM을 기다리는 동안 같은 제출이 먼저 저장됐거나 세션이 완료됐을 수 있어 다시 확인한다.
            session = answerSessionRepository.findForUpdate(preparation.session().getId())
                    .orElseThrow(() -> new ApiException(
                            HttpStatus.NOT_FOUND,
                            "ANSWER_SESSION_NOT_FOUND",
                            "답변 세션을 찾을 수 없어요."
                    ));
            assertOwner(session, currentUserId, guestId);
            FeedbackResponseDto storedResponse = findIdempotentResponse(session.getId(), preparation.submissionId());
            if (storedResponse != null) {
                return new PersistedReview(session, null, storedResponse);
            }
            assertSubmissionAllowed(session);
            if (answerAttemptRepository.countBySessionId(session.getId()) + 1 != preparation.attemptNo()) {
                throw new ApiException(HttpStatus.CONFLICT, "ANSWER_ATTEMPT_CHANGED", "최신 피드백을 확인해 주세요.");
            }
        }

        AnswerAttemptEntity savedAttempt = saveAttempt(
                session,
                preparation.attemptType(),
                preparation.attemptNo(),
                preparation.answer(),
                feedback,
                preparation.submissionId(),
                currentUserId == null ? null : evidence
        );
        if (preparation.attemptNo() == 1) {
            promptService.recordDailyPromptStart(
                    preparation.prompt().id(),
                    currentUserId,
                    guestId,
                    session.getId()
            );
        }
        session.setStatus(feedback.loopComplete()
                ? SessionStatus.READY_TO_FINISH
                : SessionStatus.IN_PROGRESS);
        answerSessionRepository.save(session);
        return new PersistedReview(session, savedAttempt, null);
    }

    // 준비 트랜잭션의 결과. storedResponse가 있으면 같은 제출이 이미 저장된 것이라 LLM을 부르지 않는다.
    private record ReviewPreparation(
            PromptDto prompt,
            String answer,
            AnswerSessionEntity session,
            boolean newSession,
            String submissionId,
            String clientSubmissionId,
            int attemptNo,
            String previousAnswer,
            AttemptType attemptType,
            List<PromptHintDto> hints,
            FeedbackResponseDto storedResponse
    ) {
        static ReviewPreparation stored(FeedbackResponseDto storedResponse) {
            return new ReviewPreparation(null, null, null, false, null, null, 0, null, null, List.of(), storedResponse);
        }
    }

    // 저장 트랜잭션의 결과. storedResponse가 있으면 LLM을 기다리는 동안 같은 제출이 먼저 저장된 것이다.
    private record PersistedReview(
            AnswerSessionEntity session,
            AnswerAttemptEntity attempt,
            FeedbackResponseDto storedResponse
    ) {
    }

    public FeedbackSessionStatusDto finish(String sessionId, FeedbackFinishRequestDto request, Long currentUserId) {
        String guestId = GuestIdentitySupport.sessionGuestId(currentUserId, request == null ? null : request.guestId());
        boolean soft = request != null && Boolean.TRUE.equals(request.softComplete());
        if (!soft) return completeSession(sessionId, currentUserId, guestId, null);

        long startedAt = System.nanoTime();
        var session = findOwnedSession(sessionId, currentUserId, guestId);
        var latest = softFinishAttempt(session, currentUserId);
        beginTiming(currentUserId, guestId, session.getPromptId(), sessionId, latest.getAttemptNo());
        try {
            if (feedbackTimingRecorder != null) feedbackTimingRecorder.setAnswerAttemptId(latest.getId());
            var feedback = readStoredFeedback(latest);
            var refs = new GeneratedContent(List.of(), List.of(), feedback.modelAnswer(), feedback.modelAnswerKo());
            if (refs.modelAnswer() == null) {
                try {
                    refs = llmFeedbackClient.supplementReferences(
                            promptService.findById(session.getPromptId()), latest.getAnswerText(), refs);
                } catch (RuntimeException unavailable) {
                    LOGGER.info("Soft completion references unavailable for session {}", sessionId);
                }
            }
            String model = firstNonBlank(refs.modelAnswer(), feedback.revisedAnswer());
            var prepared = new SoftFinish(latest.getAttemptNo(), model, refs.modelAnswer() == null ? null : refs.modelAnswerKo());
            return completeSession(sessionId, currentUserId, guestId, prepared);
        } finally {
            recordServiceTiming("total", startedAt);
            clearTiming();
        }
    }

    private FeedbackSessionStatusDto completeSession(String sessionId, Long currentUserId, String guestId,
                                                     SoftFinish references) {
        FinishedSession finished = transactionTemplate.execute(tx -> finishLocked(sessionId, currentUserId, guestId, references));
        // 완료 커밋과 연결 반환이 끝난 뒤에만 새로 완료한 계정에 적립한다.
        LoopPointsRewardDto reward = finished.rewardUserId() == null || loopPointService == null ? null
                : loopPointService.earnQuietly(finished.rewardUserId(), LoopPointService.Activity.QUESTION, sessionId);
        return new FeedbackSessionStatusDto(sessionId, SessionStatus.COMPLETED.name(), reward, finished.completionType(),
                references == null ? null : references.modelAnswer(), references == null ? null : references.modelAnswerKo());
    }

    private record FinishedSession(String completionType, Long rewardUserId) {}

    private record SoftFinish(int attemptNo, String modelAnswer, String modelAnswerKo) {}

    private AnswerAttemptEntity softFinishAttempt(AnswerSessionEntity session, Long user) {
        if (user == null || session.getStatus() != SessionStatus.IN_PROGRESS) throw notReady();
        var history = answerAttemptRepository.findBySessionIdOrderByAttemptNoAsc(session.getId());
        if (history.size() < 3) throw notReady();
        var latest = history.getLast();
        if (scaffoldTier(storedMission(latest), latest.getAttemptNo(), history.subList(0, history.size() - 1)) < 3)
            throw notReady();
        return latest;
    }

    private ApiException notReady() {
        return new ApiException(HttpStatus.CONFLICT, "ANSWER_SESSION_NOT_READY", "아직 완료할 수 없는 답변 세션이에요.");
    }

    private FinishedSession finishLocked(String sessionId, Long currentUserId, String guestId, SoftFinish refs) {
        var session = answerSessionRepository.findForUpdate(sessionId).orElseThrow(this::sessionNotFound);
        assertOwner(session, currentUserId, guestId);
        if (refs != null) {
            var latest = softFinishAttempt(session, currentUserId);
            if (latest.getAttemptNo() != refs.attemptNo()) throw notReady();
            saveSoftReferences(latest, refs);
        } else if (session.getStatus() != SessionStatus.COMPLETED &&
                (session.getStatus() != SessionStatus.READY_TO_FINISH || !latestAttemptIsReady(sessionId))) {
            throw notReady();
        }
        if (currentUserId != null && session.getUserId() == null) session.assignToUser(currentUserId);
        if (session.getStatus() == SessionStatus.COMPLETED) {
            return new FinishedSession(session.getCompletionType(), null);
        }
        session.complete(refs != null);
        answerSessionRepository.save(session);
        promptService.recordDailyPromptComplete(
                session.getPromptId(),
                session.getUserId(),
                session.getGuestId(),
                session.getId()
        );
        return new FinishedSession(session.getCompletionType(), session.getUserId());
    }

    private void saveSoftReferences(AnswerAttemptEntity latest, SoftFinish refs) {
        try {
            // Keep the actual mission, user-visible corrections and unknown historical fields intact.
            ObjectNode payload = (ObjectNode) objectMapper.readTree(latest.getFeedbackPayloadJson());
            ObjectNode visible = latest.getVisibleFeedbackSnapshotJson() == null
                    ? objectMapper.valueToTree(buildVisibleFeedback(readStoredFeedback(latest)))
                    : (ObjectNode) objectMapper.readTree(latest.getVisibleFeedbackSnapshotJson());
            for (var node : List.of(payload, visible)) {
                node.put("modelAnswer", refs.modelAnswer());
                node.put("modelAnswerKo", refs.modelAnswerKo());
            }
            payload.set("visibleFeedback", visible);
            payload.remove(List.of("scaffoldTier", "softCompletable"));
            latest.updateFeedbackSnapshots(objectMapper.writeValueAsString(payload), objectMapper.writeValueAsString(visible));
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Cannot update soft completion references", ex);
        }
    }

    private FeedbackResponseDto attachLoopExperience(FeedbackResponseDto feedback) {
        boolean complete = feedback.loopComplete();
        FeedbackLoopDto loop = new FeedbackLoopDto(
                complete ? "READY_TO_FINISH" : "NEEDS_REWRITE",
                complete
                        ? firstNonBlank(feedback.completionMessage(), "좋아요. 이 답변을 완료할 준비가 됐어요.")
                        : firstNonBlank(feedback.summary(), "한 가지만 반영해서 다시 써 볼까요?"),
                complete ? "finish" : "rewrite",
                complete ? "루프 완료하기" : "다시 써보기",
                null
        );
        FeedbackCoachMoveDto enrichment = feedback.completion() == null ? null : feedback.completion().enrichment();
        List<FeedbackLanguageCorrectionDto> minorTips = feedback.completion() == null ? List.of() : feedback.completion().minorTips();
        FeedbackCompletionDto completion = complete
                ? new FeedbackCompletionDto(
                firstNonBlank(feedback.completionMessage(), loop.headline()),
                firstNonBlank(feedback.summary(), "질문의 핵심을 충분히 담았어요."),
                "지금 답변으로 루프를 마쳐도 좋아요.",
                firstNonBlank(
                        enrichment == null ? null : enrichment.focus(),
                        "다음 질문에서도 구체적인 내용을 한 가지 넣어 보세요."
                ),
                enrichment,
                minorTips
        )
                : null;
        FeedbackRevealLaterDto revealLater = new FeedbackRevealLaterDto(
                null,
                complete ? "모범답안" : null
        );
        return feedback.withLoopExperience(
                loop,
                feedback.coachMove(),
                feedback.rewriteWorkspace(),
                completion,
                revealLater
        );
    }

    private FeedbackResponseDto withSession(FeedbackResponseDto feedback, String sessionId, int attemptNo) {
        return new FeedbackResponseDto(
                feedback.promptId(),
                sessionId,
                attemptNo,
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
                feedback.revealLater(),
                feedback.visibleFeedback()
        ).withAnswerKo(feedback.answerKo());
    }

    private VisibleFeedbackSnapshotDto buildVisibleFeedback(FeedbackResponseDto feedback) {
        String strength = feedback.strengths().stream()
                .filter(value -> value != null && !value.isBlank())
                .findFirst()
                .orElse(null);
        if (feedback.loopComplete()) {
            return new VisibleFeedbackSnapshotDto(
                    1,
                    VisibleFeedbackState.READY_TO_FINISH,
                    strength,
                    null,
                    feedback.completion(),
                    feedback.refinementExpressions(),
                    feedback.modelAnswer(),
                    feedback.modelAnswerKo(),
                    false,
                    feedback.answerKo(),
                    feedback.previousMissionResult()
            );
        }
        return new VisibleFeedbackSnapshotDto(
                1,
                VisibleFeedbackState.NEEDS_REWRITE,
                strength,
                toVisibleCoachMove(feedback.coachMove()),
                null,
                List.of(),
                null,
                null,
                false,
                feedback.answerKo(),
                feedback.previousMissionResult()
        );
    }

    private FeedbackCoachMoveDto toVisibleCoachMove(FeedbackCoachMoveDto coachMove) {
        if (coachMove == null) {
            return null;
        }
        return new FeedbackCoachMoveDto(
                coachMove.focus(),
                coachMove.focusType(),
                coachMove.why(),
                coachMove.before(),
                coachMove.after(),
                coachMove.instruction(),
                coachMove.skeletonEn(),
                coachMove.skeletonKo(),
                coachMove.suggestedPhrases(),
                null,
                coachMove.targetSlot(),
                coachMove.languageCorrections(),
                coachMove.deferredLanguageFixCount(),
                coachMove.deferredGrammarCount()
        );
    }

    private AnswerSessionEntity resolveSession(FeedbackRequestDto request, String promptId, Long currentUserId, String guestId, ClientPlatform platform) {
        if (request.sessionId() != null && !request.sessionId().isBlank()) {
            // 로그인 후 병합할 수 있으므로 소유권 확인과 변경을 같은 잠금 안에서 한다.
            AnswerSessionEntity session = answerSessionRepository.findForUpdate(request.sessionId())
                    .orElseThrow(this::sessionNotFound);
            assertOwner(session, currentUserId, guestId);
            if (!promptId.equals(session.getPromptId())) {
                throw ownershipMismatch();
            }
            if (currentUserId != null && session.getUserId() == null) {
                session.assignToUser(currentUserId);
                return answerSessionRepository.save(session);
            }
            return session;
        }

        if (currentUserId == null && answerSessionRepository.countByGuestId(guestId) >= 1) {
            throw new GuestLimitExceededException();
        }
        // 새 세션은 아직 저장하지 않는다. LLM이 성공하면 persistReview가 저장한다.
        var created = new AnswerSessionEntity(
                UUID.randomUUID().toString(),
                promptId,
                currentUserId == null ? guestId : null,
                currentUserId,
                SessionStatus.IN_PROGRESS
        );
        created.recordClientPlatform(platform);
        return created;
    }

    private AnswerSessionEntity findOwnedSession(String sessionId, Long currentUserId, String guestId) {
        var session = answerSessionRepository.findById(sessionId).orElseThrow(this::sessionNotFound);
        assertOwner(session, currentUserId, guestId);
        return session;
    }

    private ApiException sessionNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "ANSWER_SESSION_NOT_FOUND", "답변 세션을 찾을 수 없어요.");
    }

    private void assertOwner(AnswerSessionEntity session, Long currentUserId, String guestId) {
        if (session.getUserId() != null) {
            if (currentUserId == null || !session.getUserId().equals(currentUserId)) {
                throw ownershipMismatch();
            }
            return;
        }
        if (guestId == null || !guestId.equals(session.getGuestId())) {
            throw ownershipMismatch();
        }
    }

    private void assertSubmissionAllowed(AnswerSessionEntity session) {
        if (session.getStatus() == SessionStatus.COMPLETED) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "ANSWER_SESSION_COMPLETED",
                    "이미 완료한 답변 세션이에요."
            );
        }
    }

    private void enforceGuestAttemptLimit(AnswerSessionEntity session, Long currentUserId) {
        if (currentUserId == null && answerAttemptRepository.countBySessionId(session.getId()) >= 2) {
            throw new GuestLimitExceededException();
        }
    }

    private void assertFeedbackProviderConfigured() {
        if (llmFeedbackClient.isConfigured()) {
            return;
        }
        throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "FEEDBACK_GENERATION_UNAVAILABLE",
                "지금은 피드백을 생성할 수 없어요. 잠시 후 다시 시도해 주세요."
        );
    }

    private String normalizeSubmissionId(String value) {
        if (value == null || value.isBlank()) {
            return UUID.randomUUID().toString();
        }
        String normalized = value.trim();
        if (normalized.length() > 64) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_SUBMISSION_ID",
                    "submissionId는 64자 이하여야 해요."
            );
        }
        return normalized;
    }

    private FeedbackResponseDto findFirstSubmissionResponse(
            String promptId,
            Long currentUserId,
            String guestId,
            String submissionId
    ) {
        if (submissionId == null) {
            return null;
        }
        List<AnswerAttemptEntity> attempts = currentUserId != null
                ? answerAttemptRepository.findUserSubmissions(currentUserId, promptId, submissionId)
                : answerAttemptRepository.findGuestSubmissions(guestId, promptId, submissionId);
        return attempts.stream().findFirst().map(this::readStoredFeedback).orElse(null);
    }

    private FeedbackResponseDto findIdempotentResponse(String sessionId, String submissionId) {
        return answerAttemptRepository.findBySessionIdAndSubmissionId(sessionId, submissionId)
                .map(this::readStoredFeedback)
                .orElse(null);
    }

    private FeedbackResponseDto readStoredFeedback(AnswerAttemptEntity attempt) {
        try {
            FeedbackResponseDto feedback = objectMapper.readValue(
                    attempt.getFeedbackPayloadJson(),
                    FeedbackResponseDto.class
            );
            if (feedback.visibleFeedback() != null || attempt.getVisibleFeedbackSnapshotJson() == null) {
                return feedback;
            }
            VisibleFeedbackSnapshotDto visibleFeedback = objectMapper.readValue(
                    attempt.getVisibleFeedbackSnapshotJson(),
                    VisibleFeedbackSnapshotDto.class
            );
            return feedback.withVisibleFeedback(visibleFeedback);
        } catch (Exception exception) {
            throw new IllegalStateException("Failed to deserialize idempotent feedback", exception);
        }
    }

    private boolean latestAttemptIsReady(String sessionId) {
        return answerAttemptRepository.findFirstBySessionIdOrderByAttemptNoDesc(sessionId)
                .map(AnswerAttemptEntity::getVisibleFeedbackSnapshotJson)
                .filter(value -> value != null && !value.isBlank())
                .map(value -> {
                    try {
                        return objectMapper.readValue(value, VisibleFeedbackSnapshotDto.class);
                    } catch (JsonProcessingException exception) {
                        return null;
                    }
                })
                .map(snapshot -> snapshot.state() == VisibleFeedbackState.READY_TO_FINISH)
                .orElse(false);
    }

    private ApiException ownershipMismatch() {
        return new ApiException(
                HttpStatus.FORBIDDEN,
                "SESSION_OWNERSHIP_MISMATCH",
                "이 답변 세션에 접근할 수 없어요."
        );
    }

    private AttemptType resolveAttemptType(FeedbackRequestDto request) {
        if (request.attemptType() == null || request.attemptType().isBlank()) {
            return AttemptType.INITIAL;
        }
        try {
            return AttemptType.valueOf(request.attemptType().trim().toUpperCase());
        } catch (IllegalArgumentException exception) {
            return AttemptType.INITIAL;
        }
    }

    // 다시 쓴 답이면 바로 앞 시도의 미션을 이번 답이 해결했는지 판정한다. 앞 피드백을 읽지 못하면 붙이지 않는다.
    private PreviousMissionResultDto evaluatePreviousMission(
            String sessionId,
            int attemptNo,
            String answer,
            FeedbackAnalysisSnapshot snapshot
    ) {
        if (attemptNo <= 1) {
            return null;
        }
        AnswerAttemptEntity previousAttempt;
        FeedbackResponseDto previousFeedback;
        try {
            previousAttempt = answerAttemptRepository.findBySessionIdAndAttemptNo(sessionId, attemptNo - 1)
                    .orElse(null);
            previousFeedback = previousAttempt == null ? null : readStoredFeedback(previousAttempt);
        } catch (RuntimeException exception) {
            return null;
        }
        if (previousFeedback == null) {
            return null;
        }
        MissionDecision decision = snapshot.finalSections() == null
                ? null
                : snapshot.finalSections().missionDecision();
        return PreviousMissionEvaluator.evaluate(
                previousFeedback.coachMove(),
                previousAttempt.getAnswerText(),
                answer,
                snapshot.diagnosis(),
                decision == null ? Map.of() : decision.slotAssessments()
        );
    }

    // 앞 시도의 판정은 그 시도의 진단 로그(final_sections_json의 missionDecision)에 있다. 백엔드가 검증한 판정이다.
    private PreviousAttemptContext findPreviousAttemptContext(String sessionId, int attemptNo, List<AnswerAttemptEntity> history) {
        if (history.isEmpty() || history.getLast().getAttemptNo() != attemptNo - 1) return null;
        var previous = history.getLast();
        var previousFeedback = readStoredFeedbackQuietly(previous);
        var mission = ScaffoldMission.of(previousFeedback);
        int nextTier = scaffoldTier(mission, attemptNo, history);
        boolean hadPriorLanguageFix = history.stream()
                .map(this::storedMission)
                .anyMatch(item -> item != null && item.kind() == MissionKind.LANGUAGE_FIX);
        FeedbackCoachMoveDto previousCoachMove = previousFeedback == null ? null : previousFeedback.coachMove();
        var fallback = mission == null ? null : new PreviousAttemptContext(
                previous.getAnswerText(), mission.kind(), mission.slot(), List.of(), nextTier,
                hadPriorLanguageFix, previousCoachMove);
        if (feedbackDiagnosisLogRepository == null || previous.getId() == null) return fallback;
        try {
            String finalSectionsJson = feedbackDiagnosisLogRepository
                    .findFirstByAnswerAttemptIdOrderByIdDesc(previous.getId())
                    .map(FeedbackDiagnosisLogEntity::getFinalSectionsJson).orElse(null);
            if (finalSectionsJson == null || finalSectionsJson.isBlank()) return fallback;
            JsonNode decision = objectMapper.readTree(finalSectionsJson).path("missionDecision");
            MissionKind missionKind = missionKind(decision.path("missionKind").asText(null));
            JsonNode assessments = decision.path("slotAssessments");
            if (missionKind == null || !assessments.isObject()) return fallback;
            // 저장된 JSON은 키 순서가 바뀔 수 있어 슬롯 코드 순서로 맞춘다(요청이 실행마다 같도록).
            List<PreviousAttemptContext.SlotVerdict> verdicts = new ArrayList<>();
            for (String slot : FeedbackSlotCatalog.canonicalSlots()) {
                JsonNode item = assessments.path(slot);
                if (item.isMissingNode() || item.isNull()) {
                    continue;
                }
                verdicts.add(new PreviousAttemptContext.SlotVerdict(
                        slot,
                        SlotAssessmentStatus.fromCode(item.path("status").asText(null)),
                        emptyToNull(item.path("evidence").asText(null))
                ));
            }
            String chosenSlot = decision.path("chosenSlot").asText(null);
            return new PreviousAttemptContext(
                    previous.getAnswerText(),
                    missionKind,
                    emptyToNull(chosenSlot),
                    verdicts, nextTier,
                    hadPriorLanguageFix || missionKind == MissionKind.LANGUAGE_FIX,
                    previousCoachMove
            );
        } catch (Exception exception) {
            LOGGER.warn("Failed to read the previous attempt context for session {}", sessionId, exception);
            return fallback;
        }
    }

    private static MissionKind missionKind(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return MissionKind.valueOf(value.trim());
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private String findPreviousAnswer(String sessionId, int attemptNo) {
        if (attemptNo <= 1) {
            return null;
        }
        return answerAttemptRepository.findBySessionIdAndAttemptNo(sessionId, attemptNo - 1)
                .map(AnswerAttemptEntity::getAnswerText)
                .orElse(null);
    }

    private AnswerAttemptEntity saveAttempt(
            AnswerSessionEntity session,
            AttemptType attemptType,
            int attemptNo,
            String answer,
            FeedbackResponseDto feedback,
            String submissionId,
            LearningEvidence evidence
    ) {
        try {
            String visibleFeedbackJson = feedback.visibleFeedback() == null
                    ? null
                    : objectMapper.writeValueAsString(feedback.visibleFeedback());
            AnswerAttemptEntity attempt = new AnswerAttemptEntity(
                    session.getId(),
                    attemptNo,
                    attemptType,
                    answer,
                    firstNonBlank(feedback.summary(), "피드백이 생성됐어요."),
                    objectMapper.writeValueAsString(feedback),
                    submissionId,
                    visibleFeedbackJson
            );
            if (evidence != null) attempt.setLearningEvidenceJson(objectMapper.writeValueAsString(evidence));
            return answerAttemptRepository.save(attempt);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Failed to serialize feedback for storage", exception);
        }
    }

    private void saveDiagnosisLog(
            AnswerSessionEntity session,
            AnswerAttemptEntity attempt,
            AttemptType attemptType,
            int attemptNo,
            PromptDto prompt,
            List<PromptHintDto> hints,
            String learnerAnswer,
            String previousAnswer,
            FeedbackAnalysisSnapshot snapshot,
            FeedbackExecutionTrace executionTrace
    ) {
        if (feedbackDiagnosisLogRepository == null) {
            return;
        }
        try {
            FeedbackDiagnosisResult diagnosis = snapshot.diagnosis();
            FeedbackTokenUsage tokenUsage = executionTrace.tokenUsage();
            FeedbackProviderRetryTrace providerRetry = executionTrace.providerRetry();
            FeedbackDiagnosisLogEntity entity = FeedbackDiagnosisLogEntity.builder()
                    .executionStatus(FeedbackDiagnosisExecutionStatus.SUCCESS)
                    .answerAttemptId(attempt == null ? null : attempt.getId())
                    .sessionId(session.getId())
                    .attemptNo(attemptNo)
                    .attemptType(attemptType.name())
                    .userId(session.getUserId())
                    .guestId(session.getGuestId())
                    .promptId(prompt.id())
                    .inputFingerprint(FeedbackDiagnosisLogRecorder.fingerprint(prompt.id(), learnerAnswer))
                    .promptTopic(prompt.topic())
                    .promptTopicCategory(emptyToNull(prompt.topicCategory()))
                    .promptTopicDetail(emptyToNull(prompt.topicDetail()))
                    .promptDifficulty(prompt.difficulty())
                    .promptQuestionEn(prompt.questionEn())
                    .promptQuestionKo(prompt.questionKo())
                    .promptHintsJson(objectMapper.writeValueAsString(hints == null ? List.of() : hints))
                    .promptTaskMetaJson(objectMapper.writeValueAsString(prompt.taskMeta()))
                    .learnerAnswer(learnerAnswer)
                    .previousAnswer(emptyToNull(previousAnswer))
                    .llmProvider(snapshot.provider())
                    .llmModel(snapshot.model())
                    .reasoningEffort(executionTrace.reasoningEffort())
                    .providerRetryAttempted(providerRetry.attempted())
                    .providerRetrySucceeded(providerRetry.succeeded())
                    .providerInitialFailureStatusCode(providerRetry.initialFailureStatusCode())
                    .providerInitialFailureBodyJson(toJsonDocument(providerRetry.initialFailureBodyJson()))
                    .diagnosisResponseStatusCode(executionTrace.initialResponseStatusCode())
                    .regenerationResponseStatusCode(executionTrace.retryResponseStatusCode())
                    .diagnosisResponseBodyJson(executionTrace.initialResponseBodyJson())
                    .regenerationResponseBodyJson(executionTrace.retryResponseBodyJson())
                    .contractViolationDetected(executionTrace.contractViolationDetected())
                    .retryAttempted(executionTrace.retryAttempted())
                    .contractRetrySucceeded(executionTrace.retrySucceeded())
                    .contractOriginalErrorReason(executionTrace.originalContractErrorReason())
                    .contractFinalErrorReason(executionTrace.finalErrorReason())
                    .diagnosisTopicRelevance(diagnosis.topicRelevance().name())
                    .diagnosisUtteranceForm(diagnosis.structureAssessment().status().name())
                    .diagnosisGrammarIssueCount((int) diagnosis.languageAssessment().revisionSteps().stream()
                            .filter(step -> step.kind() != LanguageIssueKind.STRUCTURE)
                            .count())
                    .elapsedMs(executionTrace.elapsedMs())
                    .llmInputTokens(tokenUsage.inputTokens())
                    .llmCachedInputTokens(tokenUsage.cachedInputTokens())
                    .llmOutputTokens(tokenUsage.outputTokens())
                    .llmReasoningTokens(tokenUsage.reasoningTokens())
                    .llmTotalTokens(tokenUsage.totalTokens())
                    .diagnosisPayloadJson(objectMapper.writeValueAsString(diagnosis))
                    .finalSectionsJson(objectMapper.writeValueAsString(snapshot.finalSections()))
                    .build();
            feedbackDiagnosisLogRepository.save(entity);
        } catch (Exception exception) {
            LOGGER.warn("Failed to save canonical feedback diagnosis for session {}", session.getId(), exception);
        }
    }

    private void saveFailedDiagnosisLog(
            AnswerSessionEntity session,
            AttemptType attemptType,
            int attemptNo,
            PromptDto prompt,
            List<PromptHintDto> hints,
            String learnerAnswer,
            String previousAnswer,
            FeedbackExecutionTrace executionTrace
    ) {
        if (feedbackDiagnosisLogRecorder == null
                || executionTrace == null
                || executionTrace.finalSuccess()) {
            return;
        }
        try {
            feedbackDiagnosisLogRecorder.recordFailure(new FeedbackDiagnosisFailureEvent(
                    session.getId(),
                    attemptNo,
                    attemptType.name(),
                    session.getUserId(),
                    session.getGuestId(),
                    prompt,
                    hints,
                    learnerAnswer,
                    previousAnswer,
                    executionTrace
            ));
        } catch (RuntimeException exception) {
            LOGGER.warn("Failed to save failed feedback diagnosis for session {}", session.getId(), exception);
        }
    }

    private void beginTiming(Long userId, String guestId, String promptId, String sessionId, int attemptNo) {
        if (feedbackTimingRecorder != null) {
            feedbackTimingRecorder.beginAnswerTrace(userId, guestId, promptId, sessionId, attemptNo);
        }
    }

    private void recordServiceTiming(String phase, long startedAt) {
        if (feedbackTimingRecorder != null) {
            feedbackTimingRecorder.recordServicePhase(phase, (System.nanoTime() - startedAt) / 1_000_000);
        }
    }

    private void clearTiming() {
        if (feedbackTimingRecorder != null) {
            feedbackTimingRecorder.clearTrace();
        }
    }

    private String emptyToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private String toJsonDocument(String value) throws JsonProcessingException {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            objectMapper.readTree(value);
            return value.trim();
        } catch (JsonProcessingException ignored) {
            return objectMapper.writeValueAsString(value);
        }
    }

    private String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value.trim();
            }
        }
        return null;
    }
}
