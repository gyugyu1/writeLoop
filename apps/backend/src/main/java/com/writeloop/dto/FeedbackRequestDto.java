package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

public record FeedbackRequestDto(
        String promptId,
        String answer,
        String sessionId,
        String attemptType,
        String guestId,
        String submissionId,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        LanguageRevealContext revealContext
) {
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
