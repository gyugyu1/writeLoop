package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;

public record NowInEnglishEntryDto(
        String id,
        String text,
        String polishedFromEntryId,
        String polishedFromText,
        String dateKey,
        Instant createdAt,
        @JsonInclude(JsonInclude.Include.NON_NULL) NowInEnglishCoachFeedbackResponseDto coachFeedback
) {
    public NowInEnglishEntryDto(String id, String text, String polishedFromEntryId, String polishedFromText,
                               String dateKey, Instant createdAt) {
        this(id, text, polishedFromEntryId, polishedFromText, dateKey, createdAt, null);
    }
}
