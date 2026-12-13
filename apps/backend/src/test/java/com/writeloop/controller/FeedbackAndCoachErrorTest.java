package com.writeloop.controller;

import com.writeloop.service.AuthService;
import com.writeloop.service.CoachService;
import com.writeloop.service.FeedbackService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class FeedbackAndCoachErrorTest {

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = "internal provider error")
    void returnsSafeKoreanMessagesEvenWithoutAnExceptionMessage(String detail) {
        var error = new IllegalStateException(detail);
        var auth = mock(AuthService.class);
        var feedback = new FeedbackController(auth, mock(FeedbackService.class)).handleIllegalState(error);
        var coach = new CoachController(mock(CoachService.class), auth).handleIllegalState(error);

        assertThat(feedback.getStatusCode()).isEqualTo(HttpStatus.BAD_GATEWAY);
        assertThat(feedback.getBody()).isEqualTo(Map.of("code", "FEEDBACK_UNAVAILABLE",
                "message", "피드백을 가져오지 못했어요. 잠시 후 다시 시도해 주세요."));
        assertThat(coach.getStatusCode()).isEqualTo(HttpStatus.BAD_GATEWAY);
        assertThat(coach.getBody()).isEqualTo(Map.of("code", "COACH_UNAVAILABLE",
                "message", "코치 답변을 가져오지 못했어요. 잠시 후 다시 시도해 주세요."));
    }
}
