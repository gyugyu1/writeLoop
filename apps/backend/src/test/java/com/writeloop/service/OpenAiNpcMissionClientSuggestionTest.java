package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class OpenAiNpcMissionClientSuggestionTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void nextSuggestionsKeepBothPhrasesInOrder() throws Exception {
        var phrases = JSON.readTree("""
                [" Nice to meet you! ", "My name is..."]
                """);
        assertThat(OpenAiNpcMissionClient.nextSuggestions(phrases)).containsExactly("Nice to meet you!", "My name is...");
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"nextSuggestions\":null}", "{\"nextSuggestions\":[]}",
            "{\"nextSuggestions\":\"hello\"}", "{\"nextSuggestions\":[\"Hello!\"]}",
            "{\"nextSuggestions\":[\"Hello!\",\"How are you?\",\"What's new?\"]}",
            "{\"nextSuggestions\":[\"Hello!\",false]}", "{\"nextSuggestions\":[\"Hello!\",\"  \"]}",
            "{\"nextSuggestions\":[\"Hello!\",\"Hi\"]}", "{\"nextSuggestions\":[\"Hello!\",\"반가워요\"]}",
            "{\"nextSuggestions\":[\"Hello!\",\"This phrase is too long to fit in a chip.\"]}"})
    void invalidOrMissingNextSuggestionsDropTheEntirePair(String output) throws Exception {
        assertThat(OpenAiNpcMissionClient.nextSuggestions(JSON.readTree(output).path("nextSuggestions"))).isEmpty();
    }

    private static JsonNode node(String expression, String meaningKo, String exampleEn) throws Exception {
        return JSON.readTree(JSON.writeValueAsString(java.util.Map.of(
                "expression", expression, "meaningKo", meaningKo, "exampleEn", exampleEn)));
    }

    @Test
    void validSuggestionIsKeptAndStripped() throws Exception {
        var suggestion = OpenAiNpcMissionClient.suggestedExpression(
                node(" keep in touch ", " 연락하다 ", " Let's keep in touch. "));
        assertThat(suggestion).isNotNull();
        assertThat(suggestion.expression()).isEqualTo("keep in touch");
        assertThat(suggestion.meaningKo()).isEqualTo("연락하다");
        assertThat(suggestion.exampleEn()).isEqualTo("Let's keep in touch.");
    }

    @Test
    void malformedSuggestionIsDroppedInsteadOfThrowing() throws Exception {
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", "연락하다", ""))).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", "연락하다", "   "))).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("", "연락하다", "Hi."))).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", " ", "Hi."))).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("a".repeat(256), "연락하다", "Hi."))).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", "가".repeat(256), "Hi."))).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("keep in touch", "연락하다", "a".repeat(1001)))).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("연락하다", "연락하다", "Hi."))).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(node("123 !?", "연락하다", "Hi."))).isNull();
    }

    @Test
    void missingOrNonObjectSuggestionIsNull() throws Exception {
        assertThat(OpenAiNpcMissionClient.suggestedExpression(JSON.nullNode())).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(JSON.missingNode())).isNull();
        assertThat(OpenAiNpcMissionClient.suggestedExpression(JSON.readTree("{\"expression\":\"x\"}"))).isNull();
    }
}
