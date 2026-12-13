package com.writeloop.dto;

import java.time.LocalDate;

public record AdminLearningFunnelDto(
        LocalDate from, LocalDate to, int days,
        Practice practice, Diary diary, NowInEnglish nowInEnglish,
        SavedExpressions savedExpressions, Retention retention, Events events
) {
    public record Practice(
            long startedSessions, long firstAttemptCompletedSessions, long rewriteEligibleSessions,
            long rewriteAttemptedSessions, long completedSessions, Double rewriteConversionRate, Double completionRate
    ) {}

    public record Diary(long submittedEntries, long rewrittenEntries, Double rewriteRate) {}

    public record NowInEnglish(long savedEntries, long polishedEntries, Double polishRate) {}

    public record SavedExpressions(long savedCount) {}

    public record Retention(
            long activeUsers,
            long d1CohortUsers, long d1RetainedUsers, Double d1RetentionRate,
            long d7CohortUsers, long d7RetainedUsers, Double d7RetentionRate
    ) {}

    public record Events(
            long writingStarted, long notificationTapped, long hintExpanded, long coachOpened, long completeViewed
    ) {}
}
