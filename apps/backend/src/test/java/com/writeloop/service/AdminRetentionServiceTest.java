package com.writeloop.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.stream.IntStream;

import static com.writeloop.service.AdminRetentionService.*;
import static org.assertj.core.api.Assertions.assertThat;

class AdminRetentionServiceTest {
    private final Filter filter = Filter.parse("2020-03-25", "2020-03-31", null, null, null);

    private RetentionMember member(int age, int... daysAgo) {
        var member = new RetentionMember(filter.asOf().minusDays(age));
        for (int ago : daysAgo) member.write(filter.asOf().minusDays(ago), false, filter);
        return member;
    }

    @Test
    void firstDayGroupsCountReturnsFromDayOneThroughSeven() {
        var period = Filter.parse("2020-03-24", "2020-03-31", null, null, null);
        var completed = member(7);
        completed.write(completed.signup, true, period);
        completed.write(completed.signup.plusDays(1), false, period);
        var members = List.of(completed, member(7, 7, 4), member(7, 1), member(6, 5));
        var result = new RetentionMetrics(period, members).result(null, null);
        var activation = result.activation();
        var groups = activation.d7ReturnByFirstDayLoop();
        assertThat(result.cohortSummary().exactDays().get("d7").retained()).isZero();
        assertThat(activation.returnedWithin7dEligible()).isEqualTo(3);
        assertThat(activation.returnedWithin7d()).isEqualTo(3);
        assertThat(List.of(groups.loopCompleted(), groups.firstAttemptOnly(), groups.noWritingOnDay0()))
                .containsOnly(new Cell(1, 1, 1.0));
    }

    @Test
    void countsDistinctDaysAndAssignsEachUserToOneSegment() {
        var members = List.of(member(6, 0, 0), member(5, 5, 4, 3, 2, 1, 0),
                member(7, 2, 1), member(20, 19, 18, 17, 16, 4),
                member(40, 14), member(1));
        var result = new RetentionMetrics(filter, members).result(null, null);
        assertThat(result.segments().items()).extracting(Segment::key)
                .containsExactly("NEW_7D", "CORE_HABIT", "CASUAL", "AT_RISK", "DORMANT", "UNACTIVATED");
        assertThat(result.segments().items()).extracting(Segment::users).containsOnly(1);
        var stats = result.stickiness();
        assertThat(stats.avgDau()).isEqualTo(10.0 / 7);
        assertThat(stats.wau()).isEqualTo(4);
        assertThat(stats.mau()).isEqualTo(5);
        assertThat(stats.dauPerWau()).isEqualTo(stats.avgDau() / 4);
        assertThat(stats.dauPerMau()).isEqualTo(stats.avgDau() / 5);
        assertThat(stats.weeklyActiveDaysDistribution()).extracting(Bucket::users).containsExactly(2, 1, 0, 1);
        assertThat(stats.weeklyActiveDaysDistribution().getFirst().share()).isEqualTo(0.5);
        var streaks = result.streaks();
        assertThat(streaks.activeStreakUsers()).isEqualTo(3);
        assertThat(streaks.currentBuckets()).extracting(Bucket::users).containsExactly(3, 1, 1, 1, 0, 0);
        assertThat(streaks.brokenLongestBuckets()).extracting(Bucket::users).containsExactly(1, 0, 1, 0, 0);
        assertThat(streaks.brokenLongestBuckets().getFirst().share()).isEqualTo(0.5);
    }

    @Test
    void longestStreakIncludesDaysBeforeRangeAndMauExcludesDayThirty() {
        var members = List.of(member(60, 30), member(40, 29),
                member(40, IntStream.range(0, 14).map(i -> 13 - i).toArray()),
                member(40, IntStream.range(0, 7).map(i -> 8 - i).toArray()));
        var result = new RetentionMetrics(filter, members).result(null, null);
        assertThat(result.stickiness().mau()).isEqualTo(3);
        assertThat(result.streaks().currentBuckets().getLast().users()).isOne();
        assertThat(result.streaks().brokenLongestBuckets().get(3).users()).isOne();
        assertThat(result.cohortSummary().totalCohortUsers()).isZero();
    }

    @Test
    void weeklyCohortEvaluatesMaturityPerSignupAndCountsEachWindowOnce() {
        var period = Filter.parse("2020-03-01", "2020-03-31", null, null, null);
        var result = new RetentionMetrics(period, List.of(member(30, 29, 27, 23, 16, 9, 2, 0),
                member(29, 28, 27), member(28, 27, 21), member(2, 1))).result(null, null);
        var summary = result.cohortSummary();
        assertThat(summary.exactDays().values()).extracting(Cell::retained).containsExactly(4, 1, 2, 1, 1);
        assertThat(summary.windows().values()).extracting(Cell::retained).containsExactly(3, 2, 1, 1);
        assertThat(summary.weeks().values()).extracting(Cell::retained).containsExactly(3, 1, 1, 1);
        assertThat(summary.exactDays().get("d30")).isEqualTo(new Cell(1, 1, 1.0));
        assertThat(result.cohorts().getLast().windows().get("d1To3")).isEqualTo(new Cell(0, 0, null));
        assertThat(result.cohorts().getLast().exactDays().get("d1")).isEqualTo(new Cell(1, 1, 1.0));
    }
}
