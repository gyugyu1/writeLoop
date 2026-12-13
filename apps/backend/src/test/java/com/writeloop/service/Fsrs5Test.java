package com.writeloop.service;

import com.writeloop.dto.ReviewContext;
import com.writeloop.persistence.ExpressionReviewState;
import com.writeloop.persistence.ReviewMemory;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

import static com.writeloop.service.ExpressionMatcher.*;
import static org.assertj.core.api.Assertions.*;

class Fsrs5Test {
    private static final Instant NOW = Instant.parse("2026-12-13T00:00:00Z");

    @Test
    void fixedWeightsUsePreviousDifficultyAndElapsedDays() {
        var empty = Fsrs5.initialize(NOW, 0, null);
        assertThat(empty.lastReviewedAt()).isNull();
        assertThat(empty.nextReviewAt()).isEqualTo(NOW);
        var good = Fsrs5.review(empty, 3, NOW);
        assertThat(good.stabilityDays()).isEqualTo(3.173);
        assertThat(good.difficulty()).isCloseTo(5.2824344223, within(1e-9));
        var due = NOW.plusMillis(274147200);
        assertThat(Fsrs5.recall(good, due)).isCloseTo(0.9, within(1e-9));
        var next = Fsrs5.review(good, 3, due);
        assertThat(next.stabilityDays()).isCloseTo(11.1312598534, within(1e-9));
        assertThat(next.difficulty()).isCloseTo(5.2729679313, within(1e-9));
        assertThat(next.nextReviewAt()).isEqualTo(due.plus(11, ChronoUnit.DAYS));
        assertThat(Fsrs5.review(good, 2, due).stabilityDays()).isCloseTo(5.0153371561, within(1e-9));
        assertThat(Fsrs5.review(good, 1, due).lapses()).isOne();
        assertThat(Fsrs5.review(good, 4, due).stabilityDays()).isGreaterThan(next.stabilityDays());
        assertThat(Fsrs5.initialize(NOW, 5, NOW)).isEqualTo(Fsrs5.review(empty, 2, NOW));
    }

    @Test
    void matchesWholeConsecutiveWordsAndInflections() {
        var body = words("We KEPT, in touch while running, studied stories and taking breaks!");
        for (String phrase : List.of("keep in touch", "run", "study story", "take break")) {
            assertThat(contains(body, words(phrase))).as(phrase).isTrue();
        }
        for (String phrase : List.of("", "in", "나", "touch run", "touc", "run study break", "12")) {
            assertThat(contains(body, words(phrase))).as(phrase).isFalse();
        }
    }

    @Test
    void snippetIncludesMatchBeyondFirst160Characters() {
        String text = "📖 I wrote a long story. ".repeat(16) + "We kept in touch.";
        String sample = snippet(text, indexOf(words(text), words("keep in touch")));
        assertThat(sample).endsWith("We kept in touch.");
        assertThat(sample.codePointCount(0, sample.length())).isEqualTo(160);
        assertThat(contains(words("keep 잠깐 in touch"), words("keep in touch"))).isFalse();
    }

    @Test
    void gradesPerExpressionAndIgnoresBarePrefill() {
        var context = new ReviewContext(1, List.of(1L), List.of(2L));
        var phrase = words("keep in touch");
        var body = words("We keep in touch.");
        var submission = new ExpressionReviewService.Submission("QUESTION", "1", "", context, List.of());
        assertThat(ExpressionReviewService.grade(submission, 1L, phrase, phrase)).isNull();
        assertThat(ExpressionReviewService.grade(submission, 1L, body, phrase)).isEqualTo(2);
        assertThat(ExpressionReviewService.grade(submission, 2L, body, phrase)).isEqualTo(2);
        assertThat(ExpressionReviewService.grade(submission, 3L, body, phrase)).isEqualTo(3);
        var rewrite = new ExpressionReviewService.Submission("QUESTION", "2", "", context, List.of("I kept in touch."));
        assertThat(ExpressionReviewService.grade(rewrite, 3L, body, phrase)).isEqualTo(2);
        var legacy = new ExpressionReviewService.Submission("DIARY", "1", "", null, List.of());
        assertThat(ExpressionReviewService.grade(legacy, 3L, body, phrase)).isEqualTo(2);
    }

    @Test
    void reservesFirstPracticeTwoGoldenAndAtMostOneOverdue() {
        var first = new ExpressionReviewState(1L, Fsrs5.initialize(NOW, 0, null));
        var rotated = new ExpressionReviewState(2L, Fsrs5.initialize(NOW.minusSeconds(60), 0, null));
        rotated.setLastAssignedDate(NOW.atZone(ReviewPlan.SEOUL).toLocalDate().minusDays(1));
        var plan = ReviewPlan.select(List.of(rotated, first, state(3, 5), state(4, 4),
                state(5, 0), state(6, 24), state(7, 30), state(8, 10)), NOW, false);
        assertThat(plan.candidates()).containsExactly(1L, 3L, 4L, 7L);
        assertThat(plan.chips()).hasSize(2).startsWith(1L);
        var overdueOnly = ReviewPlan.select(List.of(state(6, 24), state(7, 30)), NOW, false);
        assertThat(overdueOnly.candidates()).containsExactly(7L);
        assertThat(overdueOnly.rank(7L)).isOne();
        assertThat(ReviewPlan.select(List.of(first, rotated, state(5, 0)), NOW, false).candidates())
                .containsExactly(1L, 2L);
    }

    private ExpressionReviewState state(long id, int elapsed) {
        var at = NOW.minus(elapsed, ChronoUnit.DAYS);
        return new ExpressionReviewState(id, new ReviewMemory(5.0, 4.0, at, at.plus(5, ChronoUnit.DAYS), 0));
    }
}
