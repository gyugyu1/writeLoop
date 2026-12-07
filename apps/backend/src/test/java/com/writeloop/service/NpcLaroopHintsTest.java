package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class NpcLaroopHintsTest {
    @ParameterizedTest
    @CsvSource({
            "frames,phrase,I like coffee", "frames,phrase,I like ___. Coffee is good",
            "phrases,phrase,I love coffee", "phrases,phrase,Warm coffee.", "phrases,phrase,I like ___",
            "phrases,meaningKo,warm coffee"
    })
    void rejectsInvalidGeneratedHints(String group, String field, String value) throws Exception {
        var result = sample();
        ((ObjectNode) result.at("/" + group + "/0")).put(field, value);
        assertThatThrownBy(() -> NpcLaroopHints.parse(0, result)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsMissingPhrasesAndFormalCoachLine() throws Exception {
        var result = sample();
        result.withArray("phrases").remove(0);
        assertThatThrownBy(() -> NpcLaroopHints.parse(0, result)).isInstanceOf(IllegalArgumentException.class);
        var formal = sample().put("coachLineKo", "빈칸을 채워 보세요.");
        assertThatThrownBy(() -> NpcLaroopHints.parse(0, formal)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void fallbackKeepsSafeHintsFromTheLatestQuestionAndSuppliesMissingParts() {
        var result = NpcLaroopHints.fallback(2, List.of(new SuggestedPhraseHint("I picked ___", "___ 골랐어"),
                new SuggestedPhraseHint("wildflowers", "들꽃"), new SuggestedPhraseHint("I like flowers."),
                new SuggestedPhraseHint("my garden")));
        assertThat(result.turnIndex()).isEqualTo(2);
        assertThat(result.frames()).extracting("phrase").containsExactly("I picked ___");
        assertThat(result.phrases()).extracting("phrase").containsExactly("wildflowers", "for example");
    }

    private ObjectNode sample() throws Exception {
        return (ObjectNode) new ObjectMapper().readTree("""
                {"coachLineKo":"빈칸을 채워 봐!", "frames":[{"phrase":"I like ___","meaningKo":"___ 좋아해"}],
                 "phrases":[{"phrase":"warm coffee","meaningKo":"따뜻한 커피"},{"phrase":"hot tea","meaningKo":"뜨거운 차"}]}
                """);
    }
}
