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

    @Test
    void statusSentencesAreNotMistakenForFarewellsButRealGoodbyesAre() {
        var npc = NpcMissionCatalog.OLIVER;
        assertThat(OpenAiNpcMissionClient.hasFarewell(npc, "Later, I'll bake more.", "고양이도 잘 지내.")).isFalse();
        assertThat(OpenAiNpcMissionClient.hasFarewell(npc, "The cat is doing well.", "고양이도 잘 지내요.")).isFalse();
        assertThat(OpenAiNpcMissionClient.hasFarewell(npc, "Thanks! Later.", "고마워요.")).isTrue();
        assertThat(OpenAiNpcMissionClient.hasFarewell(npc, "Good luck. See you tomorrow!", "행운을 빌어요.")).isTrue();
        assertThat(OpenAiNpcMissionClient.hasFarewell(npc, "Nice talk.", "그럼 잘 가요.")).isFalse();
        assertThat(OpenAiNpcMissionClient.hasFarewell(npc, "Nice talk.", "오늘은 여기까지. 또 봐!")).isTrue();
    }
}
