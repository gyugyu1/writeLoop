package com.writeloop.persistence;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface NowInEnglishEntryRepository extends JpaRepository<NowInEnglishEntryEntity, Long> {

    List<NowInEnglishEntryEntity> findTop120ByUserIdOrderByCreatedAtDesc(Long userId);

    List<NowInEnglishEntryEntity> findByUserIdAndEntryDateOrderByCreatedAtAsc(Long userId, LocalDate entryDate);

    boolean existsByUserIdAndEntryDate(Long userId, LocalDate entryDate);

    Optional<NowInEnglishEntryEntity> findByUserIdAndEntryId(Long userId, String entryId);

    boolean existsByUserIdAndEntryId(Long userId, String entryId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from NowInEnglishEntryEntity e where e.userId = :userId and e.entryId = :entryId")
    Optional<NowInEnglishEntryEntity> findForUpdate(@Param("userId") Long userId, @Param("entryId") String entryId);

    @Modifying
    @Query("delete from NowInEnglishEntryEntity e where e.userId = :userId")
    int purgeByUserId(@Param("userId") Long userId);
}
