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
}
