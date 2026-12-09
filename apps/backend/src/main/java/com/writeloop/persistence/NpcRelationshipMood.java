package com.writeloop.persistence;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import java.io.Serializable;
import java.time.Instant;

@Entity
@Table(name = "npc_relationship_moods")
@IdClass(NpcRelationshipMood.Key.class)
@Getter
@NoArgsConstructor
public class NpcRelationshipMood {
    public record Key(Long userId, String npcId) implements Serializable {}

    @Id private Long userId;
    @Id @Column(length = 16) private String npcId;
    private byte mood;
    private long revision;
    private Instant updatedAt;

    public NpcRelationshipMood(long userId, String npcId) {
        this.userId = userId;
        this.npcId = npcId;
    }

    public void change(int next, Instant now) {
        mood = (byte) next;
        revision++;
        updatedAt = now;
    }
}
