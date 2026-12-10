package com.writeloop.service;

import com.writeloop.dto.*;
import com.writeloop.persistence.SavedExpressionEntity;
import com.writeloop.persistence.SavedExpressionSourceType;
import com.writeloop.service.SavedExpressionReviewScheduler.Memory;
import com.writeloop.service.SavedExpressionReviewScheduler.Rating;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class SavedExpressionReviewSchedulerTest {
    private final Instant start = Instant.parse("2026-12-10T14:59:59Z");
    private final Memory fresh = new Memory(null, null, null, start, 0);

    @Test
    void fixedVectorsUseOldDifficultyAndFractionalElapsedDays() {
        var first = SavedExpressionReviewScheduler.review(fresh, Rating.GOOD, start);
        assertThat(first.stability()).isEqualTo(3.173);
        assertThat(first.nextReviewAt()).isEqualTo(start.plus(3, ChronoUnit.DAYS));
        var at = start.plus(108, ChronoUnit.HOURS);
        double[] stability = {1.151840818509, 5.680900419929, 14.006263153039, 35.562290174957};
        double[] difficulty = {6.796932579933, 6.034950255610, 5.272967931287, 4.510985606965};
        for (var rating : Rating.values()) {
            var next = SavedExpressionReviewScheduler.review(first, rating, at);
            assertThat(next.stability()).isCloseTo(stability[rating.ordinal()], within(1e-10));
            assertThat(next.difficulty()).isCloseTo(difficulty[rating.ordinal()], within(1e-10));
            assertThat(next.nextReviewAt()).isEqualTo(at.plus(Math.round(stability[rating.ordinal()]), ChronoUnit.DAYS));
            assertThat(next.lapses()).isEqualTo(rating == Rating.AGAIN ? 1 : 0);
        }
        assertThat(SavedExpressionReviewScheduler.review(fresh, Rating.AGAIN, at).lapses()).isZero();
        assertThat(SavedExpressionReviewScheduler.recall(start.minusSeconds(2), start, 1)).isOne();
        assertThat(SavedExpressionReviewScheduler.recall(start.plus(1, ChronoUnit.DAYS), start, 1)).isCloseTo(.9, within(1e-12));
        assertThat(LoopPointService.seoulDate(start.plusSeconds(1))).isEqualTo(LoopPointService.seoulDate(start).plusDays(1));
    }

    @Test
    void chipsRotateOnlyTheSecondPositionAndExcludeOverdueFromPetNudges() {
        var first = candidate(1, SavedExpressionReviewPlan.Group.FIRST);
        var golden = candidate(2, SavedExpressionReviewPlan.Group.GOLDEN);
        var overdue = candidate(3, SavedExpressionReviewPlan.Group.OVERDUE);
        var rotation = java.time.LocalDate.ofEpochDay(21000);
        var normal = new SavedExpressionReviewPlan.Plan(rotation.plusDays(1), List.of(first, golden, overdue));
        var rotated = new SavedExpressionReviewPlan.Plan(rotation, normal.candidates());
        assertThat(normal.practice()).containsExactly(1L, 2L);
        assertThat(rotated.practice()).containsExactly(1L, 3L);
        assertThat(rotated.pet()).isEqualTo(1L);
        assertThat(new SavedExpressionReviewPlan.Plan(rotation, List.of(golden, overdue)).pet()).isEqualTo(2L);
        assertThat(new SavedExpressionReviewPlan.Plan(rotation, List.of(overdue)).pet()).isNull();
    }

    private SavedExpressionReviewPlan.Candidate candidate(long id, SavedExpressionReviewPlan.Group group) {
        var row = mock(SavedExpressionEntity.class);
        when(row.getId()).thenReturn(id);
        return new SavedExpressionReviewPlan.Candidate(row, group);
    }

    @Test
    void eachMatchedPhraseUsesOnlyItsOwnCluesAndVersion() {
        var row = mock(SavedExpressionEntity.class);
        when(row.getId()).thenReturn(7L);
        when(row.getExpression()).thenReturn("keep in touch");
        when(row.getSourceType()).thenReturn(SavedExpressionSourceType.USED_EXPRESSION);
        when(row.getExampleEn()).thenReturn("We keep in touch by phone.");
        var hint = new PromptHintDto("hint", "question", "VOCAB", "keep in touch", 1);
        var owned = Set.of(7L, 8L);
        String body = "we keep in touch daily";
        var modern = new ReviewContext(1, null, null, null);
        assertThat(ExpressionReviewEvidence.question(1L, modern, List.of(hint), null, null).rating(row, body, owned)).isEqualTo(Rating.GOOD);
        for (var context : new ReviewContext[]{null, new ReviewContext(2, null, null, null),
                new ReviewContext(1, List.of(7L), null, null), new ReviewContext(1, null, List.of(7L), null),
                new ReviewContext(1, null, null, List.of("hint-item-1")), new ReviewContext(1, List.of(99L), null, null),
                new ReviewContext(1, java.util.Collections.nCopies(65, 8L), null, null)}) {
            assertThat(ExpressionReviewEvidence.question(1L, context, List.of(hint), null, null).rating(row, body, owned)).isEqualTo(Rating.HARD);
        }
        var retained = ExpressionReviewEvidence.question(1L, modern, List.of(), "I kept in touch yesterday.", null);
        assertThat(retained.rating(row, body, owned)).isEqualTo(Rating.HARD);
        var edited = ExpressionReviewEvidence.now("entry-1", body, "I kept in touch.", null, modern);
        assertThat(edited.rating(row, body, owned)).isEqualTo(Rating.HARD);
        var prefill = new ExpressionReviewEvidence("1", new ReviewContext(1, List.of(7L), null, null));
        assertThat(prefill.rating(row, "keep in touch", owned)).isNull();
        assertThat(retained.rating(row, "we keep in touch by phone", owned)).isNull();
        assertThat(ExpressionReviewEvidence.question(1L, new ReviewContext(1, List.of(8L), null, null),
                List.of(hint), null, null).rating(row, body, owned)).isEqualTo(Rating.GOOD);
    }
}
