package com.writeloop.persistence;

import jakarta.persistence.*;
import lombok.Getter;
import java.time.Instant;
import java.time.LocalDate;

@Getter
@Entity
@org.hibernate.annotations.DynamicUpdate
@Table(name = "saved_expression_review_states")
public class SavedExpressionReviewState {
    @Id private Long expressionId;
    private Double stabilityDays;
    private Double difficulty;
    @Convert(converter = UtcInstant.class) private Instant lastReviewedAt;
    @Convert(converter = UtcInstant.class) private Instant nextReviewAt;
    private int lapses;
    private LocalDate lastAssignedDate;
    private int modelVersion;

    @Converter
    public static class UtcInstant implements AttributeConverter<Instant, java.time.LocalDateTime> {
        public java.time.LocalDateTime convertToDatabaseColumn(Instant at) {
            return at == null ? null : java.time.LocalDateTime.ofInstant(at, java.time.ZoneOffset.UTC);
        }
        public Instant convertToEntityAttribute(java.time.LocalDateTime time) {
            return time == null ? null : time.toInstant(java.time.ZoneOffset.UTC);
        }
    }

    public void reviewed(double stability, double difficulty, Instant at, Instant next, int lapses) {
        this.stabilityDays = stability;
        this.difficulty = difficulty;
        this.lastReviewedAt = at;
        this.nextReviewAt = next;
        this.lapses = lapses;
    }
}
