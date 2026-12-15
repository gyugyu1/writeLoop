package com.writeloop.service;

import com.writeloop.dto.AdminPromptRecommendationMetricsDto;
import com.writeloop.dto.AdminPromptRecommendationMetricsItemDto;
import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptRecommendationExposureRepository.RecommendationTotals;
import com.writeloop.persistence.PromptRecommendationExposureRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;

@Service
@RequiredArgsConstructor
public class AdminPromptRecommendationMetricsService {

    private static final ZoneId KOREA_ZONE = ZoneId.of("Asia/Seoul");
    private static final int DEFAULT_RANGE_DAYS = 14;
    private static final int MAX_DAYS = 92;

    private final AdminMetricsExclusionService exclusions;
    private final PromptRecommendationExposureRepository promptRecommendationExposureRepository;

    public AdminPromptRecommendationMetricsDto summarize(
            LocalDate requestedStartDate,
            LocalDate requestedEndDate,
            DailyDifficultyDto difficultyFilter
    ) {
        LocalDate today = LocalDate.now(KOREA_ZONE);
        LocalDate endDate = requestedEndDate == null ? today : requestedEndDate;
        LocalDate startDate = requestedStartDate == null ? endDate.minusDays(DEFAULT_RANGE_DAYS - 1L) : requestedStartDate;

        if (startDate.isAfter(endDate)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_DATE_RANGE",
                    "시작일은 종료일보다 늦을 수 없어요."
            );
        }

        if (ChronoUnit.DAYS.between(startDate, endDate) >= MAX_DAYS) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DATE_RANGE",
                    "기간은 최대 " + MAX_DAYS + "일까지 볼 수 있어요.");
        }

        List<AdminPromptRecommendationMetricsItemDto> items = promptRecommendationExposureRepository
                .summarizeExposures(startDate, endDate, difficultyFilter == null ? null : difficultyFilter.name(),
                        exclusions.idsForNotIn())
                .stream()
                .map(this::toItem)
                .sorted(Comparator
                        .comparingLong(AdminPromptRecommendationMetricsItemDto::completedCount).reversed()
                        .thenComparingLong(AdminPromptRecommendationMetricsItemDto::startedCount).reversed()
                        .thenComparingLong(AdminPromptRecommendationMetricsItemDto::clickedCount).reversed()
                        .thenComparingLong(AdminPromptRecommendationMetricsItemDto::shownCount).reversed()
                        .thenComparing(AdminPromptRecommendationMetricsItemDto::promptId))
                .toList();

        long totalShownCount = items.stream().mapToLong(AdminPromptRecommendationMetricsItemDto::shownCount).sum();
        long totalClickedCount = items.stream().mapToLong(AdminPromptRecommendationMetricsItemDto::clickedCount).sum();
        long totalStartedCount = items.stream().mapToLong(AdminPromptRecommendationMetricsItemDto::startedCount).sum();
        long totalCompletedCount = items.stream().mapToLong(AdminPromptRecommendationMetricsItemDto::completedCount).sum();

        return new AdminPromptRecommendationMetricsDto(
                startDate.toString(),
                endDate.toString(),
                difficultyFilter,
                totalShownCount,
                totalClickedCount,
                totalStartedCount,
                totalCompletedCount,
                toRate(totalClickedCount, totalShownCount),
                toRate(totalStartedCount, totalShownCount),
                toRate(totalCompletedCount, totalShownCount),
                items
        );
    }

    private AdminPromptRecommendationMetricsItemDto toItem(RecommendationTotals row) {
        String category = safe(row.getTopicCategory()).trim();
        String detail = safe(row.getTopicDetail()).trim();
        long shown = row.getShownCount();
        long clicked = row.getClickedCount();
        long started = row.getStartedCount();
        long completed = row.getCompletedCount();
        return new AdminPromptRecommendationMetricsItemDto(
                row.getPromptId(), PromptEntity.combineTopic(category, detail), category, detail,
                row.getDifficulty(), safe(row.getQuestionEn()), row.getSlotType(), row.getReasonCode(),
                shown, clicked, started, completed, toRate(clicked, shown), toRate(started, shown),
                toRate(completed, shown), toRate(completed, started)
        );
    }

    private String safe(String value) {
        return value == null ? "" : value;
    }

    private double toRate(long numerator, long denominator) {
        if (denominator <= 0) {
            return 0D;
        }
        return Math.round((numerator / (double) denominator) * 10000D) / 10000D;
    }
}
