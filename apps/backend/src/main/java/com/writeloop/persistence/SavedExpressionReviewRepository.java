package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.List;

public interface SavedExpressionReviewRepository extends JpaRepository<SavedExpressionReviewState, Long> {
    @Query("""
            select r from SavedExpressionReviewState r join SavedExpressionEntity e on e.id = r.expressionId
            where e.userId = :userId
            """)
    List<SavedExpressionReviewState> findAllForUser(long userId);

    record Option(long id, java.time.Instant created, int practiceCount, java.time.Instant lastPractice,
                  java.time.Instant lastReview, java.time.Instant due, Double stability, java.time.LocalDate assigned) {}

    @Query("""
            select new com.writeloop.persistence.SavedExpressionReviewRepository$Option(
                e.id, e.createdAt, e.practiceCount, e.lastPracticedAt, r.lastReviewedAt, r.nextReviewAt,
                r.stabilityDays, r.lastAssignedDate)
            from SavedExpressionReviewState r join SavedExpressionEntity e on e.id = r.expressionId
            where e.userId = :userId
            """)
    List<Option> findOptions(long userId);
}
