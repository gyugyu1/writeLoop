package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.LearningReportDto.WeaknessExample;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.time.LocalDate;

import static com.writeloop.service.LearningSource.*;
import static com.writeloop.service.LearningTag.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class LearningReportExamplesTest {
    private final LearningReportExamples examples = new LearningReportExamples(
            mock(NamedParameterJdbcTemplate.class), new ObjectMapper());
    private final LocalDate day = LocalDate.of(2026, 12, 6);

    @ParameterizedTest
    @ValueSource(strings = {
            """
            {"languageCorrections":%s}
            """, """
            {"visibleFeedback":{"coachMove":{"languageCorrections":%s}}}
            """, """
            {"coachMove":{"languageCorrections":%s}}
            """, """
            {"visibleFeedback":{"completion":{"minorTips":%s}}}
            """, """
            {"completion":{"minorTips":%s}}
            """
    })
    void findsMatchingQuestionCorrectionAcrossStoredFormats(String format) {
        String payload = format.formatted("""
                [{"before":"pear","after":"a pear"},{"before":"apple","after":"an apple","reason":"모음 소리"}]
                """);
        assertThat(examples.extract(QUESTION, ARTICLE, "an apple", day, "I ate apple.", payload))
                .isEqualTo(new WeaknessExample("QUESTION", "apple", "an apple", "모음 소리", day));
    }

    @Test
    void usesContentInstructionWithoutSuggestionAndLimitsExcerpt() {
        var example = examples.extract(QUESTION, SPECIFIC_DETAIL, "", day, "text ".repeat(50), """
                {"coachMove":{"why":" ", "instruction":"예를 들어 보세요."}}
                """);
        assertThat(example.before()).hasSize(140);
        assertThat(example.after()).isEmpty();
        assertThat(example.reason()).isEqualTo("예를 들어 보세요.");
    }

    @Test
    void matchesFullDiarySuggestionBeforeLimitingEachField() {
        String after = "a".repeat(161);
        var example = examples.extract(DIARY, ARTICLE, after, day, null, """
                {"fixPoints":[{"revisedText":"other"},{"originalText":"%s","revisedText":"%s","reasonKo":"%s"}]}
                """.formatted("b".repeat(162), after, "가".repeat(181)));
        assertThat(example).isEqualTo(new WeaknessExample("DIARY", "b".repeat(160), "a".repeat(160), "가".repeat(180), day));
    }

    @Test
    void fallsBackOnlyWithUsableSuggestions() {
        assertThat(examples.extract(QUESTION, ARTICLE, "an apple", day, "text", "{broken"))
                .isEqualTo(new WeaknessExample("QUESTION", "", "an apple", "", day));
        assertThat(examples.extract(DIARY, ARTICLE, "an apple", day, null, """
                {"fixPoints":[{"revisedText":"a pear"}]}
                """)).isEqualTo(new WeaknessExample("DIARY", "", "an apple", "", day));
        assertThat(examples.extract(QUESTION, ARTICLE, null, day, "text", null)).isNull();
        assertThat(examples.extract(NOW, ARTICLE, "  ", day, "text", null)).isNull();
        assertThat(examples.extract(NOW, ARTICLE, "an apple", day, " an  apple ", null)).isNull();
    }
}
