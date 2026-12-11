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

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "phrases|phrase|at 7 a.m.", "phrases|phrase|Mr. Kim's bakery", "frames|phrase|I wake up at ___ a.m.",
            "phrases|meaningKo|TV 보기", "phrases|meaningKo|OK라고 말하기", "phrases|meaningKo|SNS에 올리기",
            "frames|meaningKo|___ T-shirt를 입었어"
    })
    void acceptsNumbersAbbreviationsAndEverydayLatinInKorean(String group, String field, String value) throws Exception {
        var result = sample();
        ((ObjectNode) result.at("/" + group + "/0")).put(field, value);
        assertThat(NpcLaroopHints.parse(0, result).turnIndex()).isZero();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {"phrases|phrase|warm coffee...", "phrases|phrase|at 7.",
            "phrases|meaningKo|warm 커피 coffee"})
    void stillRejectsSentenceStopsAndEnglishInKoreanMeanings(String group, String field, String value) throws Exception {
        var result = sample();
        ((ObjectNode) result.at("/" + group + "/0")).put(field, value);
        assertThatThrownBy(() -> NpcLaroopHints.parse(0, result)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void apologyFallbackOffersOnlyApologyFrames() {
        var result = NpcLaroopHints.apologyFallback(3);
        assertThat(result.turnIndex()).isEqualTo(3);
        assertThat(result.frames()).extracting("phrase").allMatch(p -> p.toString().contains("___"));
        assertThat(result.phrases()).hasSize(2);
    }
}
