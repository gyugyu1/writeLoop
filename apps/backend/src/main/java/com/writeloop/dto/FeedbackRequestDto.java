package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.NotBlank;

public record FeedbackRequestDto(
        @NotBlank(message = "질문을 선택해 주세요.") String promptId,
        @NotBlank(message = "답변을 입력해 주세요.") String answer,
        String sessionId,
        String attemptType,
        String guestId,
        String submissionId,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        LanguageRevealContext revealContext,
        @JsonInclude(JsonInclude.Include.NON_NULL) ReviewContext reviewContext
) {
    public FeedbackRequestDto(
            String promptId, String answer, String sessionId, String attemptType, String guestId,
            String submissionId, LanguageRevealContext revealContext
    ) {
        this(promptId, answer, sessionId, attemptType, guestId, submissionId, revealContext, null);
    }

    public FeedbackRequestDto(String promptId, String answer, String sessionId, String attemptType,
                              String guestId, String submissionId) {
        this(promptId, answer, sessionId, attemptType, guestId, submissionId, null);
    }

    public FeedbackRequestDto(
            String promptId,
            String answer,
            String sessionId,
            String attemptType,
            String guestId
    ) {
        this(promptId, answer, sessionId, attemptType, guestId, null);
    }
}
