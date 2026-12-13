package com.writeloop.persistence;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public interface NowInEnglishEntryRepository extends JpaRepository<NowInEnglishEntryEntity, Long> {

    List<NowInEnglishEntryEntity> findByUserIdOrderByCreatedAtDesc(Long userId, Pageable pageable);

    List<NowInEnglishEntryEntity> findByUserIdAndCreatedAtBeforeOrderByCreatedAtDesc(
            Long userId, Instant before, Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    List<NowInEnglishEntryEntity> findAllByUserIdAndEntryIdIn(Long userId, Collection<String> entryIds);

    List<NowInEnglishEntryEntity> findByUserIdAndEntryDateOrderByCreatedAtAsc(Long userId, LocalDate entryDate);

    boolean existsByUserIdAndEntryDate(Long userId, LocalDate entryDate);

    @Query("""
            select distinct e.entryDate from NowInEnglishEntryEntity e
            where e.userId = :userId and e.entryDate >= :since
            """)
    Set<LocalDate> findEntryDatesByUserIdSince(@Param("userId") Long userId, @Param("since") LocalDate since);

    Optional<NowInEnglishEntryEntity> findByUserIdAndEntryId(Long userId, String entryId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from NowInEnglishEntryEntity e where e.userId=:userId and e.entryId=:entryId")
    Optional<NowInEnglishEntryEntity> lockForUpdate(@Param("userId") long userId, @Param("entryId") String entryId);

    @Modifying
    @Query("delete from NowInEnglishEntryEntity e where e.userId = :userId")
    int purgeByUserId(@Param("userId") Long userId);
}
