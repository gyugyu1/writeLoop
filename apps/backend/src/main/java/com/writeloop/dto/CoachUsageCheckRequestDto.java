package com.writeloop.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record CoachUsageCheckRequestDto(
        @NotBlank(message = "질문을 선택해 주세요.") String promptId,
        @NotBlank(message = "답변을 입력해 주세요.") String answer,
        String sessionId,
        String guestId,
        Integer attemptNo,
        @NotNull(message = "확인할 표현을 입력해 주세요.")
        @Size(min = 1, message = "확인할 표현을 입력해 주세요.")
        List<String> expressions,
        String interactionId
) {
    public CoachUsageCheckRequestDto(
            String promptId,
            String answer,
            String sessionId,
            Integer attemptNo,
            List<String> expressions
    ) {
        this(promptId, answer, sessionId, null, attemptNo, expressions, null);
    }

    public CoachUsageCheckRequestDto(
            String promptId,
            String answer,
            String sessionId,
            Integer attemptNo,
            List<String> expressions,
            String interactionId
    ) {
        this(promptId, answer, sessionId, null, attemptNo, expressions, interactionId);
    }

    public CoachUsageCheckRequestDto(
            String promptId,
            String answer,
            String sessionId,
            String guestId,
            Integer attemptNo,
            List<String> expressions
    ) {
        this(promptId, answer, sessionId, guestId, attemptNo, expressions, null);
    }
}
