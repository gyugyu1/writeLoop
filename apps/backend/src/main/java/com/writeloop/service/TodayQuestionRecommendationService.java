package com.writeloop.service;

import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.dto.DailyPromptRecommendationDto;
import com.writeloop.dto.FeaturedDailyPromptDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.SavedExpressionDto;
import com.writeloop.dto.PromptRecommendationItemDto;
import com.writeloop.persistence.AnswerAttemptEntity;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionEntity;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptHintEntity;
import com.writeloop.persistence.PromptHintRepository;
import com.writeloop.persistence.PromptRecommendationExposureEntity;
import com.writeloop.persistence.PromptRecommendationExposureRepository;
import com.writeloop.persistence.PromptRepository;
import com.writeloop.persistence.SavedExpressionEntity;
import com.writeloop.persistence.SavedExpressionRepository;
import com.writeloop.persistence.SessionStatus;
import com.writeloop.persistence.PromptHintItemRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionOperations;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

@Service
@RequiredArgsConstructor
public class TodayQuestionRecommendationService {

    private static final ZoneId KOREA_ZONE = ZoneId.of("Asia/Seoul");
    private static final String EXPOSURE_WRITE_LOCK_PREFIX = "wl-reco-exposure:";
    private static final int EXPOSURE_WRITE_LOCK_TIMEOUT_SECONDS = 5;
    private static final int MAX_RECOMMENDATIONS = 3;
    private static final String SLOT_FEATURED = "FEATURED";
    private static final String SLOT_PREPICK_FEATURED = "PREPICK_FEATURED";

    private final PromptRepository promptRepository;
    private final PromptHintRepository promptHintRepository;
    private final AnswerSessionRepository answerSessionRepository;
    private final AnswerAttemptRepository answerAttemptRepository;
    private final SavedExpressionRepository savedExpressionRepository;
    private final PromptRecommendationExposureRepository promptRecommendationExposureRepository;
    private final PromptCoachProfileSupport promptCoachProfileSupport;
    private final PromptTaskMetaSupport promptTaskMetaSupport;
    private final PromptRecommendationTimingRecorder promptRecommendationTimingRecorder;
    private final TransactionOperations transactions;

    @Autowired(required = false) private LearningGrowthReader growthReader;
    @Autowired private ExpressionReviewService reviews;
    @Autowired private PromptHintItemRepository hintItems;

    private record PracticeTargets(List<LearningTag> tags, boolean directed, List<SavedExpressionEntity> expressions) {}

    private PracticeTargets targets(Long userId, LearningTag requested) {
        if (userId == null) return new PracticeTargets(List.of(), false, List.of());
        List<LearningTag> tags = requested == null ? List.of() : List.of(requested);
        if (requested == null && growthReader != null) {
            try {
                tags = growthReader.readFeedbackProfile(userId, Instant.now())
                        .map(LearnerFeedbackProfile::chronicWeakTags).orElse(List.of());
            } catch (RuntimeException ignored) {
                // 학습 리포트가 없어도 기존 추천은 제공한다.
            }
        }
        return new PracticeTargets(tags, requested != null, reviews == null ? List.of() : reviews.candidates(userId));
    }

    public DailyPromptRecommendationDto recommend(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String rawGuestId
    ) {
        return recommend(difficulty, currentUserId, rawGuestId, List.of());
    }

    public DailyPromptRecommendationDto recommend(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String rawGuestId,
            List<String> excludePromptIds
    ) {
        String guestId = GuestIdentitySupport.normalizeGuestId(rawGuestId);
        var targets = targets(currentUserId, null);
        promptRecommendationTimingRecorder.beginTrace(
                "DAILY",
                difficulty,
                currentUserId,
                guestId,
                excludePromptIds == null ? 0 : excludePromptIds.size()
        );
        return timedRecommendation(() -> {
            long phaseStartedAtNanos = System.nanoTime();
            RecommendationComputation computation = computeRecommendation(
                    difficulty,
                    currentUserId,
                    guestId,
                    excludePromptIds, targets
            );
            promptRecommendationTimingRecorder.recordPhase(
                    "compute_total",
                    elapsedMs(phaseStartedAtNanos),
                    null,
                    computation.items().size(),
                    computation.fallbackUsed(),
                    Map.of("legacyPromptCount", computation.legacyPrompts().size())
            );

            phaseStartedAtNanos = System.nanoTime();
            withExposureWriteLock(currentUserId, guestId, () ->
                    saveExposureLogs(computation.today(), difficulty, currentUserId, guestId, computation.items()));
            promptRecommendationTimingRecorder.recordPhase(
                    "save_exposures",
                    elapsedMs(phaseStartedAtNanos),
                    null,
                    computation.items().size(),
                    computation.fallbackUsed(),
                    null
            );

            return new DailyPromptRecommendationDto(
                    computation.today().toString(),
                    difficulty,
                    computation.snapshot().userState().name(),
                    computation.fallbackUsed(),
                    computation.featured(),
                    computation.alternatives(),
                    computation.legacyPrompts()
            );
        });
    }

    public FeaturedDailyPromptDto recommendFeatured(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String rawGuestId
    ) {
        return recommendFeatured(difficulty, currentUserId, rawGuestId, null);
    }

    public FeaturedDailyPromptDto recommendFeatured(
            DailyDifficultyDto difficulty, Long currentUserId, String rawGuestId, String weakTag
    ) {
        String guestId = GuestIdentitySupport.normalizeGuestId(rawGuestId);
        var targets = targets(currentUserId, WeaknessFit.parse(weakTag));
        promptRecommendationTimingRecorder.beginTrace("FEATURED", difficulty, currentUserId, guestId, 0);
        return timedRecommendation(() -> {
            long phaseStartedAtNanos = System.nanoTime();
            RecommendationComputation computation = computeRecommendation(
                    difficulty,
                    currentUserId,
                    guestId,
                    List.of(), targets
            );
            promptRecommendationTimingRecorder.recordPhase(
                    "compute_total",
                    elapsedMs(phaseStartedAtNanos),
                    null,
                    computation.featured() == null ? 0 : 1,
                    computation.fallbackUsed(),
                    Map.of("legacyPromptCount", computation.legacyPrompts().size())
            );

            phaseStartedAtNanos = System.nanoTime();
            if (!targets.directed() && computation.featured() != null) {
                withExposureWriteLock(currentUserId, guestId, () -> saveExposureLog(
                        computation.today(),
                        difficulty,
                        currentUserId,
                        guestId,
                        computation.featured(),
                        "PREPICK_FEATURED"
                ));
            }
            promptRecommendationTimingRecorder.recordPhase(
                    "save_featured_exposure",
                    elapsedMs(phaseStartedAtNanos),
                    null,
                    computation.featured() == null ? 0 : 1,
                    computation.fallbackUsed(),
                    null
            );

            return new FeaturedDailyPromptDto(
                    computation.today().toString(),
                    difficulty,
                    computation.snapshot().userState().name(),
                    computation.fallbackUsed(),
                    computation.featured()
            );
        });
    }

    private <T> T timedRecommendation(Supplier<T> work) {
        try {
            return transactions.execute(status -> {
                long started = System.nanoTime();
                try {
                    return work.get();
                } finally {
                    promptRecommendationTimingRecorder.recordPhase("total", elapsedMs(started));
                }
            });
        } finally {
            // afterCompletion 시점에도 연결이 남아 있을 수 있어 execute가 반환한 뒤에 로그를 저장한다.
            promptRecommendationTimingRecorder.clearTrace();
        }
    }

    List<PromptEntity> activePromptsForDifficulty(String difficulty) {
        return promptRepository.findAllActiveByDifficultyOrderByDisplayOrderAsc(normalizeKey(difficulty));
    }

