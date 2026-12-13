package com.writeloop.persistence;

import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;

@Entity
@Table(name = "saved_expression_review_states")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Getter
public class ExpressionReviewState {
    @Id private Long expressionId;
    @Embedded @Setter private ReviewMemory memory;
    @Setter private LocalDate lastAssignedDate;
    private int modelVersion = 5;

    public ExpressionReviewState(Long expressionId, ReviewMemory memory) {
        this.expressionId = expressionId;
        this.memory = memory;
    }
}
