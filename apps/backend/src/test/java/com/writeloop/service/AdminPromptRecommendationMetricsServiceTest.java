package com.writeloop.service;

import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Transactional
class AdminPromptRecommendationMetricsServiceTest extends IntegrationTestSupport {
    @Autowired AdminPromptRecommendationMetricsService metricsService;
    @Autowired TodayQuestionRecommendationService recommendations;

    private final LocalDate date = LocalDate.of(2003, 4, 21);
    private final String promptId = UUID.randomUUID().toString();

    @Test
    void aggregatesCountsAndRatesAfterDifficultyFilter() {
        insertPrompt();
        exposure(1L, "A", "FEATURED", "QUICK_START", null, null, 1);
        exposure(2L, "A", "FEATURED", "QUICK_START", "s1", null, 2);
        exposure(3L, "A", "FEATURED", "QUICK_START", "s2", "s2", 3);
        exposure(4L, "B", "FEATURED", "OTHER", "s3", null, 4);
        var metrics = metricsService.summarize(date, date, DailyDifficultyDto.A);

        assertThat(metrics.totalShownCount()).isEqualTo(3);
        assertThat(metrics.totalClickedCount()).isEqualTo(2);
        assertThat(metrics.totalStartedCount()).isEqualTo(2);
        assertThat(metrics.totalCompletedCount()).isEqualTo(1);
        assertThat(metrics.clickRate()).isEqualTo(0.6667);
        assertThat(metrics.startRate()).isEqualTo(0.6667);
        assertThat(metrics.completeRate()).isEqualTo(0.3333);
        assertThat(metrics.items()).singleElement().satisfies(item -> {
            assertThat(item.promptId()).isEqualTo(promptId);
            assertThat(item.topic()).isEqualTo(promptId + " - Weekend");
            assertThat(item.questionEn()).isEqualTo("Question");
            assertThat(item.slotType()).isEqualTo("FEATURED");
            assertThat(item.reasonCode()).isEqualTo("QUICK_START");
            assertThat(item.shownCount()).isEqualTo(3);
            assertThat(item.clickedCount()).isEqualTo(2);
            assertThat(item.startedCount()).isEqualTo(2);
            assertThat(item.completedCount()).isEqualTo(1);
            assertThat(item.completionAfterStartRate()).isEqualTo(0.5);
        });
    }

    @Test
    void splitsSlotsAndReasonsAndMergesLegacyDuplicatesBeforeGrouping() {
        // viewer_key가 NULL이면 동일한 날짜와 질문에도 여러 행이 남을 수 있다.
        exposure(null, "A", "PREPICK_FEATURED", "QUICK_START", "s1", null, 1);
        exposure(null, "A", "FEATURED", "OLD", null, null, 2);
        exposure(null, "A", "FEATURED", "STREAK_KEEPER", null, null, 3);
        exposure(null, "A", "ALTERNATIVE_1", "REUSE", null, "s1", 4);
        exposure(2L, "A", "ALTERNATIVE_1", "REUSE", "  ", null, 5);
        var metrics = metricsService.summarize(date, date, null);
        assertThat(metrics.totalShownCount()).isEqualTo(2);
        assertThat(metrics.totalClickedCount()).isEqualTo(1);
        assertThat(metrics.totalStartedCount()).isEqualTo(1);
        assertThat(metrics.totalCompletedCount()).isEqualTo(1);
        assertThat(metrics.items()).extracting(item -> item.slotType() + ":" + item.reasonCode())
                .containsExactlyInAnyOrder("FEATURED:STREAK_KEEPER", "ALTERNATIVE_1:REUSE");
        var featured = metrics.items().stream().filter(i -> i.slotType().equals("FEATURED")).findFirst().orElseThrow();
        assertThat(featured.startedCount()).isOne();
        assertThat(featured.completedCount()).isOne();
        assertThat(featured.topic()).isEmpty();
    }

    @Test
    void acceptsExactly92DaysAndRejectsReversedOrLongerRanges() {
        exposure(1L, "A", "FEATURED", "QUICK_START", null, null, 1);
        assertThat(metricsService.summarize(date.minusDays(91), date, null).totalShownCount()).isOne();
        assertThat(metricsService.summarize(date.minusDays(91), date.minusDays(1), null).totalShownCount()).isZero();
        assertThatThrownBy(() -> metricsService.summarize(date, date.plusDays(92), null))
                .isInstanceOf(ApiException.class).hasMessageContaining("92");
        assertThatThrownBy(() -> metricsService.summarize(date, date.minusDays(1), null))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void activeDifficultyQueryLoadsTopicAndCategoryForMixedCaseData() {
        insertPrompt();
        assertThat(recommendations.activePromptsForDifficulty(" a "))
                .filteredOn(p -> promptId.equals(p.getId())).extracting(PromptEntity::getTopic)
                .containsExactly(promptId + " - Weekend");
        assertThat(recommendations.activePromptsForDifficulty("b"))
                .extracting(PromptEntity::getId).doesNotContain(promptId);
    }

    private void insertPrompt() {
        jdbc.update("insert into prompt_topic_categories(name) values (?)", promptId);
        jdbc.update("""
                insert into prompt_topic_details(category_id,name)
                select id,'Weekend' from prompt_topic_categories where name=?
                """, promptId);
        jdbc.update("""
                insert into prompts(id,topic_detail_id,question_en,question_ko,difficulty,tip)
                select ?,d.id,'Question','질문','a','tip' from prompt_topic_details d
                join prompt_topic_categories c on c.id=d.category_id where c.name=?
                """, promptId, promptId);
    }

    private void exposure(Long user, String difficulty, String slot, String reason, String started,
                          String completed, int second) {
        var shown = date.atStartOfDay().plusSeconds(second);
        jdbc.update("""
                insert into prompt_recommendation_exposures(recommended_date, user_id, prompt_id, difficulty,
                        slot_type, reason_code, score, shown_at, clicked_at, started_session_id, completed_session_id)
                values (?,?,?,?,?,?,84,?,?,?,?)
                """, date, user, promptId, difficulty, slot, reason, shown,
                started == null || started.isBlank() ? null : shown, started, completed);
    }
}
