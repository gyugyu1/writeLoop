package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class OpenAiNpcMissionClientSuggestionTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void koreanInputCannotProduceAChipAskingTheResidentToSpeakKorean() {
        var chips = JSON.createArrayNode()
                .add("explain ___ in Korean").add("another word for ___");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(chips, "다시 말해 줘")).isEmpty();
    }


    @Test
    void nextSuggestionsKeepBothPhrasesInOrder() throws Exception {
        var phrases = JSON.readTree("""
                [" sweet and tangy ", "I prefer ___"]
                """);
        assertThat(OpenAiNpcMissionClient.nextSuggestions(phrases, "")).containsExactly(
                new SuggestedPhraseHint("sweet and tangy", null), new SuggestedPhraseHint("I prefer ___", null));
    }

    @Test
    void bilingualSuggestionsKeepPhrasesAndMeaningsInOrder() throws Exception {
        var suggestions = JSON.readTree("""
                [{"phraseEn":" sweet and tangy ", "meaningKo":" 새콤달콤한 "},
                 {"phraseEn":"I prefer ___", "meaningKo":"___을 더 좋아해"}]
                """);
        assertThat(OpenAiNpcMissionClient.nextSuggestions(suggestions, "")).containsExactly(
                new SuggestedPhraseHint("sweet and tangy", "새콤달콤한"),
                new SuggestedPhraseHint("I prefer ___", "___을 더 좋아해"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Tomorrow sounds lovely", "WHAT TIME SHALL WE MEET"})
    void meetingFillersDropTheSuggestionPair(String filler) {
        var suggestions = JSON.createArrayNode();
        suggestions.addObject().put("phraseEn", "a red ribbon");
        suggestions.addObject().put("phraseEn", filler);
        assertThat(OpenAiNpcMissionClient.nextSuggestions(suggestions, "")).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"meaningKo\":false}", "{\"meaningKo\":\"\"}", "{\"meaningKo\":\"hello\"}"})
    void badMeaningOnlyDropsThatTranslation(String fields) throws Exception {
        var suggestions = JSON.createArrayNode();
        var first = (com.fasterxml.jackson.databind.node.ObjectNode) JSON.readTree(fields);
        suggestions.add(first.put("phraseEn", "tart berries"));
        suggestions.addObject().put("phraseEn", "I prefer ___").put("meaningKo", "___을 더 좋아해");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(suggestions, "")).containsExactly(
                new SuggestedPhraseHint("tart berries", null), new SuggestedPhraseHint("I prefer ___", "___을 더 좋아해"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"nextSuggestions\":null}", "{\"nextSuggestions\":[]}",
            "{\"nextSuggestions\":\"hello\"}", "{\"nextSuggestions\":[\"tart berries\"]}",
            "{\"nextSuggestions\":[\"tart berries\",\"How are you?\",\"What's new?\"]}",
            "{\"nextSuggestions\":[\"tart berries\",false]}", "{\"nextSuggestions\":[\"tart berries\",\"  \"]}",
            "{\"nextSuggestions\":[\"tart berries\",\"Hi\"]}", "{\"nextSuggestions\":[\"tart berries\",\"반가워요\"]}",
            "{\"nextSuggestions\":[\"tart berries\",\"This phrase is too long to fit in a chip.\"]}"})
    void invalidOrMissingNextSuggestionsDropTheEntirePair(String output) throws Exception {
        assertThat(OpenAiNpcMissionClient.nextSuggestions(JSON.readTree(output).path("nextSuggestions"), "")).isEmpty();
    }

    private static JsonNode node(String expression, String meaningKo, String exampleEn) throws Exception {
        return JSON.readTree(JSON.writeValueAsString(java.util.Map.of(
                "expression", expression, "meaningKo", meaningKo, "exampleEn", exampleEn)));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "linger | Some endings linger.", "linger | The melody lingered.", "linger | The scent is lingering.",
            "make | That makes sense.", "make | I love making music.", "turn out | It turned out well.",
            "a single word | Some feelings don't need a single word."})
    void acceptsExpressionsSpokenVerbatimOrInTheirBaseForm(String expression, String reply) throws Exception {
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node(expression, "뜻", "An example."), reply))
                .isNotNull().extracting("expression").isEqualTo(expression);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "without a word | Some feelings don't need a single word.", "turn out | Turn around and look out.",
            "art | I like tart berries.", "single word | Just a single. Word games are fun.", "see you | See you."})
    void dropsUnspokenExpressionsAndBasicGreetings(String expression, String reply) throws Exception {
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node(expression, "뜻", "An example."), reply)).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"I love tart berries.", "I like the sweeter ones", "The berries are sweet!"})
    void completedAnswersCannotBeWritingHints(String answer) {
        var hints = JSON.createArrayNode().add("I prefer ___").add(answer);
        assertThat(OpenAiNpcMissionClient.nextSuggestions(hints, "")).isEmpty();
    }

    @Test
    void validSuggestionIsKeptAndStripped() throws Exception {
        var suggestion = OpenAiNpcMissionClient.suggestedExpression(
                node(" keep in touch ", " 연락하다 ", " Let's keep in touch. "), "We keep in touch by letter.");
        assertThat(suggestion).isNotNull();
        assertThat(suggestion.expression()).isEqualTo("keep in touch");
        assertThat(suggestion.meaningKo()).isEqualTo("연락하다");
        assertThat(suggestion.exampleEn()).isEqualTo("Let's keep in touch.");
        assertThat(suggestion.exampleKo()).isNull();
    }

    @Test
    void exampleTranslationIsOptionalIndependentlyOfTheCard() throws Exception {
        var suggestion = (com.fasterxml.jackson.databind.node.ObjectNode) node("unwind", "긴장을 풀다", "I unwind after work.");
        assertThat(OpenAiNpcMissionClient.suggestedExpression(suggestion.put("exampleKo", " 퇴근 후 긴장을 풀어. "), "I unwind here.").exampleKo())
                .isEqualTo("퇴근 후 긴장을 풀어.");
        assertThat(OpenAiNpcMissionClient.suggestedExpression(suggestion.put("exampleKo", false), "I unwind here.").exampleKo()).isNull();
    }

    @Test
    void malformedSuggestionIsDroppedInsteadOfThrowing() throws Exception {
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", "연락하다", ""), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", "연락하다", "   "), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("", "연락하다", "Hi."), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", " ", "Hi."), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("a".repeat(256), "연락하다", "Hi."), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", "가".repeat(256), "Hi."), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", "연락하다", "a".repeat(1001)), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("연락하다", "연락하다", "Hi."), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("123 !?", "연락하다", "Hi."), "We keep in touch.")).isNull();
    }

    @Test
    void missingOrNonObjectSuggestionIsNull() throws Exception {
        assertThat(OpenAiNpcMissionClient.suggestedExpression(JSON.nullNode(), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(JSON.missingNode(), "We keep in touch.")).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(JSON.readTree("{\"expression\":\"x\"}"), "We keep in touch.")).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"SOFT JAZZ", "really soft jazz", "Well, soft jazz too"})
    void echoOfOneUserSentenceInvalidatesTheHintPair(String echo) {
        var chips = JSON.createArrayNode().add(echo).add("a steady beat");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(chips, "Hi! Soft jazz.")).isEmpty();
    }

    @Test
    void differentAnswersCanShareAStarterButNotBeVariantsOfTheSameChip() {
        var chips = JSON.createArrayNode().add("soft drums").add("soft piano");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(chips, "I like jazz.")).hasSize(2);
        var duplicates = JSON.createArrayNode().add("soft drums").add("really soft drums");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(duplicates, "I like jazz.")).isEmpty();
    }
}
