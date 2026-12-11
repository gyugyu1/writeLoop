package com.writeloop.dto;

public record NowInEnglishCoachFeedbackRequestDto(
        String text,
        String createdAt,
        String entryId
) {
}
