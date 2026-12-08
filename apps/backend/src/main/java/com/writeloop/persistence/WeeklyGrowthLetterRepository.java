package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.util.Optional;

public interface WeeklyGrowthLetterRepository extends JpaRepository<WeeklyGrowthLetterEntity, Long> {
    Optional<WeeklyGrowthLetterEntity> findByUserIdAndWeekStartDate(Long userId, LocalDate week);

    Optional<WeeklyGrowthLetterEntity> findByUserIdAndWeekStartDateAndContentIsNotNull(Long userId, LocalDate week);

    @Query("select l.opened from WeeklyGrowthLetterEntity l where l.userId = :userId and l.weekStartDate = :week and l.content is not null")
    Optional<Boolean> openedIfGenerated(Long userId, LocalDate week);
}