    private RecommendationComputation computeRecommendation(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            List<String> excludePromptIds, PracticeTargets targets
    ) {
        LocalDate today = LocalDate.now(KOREA_ZONE);

        long phaseStartedAtNanos = System.nanoTime();
        List<PromptEntity> exactDifficultyPrompts = activePromptsForDifficulty(difficulty.name());
        promptRecommendationTimingRecorder.recordPhase(
                "difficulty_prompts",
                elapsedMs(phaseStartedAtNanos),
                exactDifficultyPrompts.size(),
                null,
                null,
                null
        );
        if (exactDifficultyPrompts.isEmpty()) {
            throw new IllegalStateException("No prompts found for difficulty " + difficulty.name());
        }

        Set<String> externallyExcludedPromptIds = normalizePromptIds(excludePromptIds);
        List<PromptEntity> availableDifficultyPrompts = exactDifficultyPrompts.stream()
                .filter(prompt -> !externallyExcludedPromptIds.contains(prompt.getId()))
                .toList();

        phaseStartedAtNanos = System.nanoTime();
        RecommendationSnapshot snapshot = buildSnapshot(exactDifficultyPrompts, today, currentUserId, guestId, targets);
        promptRecommendationTimingRecorder.recordPhase(
                "build_snapshot",
                elapsedMs(phaseStartedAtNanos),
                exactDifficultyPrompts.size(),
                null,
                null,
                Map.of(
                        "userState", snapshot.userState().name(),
                        "recentStartedLastSevenDays", snapshot.recentStartedLastSevenDays(),
                        "recentCompletedLastSevenDays", snapshot.recentCompletedLastSevenDays(),
                        "streakDays", snapshot.streakDays()
                )
        );
        phaseStartedAtNanos = System.nanoTime();
        Map<String, HintSignals> hintSignalsByPromptId = loadHintSignals(availableDifficultyPrompts, targets.expressions());
        promptRecommendationTimingRecorder.recordPhase(
                "load_hint_signals",
                elapsedMs(phaseStartedAtNanos),
                availableDifficultyPrompts.size(),
                hintSignalsByPromptId.size(),
                null,
                null
        );
        phaseStartedAtNanos = System.nanoTime();
        ScoredCandidate pinnedFeaturedCandidate = targets.directed() ? null : findPinnedFeaturedCandidate(
                today,
                difficulty,
                currentUserId,
                guestId,
                availableDifficultyPrompts,
                hintSignalsByPromptId,
                snapshot
        );
        promptRecommendationTimingRecorder.recordPhase(
                "find_pinned_featured",
                elapsedMs(phaseStartedAtNanos),
                availableDifficultyPrompts.size(),
                pinnedFeaturedCandidate == null ? 0 : 1,
                null,
                null
        );

        phaseStartedAtNanos = System.nanoTime();
        List<ScoredCandidate> strictCandidates = scoreCandidates(
                availableDifficultyPrompts,
                hintSignalsByPromptId,
                snapshot,
                false
        );
        promptRecommendationTimingRecorder.recordPhase(
                "score_strict",
                elapsedMs(phaseStartedAtNanos),
                availableDifficultyPrompts.size(),
                strictCandidates.size(),
                false,
                null
        );

        boolean fallbackUsed = false;
        List<ScoredCandidate> finalCandidates = strictCandidates;
        if (targets.directed() || strictCandidates.size() < MAX_RECOMMENDATIONS) {
            phaseStartedAtNanos = System.nanoTime();
            List<ScoredCandidate> relaxedCandidates = scoreCandidates(
                    availableDifficultyPrompts,
                    hintSignalsByPromptId,
                    snapshot,
                    true
            );
            if (targets.directed()) {
                // 약점 직행은 최근 노출된 질문도 포함하되 진행 중인 세션은 제외한다.
                relaxedCandidates.sort(Comparator.comparingInt(
                        (ScoredCandidate c) -> snapshot.fit(c.prompt()).points()).reversed());
                finalCandidates = relaxedCandidates;
            } else {
                finalCandidates = mergeCandidates(strictCandidates, relaxedCandidates);
            }
            fallbackUsed = finalCandidates.size() > strictCandidates.size();
            promptRecommendationTimingRecorder.recordPhase(
                    "score_relaxed",
                    elapsedMs(phaseStartedAtNanos),
                    availableDifficultyPrompts.size(),
                    relaxedCandidates.size(),
                    fallbackUsed,
                    Map.of("mergedCandidateCount", finalCandidates.size())
            );
        }

        phaseStartedAtNanos = System.nanoTime();
        List<PromptRecommendationItemDto> composedItems = composeRecommendationItems(
                finalCandidates,
                snapshot,
                pinnedFeaturedCandidate
        );
        promptRecommendationTimingRecorder.recordPhase(
                "compose_items",
                elapsedMs(phaseStartedAtNanos),
                finalCandidates.size(),
                composedItems.size(),
                fallbackUsed,
                null
        );
        PromptRecommendationItemDto featured = composedItems.isEmpty() ? null : composedItems.get(0);
        List<PromptRecommendationItemDto> alternatives = composedItems.size() <= 1
                ? List.of()
                : composedItems.subList(1, composedItems.size());
        List<PromptDto> legacyPrompts = composedItems.stream()
                .map(PromptRecommendationItemDto::prompt)
                .toList();

        return new RecommendationComputation(
                today,
                snapshot,
                fallbackUsed,
                composedItems,
                featured,
                alternatives,
                legacyPrompts
        );
    }

    private static long elapsedMs(long startedAtNanos) {
        return (System.nanoTime() - startedAtNanos) / 1_000_000;
    }

    @Transactional
    public void recordClick(String promptId, Long currentUserId, String rawGuestId) {
        findExposureForToday(promptId, currentUserId, rawGuestId)
                .ifPresent(exposure -> {
                    exposure.markClicked();
                    promptRecommendationExposureRepository.save(exposure);
                });
    }

    @Transactional
    public void recordStart(String promptId, Long currentUserId, String rawGuestId, String sessionId) {
        findExposureForToday(promptId, currentUserId, rawGuestId)
                .ifPresent(exposure -> {
                    exposure.markStartedSession(sessionId);
                    promptRecommendationExposureRepository.save(exposure);
                });
    }

    @Transactional
    public void recordComplete(String promptId, Long currentUserId, String rawGuestId, String sessionId) {
        findExposureForToday(promptId, currentUserId, rawGuestId)
                .ifPresent(exposure -> {
                    exposure.markCompletedSession(sessionId);
                    promptRecommendationExposureRepository.save(exposure);
                });
    }

    private RecommendationSnapshot buildSnapshot(
            List<PromptEntity> candidatePrompts,
            LocalDate today,
            Long currentUserId,
            String guestId, PracticeTargets targets
    ) {
        List<AnswerSessionEntity> recentSessions = loadRecentSessions(currentUserId, guestId);
        List<String> sessionIds = recentSessions.stream()
                .map(AnswerSessionEntity::getId)
                .toList();
        Map<String, List<AnswerAttemptEntity>> attemptsBySessionId = loadAttemptsBySessionId(sessionIds);

        Set<String> relatedPromptIds = new LinkedHashSet<>();
        for (PromptEntity prompt : candidatePrompts) {
            relatedPromptIds.add(prompt.getId());
        }
        for (AnswerSessionEntity session : recentSessions) {
            if (session.getPromptId() != null && !session.getPromptId().isBlank()) {
                relatedPromptIds.add(session.getPromptId());
            }
        }

        List<SavedExpressionEntity> savedExpressions = currentUserId == null
                ? List.of()
                : savedExpressionRepository.findTop50ByUserIdOrderByLastSavedAtDesc(currentUserId);
        for (SavedExpressionEntity savedExpression : savedExpressions) {
            if (savedExpression.getPromptId() != null && !savedExpression.getPromptId().isBlank()) {
                relatedPromptIds.add(savedExpression.getPromptId());
            }
        }

        for (var expression : targets.expressions()) {
            if (expression.getPromptId() != null) relatedPromptIds.add(expression.getPromptId());
        }
        Map<String, PromptEntity> promptsById = new LinkedHashMap<>();
        for (PromptEntity prompt : promptRepository.findAllById(relatedPromptIds)) {
            promptsById.put(prompt.getId(), prompt);
        }

        Map<String, LocalDate> lastCompletedPromptDates = new HashMap<>();
        Map<String, LocalDate> lastCompletedCategoryDates = new HashMap<>();
        Map<String, LocalDate> lastCompletedDetailDates = new HashMap<>();
        Set<String> inProgressPromptIds = new LinkedHashSet<>();
        Set<LocalDate> completedDates = new LinkedHashSet<>();
        long recentStartedLastSevenDays = 0;
        long recentCompletedLastSevenDays = 0;

        LocalDate sevenDaysAgo = today.minusDays(7);

        for (AnswerSessionEntity session : recentSessions) {
            LocalDate createdDate = toLocalDate(session.getCreatedAt());
            if (createdDate != null && !createdDate.isBefore(sevenDaysAgo)) {
                recentStartedLastSevenDays += 1;
            }

            if (session.getStatus() == SessionStatus.IN_PROGRESS) {
                inProgressPromptIds.add(session.getPromptId());
                continue;
            }

            LocalDate completedDate = toLocalDate(session.getUpdatedAt());
            if (completedDate == null) {
                continue;
            }

            completedDates.add(completedDate);
            if (!completedDate.isBefore(sevenDaysAgo)) {
                recentCompletedLastSevenDays += 1;
            }

            putIfLater(lastCompletedPromptDates, session.getPromptId(), completedDate);

            PromptEntity prompt = promptsById.get(session.getPromptId());
            if (prompt == null) {
                continue;
            }

            String categoryKey = normalizeKey(prompt.getTopicCategory());
            if (!categoryKey.isBlank()) {
                putIfLater(lastCompletedCategoryDates, categoryKey, completedDate);
            }

            String detailKey = normalizeKey(prompt.getTopicDetail());
            if (!detailKey.isBlank()) {
                putIfLater(lastCompletedDetailDates, detailKey, completedDate);
            }
        }

        Map<String, Integer> savedCategoryAffinity = new HashMap<>();
        Map<String, Integer> savedDifficultyAffinity = new HashMap<>();
        for (SavedExpressionEntity savedExpression : savedExpressions) {
            PromptEntity prompt = promptsById.get(savedExpression.getPromptId());
            if (prompt == null) {
                continue;
            }

            String categoryKey = normalizeKey(prompt.getTopicCategory());
            if (!categoryKey.isBlank()) {
                savedCategoryAffinity.merge(categoryKey, 1, Integer::sum);
            }

            String promptDifficulty = normalizeKey(prompt.getDifficulty());
            if (!promptDifficulty.isBlank()) {
                savedDifficultyAffinity.merge(promptDifficulty, 1, Integer::sum);
            }
        }

        Set<String> recentExposurePromptIds = loadRecentExposurePromptIds(today, currentUserId, guestId);
        double recentAverageWordCount = calculateRecentAverageWordCount(recentSessions, attemptsBySessionId);
        UserState userState = determineUserState(
                recentSessions,
                recentStartedLastSevenDays,
                recentCompletedLastSevenDays,
                recentAverageWordCount,
                completedDates,
                today
        );

        Set<String> reviewCategories = new HashSet<>();
        for (var expression : targets.expressions()) {
            var source = promptsById.get(expression.getPromptId());
            if (source != null) reviewCategories.add(normalizeKey(source.getTopicCategory()));
        }
        reviewCategories.remove("");
        Map<String, WeaknessFit> fits = new HashMap<>();
        if (!targets.tags().isEmpty()) {
            for (var prompt : candidatePrompts) {
                fits.put(prompt.getId(), WeaknessFit.best(prompt, promptTaskMetaSupport.toDto(prompt), targets.tags()));
            }
        }
        return new RecommendationSnapshot(
                fits, reviewCategories,
                today,
                userState,
                inProgressPromptIds,
                lastCompletedPromptDates,
                lastCompletedCategoryDates,
                lastCompletedDetailDates,
                recentExposurePromptIds,
                savedCategoryAffinity,
                savedDifficultyAffinity,
                recentAverageWordCount,
                recentStartedLastSevenDays,
                recentCompletedLastSevenDays,
                calculateStreakDays(completedDates, today)
        );
    }

