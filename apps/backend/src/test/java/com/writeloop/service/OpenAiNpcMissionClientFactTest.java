package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class OpenAiNpcMissionClientFactTest {
    private final ObjectMapper json = new ObjectMapper();

    @Test
    void parsesOnlyCompleteFactsAndEnforcesLimitsInUnicodeCharacters() {
        var node = json.createObjectNode().put("category", " PET ").put("factKey", "k".repeat(64))
                .put("factText", "🐕".repeat(160));
        assertThat(OpenAiNpcMissionClient.rememberedFact(node))
                .isEqualTo(new NpcUserFactService.Fact("pet", "k".repeat(64), "🐕".repeat(160)));
        assertThat(OpenAiNpcMissionClient.rememberedFact(node.deepCopy().put("category", "unknown"))).isNull();
        assertThat(OpenAiNpcMissionClient.rememberedFact(node.deepCopy().put("factKey", "k".repeat(65)))).isNull();
        assertThat(OpenAiNpcMissionClient.rememberedFact(node.deepCopy().put("factText", "🐕".repeat(161)))).isNull();
        assertThat(OpenAiNpcMissionClient.rememberedFact(node.deepCopy().put("factText", "  "))).isNull();
        assertThat(OpenAiNpcMissionClient.rememberedFact(node.deepCopy().put("factKey", 3))).isNull();
        assertThat(OpenAiNpcMissionClient.rememberedFact(json.nullNode())).isNull();
        assertThat(OpenAiNpcMissionClient.rememberedFact(json.missingNode())).isNull();
    }
}
