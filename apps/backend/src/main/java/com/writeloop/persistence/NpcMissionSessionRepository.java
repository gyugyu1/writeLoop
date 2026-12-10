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
    boolean existsByUserIdAndNpcIdAndMissionDateBefore(Long userId, String npcId, LocalDate date);

    record Assignment(LocalDate missionDate, String smalltalkPromptKey, String missionKey, String episodeKey) {}

    List<Assignment> findTop8ByUserIdAndNpcIdAndMissionDateBeforeOrderByMissionDateDesc(
            Long userId, String npcId, LocalDate date);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from NpcMissionSessionEntity s where s.userId = :userId and s.npcId = :npcId and s.missionDate = :date")
    Optional<NpcMissionSessionEntity> lockForDate(Long userId, String npcId, LocalDate date);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from NpcMissionSessionEntity s where s.id = :id")
    Optional<NpcMissionSessionEntity> lockById(Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from NpcMissionSessionEntity s where s.id = :id and s.userId = :userId and s.npcId = :npc")
    Optional<NpcMissionSessionEntity> lockOwned(long id, long userId, String npc);

    @Query("select coalesce(max(s.episodeDay), 0) from NpcMissionSessionEntity s where s.userId = :userId " +
            "and s.npcId = :npcId and s.episodeKey = :key and (s.episodeAdvanced = true or (s.episodeAdvanced is null and s.clearedAt is not null)) and s.missionDate < :date")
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

    @Modifying
    @Query("delete from NpcMissionSessionEntity s where s.userId = :userId")
    void purgeByUserId(Long userId);
}