    private List<AnswerSessionEntity> loadRecentSessions(Long currentUserId, String guestId) {
        List<AnswerSessionEntity> sessions;
        if (currentUserId != null) {
            sessions = answerSessionRepository.findTop40ByUserIdOrderByCreatedAtDesc(currentUserId);
        } else if (guestId != null) {
            sessions = answerSessionRepository.findTop40ByGuestIdOrderByCreatedAtDesc(guestId);
        } else {
            sessions = List.of();
        }
        return sessions;
    }

    private Map<String, List<AnswerAttemptEntity>> loadAttemptsBySessionId(List<String> sessionIds) {
        if (sessionIds.isEmpty()) {
            return Map.of();
        }

        Map<String, List<AnswerAttemptEntity>> attemptsBySessionId = new LinkedHashMap<>();
        for (AnswerAttemptEntity attempt : answerAttemptRepository.findBySessionIdInOrderByCreatedAtAsc(sessionIds)) {
            attemptsBySessionId.computeIfAbsent(attempt.getSessionId(), ignored -> new ArrayList<>())
                    .add(attempt);
        }
        return attemptsBySessionId;
    }

    private Map<String, HintSignals> loadHintSignals(List<PromptEntity> prompts, List<SavedExpressionEntity> expressions) {
        List<String> promptIds = prompts.stream()
                .map(PromptEntity::getId)
                .toList();
        if (promptIds.isEmpty()) {
            return Map.of();
        }

        Map<String, HintSignals.Builder> builders = new LinkedHashMap<>();
        var phrases = expressions.stream().map(e -> ExpressionMatcher.words(SavedExpressionDto.displayExpression(e))).toList();
        Map<String, HintSignals.Builder> byHint = new HashMap<>();
        for (PromptHintEntity hint : promptHintRepository.findAllByPromptIdInAndActiveTrueOrderByPromptIdAscDisplayOrderAsc(promptIds)) {
            var builder = builders.computeIfAbsent(hint.getPromptId(), ignored -> new HintSignals.Builder());
            builder.addHint(hint.getHintType());
            if (!phrases.isEmpty()) {
                byHint.put(hint.getId(), builder);
                builder.match(hint.getContent(), phrases);
            }
        }
        if (!byHint.isEmpty() && hintItems != null) {
            for (var item : hintItems.findAllByHintIdInAndActiveTrueOrderByDisplayOrderAsc(byHint.keySet())) {
                byHint.get(item.getHintId()).match(item.getContent(), phrases);
            }
        }

        Map<String, HintSignals> signalsByPromptId = new LinkedHashMap<>();
        for (String promptId : promptIds) {
            signalsByPromptId.put(promptId, builders.getOrDefault(promptId, new HintSignals.Builder()).build());
        }
        return signalsByPromptId;
    }

    private Set<String> loadRecentExposurePromptIds(LocalDate today, Long currentUserId, String guestId) {
        LocalDate recentSince = today.minusDays(3);
        List<PromptRecommendationExposureEntity> exposures = new ArrayList<>();
        if (currentUserId != null) {
            List<PromptRecommendationExposureEntity> userExposures = promptRecommendationExposureRepository
                    .findByUserIdAndRecommendedDateGreaterThanEqualOrderByShownAtDesc(currentUserId, recentSince);
            if (userExposures != null) {
                exposures.addAll(userExposures);
            }
        }
        if (guestId != null) {
            List<PromptRecommendationExposureEntity> guestExposures = promptRecommendationExposureRepository
                    .findByGuestIdAndRecommendedDateGreaterThanEqualOrderByShownAtDesc(guestId, recentSince);
            if (guestExposures != null) {
                exposures.addAll(guestExposures);
            }
        }

        return exposures.stream()
                .filter(exposure ->
                        !SLOT_PREPICK_FEATURED.equalsIgnoreCase(exposure.getSlotType())
                                || !today.equals(exposure.getRecommendedDate()))
                .map(PromptRecommendationExposureEntity::getPromptId)
                .collect(LinkedHashSet::new, Set::add, Set::addAll);
    }

    private ScoredCandidate findPinnedFeaturedCandidate(
            LocalDate today,
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            List<PromptEntity> exactDifficultyPrompts,
            Map<String, HintSignals> hintSignalsByPromptId,
            RecommendationSnapshot snapshot
    ) {
        PromptRecommendationExposureEntity pinnedExposure = findPinnedFeaturedExposureForToday(
                today,
                difficulty,
                currentUserId,
                guestId
        );
        if (pinnedExposure == null) {
            return null;
        }

        PromptEntity pinnedPrompt = exactDifficultyPrompts.stream()
                .filter(prompt -> prompt.getId().equals(pinnedExposure.getPromptId()))
                .findFirst()
                .orElse(null);
        if (pinnedPrompt == null) {
            return null;
        }

        LocalDate pinnedPromptCompletedDate = snapshot.lastCompletedPromptDates().get(pinnedPrompt.getId());
        if (today.equals(pinnedPromptCompletedDate)) {
            return null;
        }

        HintSignals hintSignals = hintSignalsByPromptId.getOrDefault(pinnedPrompt.getId(), HintSignals.EMPTY);
        CandidateFeatures features = buildFeatures(pinnedPrompt, hintSignals, snapshot);
        int startabilityScore = calculateStartabilityScore(pinnedPrompt, hintSignals);
        int freshnessScore = calculateFreshnessScore(pinnedPrompt, snapshot, features, true);
        int stateFitScore = calculateStateFitScore(pinnedPrompt, snapshot, features);
        int expressionReuseScore = calculateExpressionReuseScore(pinnedPrompt, snapshot, features, hintSignals);
        int growthFitScore = calculateGrowthFitScore(pinnedPrompt, snapshot, features);
        int repeatPenalty = calculateRepeatPenalty(pinnedPrompt, snapshot, true);
        int score = pinnedExposure.getScore() == null
                ? Math.max(0, 20 + startabilityScore + freshnessScore + stateFitScore + expressionReuseScore + growthFitScore - repeatPenalty)
                : pinnedExposure.getScore();

        RecommendationReason reason = buildPinnedReason(
                pinnedExposure.getReasonCode(),
                pinnedPrompt,
                snapshot,
                features,
                score
        );

        return new ScoredCandidate(
                pinnedPrompt,
                score,
                startabilityScore,
                freshnessScore,
                stateFitScore,
                expressionReuseScore,
                growthFitScore,
                repeatPenalty,
                features,
                reason
        );
    }

    private PromptRecommendationExposureEntity findPinnedFeaturedExposureForToday(
            LocalDate today,
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId
    ) {
        return loadExposuresForToday(today, currentUserId, guestId).stream()
                .filter(exposure -> difficulty.name().equalsIgnoreCase(exposure.getDifficulty()))
                .filter(exposure -> isPinnedFeaturedSlot(exposure.getSlotType()))
                .min(Comparator.comparing(PromptRecommendationExposureEntity::getShownAt))
                .orElse(null);
    }

    private boolean isPinnedFeaturedSlot(String slotType) {
        return SLOT_FEATURED.equalsIgnoreCase(slotType)
                || SLOT_PREPICK_FEATURED.equalsIgnoreCase(slotType);
    }

    private java.util.Optional<PromptRecommendationExposureEntity> findExposureForToday(
            String promptId,
            Long currentUserId,
            String rawGuestId
    ) {
        if (promptId == null || promptId.isBlank()) {
            return java.util.Optional.empty();
        }

        LocalDate today = LocalDate.now(KOREA_ZONE);
        String guestId = GuestIdentitySupport.normalizeGuestId(rawGuestId);
        return findOrStabilizePromptExposureForToday(today, promptId, currentUserId, guestId);
    }

    private java.util.Optional<PromptRecommendationExposureEntity> findOrStabilizePromptExposureForToday(
            LocalDate today,
            String promptId,
            Long currentUserId,
            String guestId
    ) {
        return findOrStabilizePromptExposureForToday(today, promptId, currentUserId, guestId, false);
    }

