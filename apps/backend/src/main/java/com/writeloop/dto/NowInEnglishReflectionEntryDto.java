package com.writeloop.dto;

public record NowInEnglishReflectionEntryDto(
        String text,
        String createdAt,
        String polishedFromText
) {
    public NowInEnglishReflectionEntryDto(String text, String createdAt) {
        this(text, createdAt, null);
    }
}
