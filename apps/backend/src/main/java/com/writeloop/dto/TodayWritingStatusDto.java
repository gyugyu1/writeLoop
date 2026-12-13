package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record TodayWritingStatusDto(
        String date,
        boolean completed,
        long completedSessions,
        long startedSessions,
        long streakDays,
        long totalAnswerSessions,
        long totalWrittenSentences,
        Boolean unifiedCompletedToday,
        Integer unifiedStreakDays,
        Integer questionStreakDays,
        Integer diaryStreakDays,
        Integer nowStreakDays,
        List<String> todayCompletedModes
) {
    public TodayWritingStatusDto(
            String date, boolean completed, long completedSessions, long startedSessions,
            long streakDays, long totalAnswerSessions, long totalWrittenSentences
    ) {
        this(date, completed, completedSessions, startedSessions, streakDays, totalAnswerSessions,
                totalWrittenSentences, null, null, null, null, null, null);
    }
}