    private java.util.Optional<PromptRecommendationExposureEntity> findOrStabilizePromptExposureForToday(
            LocalDate today,
            String promptId,
            Long currentUserId,
            String guestId,
            boolean alreadyRetried
    ) {
        List<PromptRecommendationExposureEntity> exposures = loadPromptExposuresForToday(
                today,
                promptId,
                currentUserId,
                guestId
        );
        if (exposures.isEmpty()) {
            return java.util.Optional.empty();
        }

        PromptRecommendationExposureEntity canonical = exposures.get(0);
        List<PromptRecommendationExposureEntity> duplicatesToDelete = new ArrayList<>();

        for (int index = 1; index < exposures.size(); index += 1) {
            PromptRecommendationExposureEntity duplicate = exposures.get(index);
            if (isSameExposure(canonical, duplicate)) {
                continue;
            }
            duplicatesToDelete.add(duplicate);
        }

        return saveCanonicalAfterStabilization(
                today,
                promptId,
                currentUserId,
                guestId,
                canonical,
                duplicatesToDelete,
                alreadyRetried
        );
    }

    private java.util.Optional<PromptRecommendationExposureEntity> saveCanonicalAfterStabilization(
            LocalDate today,
            String promptId,
            Long currentUserId,
            String guestId,
            PromptRecommendationExposureEntity canonical,
            List<PromptRecommendationExposureEntity> duplicatesToDelete,
            boolean alreadyRetried
    ) {
        try {
            // 중복 행을 먼저 지워 DB에 반영한 뒤에 남길 행을 바꾼다. 남길 행을 먼저 바꿔 두면 이 flush가 그 UPDATE도
            // 함께 보내는데, Hibernate는 UPDATE를 DELETE보다 먼저 보내므로 게스트 행을 회원 것으로 바꾸는 UPDATE가
            // 아직 남은 회원 행과 유니크 키에서 충돌한다. 지운 행의 값은 메모리에 남아 있어 합칠 수 있다.
            if (!duplicatesToDelete.isEmpty()) {
                promptRecommendationExposureRepository.deleteAll(duplicatesToDelete);
                promptRecommendationExposureRepository.flush();
            }
            boolean changed = canonical.claimAuthenticatedUser(currentUserId);
            for (PromptRecommendationExposureEntity duplicate : duplicatesToDelete) {
                changed |= mergeDuplicateExposure(canonical, duplicate);
            }
            if (changed) {
                promptRecommendationExposureRepository.save(canonical);
            }
            return java.util.Optional.of(canonical);
        } catch (DataIntegrityViolationException exception) {
            if (alreadyRetried) {
                throw exception;
            }
            return findOrStabilizePromptExposureForToday(today, promptId, currentUserId, guestId, true);
        }
    }

    private List<PromptRecommendationExposureEntity> loadExposuresForToday(
            LocalDate today,
            Long currentUserId,
            String guestId
    ) {
        List<PromptRecommendationExposureEntity> exposures = new ArrayList<>();

        if (currentUserId != null) {
            List<PromptRecommendationExposureEntity> userExposures = promptRecommendationExposureRepository
                    .findByUserIdAndRecommendedDateOrderByShownAtAsc(currentUserId, today);
            addDistinctExposures(exposures, userExposures);
        }

        if (guestId != null && !guestId.isBlank()) {
            List<PromptRecommendationExposureEntity> guestExposures = promptRecommendationExposureRepository
                    .findByGuestIdAndRecommendedDateOrderByShownAtAsc(guestId, today);
            addDistinctExposures(exposures, guestExposures);
        }

        exposures.sort(Comparator.comparing(PromptRecommendationExposureEntity::getShownAt));
        return exposures;
    }

    private List<PromptRecommendationExposureEntity> loadPromptExposuresForToday(
            LocalDate today,
            String promptId,
            Long currentUserId,
            String guestId
    ) {
        if (promptId == null || promptId.isBlank()) {
            return List.of();
        }

        List<PromptRecommendationExposureEntity> exposures = new ArrayList<>();

        if (currentUserId != null) {
            List<PromptRecommendationExposureEntity> userExposures = promptRecommendationExposureRepository
                    .findByUserIdAndPromptIdAndRecommendedDateOrderByShownAtAsc(currentUserId, promptId, today);
            addDistinctExposures(exposures, userExposures);
        }

        if (guestId != null && !guestId.isBlank()) {
            List<PromptRecommendationExposureEntity> guestExposures = promptRecommendationExposureRepository
                    .findByGuestIdAndPromptIdAndRecommendedDateOrderByShownAtAsc(guestId, promptId, today);
            addDistinctExposures(exposures, guestExposures);
        }

        exposures.sort(Comparator.comparing(PromptRecommendationExposureEntity::getShownAt));
        return exposures;
    }

    private void addDistinctExposures(
            List<PromptRecommendationExposureEntity> target,
            List<PromptRecommendationExposureEntity> source
    ) {
        if (source == null || source.isEmpty()) {
            return;
        }

        for (PromptRecommendationExposureEntity exposure : source) {
            if (exposure == null) {
                continue;
            }
            boolean alreadyAdded = target.stream()
                    .anyMatch(existing -> isSameExposure(existing, exposure));
            if (!alreadyAdded) {
                target.add(exposure);
            }
        }
    }

    private boolean isSameExposure(
            PromptRecommendationExposureEntity left,
            PromptRecommendationExposureEntity right
    ) {
        if (left == right) {
            return true;
        }
        if (left == null || right == null) {
            return false;
        }
        Long leftId = left.getId();
        Long rightId = right.getId();
        return leftId != null && leftId.equals(rightId);
    }

    private boolean mergeDuplicateExposure(
            PromptRecommendationExposureEntity canonical,
            PromptRecommendationExposureEntity duplicate
    ) {
        boolean changed = false;

        changed |= canonical.updateShownAtIfEarlier(duplicate.getShownAt());
        changed |= canonical.updateClickedAtIfEarlier(duplicate.getClickedAt());
        changed |= canonical.adoptStartedSessionId(duplicate.getStartedSessionId());
        changed |= canonical.adoptCompletedSessionId(duplicate.getCompletedSessionId());
        changed |= mergeRecommendationMetadata(
                canonical,
                duplicate.getDifficulty(),
                duplicate.getSlotType(),
                duplicate.getReasonCode(),
                duplicate.getScore(),
                duplicate.getShownAt()
        );

        return changed;
    }

    private boolean mergeRecommendationMetadata(
            PromptRecommendationExposureEntity exposure,
            String difficulty,
            String slotType,
            String reasonCode,
            Integer score,
            Instant candidateShownAt
    ) {
        if (slotType == null || slotType.isBlank()) {
            return false;
        }

        int currentPriority = slotPriority(exposure.getSlotType());
        int candidatePriority = slotPriority(slotType);
        boolean shouldReplace = candidatePriority > currentPriority
                || (candidatePriority == currentPriority
                && candidateShownAt != null
                && exposure.getShownAt() != null
                && candidateShownAt.isAfter(exposure.getShownAt()));

        if (!shouldReplace) {
            return false;
        }

        return exposure.updateRecommendation(difficulty, slotType, reasonCode, score);
    }

    private int slotPriority(String slotType) {
        if (slotType == null || slotType.isBlank()) {
            return 0;
        }

        if (SLOT_FEATURED.equalsIgnoreCase(slotType)) {
            return 400;
        }
        if (SLOT_PREPICK_FEATURED.equalsIgnoreCase(slotType)) {
            return 350;
        }
        if ("FRESH_ALTERNATIVE".equalsIgnoreCase(slotType)) {
            return 230;
        }
        if ("GROWTH_ALTERNATIVE".equalsIgnoreCase(slotType)) {
            return 220;
        }
        if (slotType.toUpperCase(Locale.ROOT).startsWith("ALTERNATIVE")) {
            return 200;
        }
        return 100;
    }

    private double calculateRecentAverageWordCount(
            List<AnswerSessionEntity> recentSessions,
            Map<String, List<AnswerAttemptEntity>> attemptsBySessionId
    ) {
        if (recentSessions.isEmpty() || attemptsBySessionId.isEmpty()) {
            return 0;
        }

        int samples = 0;
        int totalWordCount = 0;
        for (AnswerSessionEntity session : recentSessions) {
            List<AnswerAttemptEntity> attempts = attemptsBySessionId.get(session.getId());
            if (attempts == null || attempts.isEmpty()) {
                continue;
            }

            AnswerAttemptEntity firstAttempt = attempts.get(0);
            int wordCount = countWords(firstAttempt.getAnswerText());
            if (wordCount <= 0) {
                continue;
            }

            totalWordCount += wordCount;
            samples += 1;
            if (samples >= 6) {
                break;
            }
        }

        if (samples == 0) {
            return 0;
        }
        return (double) totalWordCount / samples;
    }

    private UserState determineUserState(
            List<AnswerSessionEntity> recentSessions,
            long recentStartedLastSevenDays,
            long recentCompletedLastSevenDays,
            double recentAverageWordCount,
            Set<LocalDate> completedDates,
            LocalDate today
    ) {
        if (recentSessions.isEmpty()) {
            return UserState.NEW;
        }

        if (recentStartedLastSevenDays >= 2 && recentCompletedLastSevenDays == 0) {
            return UserState.RECOVERY;
        }

        long streakDays = calculateStreakDays(completedDates, today);
        if (recentCompletedLastSevenDays >= 4 && streakDays >= 2 && recentAverageWordCount >= 16) {
            return UserState.GROWTH;
        }

        if (recentCompletedLastSevenDays >= 1) {
            return UserState.STEADY;
        }

        if (recentSessions.size() <= 2) {
            return UserState.NEW;
        }
        return UserState.RECOVERY;
    }

    private long calculateStreakDays(Set<LocalDate> completedDates, LocalDate today) {
        if (completedDates.isEmpty()) {
            return 0;
        }

        LocalDate cursor = completedDates.contains(today) ? today : today.minusDays(1);
        long streak = 0;
        while (completedDates.contains(cursor)) {
            streak += 1;
            cursor = cursor.minusDays(1);
        }
        return streak;
    }

