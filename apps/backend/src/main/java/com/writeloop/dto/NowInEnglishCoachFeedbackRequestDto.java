package com.writeloop.dto;

public record NowInEnglishCoachFeedbackRequestDto(
        String text,
        String createdAt,
        String entryId,
        String polishedFromText
) {
    public NowInEnglishCoachFeedbackRequestDto(String text, String createdAt, String entryId) {
        this(text, createdAt, entryId, null);
    }
}
