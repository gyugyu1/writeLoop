package com.writeloop.dto;

import java.time.LocalDate;
import java.util.List;

public record LaroopDialogueDto(LocalDate date, List<Line> dailyPack, List<Line> commonPool) {
    public record Line(String id, String role, String category, String triggerKey, String messageKo,
                       String expression, String meaningKo, String exampleEn, int priority, int version) {}

    public record Scene(String room, String outfit, String weather) {
        public Scene {
            room = summary(room);
            outfit = summary(outfit);
            weather = summary(weather);
        }

        private static String summary(String text) {
            if (text == null || text.isBlank()) return null;
            return text.strip().codePoints().limit(160)
                    .collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append).toString();
        }
    }
}