    private List<ScoredCandidate> scoreCandidates(
            List<PromptEntity> prompts,
            Map<String, HintSignals> hintSignalsByPromptId,
            RecommendationSnapshot snapshot,
            boolean relaxed
    ) {
        List<ScoredCandidate> candidates = new ArrayList<>();
        for (PromptEntity prompt : prompts) {
            HintSignals hintSignals = hintSignalsByPromptId.getOrDefault(prompt.getId(), HintSignals.EMPTY);
            ScoredCandidate candidate = scoreCandidate(prompt, hintSignals, snapshot, relaxed);
            if (candidate != null) {
                candidates.add(candidate);
            }
        }

        candidates.sort(Comparator
                .comparingInt(ScoredCandidate::score).reversed()
                .thenComparing(candidate -> candidate.prompt().getDisplayOrder()));
        return candidates;
    }

    private ScoredCandidate scoreCandidate(
            PromptEntity prompt,
            HintSignals hintSignals,
            RecommendationSnapshot snapshot,
            boolean relaxed
    ) {
        if (snapshot.inProgressPromptIds().contains(prompt.getId())) {
            return null;
        }

        int startabilityScore = calculateStartabilityScore(prompt, hintSignals);
        if (!relaxed
                && "A".equalsIgnoreCase(prompt.getDifficulty())
                && startabilityScore < 18) {
            return null;
        }

        LocalDate recentCompletedDate = snapshot.lastCompletedPromptDates().get(prompt.getId());
        if (!relaxed && isWithinDays(recentCompletedDate, snapshot.today(), 14)) {
            return null;
        }

        if (!relaxed && snapshot.recentExposurePromptIds().contains(prompt.getId())) {
            return null;
        }

        CandidateFeatures features = buildFeatures(prompt, hintSignals, snapshot);
        int freshnessScore = calculateFreshnessScore(prompt, snapshot, features, relaxed);
        int stateFitScore = calculateStateFitScore(prompt, snapshot, features);
        int expressionReuseScore = calculateExpressionReuseScore(prompt, snapshot, features, hintSignals);
        int growthFitScore = calculateGrowthFitScore(prompt, snapshot, features) + snapshot.fit(prompt).points();
        int repeatPenalty = calculateRepeatPenalty(prompt, snapshot, relaxed);
        int score = Math.max(
                0,
                20 + startabilityScore + freshnessScore + stateFitScore + expressionReuseScore + growthFitScore - repeatPenalty
        );

        var fit = snapshot.fit(prompt);
        RecommendationReason reason = fit.tag() == null ? selectReason(prompt, snapshot, features, score)
                : weaknessReason(fit.tag());
        return new ScoredCandidate(
                prompt,
                score,
                startabilityScore,
                freshnessScore,
                stateFitScore,
                expressionReuseScore,
                growthFitScore,
                repeatPenalty,
                features,
                reason
        );
    }

    private CandidateFeatures buildFeatures(
            PromptEntity prompt,
            HintSignals hintSignals,
            RecommendationSnapshot snapshot
    ) {
        int requiredSlotCount = countRequiredSlots(prompt);
        int optionalSlotCount = countOptionalSlots(prompt);
        String categoryKey = normalizeKey(prompt.getTopicCategory());
        String detailKey = normalizeKey(prompt.getTopicDetail());

        boolean quickStart = hintSignals.hasStarter() || hintSignals.hasStructure();
        boolean easyToAddReason = hasSlot(prompt, "REASON");
        boolean easyToAddExample = hasSlot(prompt, "EXAMPLE");
        boolean timeMarkerFriendly = hasSlot(prompt, "TIME_OR_PLACE");
        boolean freshTopic = !snapshot.lastCompletedDetailDates().containsKey(detailKey);
        boolean categoryBalance = !snapshot.lastCompletedCategoryDates().containsKey(categoryKey);
        boolean recoverySafe = requiredSlotCount <= 2 && (quickStart || questionWordCount(prompt) <= 18);
        boolean streakKeeper = snapshot.streakDays() >= 2 && snapshot.recentCompletedLastSevenDays() >= 2;
        boolean reuseSavedCategory = snapshot.savedCategoryAffinity().getOrDefault(categoryKey, 0) > 0;
        boolean growthFriendly = hintSignals.hasDetail() || easyToAddExample || optionalSlotCount >= 2;
        boolean lowPressureValid = requiredSlotCount <= 2 && questionWordCount(prompt) <= 18;
        boolean saveableOutput = hintSignals.hasLinker() || hintSignals.hasDetail() || hintSignals.totalHints() >= 3;

        return new CandidateFeatures(
                quickStart,
                easyToAddReason,
                easyToAddExample,
                timeMarkerFriendly,
                freshTopic,
                categoryBalance,
                recoverySafe,
                streakKeeper,
                reuseSavedCategory,
                growthFriendly,
                lowPressureValid,
                saveableOutput,
                requiredSlotCount,
                optionalSlotCount,
                categoryKey,
                detailKey
        );
    }

    private int calculateStartabilityScore(PromptEntity prompt, HintSignals hintSignals) {
        int score = 8;
        if (hintSignals.hasStarter()) {
            score += 12;
        }
        if (hintSignals.hasStructure()) {
            score += 8;
        }
        if (hintSignals.hasDetail()) {
            score += 4;
        }
        if (hintSignals.hasLinker()) {
            score += 3;
        }
        if (promptCoachProfileSupport.toDto(prompt) != null
                && promptCoachProfileSupport.toDto(prompt).starterStyle() != null
                && !promptCoachProfileSupport.toDto(prompt).starterStyle().isBlank()) {
            score += 5;
        }

        int requiredSlotCount = countRequiredSlots(prompt);
        if (requiredSlotCount <= 1) {
            score += 8;
        } else if (requiredSlotCount == 2) {
            score += 5;
        } else if (requiredSlotCount >= 4) {
            score -= 4;
        }

        int questionWordCount = questionWordCount(prompt);
        if (questionWordCount <= 12) {
            score += 6;
        } else if (questionWordCount <= 18) {
            score += 3;
        } else if (questionWordCount >= 26) {
            score -= 5;
        }

        return Math.max(0, Math.min(score, 40));
    }

    private int calculateFreshnessScore(
            PromptEntity prompt,
            RecommendationSnapshot snapshot,
            CandidateFeatures features,
            boolean relaxed
    ) {
        int score = 0;
        if (features.freshTopic()) {
            score += 10;
        }
        if (features.categoryBalance()) {
            score += 6;
        }
        if (!relaxed && !snapshot.recentExposurePromptIds().contains(prompt.getId())) {
            score += 4;
        }
        return score;
    }

    private int calculateStateFitScore(
            PromptEntity prompt,
            RecommendationSnapshot snapshot,
            CandidateFeatures features
    ) {
        return switch (snapshot.userState()) {
            case NEW -> (features.quickStart() ? 8 : 2) + (features.lowPressureValid() ? 6 : 0);
            case RECOVERY -> (features.recoverySafe() ? 12 : 1) + (features.quickStart() ? 4 : 0);
            case STEADY -> (features.categoryBalance() ? 6 : 2) + (features.growthFriendly() ? 4 : 0);
            case GROWTH -> (features.growthFriendly() ? 8 : 2) + (features.freshTopic() ? 4 : 0);
        };
    }

    private int calculateExpressionReuseScore(
            PromptEntity prompt,
            RecommendationSnapshot snapshot,
            CandidateFeatures features, HintSignals hints
    ) {
        int score = 0;
        if (features.reuseSavedCategory()) {
            score += Math.min(10, snapshot.savedCategoryAffinity().getOrDefault(features.categoryKey(), 0) * 4);
        }

        score += Math.min(3, snapshot.savedDifficultyAffinity().getOrDefault(normalizeKey(prompt.getDifficulty()), 0));
        int bonus = hints.reviewMatch() ? 3 : snapshot.reviewCategories().contains(features.categoryKey()) ? 1 : 0;
        return Math.min(13, score + bonus);
    }

    private int calculateGrowthFitScore(
            PromptEntity prompt,
            RecommendationSnapshot snapshot,
            CandidateFeatures features
    ) {
        if (snapshot.userState() == UserState.NEW || snapshot.userState() == UserState.RECOVERY) {
            return features.easyToAddReason() ? 3 : 0;
        }

        int score = 0;
        if (features.growthFriendly()) {
            score += 6;
        }
        if (features.easyToAddExample()) {
            score += 3;
        }
        if (features.timeMarkerFriendly()) {
            score += 2;
        }
        return score;
    }

    private int calculateRepeatPenalty(
            PromptEntity prompt,
            RecommendationSnapshot snapshot,
            boolean relaxed
    ) {
        int penalty = 0;
        if (isWithinDays(snapshot.lastCompletedDetailDates().get(normalizeKey(prompt.getTopicDetail())), snapshot.today(), 7)) {
            penalty += 10;
        }
        if (isWithinDays(snapshot.lastCompletedCategoryDates().get(normalizeKey(prompt.getTopicCategory())), snapshot.today(), 3)) {
            penalty += 6;
        }
        if (relaxed && isWithinDays(snapshot.lastCompletedPromptDates().get(prompt.getId()), snapshot.today(), 14)) {
            penalty += 18;
        }
        if (relaxed && snapshot.recentExposurePromptIds().contains(prompt.getId())) {
            penalty += 12;
        }
        return penalty;
    }

