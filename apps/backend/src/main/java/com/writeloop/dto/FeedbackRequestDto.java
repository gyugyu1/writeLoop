package com.writeloop.dto;

public record FeedbackRequestDto(
        String promptId,
        String answer,
        String sessionId,
        String attemptType,
        String guestId,
        String submissionId,
        ReviewContext reviewContext
) {
    public FeedbackRequestDto(String promptId, String answer, String sessionId, String attemptType, String guestId, String submissionId) {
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
