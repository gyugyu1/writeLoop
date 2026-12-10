package com.writeloop.persistence;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SavedExpressionRepository extends JpaRepository<SavedExpressionEntity, Long> {

    Optional<SavedExpressionEntity> findByUserIdAndNormalizedExpression(Long userId, String normalizedExpression);

    List<SavedExpressionEntity> findByUserIdOrderByLastSavedAtDesc(Long userId);

    List<SavedExpressionEntity> findTop50ByUserIdOrderByLastSavedAtDesc(Long userId);

    Optional<SavedExpressionEntity> findByIdAndUserId(Long id, Long userId);

    interface Candidate {
        Long getId();
        String getExpression();
        SavedExpressionSourceType getSourceType();
    }

    List<Candidate> findCandidatesByUserId(Long userId);

    @Query("""
            select e from SavedExpressionEntity e left join SavedExpressionReviewState r on r.expressionId = e.id
            where e.userId = :userId and r.expressionId is null order by e.id
            """)
    List<SavedExpressionEntity> findMissingReviewStates(long userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    List<SavedExpressionEntity> findByUserIdAndIdInOrderById(Long userId, Collection<Long> ids);

    void deleteAllByUserId(Long userId);

    @Modifying
    @Query(value = """
            insert into saved_expression_practice_weeks (expression_id, week_start_date, source_type, snippet)
            values (:id, :week, :source, :snippet)
            on duplicate key update source_type = :source, snippet = :snippet
            """, nativeQuery = true)
    void preservePracticeWeek(Long id, java.time.LocalDate week, String source, String snippet);
}