    private RecommendationReason selectReason(
            PromptEntity prompt,
            RecommendationSnapshot snapshot,
            CandidateFeatures features,
            int score
    ) {
        List<String> facts = new ArrayList<>();

        if (snapshot.userState() == UserState.RECOVERY && features.recoverySafe()) {
            facts.add("recent-completion-drop");
            facts.add("required-slots<=2");
            return new RecommendationReason(
                    "RECOVERY_SAFE",
                    "Recent loops stopped mid-way, so this is a safer question to restart your rhythm without extra pressure.",
                    facts
            );
        }

        if (features.reuseSavedCategory()) {
            facts.add("saved-category-match");
            facts.add("saved-count=" + snapshot.savedCategoryAffinity().getOrDefault(features.categoryKey(), 0));
            return new RecommendationReason(
                    "REUSE_SAVED_EXPRESSION",
                    "This question fits the expressions you recently saved, so it is a good chance to reuse what you learned in a new answer.",
                    facts
            );
        }

        if (snapshot.recentAverageWordCount() > 0 && snapshot.recentAverageWordCount() < 16 && features.easyToAddReason()) {
            facts.add("recent-average-words<16");
            facts.add("reason-slot-available");
            return new RecommendationReason(
                    "ONE_REASON_UP",
                    "Your recent answers were on the shorter side, and this prompt gets better fast when you add just one clear reason.",
                    facts
            );
        }

        if (features.timeMarkerFriendly()) {
            facts.add("time-or-place-slot");
            return new RecommendationReason(
                    "TIME_MARKER_REUSE",
                    "Time or place phrases fit naturally here, so it is an easy question for practicing expressions like usually, after lunch, or at home.",
                    facts
            );
        }

        if (features.freshTopic()) {
            facts.add("topic-detail-not-used-in-7d");
            return new RecommendationReason(
                    "TOPIC_FRESH",
                    "You have not written on this topic recently, so it should feel fresher and easier to start today.",
                    facts
            );
        }

        if (snapshot.streakDays() >= 2 && features.lowPressureValid()) {
            facts.add("streak-days=" + snapshot.streakDays());
            facts.add("low-pressure-valid");
            return new RecommendationReason(
                    "STREAK_KEEPER",
                    "Your recent completion flow looks steady, and this is a strong low-friction question for keeping that streak alive today.",
                    facts
            );
        }

        if (features.growthFriendly() && (snapshot.userState() == UserState.STEADY || snapshot.userState() == UserState.GROWTH)) {
            facts.add("growth-friendly");
            facts.add("score=" + score);
            return new RecommendationReason(
                    "HALF_STEP_GROWTH",
                    "This prompt lets you go half a step further by adding detail or an example without feeling like a full difficulty jump.",
                    facts
            );
        }

        if (features.easyToAddExample()) {
            facts.add("example-slot-available");
            return new RecommendationReason(
                    "ADD_EXAMPLE",
                    "One short example fits naturally in this question, so your answer can become richer without getting much longer.",
                    facts
            );
        }

        if (features.quickStart()) {
            facts.add("starter-or-structure-hint");
            return new RecommendationReason(
                    "QUICK_START",
                    "This prompt gives you a clearer way to open the first sentence, so you can start writing before overthinking it.",
                    facts
            );
        }

        if (features.categoryBalance()) {
            facts.add("recent-category-balance");
            return new RecommendationReason(
                    "CATEGORY_BALANCE",
                    "You have been writing in a similar lane recently, so this question helps widen the rhythm with a different category.",
                    facts
            );
        }

        if (features.lowPressureValid()) {
            facts.add("required-slots<=2");
            return new RecommendationReason(
                    "LOW_PRESSURE_VALID",
                    "This question still works even with a short answer, which makes it a good option for days when you want to begin without pressure.",
                    facts
            );
        }

        if (features.saveableOutput()) {
            facts.add("hint-rich");
            return new RecommendationReason(
                    "SAVEABLE_OUTPUT",
                    "This prompt tends to produce reusable phrases and connectors, so it is a good one for collecting expressions after you write.",
                    facts
            );
        }

        return new RecommendationReason(
                "TRANSFER_PRACTICE",
                "This question is good for moving familiar expressions into a slightly different context, which builds real usage rather than repetition.",
                List.of("default-transfer-practice")
        );
    }

    private List<ScoredCandidate> mergeCandidates(
            List<ScoredCandidate> strictCandidates,
            List<ScoredCandidate> relaxedCandidates
    ) {
        Map<String, ScoredCandidate> merged = new LinkedHashMap<>();
        for (ScoredCandidate candidate : strictCandidates) {
            merged.put(candidate.prompt().getId(), candidate);
        }
        for (ScoredCandidate candidate : relaxedCandidates) {
            merged.putIfAbsent(candidate.prompt().getId(), candidate);
            if (merged.size() >= MAX_RECOMMENDATIONS * 2) {
                break;
            }
        }
        return List.copyOf(merged.values());
    }

    private List<PromptRecommendationItemDto> composeRecommendationItems(
            List<ScoredCandidate> candidates,
            RecommendationSnapshot snapshot,
            ScoredCandidate pinnedFeaturedCandidate
    ) {
        if (candidates.isEmpty() && pinnedFeaturedCandidate == null) {
            return List.of();
        }

        List<PromptRecommendationItemDto> items = new ArrayList<>();
        List<ScoredCandidate> remaining = new ArrayList<>(candidates);

        ScoredCandidate featured;
        if (pinnedFeaturedCandidate != null) {
            featured = pinnedFeaturedCandidate;
            remaining.removeIf(candidate -> samePrompt(candidate, pinnedFeaturedCandidate));
        } else {
            featured = remaining.remove(0);
        }
        items.add(toItem(featured, SLOT_FEATURED));

        ScoredCandidate freshAlternative = pickAlternative(
                remaining,
                List.of(featured),
                candidate -> !sameCategory(candidate, featured)
        );
        if (freshAlternative != null) {
            items.add(toItem(freshAlternative, "FRESH_ALTERNATIVE"));
            remaining.remove(freshAlternative);
        }

        ScoredCandidate growthAlternative = pickAlternative(
                remaining,
                items.stream().map(item -> findCandidateByPromptId(candidates, item.prompt().id())).toList(),
                snapshot.userState() == UserState.NEW || snapshot.userState() == UserState.RECOVERY
                        ? candidate -> candidate.features().lowPressureValid()
                        : candidate -> candidate.features().growthFriendly()
        );
        if (growthAlternative != null) {
            items.add(toItem(growthAlternative, "GROWTH_ALTERNATIVE"));
            remaining.remove(growthAlternative);
        }

        for (ScoredCandidate candidate : remaining) {
            if (items.size() >= MAX_RECOMMENDATIONS) {
                break;
            }
            items.add(toItem(candidate, "ALTERNATIVE"));
        }

        return items;
    }

    private ScoredCandidate findCandidateByPromptId(Collection<ScoredCandidate> candidates, String promptId) {
        for (ScoredCandidate candidate : candidates) {
            if (candidate.prompt().getId().equals(promptId)) {
                return candidate;
            }
        }
        return null;
    }

    private ScoredCandidate pickAlternative(
            List<ScoredCandidate> candidates,
            List<ScoredCandidate> selected,
            java.util.function.Predicate<ScoredCandidate> preferredPredicate
    ) {
        for (ScoredCandidate candidate : candidates) {
            if (selected.contains(candidate)) {
                continue;
            }
            if (preferredPredicate.test(candidate) && selected.stream().noneMatch(existing -> samePrompt(existing, candidate))) {
                return candidate;
            }
        }
        for (ScoredCandidate candidate : candidates) {
            if (selected.contains(candidate)) {
                continue;
            }
            if (selected.stream().noneMatch(existing -> samePrompt(existing, candidate))) {
                return candidate;
            }
        }
        return null;
    }

    private boolean samePrompt(ScoredCandidate left, ScoredCandidate right) {
        if (left == null || right == null) {
            return false;
        }
        return left.prompt().getId().equals(right.prompt().getId());
    }

    private boolean sameCategory(ScoredCandidate left, ScoredCandidate right) {
        if (left == null || right == null) {
            return false;
        }
        return left.features().categoryKey().equals(right.features().categoryKey());
    }

    private PromptRecommendationItemDto toItem(ScoredCandidate candidate, String slot) {
        return new PromptRecommendationItemDto(
                slot,
                toPromptDto(candidate.prompt()),
                candidate.reason().code(),
                candidate.reason().code().startsWith("WEAK_") ? candidate.reason().text()
                        : translateReasonText(candidate.reason().text()),
                candidate.reason().facts(),
                candidate.score()
        );
    }

    private void saveExposureLogs(
            LocalDate today,
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            List<PromptRecommendationItemDto> items
    ) {
        if (items.isEmpty() || !hasExposureSubject(currentUserId, guestId)) {
            return;
        }

        for (PromptRecommendationItemDto item : items) {
            PromptRecommendationExposureEntity exposure = findOrStabilizePromptExposureForToday(
                    today,
                    item.prompt().id(),
                    currentUserId,
                    guestId
            ).orElse(null);
            if (exposure == null) {
                insertExposureIfAbsent(
                        today,
                        currentUserId,
                        guestId,
                        difficulty.name(),
                        item.prompt().id(),
                        item.slot(),
                        item.reasonCode(),
                        item.score()
                );
                continue;
            }

            if (mergeRecommendationMetadata(
                    exposure,
                    difficulty.name(),
                    item.slot(),
                    item.reasonCode(),
                    item.score(),
                    Instant.now()
            )) {
                persistExposure(today, currentUserId, guestId, exposure);
            }
        }
    }

