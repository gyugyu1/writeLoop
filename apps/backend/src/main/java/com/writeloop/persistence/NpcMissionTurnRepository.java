package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface NpcMissionTurnRepository extends JpaRepository<NpcMissionTurnEntity, Long> {
    List<NpcMissionTurnEntity> findBySessionIdOrderByTurnNo(Long sessionId);
    List<NpcMissionTurnEntity> findBySessionIdInOrderBySessionIdAscTurnNoAsc(List<Long> sessionIds);
}
