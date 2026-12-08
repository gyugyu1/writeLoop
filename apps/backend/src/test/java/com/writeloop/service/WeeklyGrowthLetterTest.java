package com.writeloop.service;

import com.writeloop.dto.WeeklyGrowthLetterDto.*;
import com.writeloop.exception.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.*;

class WeeklyGrowthLetterTest {
    static Content content(String text, String label, List<String> mastered) {
        return new Content("정원의 편지", "작은 정원을 보았어요.", List.of(new BestLine(text, "장면이 선명해요.", label)),
                "시간을 살짝 더해 봐요.", "I garden in the morning.", mastered,
                new Expression("in bloom", "꽃이 핀", "The garden is in bloom."), "다음 산책도 응원해요.");
    }

    @Test
    void seoulMondayStartsAt1500UtcOnSunday() {
        var midnight = Instant.parse("2026-12-06T15:00:00Z");
        assertThat(WeeklyGrowthLetterService.monday(LoopPointService.seoulDate(midnight.minusNanos(1))))
                .isEqualTo("2026-11-30");
        assertThat(WeeklyGrowthLetterService.monday(LoopPointService.seoulDate(midnight))).isEqualTo("2026-12-07");
    }

    @Test
    void structuredOutputRequiresEveryFieldInLetterOrder() throws Exception {
        var mapper = new ObjectMapper();
        String request = OpenAiStructuredOutputSupport.buildResponsesRequestBody(mapper, "test-model",
                "라룹이", "{}", "weekly_growth_letter", OpenAiWeeklyGrowthLetterClient.schema(), "low");
        var format = mapper.readTree(request).at("/text/format");
        assertThat(format.required("strict").booleanValue()).isTrue();
        var schema = format.required("schema");
        assertThat(schema.required("properties").fieldNames()).toIterable().containsExactly(
                "headlineKo", "greetingKo", "bestLines", "gentleHabitKo", "gentleHabitExampleEn",
                "masteredExpressions", "suggestedExpression", "closingKo");
        assertThat(schema.required("required").size()).isEqualTo(8);
        assertThat(schema.at("/properties/bestLines/items/required").size()).isEqualTo(3);
        assertThat(schema.at("/properties/suggestedExpression/required").size()).isEqualTo(3);
    }

    @Test
    void acceptsTypographicQuotesAndSpacingInAnOtherwiseVerbatimQuote() {
        var input = new WeeklyWritingActivity.Input(LocalDate.parse("2026-11-30"), List.of(),
                List.of(new WeeklyWritingActivity.Writing("영어 일기", "She said, “It’s  ‘spring’ today.”")), List.of());
        var letter = content("\"It's 'spring'\t today.\"", "영어 일기", List.of());
        assertThatCode(() -> OpenAiWeeklyGrowthLetterClient.validate(letter, input)).doesNotThrowAnyException();
    }

    @Test
    void requiresVerbatimQuotationFromItsAttributedSourceAndEvidenceForMastery() {
        var input = new WeeklyWritingActivity.Input(LocalDate.parse("2026-11-30"), List.of(),
                List.of(new WeeklyWritingActivity.Writing("영어 일기", "Today I planted tulips.")), List.of());
        assertThatCode(() -> OpenAiWeeklyGrowthLetterClient.validate(content("I planted tulips.", "영어 일기", List.of()), input))
                .doesNotThrowAnyException();
        for (var invalid : List.of(content("I planted roses.", "영어 일기", List.of()),
                content("I planted tulips.", "이웃 대화", List.of()),
                content("I planted tulips.", "영어 일기", List.of("made up")))) {
            assertThatThrownBy(() -> OpenAiWeeklyGrowthLetterClient.validate(invalid, input)).isInstanceOf(ApiException.class);
        }
    }
}
