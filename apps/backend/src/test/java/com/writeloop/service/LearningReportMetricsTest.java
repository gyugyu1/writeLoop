package com.writeloop.service;

import java.time.LocalDate;
import java.time.Period;
import java.util.Map;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class LearningReportMetricsTest {
    @Test
    void comparesAdjacentCalendarMonthsIncludingTheHiddenPreviousMonth() {
        String group = "GRAMMAR_ACCURACY";
        LocalDate first = LocalDate.of(2024, 2, 1);
        var counts = Map.of(
                new LearningReportMetrics.GroupPeriod(group, first.minusMonths(1)), new LearningReportMetrics.Counts(2, 1),
                new LearningReportMetrics.GroupPeriod(group, first), new LearningReportMetrics.Counts(4, 1),
                new LearningReportMetrics.GroupPeriod(group, first.plusMonths(2)), new LearningReportMetrics.Counts(1, 0));
        var trends = LearningReportMetrics.periodSeries(counts, first, first.plusMonths(2), Period.ofMonths(1));
        assertThat(trends).filteredOn(t -> t.group().equals(group)).singleElement().satisfies(t -> {
            assertThat(t.points().getFirst().deltaPct()).isEqualTo(-25.0);
            assertThat(t.points().get(1).errorRate()).isNull();
            assertThat(t.points().get(1).deltaPct()).isNull();
            assertThat(t.points().getLast().errorRate()).isZero();
            assertThat(t.points().getLast().deltaPct()).isNull();
        });
    }
}
