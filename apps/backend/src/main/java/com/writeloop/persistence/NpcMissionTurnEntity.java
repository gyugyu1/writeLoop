package com.writeloop.persistence;

import jakarta.persistence.*;
import com.writeloop.dto.NpcMissionDto.SuggestedExpression;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

@Entity
@Table(name = "npc_mission_turns")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class NpcMissionTurnEntity {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false)
    private Long sessionId;
    @Column(nullable = false)
    private int turnNo;
    @Column(nullable = false, length = 4)
    private String speaker;
    @Column(nullable = false, columnDefinition = "text")
    private String messageEn;
    @Column(columnDefinition = "text")
    private String translationKo;
    @Column(columnDefinition = "text")
    private String tipKo;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "suggested_expression_json")
    private SuggestedExpression suggestedExpression;
    @Column(length = 255)
    private String practicedExpression;
    @Column(nullable = false)
    private Instant createdAt;

    public NpcMissionTurnEntity(Long sessionId, int turnNo, String speaker, String messageEn,
                                String translationKo, String tipKo, Instant now) {
        this.sessionId = sessionId;
        this.turnNo = turnNo;
        this.speaker = speaker;
        this.messageEn = messageEn;
        this.translationKo = translationKo;
        this.tipKo = tipKo;
        this.createdAt = now;
    }

    @Column(length = 12)
    private String interactionKind;
    @Column(columnDefinition = "char(36)")
    private String clientRequestId;

    public void identify(boolean repair, String requestId) {
        interactionKind = repair ? "REPAIR" : "NORMAL";
        clientRequestId = requestId;
    }

    public boolean isNormalUserTurn() {
        return "USER".equals(speaker) && !"REPAIR".equals(interactionKind);
    }

    public void recordSuggestion(SuggestedExpression suggestion) {
        suggestedExpression = suggestion;
    }

    public void recordPractice(String expression) {
        practicedExpression = expression;
    }
}
