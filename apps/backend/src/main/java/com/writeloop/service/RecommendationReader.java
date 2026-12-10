package com.writeloop.service;

import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptRecommendationItemDto;
import com.writeloop.persistence.AnswerAttemptEntity;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionEntity;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptHintRepository;
import com.writeloop.persistence.PromptRepository;
import com.writeloop.persistence.SavedExpressionEntity;
import com.writeloop.persistence.SavedExpressionRepository;
import com.writeloop.service.RecommendationScorer.HintSignals;
import com.writeloop.service.RecommendationScorer.RecommendationSnapshot;
import com.writeloop.service.RecommendationScorer.ScoredCandidate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
class RecommendationReader {

    private final PromptRepository promptRepository;
    private final PromptHintRepository promptHintRepository;
    private final AnswerSessionRepository answerSessionRepository;
    private final AnswerAttemptRepository answerAttemptRepository;
    private final SavedExpressionRepository savedExpressionRepository;
    private final RecommendationScorer scorer;
    private final RecommendationExposureService exposureService;
    private final PromptRecommendationTimingRecorder promptRecommendationTimingRecorder;

    private final SavedExpressionReviewPlan reviewPlan;
    private final com.writeloop.persistence.PromptHintItemRepository hintItems;

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public RecommendationComputation computeRecommendation(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            List<String> excludePromptIds
    ) {
        LocalDate today = LocalDate.now(TodayQuestionRecommendationService.KOREA_ZONE);

        long phaseStartedAtNanos = System.nanoTime();
        List<PromptEntity> exactDifficultyPrompts =
                promptRepository.findAllActiveByDifficultyOrderByDisplayOrderAsc(difficulty.name());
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
        RecommendationSnapshot snapshot = buildSnapshot(exactDifficultyPrompts, today, currentUserId, guestId);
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
        Map<String, HintSignals> hintSignalsByPromptId = loadHintSignals(availableDifficultyPrompts, snapshot);
        promptRecommendationTimingRecorder.recordPhase(
                "load_hint_signals",
                elapsedMs(phaseStartedAtNanos),
                availableDifficultyPrompts.size(),
                hintSignalsByPromptId.size(),
                null,
                null
        );
        phaseStartedAtNanos = System.nanoTime();
        ScoredCandidate pinnedFeaturedCandidate = scorer.scorePinnedFeatured(
                today,
                exposureService.findPinnedFeaturedExposureForToday(today, difficulty, currentUserId, guestId),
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
        List<ScoredCandidate> strictCandidates = scorer.scoreCandidates(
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
        if (strictCandidates.size() < RecommendationScorer.MAX_RECOMMENDATIONS) {
            phaseStartedAtNanos = System.nanoTime();
            List<ScoredCandidate> relaxedCandidates = scorer.scoreCandidates(
                    availableDifficultyPrompts,
                    hintSignalsByPromptId,
                    snapshot,
                    true
            );
            finalCandidates = scorer.mergeCandidates(strictCandidates, relaxedCandidates);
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
        List<PromptRecommendationItemDto> composedItems = scorer.composeRecommendationItems(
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
                snapshot.userState().name(),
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

    private RecommendationSnapshot buildSnapshot(
            List<PromptEntity> candidatePrompts,
            LocalDate today,
            Long currentUserId,
            String guestId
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

        var daily = currentUserId == null ? List.<SavedExpressionEntity>of() : reviewPlan.today(currentUserId).candidates().stream()
                .map(SavedExpressionReviewPlan.Candidate::expression).toList();
        daily.stream().map(SavedExpressionEntity::getPromptId).filter(java.util.Objects::nonNull).forEach(relatedPromptIds::add);

        Map<String, PromptEntity> promptsById = new LinkedHashMap<>();
        for (PromptEntity prompt : promptRepository.findAllById(relatedPromptIds)) {
            promptsById.put(prompt.getId(), prompt);
        }

        return scorer.buildSnapshot(today, recentSessions, attemptsBySessionId, savedExpressions, daily, promptsById,
                exposureService.loadRecentExposurePromptIds(today, currentUserId, guestId));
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

    private Map<String, HintSignals> loadHintSignals(List<PromptEntity> prompts, RecommendationSnapshot snapshot) {
        List<String> promptIds = prompts.stream()
                .map(PromptEntity::getId)
                .toList();
        if (promptIds.isEmpty()) {
            return Map.of();
        }

        var hints = promptHintRepository.findAllByPromptIdInAndActiveTrueOrderByPromptIdAscDisplayOrderAsc(promptIds);
        var items = hints.isEmpty() || snapshot.reviewPhrases().isEmpty() ? List.<com.writeloop.persistence.PromptHintItemEntity>of()
                : hintItems.findAllByHintIdInAndActiveTrueOrderByDisplayOrderAsc(hints.stream().map(h -> h.getId()).toList());
        return scorer.buildHintSignals(promptIds, hints, items);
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

    record RecommendationComputation(
            LocalDate today,
            String userState,
            boolean fallbackUsed,
            List<PromptRecommendationItemDto> items,
            PromptRecommendationItemDto featured,
            List<PromptRecommendationItemDto> alternatives,
            List<PromptDto> legacyPrompts
    ) {
    }
}
