package com.writeloop.persistence;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface SavedExpressionRepository extends JpaRepository<SavedExpressionEntity, Long> {

    Optional<SavedExpressionEntity> findByUserIdAndNormalizedExpression(Long userId, String normalizedExpression);

    List<SavedExpressionEntity> findByUserIdOrderByLastSavedAtDesc(Long userId);

    List<SavedExpressionEntity> findByUserIdOrderByIdDesc(Long userId, Pageable pageable);

    List<SavedExpressionEntity> findByUserIdAndIdLessThanOrderByIdDesc(Long userId, Long beforeId, Pageable pageable);

    List<SavedExpressionEntity> findTop50ByUserIdOrderByLastSavedAtDesc(Long userId);

    Optional<SavedExpressionEntity> findByIdAndUserId(Long id, Long userId);

    void deleteAllByUserId(Long userId);
}
