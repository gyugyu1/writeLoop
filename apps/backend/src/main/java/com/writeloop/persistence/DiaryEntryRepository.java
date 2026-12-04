package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface DiaryEntryRepository extends JpaRepository<DiaryEntryEntity, String> {

    List<DiaryEntryEntity> findByUserIdOrderByCreatedAtDesc(Long userId);

    Optional<DiaryEntryEntity> findByIdAndUserId(String id, Long userId);

    // created_at is a TIMESTAMP read in the connection's Seoul time zone.
    @Query(value = """
            with dated as (
                select id, entry_date, created_at,
                       coalesce(entry_date, date(created_at), current_date) as calendar_date
                from diary_entries
                where user_id = :userId
            ), ranked as (
                select dated.*, row_number() over (
                    partition by calendar_date order by entry_date desc, created_at desc
                ) as day_rank
                from dated
            )
            select calendar_date as entryDate, count(*) as entryCount,
                   max(case when day_rank = 1 then id end) as entryId
            from ranked
            group by calendar_date
            order by max(entry_date) desc, max(created_at) desc
            """, nativeQuery = true)
    List<DiaryCalendarDayProjection> findCalendarDaysByUserId(@Param("userId") Long userId);

    @Modifying
    @Query("delete from DiaryEntryEntity e where e.userId = :userId")
    int purgeByUserId(@Param("userId") Long userId);
}
