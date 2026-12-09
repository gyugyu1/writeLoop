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
        // The parent lock serializes first creation. Avoid locking gaps shared by unrelated new users.
        var key = new NpcRelationshipMood.Key(userId, npcId);
        if (!existsById(key)) return new NpcRelationshipMood(userId, npcId);
        return lockRow(userId, npcId).orElseThrow();
    }
}
