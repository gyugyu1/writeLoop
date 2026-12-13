package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

public record CoachHelpResponseDto(
        String promptId,
        String userQuestion,
        String coachReply,
        List<CoachExpressionDto> expressions,
        String interactionId,
        @JsonInclude(JsonInclude.Include.NON_NULL) String responseSource
) {
    public CoachHelpResponseDto(
            String promptId,
            String userQuestion,
            String coachReply,
            List<CoachExpressionDto> expressions,
            String interactionId
    ) {
        this(promptId, userQuestion, coachReply, expressions, interactionId, null);
    }

    public CoachHelpResponseDto(
            String promptId,
            String userQuestion,
            String coachReply,
            List<CoachExpressionDto> expressions
    ) {
        this(promptId, userQuestion, coachReply, expressions, null);
    }
}
