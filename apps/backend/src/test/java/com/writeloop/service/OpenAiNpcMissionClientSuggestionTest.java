package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class OpenAiNpcMissionClientSuggestionTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void koreanInputCannotProduceAChipAskingTheResidentToSpeakKorean() {
        var chips = JSON.createArrayNode()
                .add("Explain it in Korean, please.").add("Could you say it again?");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(chips, 2, "다시 말해 줘")).isEmpty();
    }


    @Test
    void nextSuggestionsKeepBothPhrasesInOrder() throws Exception {
        var phrases = JSON.readTree("""
                [" Nice to meet you! ", "My name is..."]
                """);
        assertThat(OpenAiNpcMissionClient.nextSuggestions(phrases, 2)).containsExactly(
                new SuggestedPhraseHint("Nice to meet you!", null), new SuggestedPhraseHint("My name is...", null));
    }

    @Test
    void bilingualSuggestionsKeepPhrasesAndMeaningsInOrder() throws Exception {
        var suggestions = JSON.readTree("""
                [{"phraseEn":" Nice to meet you! ", "meaningKo":" 만나서 반가워! "},
                 {"phraseEn":"My name is...", "meaningKo":"내 이름은 …이야."}]
                """);
        assertThat(OpenAiNpcMissionClient.nextSuggestions(suggestions, 2)).containsExactly(
                new SuggestedPhraseHint("Nice to meet you!", "만나서 반가워!"),
                new SuggestedPhraseHint("My name is...", "내 이름은 …이야."));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Tomorrow sounds lovely.", "WHAT TIME SHALL WE MEET?"})
    void meetingFillersDropTheSuggestionPair(String filler) {
        var suggestions = JSON.createArrayNode();
        suggestions.addObject().put("phraseEn", "I like the red ribbon.");
        suggestions.addObject().put("phraseEn", filler);
        assertThat(OpenAiNpcMissionClient.nextSuggestions(suggestions, 2)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"meaningKo\":false}", "{\"meaningKo\":\"\"}", "{\"meaningKo\":\"hello\"}"})
    void badMeaningOnlyDropsThatTranslation(String fields) throws Exception {
        var suggestions = JSON.createArrayNode();
        var first = (com.fasterxml.jackson.databind.node.ObjectNode) JSON.readTree(fields);
        suggestions.add(first.put("phraseEn", "Hello!"));
        suggestions.addObject().put("phraseEn", "Goodbye!").put("meaningKo", "잘 가!");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(suggestions, 2)).containsExactly(
                new SuggestedPhraseHint("Hello!", null), new SuggestedPhraseHint("Goodbye!", "잘 가!"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"nextSuggestions\":null}", "{\"nextSuggestions\":[]}",
            "{\"nextSuggestions\":\"hello\"}", "{\"nextSuggestions\":[\"Hello!\"]}",
            "{\"nextSuggestions\":[\"Hello!\",\"How are you?\",\"What's new?\"]}",
            "{\"nextSuggestions\":[\"Hello!\",false]}", "{\"nextSuggestions\":[\"Hello!\",\"  \"]}",
            "{\"nextSuggestions\":[\"Hello!\",\"Hi\"]}", "{\"nextSuggestions\":[\"Hello!\",\"반가워요\"]}",
            "{\"nextSuggestions\":[\"Hello!\",\"This phrase is too long to fit in a chip.\"]}"})
    void invalidOrMissingNextSuggestionsDropTheEntirePair(String output) throws Exception {
        assertThat(OpenAiNpcMissionClient.nextSuggestions(JSON.readTree(output).path("nextSuggestions"), 2)).isEmpty();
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
        assertThat(suggestion.exampleKo()).isNull();
    }

    @Test
    void exampleTranslationIsOptionalIndependentlyOfTheCard() throws Exception {
        var suggestion = (com.fasterxml.jackson.databind.node.ObjectNode) node("hello", "안녕", "Hello there.");
        assertThat(OpenAiNpcMissionClient.suggestedExpression(suggestion.put("exampleKo", " 안녕하세요. ")).exampleKo())
                .isEqualTo("안녕하세요.");
        assertThat(OpenAiNpcMissionClient.suggestedExpression(suggestion.put("exampleKo", false)).exampleKo()).isNull();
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

    @ParameterizedTest
    @ValueSource(strings = {"I LIKE JAZZ!", "I really like jazz.", "I like jazz…", "Well, I like jazz too."})
    void echoOfOneUserSentenceInvalidatesTheHintPair(String echo) {
        var chips = JSON.createArrayNode().add(echo).add("The bass is lovely.");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(chips, 2, "Hi! I like jazz.")).isEmpty();
    }

    @Test
    void differentAnswersCanShareAStarterButNotBeVariantsOfTheSameChip() {
        var chips = JSON.createArrayNode().add("I like drums.").add("I like piano.");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(chips, 2, "I like jazz.")).hasSize(2);
        var duplicates = JSON.createArrayNode().add("I like drums.").add("I really like drums!");
        assertThat(OpenAiNpcMissionClient.nextSuggestions(duplicates, 2, "I like jazz.")).isEmpty();
    }
}
