package com.writeloop.controller;

import com.writeloop.dto.LoginRequestDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.CoachService;
import com.writeloop.service.FeedbackService;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RequestValidationTest {
    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private final AuthService auth = mock(AuthService.class);
    private final FeedbackService feedback = mock(FeedbackService.class);
    private final CoachService coach = mock(CoachService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
            new FeedbackController(auth, feedback), new CoachController(coach, auth))
            .setControllerAdvice(handler).build();

    @Test
    void rejectsBlankAnswerBeforeCallingService() throws Exception {
        mvc.perform(post("/api/feedback").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"promptId":"p1","answer":"  "}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.message").value("답변을 입력해 주세요."));
        verifyNoInteractions(auth, feedback);
    }

    @ParameterizedTest
    @ValueSource(strings = {"null", "[]"})
    void requiresExpressions(String expressions) throws Exception {
        mvc.perform(post("/api/coach/usage-check").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"promptId":"p1","answer":"I went home.","expressions":%s}
                                """.formatted(expressions)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.message").value("확인할 표현을 입력해 주세요."));
        verifyNoInteractions(auth, coach);
    }

    @Test
    void reportsConstraintMessageOrFallback() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            var violations = factory.getValidator().validate(new LoginRequestDto("", "password", false));
            var response = handler.handleConstraintViolation(new ConstraintViolationException(violations));
            assertThat(response.getStatusCode().value()).isEqualTo(400);
            assertThat(response.getBody()).isEqualTo(Map.of("code", "INVALID_REQUEST", "message", "이메일을 입력해 주세요."));
            assertThat(handler.handleConstraintViolation(new ConstraintViolationException(Set.of())).getBody())
                    .containsEntry("message", "요청 내용을 확인해 주세요.");
        }
    }
}
