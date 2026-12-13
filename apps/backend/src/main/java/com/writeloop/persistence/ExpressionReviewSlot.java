package com.writeloop.persistence;

import jakarta.persistence.*;
import lombok.*;

import java.io.Serializable;
import java.time.LocalDate;

@Entity
@Table(name = "saved_expression_review_slots")
@IdClass(ExpressionReviewSlot.Key.class)
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
@Getter
public class ExpressionReviewSlot {
    @Id private Long userId;
    @Id private LocalDate planDate;
    @Id private int slotNo;
    @Setter private Long expressionId;

    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private Long userId;
        private LocalDate planDate;
        private int slotNo;
    }
}
