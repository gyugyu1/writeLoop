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
    void parsesMetadataIndependentlyAndOrdersAtMostFourKnownTags() throws Exception {
        var node = json.createObjectNode().put("category", "hobby").put("factKey", "reading").put("factText", "They read.").put("importance", 5);
        node.set("contextTags", json.readTree("[\" Night \",\"READ\",\"typo\",\"snow\",\"night\",\"rain\",\"home\"]"));
        var fact = OpenAiNpcMissionClient.rememberedFact(node);
        assertThat(fact.importance()).isEqualTo(5);
        assertThat(fact.contextTags()).containsExactly("rain", "snow", "night", "home");
        for (var bad : java.util.List.of("6", "0", "1.2", "\"5\"", "null", "4294967301")) {
            node.set("importance", json.readTree(bad));
            assertThat(OpenAiNpcMissionClient.rememberedFact(node).importance()).isEqualTo(3);
            assertThat(OpenAiNpcMissionClient.rememberedFact(node).contextTags()).isEqualTo(fact.contextTags());
        }
        node.put("importance", 5).put("contextTags", "rain");
        assertThat(OpenAiNpcMissionClient.rememberedFact(node).contextTags()).isEmpty();
        assertThat(OpenAiNpcMissionClient.rememberedFact(node.put("category", "plan")).importance()).isEqualTo(2);
        assertThat(OpenAiNpcMissionClient.rememberedFact(node.put("category", "mood")).importance()).isOne();
        assertThat(NpcMemoryContext.TAGS).hasSize(33).doesNotHaveDuplicates();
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
