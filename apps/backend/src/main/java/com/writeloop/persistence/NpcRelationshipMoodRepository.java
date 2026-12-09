package com.writeloop.persistence;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import java.util.Optional;

public interface NpcRelationshipMoodRepository extends JpaRepository<NpcRelationshipMood, NpcRelationshipMood.Key> {
    @Query(value = "select id from users where id = :userId for update", nativeQuery = true)
    long lockAccount(long userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select m from NpcRelationshipMood m where m.userId = :userId and m.npcId = :npcId")
    Optional<NpcRelationshipMood> lockRow(long userId, String npcId);

    default NpcRelationshipMood lockRelationship(long userId, String npcId) {
        lockAccount(userId);
        return lockRow(userId, npcId).orElseGet(() -> new NpcRelationshipMood(userId, npcId));
    }
}
