package com.writeloop.service;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Locale;

final class NowInEnglishPromptTime {
    static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    static final DateTimeFormatter SAVED_AT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm 'KST'", Locale.ROOT)
            .withZone(SEOUL);
    static final DateTimeFormatter ENTRY_TIME = DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT).withZone(SEOUL);

    private NowInEnglishPromptTime() {}

    static String format(String timestamp, DateTimeFormatter format) {
        if (timestamp == null || timestamp.isBlank()) return "";
        try {
            return format.format(Instant.parse(timestamp.trim()));
        } catch (DateTimeParseException exception) {
            return timestamp.trim();
        }
    }
}
