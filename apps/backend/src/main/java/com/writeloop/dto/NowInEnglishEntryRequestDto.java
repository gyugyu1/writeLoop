package com.writeloop.dto;

import java.time.Instant;

public record NowInEnglishEntryRequestDto(
        String id,
        String text,
        String polishedFromEntryId,
        String polishedFromText,
        String dateKey,
        Instant createdAt,
        ReviewContext reviewContext
) {
    public NowInEnglishEntryRequestDto(String id, String text, String polishedFromEntryId, String polishedFromText, String dateKey, Instant createdAt) {
        this(id, text, polishedFromEntryId, polishedFromText, dateKey, createdAt, null);
    }

}
