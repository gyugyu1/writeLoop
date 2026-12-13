package com.writeloop.dto;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.persistence.SavedExpressionSourceType;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.json.JsonTest;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@JsonTest
class ApiContractFixtureTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 13);
    private static final LocalDate MONDAY = TODAY.minusDays(6);
    private static final SavedExpressionPractice PRACTICE = new SavedExpressionPractice(
            List.of(new SavedExpressionPractice.Expression(42L, "take a walk")));

    @Autowired
    private ObjectMapper mapper;

    private JsonNode assertFixture(String name, Object response) throws IOException {
        var file = Path.of("../../contracts/api-fixtures", name + ".json").toFile();
        JsonNode actual = mapper.readTree(mapper.writeValueAsBytes(response));
        assertThat(actual).as(name).isEqualTo(mapper.readTree(file));
        return actual;
    }

    @Test
    void feedback() throws IOException {
        var tip = new FeedbackLanguageCorrectionDto("GRAMMAR_LOCAL", "관사", "in park", "in the park", "특정 공원이에요.");
        var completion = new FeedbackCompletionDto("완료", "산책을 묘사했어요.", "잘했어요.", "시간도 적어 보세요.",
                null, List.of(tip));
        var feedback = new FeedbackResponseDto("p1", "s1", 2, true, "완료", "일상을 설명했어요.",
                List.of("활동 묘사"), List.of(), List.of(new InlineFeedbackSegmentDto("REPLACE", "in park", "in the park")),
                List.of(), "I take a walk in the park.", List.of(), "I take a walk every day.", "매일 산책해요.",
                "시간을 덧붙여 보세요.", null, new FeedbackLoopDto("COMPLETE", "완료", "finish", "마치기", "자세히"),
                null, null, completion, null, null, null, "공원에서 산책해요.", null, null, PRACTICE);
        var json = assertFixture("feedback-response", feedback);
        assertThat(json.has("grammarFeedback")).isFalse();
        assertThat(json.has("corrections")).isFalse();
        assertThat(json.has("correctedAnswer")).isFalse();
    }

    @Test
    void diaryFeedback() throws IOException {
        var expression = new DiaryExpressionDto("take a walk", "산책하다", "I take a walk.", "일상에 써요.", List.of("일상"));
        var feedback = new DiaryFeedbackResponseDto("diary-feedback-v1", "d1", 1, 85, true,
                DiaryAnswerBand.DIARY_CLEAR_BASIC, "산책한 날을 썼어요.", List.of("활동 묘사"), "", "", "",
                List.of(new DiaryCorrectionPointDto("GRAMMAR_LOCAL", "시제", "take", "took", "어제 일이에요.", "I took a walk.")),
                new DiaryFlowDto("어제", "기쁨", "공원", "상쾌함", "흐름이 좋아요.", List.of("Then")),
                List.of(new DiaryRewriteIdeaDto("시간", "아침에", "시간을 넣어요.", "In the morning")),
                List.of(expression), List.of(expression),
                new DiaryMissionDto("TIME", "시간", "언제인지 써 보세요.", "Yesterday"), List.of());
        assertFixture("diary-feedback-response", new DiaryFeedbackWithPointsDto(feedback,
                new LoopPointsRewardDto("diary", 2, 12, false), PRACTICE));
    }

    @Test
    void savedExpression() throws IOException {
        var time = Instant.parse("2026-12-13T03:00:00Z");
        assertFixture("saved-expression", new SavedExpressionDto(42L, "take a walk", "산책하다", "일상에 써요.",
                "I take a walk.", SavedExpressionSourceType.DIARY_EXPRESSION, null, null, null, null, null,
                List.of("일상"), 1, time, time, 3, time, "DIARY", "I took a walk.", 1, true));
    }

    @Test
    void coachHelp() throws IOException {
        var expression = new CoachExpressionDto("take a walk", "산책하다", "일상에 써요.", "I take a walk.", "PHRASE");
        assertFixture("coach-help-response", new CoachHelpResponseDto("p1", "산책은 영어로?", "take a walk를 써 보세요.",
                List.of(expression), "coach1", "DETERMINISTIC"));
    }

    @Test
    void todayWritingStatus() throws IOException {
        assertFixture("today-writing-status", new TodayWritingStatusDto(TODAY.toString(), true, 1, 2, 3,
                10, 20, true, 5, 3, 2, 0, List.of("QUESTION", "DIARY")));
    }

    @Test
    void learningReport() throws IOException {
        var activity = new LearningReportDto.Activity("DIARY", "일기", 5);
        var summary = new LearningReportDto.Summary(12, 10, true, 0, MONDAY,
                new LearningReportDto.Activities(List.of(activity), 5), TODAY);
        var example = new LearningReportDto.WeaknessExample("DIARY", "take", "took", "어제 일이에요.", TODAY);
        var weakness = new LearningReportDto.Weakness("past", "tense", "과거형", 1, 0.2, "시제를 확인해요.", List.of(example));
        var week = new LearningReportDto.WeekPoint(MONDAY, 5, 1, 0.2, -10.0);
        assertFixture("learning-report", new LearningReportDto(summary,
                List.of(new LearningReportDto.GroupTrend("tense", List.of(week))), List.of(weakness),
                List.of(new LearningReportDto.Improvement("past", "tense", "과거형", 0.3, 0.2, -10.0)),
                new LearningReportDto.RewriteStats(5, 4, 0.8, 1L, 2),
                new LearningReportDto.WeeklyStatus(MONDAY, TODAY, 5, 3, true, true, false, 1),
                List.of(new LearningReportDto.WeeklySummary(MONDAY, TODAY, 1, 5, false)),
                List.of(trend(TODAY)), List.of(trend(TODAY.withDayOfMonth(1)))));
    }

    private LearningReportDto.PeriodTrend trend(LocalDate start) {
        return new LearningReportDto.PeriodTrend("tense",
                List.of(new LearningReportDto.PeriodPoint(start, 5, 1, 0.2, -10.0)));
    }

    @Test
    void adminLearningFunnel() throws IOException {
        assertFixture("admin-learning-funnel", new AdminLearningFunnelDto(MONDAY, TODAY, 7,
                new AdminLearningFunnelDto.Practice(10, 9, 8, 4, 3, 0.5, 0.3),
                new AdminLearningFunnelDto.Diary(5, 2, 0.4),
                new AdminLearningFunnelDto.NowInEnglish(4, 1, 0.25),
                new AdminLearningFunnelDto.SavedExpressions(3),
                new AdminLearningFunnelDto.Retention(10, 5, 3, 0.6, 4, 1, 0.25),
                new AdminLearningFunnelDto.Events(8, 7, 6, 5, 4)));
    }
}
