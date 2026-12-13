package com.writeloop.service;

import com.writeloop.dto.AdminFeedbackMetricsDto;
import com.writeloop.dto.AdminFeedbackMetricsItemDto;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Transactional
class AdminFeedbackMetricsServiceTest extends IntegrationTestSupport {
    @Autowired AdminFeedbackMetricsService service;

    private final LocalDate date = LocalDate.of(2002, 10, 1);
    private final Timestamp start = Timestamp.from(date.atStartOfDay(ZoneId.of("Asia/Seoul")).toInstant());

    @Test
    void summarizesCallsFailuresLatencyAndTokensPerFeature() {
        call("ANSWER", true, 10_000L, 1_000L, 400L, 300L);
        call("ANSWER", true, 20_000L, 1_200L, 0L, 350L);
        call("ANSWER", null, 40_000L, null, 999L, null);
        call("ANSWER", true, 12_000L, null, null, null);
        call("COACH", true, 3_000L, 500L, 0L, 120L);
        jdbc.update("""
                insert into feedback_diagnosis_logs (prompt_id, prompt_topic, prompt_difficulty, prompt_question_en,
                    prompt_question_ko, learner_answer, llm_provider, execution_status, input_fingerprint,
                    retry_attempted, provider_retry_attempted, created_at)
                values ('test','a','A','q','q','a','test','OK','a',1,1,?),
                       ('test','a','A','q','q','a','test','OK','b',1,0,?)
                """, start, start);
        jdbc.update("""
                insert into feedback_timing_logs(trace_id, feedback_type, phase_scope, phase, elapsed_ms, created_at)
                values ('test','COACH','OTHER','test',1,?), ('test','COACH','LLM','test',1,?)
                """, start, Timestamp.from(start.toInstant().plusSeconds(86400)));
        AdminFeedbackMetricsDto metrics = service.summarize(date, date);

        assertThat(metrics.totalCalls()).isEqualTo(5);
        assertThat(metrics.totalFailedCalls()).isEqualTo(1);
        assertThat(metrics.answerContractRetries()).isEqualTo(2);
        assertThat(metrics.answerProviderRetries()).isEqualTo(1);
        // 화면 순서는 문장 피드백, 영어일기, Now in English, 코치다. 호출이 없는 기능도 0으로 보인다.
        assertThat(metrics.items()).extracting(AdminFeedbackMetricsItemDto::feedbackType)
                .containsExactly("ANSWER", "DIARY", "NOW_IN_ENGLISH", "COACH");

        AdminFeedbackMetricsItemDto answer = metrics.items().get(0);
        assertThat(answer.calls()).isEqualTo(4);
        assertThat(answer.failedCalls()).isEqualTo(1);
        assertThat(answer.failureRate()).isEqualTo(0.25);
        assertThat(answer.p50ElapsedMs()).isEqualTo(12_000L);
        assertThat(answer.p95ElapsedMs()).isEqualTo(40_000L);
        assertThat(answer.callsWithTokens()).isEqualTo(2);
        assertThat(answer.inputTokens()).isEqualTo(2_200L);
        assertThat(answer.cachedInputTokens()).isEqualTo(400L);
        assertThat(answer.outputTokens()).isEqualTo(650L);

        AdminFeedbackMetricsItemDto diary = metrics.items().get(1);
        assertThat(diary.calls()).isZero();
        assertThat(diary.p50ElapsedMs()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"DIARY", "COACH", "NOW_IN_ENGLISH"})
    void filtersNewFeatureAndWeightsCacheByInputTokens(String feature) {
        call("ANSWER", true, 1, 1L, null, null);
        call(feature, true, 500, 100L, 80L, 20L);
        call(feature, false, 200, 300L, 20L, 5L);
        var metrics = service.summarize(date, date, feature);
        assertThat(metrics.totalCalls()).isEqualTo(2);
        assertThat(metrics.totalFailedCalls()).isOne();
        assertThat(metrics.items()).singleElement().satisfies(item -> {
            assertThat(item.feedbackType()).isEqualTo(feature);
            assertThat(item.cachedInputRate()).isEqualTo(.25);
        });
    }

    @Test
    void acceptsExactly92DaysAndRejectsReversedOrLongerRanges() {
        for (int i = 20; i > 0; i--) call("DIARY", true, i, null, null, 1L);
        var item = service.summarize(date, date.plusDays(91), "DIARY").items().getFirst();
        assertThat(item.p95ElapsedMs()).isEqualTo(19);
        assertThat(item.p50ElapsedMs()).isEqualTo(10);
        assertThat(item.cachedInputRate()).isNull();
        assertThat(item.callsWithTokens()).isEqualTo(20);
        assertThatThrownBy(() -> service.summarize(date, date.minusDays(1)))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.summarize(date, date.plusDays(92)))
                .isInstanceOf(ResponseStatusException.class);
    }

    private void call(String feature, Boolean success, long elapsedMs, Long input, Long cached, Long output) {
        jdbc.update("""
                insert into feedback_timing_logs(trace_id, feedback_type, phase_scope, phase, success, elapsed_ms,
                    llm_input_tokens, llm_cached_input_tokens, llm_output_tokens, created_at)
                values ('test',?,'LLM','test',?,?,?,?,?,?)
                """, feature, success, elapsedMs, input, cached, output, start);
    }
}
