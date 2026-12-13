package com.writeloop.dto;

import jakarta.validation.constraints.NotBlank;

public record CoachHelpRequestDto(
        @NotBlank(message = "질문을 선택해 주세요.") String promptId,
        String question,
        String sessionId,
        String answer,
        String attemptType
) {
    public CoachHelpRequestDto(String promptId, String question) {
        this(promptId, question, null, null, null);
    }
}
