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
    @Query("select s from NpcMissionSessionEntity s where s.userId = :userId and s.npcId = :npcId and s.missionDate = :date")
    Optional<NpcMissionSessionEntity> lockForDate(Long userId, String npcId, LocalDate date);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from NpcMissionSessionEntity s where s.id = :id")
    Optional<NpcMissionSessionEntity> lockById(Long id);

    @Query("select coalesce(max(s.episodeDay), 0) from NpcMissionSessionEntity s where s.userId = :userId " +
            "and s.npcId = :npcId and s.episodeKey = :key and s.clearedAt is not null and s.missionDate < :date")
    int lastClearedDay(Long userId, String npcId, String key, LocalDate date);

    @Query("select coalesce(sum(s.friendshipPoints), 0) from NpcMissionSessionEntity s " +
            "where s.userId = :userId and s.npcId = :npcId")
    int friendshipPoints(Long userId, String npcId);

    @Modifying
    @Query("update NpcMissionSessionEntity s set s.replyReservedUntil = null where s.id = :id and s.replyReservedUntil = :reservation")
    void releaseReply(Long id, Instant reservation);

    List<NpcMissionSessionEntity> findByUserIdAndOpeningReservedUntilIsNullOrderByUpdatedAtDescIdDesc(Long userId, Pageable page);

    @Query("select s.memorySummary from NpcMissionSessionEntity s where s.userId = :userId and s.npcId = :npcId " +
            "and s.missionDate < :date and s.memorySummary is not null order by s.missionDate desc")
    List<String> recentMemories(Long userId, String npcId, LocalDate date, Pageable page);

    @Query("select s.npcId from NpcMissionSessionEntity s where s.userId = :userId and s.npcId <> :npcId "
            + "and s.missionDate <= :date and s.openingReservedUntil is null "
            + "and (s.memorySummary is not null or s.episodeKey is not null) order by s.updatedAt desc, s.id desc")
    List<String> recentNeighborIds(Long userId, String npcId, LocalDate date, Pageable page);

    @Query("select s from NpcMissionSessionEntity s where s.userId = :userId and s.npcId = :npcId "
            + "and s.missionDate <= :date and s.episodeKey is not null and s.openingReservedUntil is null "
            + "order by s.missionDate desc")
    List<NpcMissionSessionEntity> recentEpisodes(Long userId, String npcId, LocalDate date, Pageable page);

    @Modifying
    @Query("delete from NpcMissionSessionEntity s where s.userId = :userId")
    void purgeByUserId(Long userId);
}
