package com.writeloop.dto;

import java.time.LocalDate;
import java.util.List;

public record WeeklyGrowthLetterDto(LocalDate weekStartDate, String senderKo, boolean opened, Content content,
                                    LoopPointsRewardDto loopReward) {
    public record Status(LocalDate weekStartDate, long activityCount, boolean eligible, boolean generated,
                         boolean opened, LocalDate currentWeekStartDate, long currentWeekActivityCount,
                         boolean currentWeekGoalMet) {}
    public record ArchiveItem(LocalDate weekStartDate, String headlineKo) {}
    public record BestLine(String sentenceEn, String praiseKo, String sourceLabelKo) {}
    public record Expression(String expression, String meaningKo, String exampleEn) {}
    public record Content(String headlineKo, String greetingKo, List<BestLine> bestLines, String gentleHabitKo,
                          String gentleHabitExampleEn, List<String> masteredExpressions, Expression suggestedExpression,
                          String closingKo) {}
}
