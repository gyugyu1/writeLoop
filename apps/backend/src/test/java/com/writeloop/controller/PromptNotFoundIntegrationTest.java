package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.CoachHelpRequestDto;
import com.writeloop.dto.FeedbackRequestDto;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class PromptNotFoundIntegrationTest extends IntegrationTestSupport {

    @Test
    void unknownPromptIsNotFoundForLookupFeedbackAndCoach() {
        String id = "missing-" + UUID.randomUUID();
        var feedback = new FeedbackRequestDto(id, "I walk.", null, "INITIAL", "guest-" + UUID.randomUUID());
        var help = new CoachHelpRequestDto(id, "어떻게 써요?");

        for (var response : List.of(
                rest.getForEntity("/api/prompts/" + id, JsonNode.class),
                rest.postForEntity("/api/feedback", feedback, JsonNode.class),
                rest.postForEntity("/api/coach/help", help, JsonNode.class))) {
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
            assertThat(response.getBody().path("code").asText()).isEqualTo("PROMPT_NOT_FOUND");
            assertThat(response.getBody().path("message").asText()).isEqualTo("질문을 찾지 못했어요.");
        }
    }
}
