package com.writeloop.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class DiaryFeedbackPromptSupportTest {

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void schemaRequiresOnlyGeneratedFieldsInGenerationOrder(boolean fullDiaries) {
        Map<String, Object> schema = DiaryFeedbackPromptSupport.jsonSchema(fullDiaries);
        List<String> expected = new ArrayList<>(List.of("fixPoints", "diaryAnswerBand", "summaryKo", "strengths"));
        if (fullDiaries) {
            expected.addAll(List.of("correctedDiary", "modelDiary", "modelDiaryKo"));
        }
        expected.addAll(List.of("rewriteIdeas", "diaryExpressions", "nextDiaryMission"));
        assertThat(topLevelKeys(schema)).containsExactlyElementsOf(expected);
        assertStrictObjects(schema);
    }

    @Test
    void generatesFullDiariesOnlyWhenRequested() {
        assertThat(DiaryFeedbackPromptSupport.developerPrompt(false)).doesNotContain("modelDiary");
        assertThat(DiaryFeedbackPromptSupport.developerPrompt(true)).contains("modelDiary");
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    @SuppressWarnings("unchecked")
    void fixPointsRequireAnOrderedNullableLanguageErrorTag(boolean fullDiaries) {
        Map<String, Object> properties = (Map<String, Object>) DiaryFeedbackPromptSupport.jsonSchema(fullDiaries).get("properties");
        Map<String, Object> fixPointItem = (Map<String, Object>) ((Map<String, Object>) properties.get("fixPoints")).get("items");
        Map<String, Object> fields = (Map<String, Object>) fixPointItem.get("properties");
        Map<String, Object> kind = (Map<String, Object>) fields.get("kind");

        assertThat(kind.get("enum")).isEqualTo(List.of("GRAMMAR", "WORD_CHOICE", "NATURALNESS", "FLOW", "SENTENCE_FORM"));
        assertThat(fields.keySet()).last().isEqualTo("errorTag");
        assertThat(fixPointItem.get("required")).isEqualTo(List.copyOf(fields.keySet()));
        Map<String, Object> tag = (Map<String, Object>) fields.get("errorTag");
        assertThat(tag.get("type")).isEqualTo(List.of("string", "null"));
        assertThat(tag.get("enum")).isEqualTo(Arrays.asList("ARTICLE", "VERB_TENSE", "VERB_FORM", "SUBJECT_VERB_AGREEMENT",
                "NOUN_NUMBER", "PREPOSITION", "WORD_ORDER", "SENTENCE_CORE", "CLAUSE_LINK", "WORD_CHOICE",
                "COLLOCATION", "IDIOMATIC_PHRASING", null));
    }

    private static void assertStrictObjects(Map<?, ?> schema) {
        if ("object".equals(schema.get("type"))) {
            Map<?, ?> properties = (Map<?, ?>) schema.get("properties");
            assertThat(schema.get("additionalProperties")).isEqualTo(false);
            assertThat(schema.get("required")).isEqualTo(List.copyOf(properties.keySet()));
            properties.values().forEach(child -> assertStrictObjects((Map<?, ?>) child));
        } else if ("array".equals(schema.get("type"))) {
            assertStrictObjects((Map<?, ?>) schema.get("items"));
        }
    }

    @Test
    void promptJudgesTheOriginalEntryAfterCorrections() {
        assertThat(DiaryFeedbackPromptSupport.developerPrompt(true))
                .contains("Write fixPoints first, then decide diaryAnswerBand", "how fully the entry conveys",
                        "events and feelings connect in time", "whether the errors block meaning")
                .doesNotContain("diaryFlow", "score");
    }

    @Test
    void explainsHowToUseMoodAndThePreviousDiary() {
        String prompt = DiaryFeedbackPromptSupport.developerPrompt(false);

        assertThat(prompt).contains("mood is the mood the learner picked");
        assertThat(prompt).contains("previousDiaryText is the learner's previous version");
        assertThat(prompt).doesNotContain("entryId:");
    }

    @SuppressWarnings("unchecked")
    private static List<String> topLevelKeys(Map<String, Object> schema) {
        return new ArrayList<>(((Map<String, Object>) schema.get("properties")).keySet());
    }

    private static DiaryFeedbackPromptContext context(boolean includeFullDiaries) {
        return new DiaryFeedbackPromptContext(
                "entry-1",
                2,
                "A rainy day",
                LocalDate.of(2026, 10, 22),
                "calm",
                "I walked to the park. It was raining.",
                "I walk to park.",
                includeFullDiaries
        );
    }
}
