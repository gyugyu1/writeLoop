package com.writeloop.persistence;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface DiaryEntryRepository extends JpaRepository<DiaryEntryEntity, String> {

    List<DiaryEntryEntity> findByUserIdOrderByCreatedAtDesc(Long userId);

    @Query("""
            select e from DiaryEntryEntity e
            where e.userId = :userId and (:before is null or e.updatedAt < :before
                or (e.updatedAt = :before and e.id < :entryId))
            order by e.updatedAt desc, e.id desc
            """)
    List<DiaryEntryEntity> findPage(@Param("userId") Long userId, @Param("before") Instant before,
                                    @Param("entryId") String entryId, Pageable pageable);

    Optional<DiaryEntryEntity> findByIdAndUserId(String id, Long userId);

    @Modifying
    @Query("update DiaryEntryEntity e set e.draft=false where e.id=:id and e.userId=:userId and e.draft=true")
    int markSubmitted(@Param("id") String id, @Param("userId") Long userId);

    long countByUserId(Long userId);

    @Query("""
            select e.id as id, e.entryDate as entryDate, e.createdAt as createdAt
            from DiaryEntryEntity e
            where e.userId = :userId
            order by e.entryDate desc, e.createdAt desc
            """)
    List<DiaryCalendarEntryProjection> findCalendarEntriesByUserId(@Param("userId") Long userId);

    @Modifying
    @Query("delete from DiaryEntryEntity e where e.userId = :userId")
    int purgeByUserId(@Param("userId") Long userId);
}
