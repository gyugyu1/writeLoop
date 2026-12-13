package com.writeloop.persistence;

import jakarta.persistence.*;
import lombok.*;

import java.io.Serializable;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "saved_expression_review_days")
@IdClass(ExpressionReviewDay.Key.class)
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
@Getter
public class ExpressionReviewDay {
    @Id private Long expressionId;
    @Id private LocalDate reviewDate;
    private Instant firstEventAt;
    @Setter private int rating;
    @Embedded
    @AttributeOverrides({
        @AttributeOverride(name = "stabilityDays", column = @Column(name = "previous_stability_days")),
        @AttributeOverride(name = "difficulty", column = @Column(name = "previous_difficulty")),
        @AttributeOverride(name = "lastReviewedAt", column = @Column(name = "previous_last_reviewed_at")),
        @AttributeOverride(name = "nextReviewAt", column = @Column(name = "previous_next_review_at")),
        @AttributeOverride(name = "lapses", column = @Column(name = "previous_lapses"))
    })
    private ReviewMemory previous;

    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private Long expressionId;
        private LocalDate reviewDate;
    }
}
