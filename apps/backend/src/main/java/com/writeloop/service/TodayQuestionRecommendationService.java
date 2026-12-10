package com.writeloop.service;

import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.dto.DailyPromptRecommendationDto;
import com.writeloop.dto.FeaturedDailyPromptDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import com.writeloop.persistence.SavedExpressionEntity;
import org.springframework.stereotype.Service;

import java.time.ZoneId;
import java.util.List;
import java.util.Map;

@Service
@Slf4j
@RequiredArgsConstructor
public class TodayQuestionRecommendationService {

    static final ZoneId KOREA_ZONE = ZoneId.of("Asia/Seoul");

    private final SavedExpressionReviewPlan reviewPlan;
    private final RecommendationReader reader;
    private final RecommendationExposureService exposureService;
    private final PromptRecommendationTimingRecorder promptRecommendationTimingRecorder;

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
        long totalStartedAtNanos = System.nanoTime();
        promptRecommendationTimingRecorder.beginTrace(
                "DAILY",
                difficulty,
                currentUserId,
                guestId,
                excludePromptIds == null ? 0 : excludePromptIds.size()
        );
        try {
            long phaseStartedAtNanos = System.nanoTime();
            var computation = reader.computeRecommendation(
                    difficulty,
                    currentUserId,
                    guestId,
                    excludePromptIds,
                    dailyExpressions(currentUserId)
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
            if (!computation.items().isEmpty() && (currentUserId != null || guestId != null)) {
                exposureService.saveDaily(computation.today(), difficulty, currentUserId, guestId, computation.items());
            }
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
                    computation.userState(),
                    computation.fallbackUsed(),
                    computation.featured(),
                    computation.alternatives(),
                    computation.legacyPrompts()
            );
        } finally {
            promptRecommendationTimingRecorder.recordPhase("total", elapsedMs(totalStartedAtNanos));
            promptRecommendationTimingRecorder.clearTrace();
        }
    }

    public FeaturedDailyPromptDto recommendFeatured(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String rawGuestId
    ) {
        String guestId = GuestIdentitySupport.normalizeGuestId(rawGuestId);
        long totalStartedAtNanos = System.nanoTime();
        promptRecommendationTimingRecorder.beginTrace("FEATURED", difficulty, currentUserId, guestId, 0);
        try {
            long phaseStartedAtNanos = System.nanoTime();
            var computation = reader.computeRecommendation(
                    difficulty,
                    currentUserId,
                    guestId,
                    List.of(),
                    dailyExpressions(currentUserId)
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
            if (computation.featured() != null && (currentUserId != null || guestId != null)) {
                exposureService.saveFeatured(
                        computation.today(),
                        difficulty,
                        currentUserId,
                        guestId,
                        computation.featured()
                );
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
                    computation.userState(),
                    computation.fallbackUsed(),
                    computation.featured()
            );
        } finally {
            promptRecommendationTimingRecorder.recordPhase("total", elapsedMs(totalStartedAtNanos));
            promptRecommendationTimingRecorder.clearTrace();
        }
    }

    public void recordClick(String promptId, Long currentUserId, String rawGuestId) {
        exposureService.recordClick(promptId, currentUserId, rawGuestId);
    }

    private List<SavedExpressionEntity> dailyExpressions(Long userId) {
        if (userId == null) return List.of();
        try {
            return reviewPlan.today(userId).candidates().stream().map(SavedExpressionReviewPlan.Candidate::expression).toList();
        } catch (RuntimeException failure) {
            log.warn("Daily review candidates unavailable for user {} ({})", userId, failure.getClass().getSimpleName());
            return List.of();
        }
    }

    public void recordStart(String promptId, Long currentUserId, String rawGuestId, String sessionId) {
        exposureService.recordStart(promptId, currentUserId, rawGuestId, sessionId);
    }

    public void recordComplete(String promptId, Long currentUserId, String rawGuestId, String sessionId) {
        exposureService.recordComplete(promptId, currentUserId, rawGuestId, sessionId);
    }

    private static long elapsedMs(long startedAtNanos) {
        return (System.nanoTime() - startedAtNanos) / 1_000_000;
    }

}