    private void saveExposureLog(
            LocalDate today,
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            PromptRecommendationItemDto item,
            String slotType
    ) {
        if (!hasExposureSubject(currentUserId, guestId)) {
            return;
        }

        PromptRecommendationExposureEntity exposure = findOrStabilizePromptExposureForToday(
                today,
                item.prompt().id(),
                currentUserId,
                guestId
        ).orElse(null);
        if (exposure == null) {
            insertExposureIfAbsent(
                    today,
                    currentUserId,
                    guestId,
                    difficulty.name(),
                    item.prompt().id(),
                    slotType,
                    item.reasonCode(),
                    item.score()
            );
            return;
        }

        if (mergeRecommendationMetadata(
                exposure,
                difficulty.name(),
                slotType,
                item.reasonCode(),
                item.score(),
                Instant.now()
        )) {
            persistExposure(today, currentUserId, guestId, exposure);
        }
    }

    // 같은 사용자의 추천 요청이 동시에 노출 행을 넣으면, 같은 유니크 키를 기다리던 트랜잭션끼리 잠금을 올리다 교착 상태가 된다.
    // 이름 잠금으로 같은 사용자의 노출 쓰기를 한 번에 하나씩 실행한다. 잠금을 못 얻으면 그냥 진행한다.
    private void withExposureWriteLock(Long currentUserId, String guestId, Runnable writes) {
        if (!hasExposureSubject(currentUserId, guestId)) {
            return;
        }
        String lockName = currentUserId != null
                ? EXPOSURE_WRITE_LOCK_PREFIX + "user:" + currentUserId
                : EXPOSURE_WRITE_LOCK_PREFIX + "guest:" + Integer.toHexString(guestId.hashCode());
        boolean locked = Long.valueOf(1L).equals(
                promptRecommendationExposureRepository.acquireWriteLock(lockName, EXPOSURE_WRITE_LOCK_TIMEOUT_SECONDS)
        );
        try {
            writes.run();
        } finally {
            if (locked) {
                promptRecommendationExposureRepository.releaseWriteLock(lockName);
            }
        }
    }

    // 홈 화면처럼 같은 사용자의 추천 요청이 동시에 들어오면 모두 "행 없음"을 보고 같은 행을 넣으려 한다.
    // 엔티티 save로 넣으면 진 쪽이 유니크 키 위반 뒤 세션이 깨져 500이 되므로, DB에서 원자적으로 넣고 이미 있으면 메타데이터만 합친다.
    // 다른 트랜잭션이 막 커밋한 행은 현재 트랜잭션의 읽기 스냅숏에 안 보일 수 있는데, 그때는 그 요청이 기록한 행을 그대로 둔다.
    private void insertExposureIfAbsent(
            LocalDate today,
            Long currentUserId,
            String guestId,
            String difficulty,
            String promptId,
            String slotType,
            String reasonCode,
            Integer score
    ) {
        Instant shownAt = Instant.now();
        promptRecommendationExposureRepository.insertIfAbsent(
                today,
                currentUserId,
                guestId,
                difficulty,
                promptId,
                slotType,
                reasonCode,
                score,
                shownAt
        );
        findOrStabilizePromptExposureForToday(today, promptId, currentUserId, guestId)
                .filter(exposure -> mergeRecommendationMetadata(
                        exposure,
                        difficulty,
                        slotType,
                        reasonCode,
                        score,
                        shownAt
                ))
                .ifPresent(exposure -> persistExposure(today, currentUserId, guestId, exposure));
    }

    private void persistExposure(
            LocalDate today,
            Long currentUserId,
            String guestId,
            PromptRecommendationExposureEntity exposure
    ) {
        persistExposure(today, currentUserId, guestId, exposure, false);
    }

    private void persistExposure(
            LocalDate today,
            Long currentUserId,
            String guestId,
            PromptRecommendationExposureEntity exposure,
            boolean alreadyRetried
    ) {
        if (!hasExposureSubject(currentUserId, guestId)) {
            return;
        }

        try {
            promptRecommendationExposureRepository.save(exposure);
        } catch (DataIntegrityViolationException exception) {
            if (alreadyRetried) {
                throw exception;
            }

            PromptRecommendationExposureEntity canonical = findOrStabilizePromptExposureForToday(
                    today,
                    exposure.getPromptId(),
                    currentUserId,
                    guestId,
                    true
            ).orElseThrow(() -> exception);

            boolean changed = false;
            changed |= canonical.claimAuthenticatedUser(currentUserId);
            changed |= canonical.updateShownAtIfEarlier(exposure.getShownAt());
            changed |= canonical.updateClickedAtIfEarlier(exposure.getClickedAt());
            changed |= canonical.adoptStartedSessionId(exposure.getStartedSessionId());
            changed |= canonical.adoptCompletedSessionId(exposure.getCompletedSessionId());
            changed |= mergeRecommendationMetadata(
                    canonical,
                    exposure.getDifficulty(),
                    exposure.getSlotType(),
                    exposure.getReasonCode(),
                    exposure.getScore(),
                    exposure.getShownAt()
            );

            if (changed) {
                persistExposure(today, currentUserId, guestId, canonical, true);
            }
        }
    }

    private boolean hasExposureSubject(Long currentUserId, String guestId) {
        return currentUserId != null || (guestId != null && !guestId.isBlank());
    }

    private RecommendationReason weaknessReason(LearningTag tag) {
        return new RecommendationReason("WEAK_" + tag.name(),
                "‘" + tag.label + "’ 연습에 좋은 질문이에요.", List.of(tag.name()));
    }

    private RecommendationReason buildPinnedReason(
            String reasonCode,
            PromptEntity prompt,
            RecommendationSnapshot snapshot,
            CandidateFeatures features,
            int score
    ) {
        String normalizedReasonCode = reasonCode == null ? "" : reasonCode.trim();
        if (normalizedReasonCode.startsWith("WEAK_")) {
            var tag = WeaknessFit.parse(normalizedReasonCode.substring(5));
            if (tag != null) return weaknessReason(tag);
        }
        String englishReasonText = reasonTextForCode(normalizedReasonCode);
        if (englishReasonText != null) {
            return new RecommendationReason(normalizedReasonCode, englishReasonText, List.of("pinned-featured"));
        }

        RecommendationReason fallbackReason = selectReason(prompt, snapshot, features, score);
        if (normalizedReasonCode.isBlank()) {
            return fallbackReason;
        }
        return new RecommendationReason(normalizedReasonCode, fallbackReason.text(), List.of("pinned-featured"));
    }

    private String reasonTextForCode(String reasonCode) {
        return switch (reasonCode == null ? "" : reasonCode.trim()) {
            case "RECOVERY_SAFE" ->
                    "Recent loops stopped mid-way, so this is a safer question to restart your rhythm without extra pressure.";
            case "REUSE_SAVED_EXPRESSION" ->
                    "This question fits the expressions you recently saved, so it is a good chance to reuse what you learned in a new answer.";
            case "ONE_REASON_UP" ->
                    "Your recent answers were on the shorter side, and this prompt gets better fast when you add just one clear reason.";
            case "TIME_MARKER_REUSE" ->
                    "Time or place phrases fit naturally here, so it is an easy question for practicing expressions like usually, after lunch, or at home.";
            case "TOPIC_FRESH" ->
                    "You have not written on this topic recently, so it should feel fresher and easier to start today.";
            case "STREAK_KEEPER" ->
                    "Your recent completion flow looks steady, and this is a strong low-friction question for keeping that streak alive today.";
            case "HALF_STEP_GROWTH" ->
                    "This prompt lets you go half a step further by adding detail or an example without feeling like a full difficulty jump.";
            case "ADD_EXAMPLE" ->
                    "One short example fits naturally in this question, so your answer can become richer without getting much longer.";
            case "QUICK_START" ->
                    "This prompt gives you a clearer way to open the first sentence, so you can start writing before overthinking it.";
            case "CATEGORY_BALANCE" ->
                    "You have been writing in a similar lane recently, so this question helps widen the rhythm with a different category.";
            case "LOW_PRESSURE_VALID" ->
                    "This question still works even with a short answer, which makes it a good option for days when you want to begin without pressure.";
            case "SAVEABLE_OUTPUT" ->
                    "This prompt tends to produce reusable phrases and connectors, so it is a good one for collecting expressions after you write.";
            case "TRANSFER_PRACTICE" ->
                    "This question is good for moving familiar expressions into a slightly different context, which builds real usage rather than repetition.";
            default -> null;
        };
    }

    private PromptDto toPromptDto(PromptEntity prompt) {
        return new PromptDto(
                prompt.getId(),
                prompt.getTopic(),
                prompt.getTopicCategory(),
                prompt.getTopicDetail(),
                prompt.getDifficulty(),
                prompt.getQuestionEn(),
                prompt.getQuestionKo(),
                prompt.getTip(),
                promptCoachProfileSupport.toDto(prompt),
                promptTaskMetaSupport.toDto(prompt)
        );
    }

