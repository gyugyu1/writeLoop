package com.writeloop.persistence;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface NpcMissionSessionRepository extends JpaRepository<NpcMissionSessionEntity, Long> {
    Optional<NpcMissionSessionEntity> findByUserIdAndNpcIdAndMissionDate(Long userId, String npcId, LocalDate date);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from NpcMissionSessionEntity s where s.id = :id")
    Optional<NpcMissionSessionEntity> lockById(Long id);

    @Modifying
    @Query("update NpcMissionSessionEntity s set s.replyReservedUntil = null where s.id = :id and s.replyReservedUntil = :reservation")
    void releaseReply(Long id, Instant reservation);

    List<NpcMissionSessionEntity> findByUserIdAndOpeningReservedUntilIsNullOrderByUpdatedAtDescIdDesc(Long userId, Pageable page);

    @Query("select s.memorySummary from NpcMissionSessionEntity s where s.userId = :userId and s.npcId = :npcId " +
            "and s.missionDate < :date and s.memorySummary is not null order by s.missionDate desc")
    List<String> recentMemories(Long userId, String npcId, LocalDate date, Pageable page);

    @Modifying
    @Query("delete from NpcMissionSessionEntity s where s.userId = :userId")
    void purgeByUserId(Long userId);
}
