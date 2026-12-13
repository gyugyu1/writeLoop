package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.NotBlank;

import java.time.Instant;

public record NowInEnglishEntryRequestDto(
        String id,
        @NotBlank(message = "작성한 문장을 입력해 주세요.") String text,
        String polishedFromEntryId,
        String polishedFromText,
        String dateKey,
        Instant createdAt,
        @JsonInclude(JsonInclude.Include.NON_NULL) ReviewContext reviewContext
) {
    public NowInEnglishEntryRequestDto(
            String id, String text, String polishedFromEntryId, String polishedFromText,
            String dateKey, Instant createdAt
    ) {
        this(id, text, polishedFromEntryId, polishedFromText, dateKey, createdAt, null);
    }
}
