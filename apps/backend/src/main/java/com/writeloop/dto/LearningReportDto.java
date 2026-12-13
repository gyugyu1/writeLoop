package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.LocalDate;
import java.util.List;

public record LearningReportDto(Summary summary, List<GroupTrend> groupTrends, List<Weakness> weaknesses,
                               List<Improvement> improvements, RewriteStats rewriteStats,
                               WeeklyStatus weeklyStatus, List<WeeklySummary> weeklyReports,
                               List<PeriodTrend> dailyGroupTrends, List<PeriodTrend> monthlyGroupTrends) {
    public record Summary(long recent28dDraftCount, int requiredDraftCount, boolean analysisUnlocked,
                          long draftsNeededForAnalysis, LocalDate currentWeekStartDate, Activities currentWeekActivities,
                          LocalDate currentDate) {}
    public record Activities(List<Activity> activities, long totalCount) {}
    public record Activity(String type, String displayLabel, long count) {}
    public record GroupTrend(String group, List<WeekPoint> weeks) {}
    public record PeriodTrend(String group, List<PeriodPoint> points) {}
    public record PeriodPoint(LocalDate periodStartDate, long exposureCount, long errorCount, Double errorRate, Double deltaPct) {}
    public record WeekPoint(LocalDate weekStartDate, long exposureCount, long errorCount, Double errorRate, Double deltaPct) {}
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record WeaknessExample(String source, String before, String after, String reason, LocalDate observedDate) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Weakness(String tag, String group, String displayLabel, long errorCount, double errorRate,
                           String latestSuggestion, @JsonInclude(JsonInclude.Include.NON_EMPTY) List<WeaknessExample> recentExamples) {
        public Weakness {
            recentExamples = recentExamples == null ? List.of() : List.copyOf(recentExamples);
        }

        public Weakness(String tag, String group, String displayLabel, long errorCount, double errorRate, String latestSuggestion) {
            this(tag, group, displayLabel, errorCount, errorRate, latestSuggestion, List.of());
        }
    }

    public record Improvement(String tag, String group, String displayLabel, double previousErrorRate,
                              double currentErrorRate, double deltaPct) {}
    @JsonInclude(JsonInclude.Include.ALWAYS)
    public record RewriteStats(long evaluatedCount, long resolvedCount, Double resolutionRate, Long assistedCount,
                               @JsonInclude(JsonInclude.Include.NON_NULL) Integer selfResolvedCount) {}
    public record WeeklyStatus(LocalDate weekStartDate, LocalDate weekEndDate, long activityCount, int requiredCount,
                               boolean eligible, boolean generated, boolean opened, long unreadCount) {}
    public record WeeklySummary(LocalDate weekStartDate, LocalDate weekEndDate, int reportVersion,
                                long activityCount, boolean opened) {}
    public record WeeklyReport(LocalDate weekStartDate, LocalDate weekEndDate, int reportVersion,
                               boolean opened, WeeklyMetrics metrics) {}
    public record WeeklyMetrics(Activities activities, List<GroupTrend> groupTrends, List<Weakness> weaknesses,
                                List<Improvement> improvements, RewriteStats rewriteStats) {}
}
