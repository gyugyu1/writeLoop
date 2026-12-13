package com.writeloop.persistence;

import jakarta.persistence.*;
import lombok.*;

import java.io.Serializable;
import java.time.Instant;

@Entity
@Table(name = "saved_expression_review_events")
@IdClass(ExpressionReviewEvent.Key.class)
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
@Getter
public class ExpressionReviewEvent {
    @Id private Long expressionId;
    @Id private String sourceKind;
    @Id private String sourceEventKey;
    private Instant occurredAt;
    private Integer rating;

    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private Long expressionId;
        private String sourceKind;
        private String sourceEventKey;
    }
}
