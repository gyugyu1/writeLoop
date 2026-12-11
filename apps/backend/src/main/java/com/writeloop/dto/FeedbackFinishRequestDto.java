package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

public record FeedbackFinishRequestDto(String guestId, @JsonInclude(JsonInclude.Include.NON_NULL) Boolean softComplete) {
    public FeedbackFinishRequestDto(String guestId) {
        this(guestId, null);
    }
}
