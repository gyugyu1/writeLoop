package com.writeloop.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.CoachHelpRequestDto;
import com.writeloop.dto.CoachUsageCheckRequestDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.CoachService;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.Collections;
import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CoachControllerLimitTest {
    private final CoachService coach = mock(CoachService.class);
    private final AuthService auth = mock(AuthService.class);
    private final ObjectMapper mapper = new ObjectMapper();
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new CoachController(coach, auth))
            .setControllerAdvice(new GlobalExceptionHandler()).build();

    @Test
    void rejectsOversizedHelpBeforeAnalysis() throws Exception {
        send("help", new CoachHelpRequestDto("prompt", "질".repeat(301)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("COACH_QUESTION_TOO_LONG"))
                .andExpect(jsonPath("$.message", containsString("300자")));
        send("help", new CoachHelpRequestDto("prompt", "질문", null, "a".repeat(4001), null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("COACH_ANSWER_TOO_LONG"))
                .andExpect(jsonPath("$.message", containsString("4,000자")));
        verifyNoInteractions(coach);
    }

    @Test
    void rejectsOversizedUsageBeforeTrimmingOrDeduplication() throws Exception {
        send("usage-check", usage("a".repeat(4001), List.of("hello")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("COACH_ANSWER_TOO_LONG"));
        send("usage-check", usage("hello", Collections.nCopies(21, "hello")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("COACH_TOO_MANY_EXPRESSIONS"))
                .andExpect(jsonPath("$.message", containsString("20개")));
        send("usage-check", usage("hello", List.of("hello", "a".repeat(200) + " ")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("COACH_EXPRESSION_TOO_LONG"))
                .andExpect(jsonPath("$.message", containsString("200자")));
        verifyNoInteractions(coach);
    }

    @Test
    void allowsGuestAtAllInclusiveLimits() throws Exception {
        when(auth.getCurrentUserIdOrNull(any(), any())).thenReturn(null);
        String answer = "a".repeat(4000);
        var help = new CoachHelpRequestDto("prompt", "질".repeat(300), null, answer, null);
        var check = usage(answer, Collections.nCopies(20, "a".repeat(200)));
        send("help", help).andExpect(status().isOk());
        send("usage-check", check).andExpect(status().isOk());
        verify(coach).help(eq(help), isNull(), anyString());
        verify(coach).checkUsage(eq(check), isNull(), anyString());
    }

    private CoachUsageCheckRequestDto usage(String answer, List<String> expressions) {
        return new CoachUsageCheckRequestDto("prompt", answer, null, null, expressions);
    }

    private ResultActions send(String path, Object body) throws Exception {
        return mvc.perform(post("/api/coach/" + path).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsBytes(body)));
    }
}
