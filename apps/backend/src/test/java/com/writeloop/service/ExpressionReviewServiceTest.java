package com.writeloop.service;

import com.writeloop.dto.ReviewContext;
import com.writeloop.persistence.*;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class ExpressionReviewServiceTest {
    private final TransactionTemplate tx = mock(TransactionTemplate.class);
    private final EntityManager em = mock(EntityManager.class);
    private final SavedExpressionRepository saved = mock(SavedExpressionRepository.class);
    private final ExpressionReviewService reviews = new ExpressionReviewService(tx, mock(JdbcTemplate.class), em, saved);
    private final ExpressionReviewService.Submission submission = new ExpressionReviewService.Submission(
            "QUESTION", "24", "We kept in touch.", new ReviewContext(1, null, null), List.of());

    @Test
    void guestSkipsReviewAndTransactionFailureDoesNotEscape() {
        assertThat(reviews.practice(null, submission)).isNull();
        verifyNoInteractions(tx);
        when(tx.execute(any())).thenThrow(new IllegalStateException("commit failed"));
        assertThat(reviews.practice(7L, submission)).isNull();
    }

    @Test
    @SuppressWarnings("unchecked")
    void strongerEvidenceReplaysSnapshotAndDuplicateSourceCannotAdvanceItAgain() {
        when(tx.execute(any())).thenAnswer(call -> call.<TransactionCallback<?>>getArgument(0).doInTransaction(null));
        var expression = mock(SavedExpressionEntity.class);
        when(expression.getId()).thenReturn(10L);
        when(expression.getExpression()).thenReturn("keep in touch");
        when(saved.findByUserIdOrderByLastSavedAtDesc(7L)).thenReturn(List.of(expression));
        var first = Instant.now().minusSeconds(60);
        var previous = Fsrs5.initialize(first, 1, first.minus(2, ChronoUnit.DAYS));
        var state = new ExpressionReviewState(10L, Fsrs5.review(previous, 2, first));
        var day = new ExpressionReviewDay(10L, first.atZone(ReviewPlan.SEOUL).toLocalDate(), first, 2, previous);
        when(em.find(eq(ExpressionReviewState.class), eq(10L))).thenReturn(state);
        when(em.find(eq(ExpressionReviewDay.class), any())).thenReturn(day);
        when(em.find(eq(ExpressionReviewEvent.class), any())).thenReturn(null,
                new ExpressionReviewEvent(10L, "QUESTION", "24", first, 3));
        TypedQuery<ExpressionReviewSlot> slots = mock(TypedQuery.class, RETURNS_SELF);
        when(em.createQuery(anyString(), eq(ExpressionReviewSlot.class))).thenReturn(slots);

        assertThat(reviews.practice(7L, submission)).isNotNull();
        assertThat(day.getRating()).isEqualTo(3);
        assertThat(state.getMemory()).isEqualTo(Fsrs5.review(previous, 3, first));
        assertThat(reviews.practice(7L, submission)).isNull();
        verify(expression).recordPractice(any(), eq("QUESTION"), eq("We kept in touch."));
    }
}
