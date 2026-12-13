package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Objects;

public record ProductFunnelEventRequestDto(EventType eventType, Mode mode, String guestId) {
    public ProductFunnelEventRequestDto {
        Objects.requireNonNull(eventType);
        Objects.requireNonNull(mode);
    }

    public enum EventType {
        WRITING_STARTED, NOTIFICATION_TAPPED, HINT_EXPANDED, COACH_OPENED, COMPLETE_VIEWED;

        // Jackson의 기본 숫자 순번 매핑을 허용하지 않는다.
        @JsonCreator
        public static EventType parse(String value) {
            return valueOf(value);
        }
    }

    public enum Mode {
        QUESTION, DIARY, NOW;

        @JsonCreator
        public static Mode parse(String value) {
            return valueOf(value);
        }
    }
}
