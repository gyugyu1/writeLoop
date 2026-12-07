package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import java.util.List;

public interface NpcMissionTurnRepository extends JpaRepository<NpcMissionTurnEntity, Long> {
    @Modifying
    @Query("""
            update NpcMissionTurnEntity t set t.messageEn = :en, t.translationKo = :ko
            where t.sessionId = :sessionId and t.turnNo = :turnNo and t.speaker = 'NPC'
            """)
    int updateDialogue(Long sessionId, int turnNo, String en, String ko);

    boolean existsBySessionIdAndSpeaker(Long sessionId, String speaker);
    List<NpcMissionTurnEntity> findBySessionIdOrderByTurnNo(Long sessionId);
    List<NpcMissionTurnEntity> findBySessionIdInOrderBySessionIdAscTurnNoAsc(List<Long> sessionIds);
}