    private String translateReasonText(String englishText) {
        return switch (englishText) {
            case "Recent loops stopped mid-way, so this is a safer question to restart your rhythm without extra pressure." ->
                    "최근 루프를 중간에 멈춘 날이 있어서, 오늘은 부담 없이 리듬을 다시 붙이기 좋은 질문이에요.";
            case "This question fits the expressions you recently saved, so it is a good chance to reuse what you learned in a new answer." ->
                    "최근 저장한 표현과 잘 이어지는 질문이라, 배운 표현을 새로운 답변 안에서 다시 써 보기 좋아요.";
            case "Your recent answers were on the shorter side, and this prompt gets better fast when you add just one clear reason." ->
                    "최근 답이 조금 짧은 편이라, 이 질문은 이유 한 줄만 더해도 금방 답이 탄탄해져요.";
            case "Time or place phrases fit naturally here, so it is an easy question for practicing expressions like usually, after lunch, or at home." ->
                    "시간이나 장소 표현이 자연스럽게 붙는 질문이라 usually, after lunch, at home 같은 표현을 다시 써 보기 좋아요.";
            case "You have not written on this topic recently, so it should feel fresher and easier to start today." ->
                    "최근에는 다루지 않았던 주제라서, 오늘은 조금 더 새롭게 시작하기 좋아요.";
            case "Your recent completion flow looks steady, and this is a strong low-friction question for keeping that streak alive today." ->
                    "최근 완주 흐름이 안정적이라, 오늘도 끊기지 않게 이어 가기 좋은 질문이에요.";
            case "This prompt lets you go half a step further by adding detail or an example without feeling like a full difficulty jump." ->
                    "난이도를 확 올리지 않고도 디테일이나 예시를 한 단계 더 붙여 볼 수 있는 질문이에요.";
            case "One short example fits naturally in this question, so your answer can become richer without getting much longer." ->
                    "짧은 예시 한 줄만 붙여도 답이 더 풍부해지는 질문이라, 길게 쓰지 않아도 성장 포인트가 보여요.";
            case "This prompt gives you a clearer way to open the first sentence, so you can start writing before overthinking it." ->
                    "첫 문장을 열기 쉬운 질문이라, 오래 고민하지 않고 바로 쓰기 시작하기 좋아요.";
            case "You have been writing in a similar lane recently, so this question helps widen the rhythm with a different category." ->
                    "최근 비슷한 결의 질문이 많아서, 오늘은 다른 카테고리로 흐름을 넓혀 보기 좋아요.";
            case "This question still works even with a short answer, which makes it a good option for days when you want to begin without pressure." ->
                    "짧게 답해도 성립하는 질문이라, 부담 없이 일단 시작하고 싶은 날에 잘 맞아요.";
            case "This prompt tends to produce reusable phrases and connectors, so it is a good one for collecting expressions after you write." ->
                    "쓰고 나면 저장해 둘 만한 표현이나 연결어가 나올 가능성이 높아서, 표현 수집까지 이어 가기 좋아요.";
            default ->
                    "익숙한 표현을 조금 다른 문맥으로 옮겨 써 보기 좋은 질문이라, 반복이 아니라 실제 사용 연습에 잘 맞아요.";
        };
    }

    private int countRequiredSlots(PromptEntity prompt) {
        if (prompt.getTaskProfile() == null || prompt.getTaskProfile().getSlotAssignments() == null) {
            return 0;
        }
        int count = 0;
        for (var assignment : prompt.getTaskProfile().getSlotAssignments()) {
            if (assignment != null
                    && Boolean.TRUE.equals(assignment.getActive())
                    && "REQUIRED".equalsIgnoreCase(assignment.getSlotRole())) {
                count += 1;
            }
        }
        return count;
    }

    private int countOptionalSlots(PromptEntity prompt) {
        if (prompt.getTaskProfile() == null || prompt.getTaskProfile().getSlotAssignments() == null) {
            return 0;
        }
        int count = 0;
        for (var assignment : prompt.getTaskProfile().getSlotAssignments()) {
            if (assignment != null
                    && Boolean.TRUE.equals(assignment.getActive())
                    && "OPTIONAL".equalsIgnoreCase(assignment.getSlotRole())) {
                count += 1;
            }
        }
        return count;
    }

    private boolean hasSlot(PromptEntity prompt, String slotCode) {
        if (prompt.getTaskProfile() == null || prompt.getTaskProfile().getSlotAssignments() == null) {
            return false;
        }
        for (var assignment : prompt.getTaskProfile().getSlotAssignments()) {
            if (assignment == null || assignment.getSlot() == null || !Boolean.TRUE.equals(assignment.getActive())) {
                continue;
            }
            if (slotCode.equalsIgnoreCase(assignment.getSlot().getCode())) {
                return true;
            }
        }
        return false;
    }

    private int questionWordCount(PromptEntity prompt) {
        return countWords(prompt.getQuestionEn());
    }

    private int countWords(String value) {
        if (value == null || value.isBlank()) {
            return 0;
        }
        String[] tokens = value.trim().split("\\s+");
        int count = 0;
        for (String token : tokens) {
            if (!token.isBlank()) {
                count += 1;
            }
        }
        return count;
    }

    private boolean isWithinDays(LocalDate date, LocalDate today, int days) {
        return date != null && !date.isBefore(today.minusDays(days));
    }

    private LocalDate toLocalDate(Instant instant) {
        return instant == null ? null : instant.atZone(KOREA_ZONE).toLocalDate();
    }

    private void putIfLater(Map<String, LocalDate> target, String key, LocalDate candidate) {
        if (key == null || key.isBlank() || candidate == null) {
            return;
        }
        target.merge(key, candidate, (existing, incoming) -> incoming.isAfter(existing) ? incoming : existing);
    }

    private Set<String> normalizePromptIds(List<String> promptIds) {
        if (promptIds == null || promptIds.isEmpty()) {
            return Set.of();
        }

        return promptIds.stream()
                .filter(value -> value != null && !value.isBlank())
                .map(String::trim)
                .collect(LinkedHashSet::new, Set::add, Set::addAll);
    }

    private String normalizeKey(String value) {
        return value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
    }

    private enum UserState {
        NEW,
        RECOVERY,
        STEADY,
        GROWTH
    }

    private record RecommendationSnapshot(
            Map<String, WeaknessFit> fits, Set<String> reviewCategories,
            LocalDate today,
            UserState userState,
            Set<String> inProgressPromptIds,
            Map<String, LocalDate> lastCompletedPromptDates,
            Map<String, LocalDate> lastCompletedCategoryDates,
            Map<String, LocalDate> lastCompletedDetailDates,
            Set<String> recentExposurePromptIds,
            Map<String, Integer> savedCategoryAffinity,
            Map<String, Integer> savedDifficultyAffinity,
            double recentAverageWordCount,
            long recentStartedLastSevenDays,
            long recentCompletedLastSevenDays,
            long streakDays
    ) {
        WeaknessFit fit(PromptEntity prompt) {
            return fits.getOrDefault(prompt.getId(), WeaknessFit.NONE);
        }
    }

    private record RecommendationComputation(
            LocalDate today,
            RecommendationSnapshot snapshot,
            boolean fallbackUsed,
            List<PromptRecommendationItemDto> items,
            PromptRecommendationItemDto featured,
            List<PromptRecommendationItemDto> alternatives,
            List<PromptDto> legacyPrompts
    ) {
    }

    private record CandidateFeatures(
            boolean quickStart,
            boolean easyToAddReason,
            boolean easyToAddExample,
            boolean timeMarkerFriendly,
            boolean freshTopic,
            boolean categoryBalance,
            boolean recoverySafe,
            boolean streakKeeper,
            boolean reuseSavedCategory,
            boolean growthFriendly,
            boolean lowPressureValid,
            boolean saveableOutput,
            int requiredSlotCount,
            int optionalSlotCount,
            String categoryKey,
            String detailKey
    ) {
    }

    private record RecommendationReason(String code, String text, List<String> facts) {
    }

    private record ScoredCandidate(
            PromptEntity prompt,
            int score,
            int startabilityScore,
            int freshnessScore,
            int stateFitScore,
            int expressionReuseScore,
            int growthFitScore,
            int repeatPenalty,
            CandidateFeatures features,
            RecommendationReason reason
    ) {
    }

    private record HintSignals(
            boolean hasStarter,
            boolean hasStructure,
            boolean hasDetail,
            boolean hasLinker,
            int totalHints,
            boolean reviewMatch
    ) {
        private static final HintSignals EMPTY = new HintSignals(false, false, false, false, 0, false);

        private static final class Builder {
            private boolean hasStarter;
            private boolean hasStructure;
            private boolean hasDetail;
            private boolean hasLinker;
            private int totalHints;
            private boolean reviewMatch;

            private void match(String content, List<List<String>> phrases) {
                if (reviewMatch || content == null) return;
                var words = ExpressionMatcher.words(content);
                reviewMatch = phrases.stream().anyMatch(phrase -> ExpressionMatcher.contains(words, phrase));
            }

            private void addHint(String hintType) {
                String normalized = hintType == null ? "" : hintType.trim().toUpperCase(Locale.ROOT);
                if (normalized.isBlank()) {
                    return;
                }

                totalHints += 1;
                switch (normalized) {
                    case PromptHintItemSupport.HINT_TYPE_STARTER -> hasStarter = true;
                    case PromptHintItemSupport.HINT_TYPE_STRUCTURE -> hasStructure = true;
                    case PromptHintItemSupport.HINT_TYPE_DETAIL -> hasDetail = true;
                    case PromptHintItemSupport.HINT_TYPE_LINKER -> hasLinker = true;
                    default -> {
                    }
                }
            }

            private HintSignals build() {
                return new HintSignals(hasStarter, hasStructure, hasDetail, hasLinker, totalHints, reviewMatch);
            }
        }
    }
}
