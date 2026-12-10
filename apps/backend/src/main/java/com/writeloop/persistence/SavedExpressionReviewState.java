package com.writeloop.persistence;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import jakarta.persistence.*;
import lombok.Getter;
import java.time.Instant;
import java.time.LocalDate;

@Getter
@Entity
@DynamicUpdate
@Table(name = "saved_expression_review_states")
public class SavedExpressionReviewState {
    @Id private Long expressionId;
    private Double stabilityDays;
    private Double difficulty;
    @Convert(converter = UtcInstant.class)
    @JdbcTypeCode(SqlTypes.LOCAL_DATE_TIME)
    private Instant lastReviewedAt;
    @Convert(converter = UtcInstant.class)
    @JdbcTypeCode(SqlTypes.LOCAL_DATE_TIME)
    private Instant nextReviewAt;
    private int lapses;
    private LocalDate lastAssignedDate;
    private int modelVersion;

    @Converter
    public static class UtcInstant implements AttributeConverter<Instant, LocalDateTime> {
        public LocalDateTime convertToDatabaseColumn(Instant at) {
            return at == null ? null : LocalDateTime.ofInstant(at, ZoneOffset.UTC);
        }
        public Instant convertToEntityAttribute(LocalDateTime time) {
            return time == null ? null : time.toInstant(ZoneOffset.UTC);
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
