import { apiFetch } from "@/lib/api/http";
import {
  getAdminLearningFunnelMetrics,
  getLearningReport,
  getSavedExpressions,
  getTodayWritingStatus,
  requestCoachHelp,
  requestDiaryFeedback,
  submitFeedback
} from "@/lib/api";
import type {
  AdminLearningFunnelMetrics,
  CoachHelpResponse,
  DiaryFeedback,
  Feedback,
  LearningReport,
  SavedExpression,
  TodayWritingStatus
} from "@/lib/types";
import feedback from "../../../../contracts/api-fixtures/feedback-response.json";
import diary from "../../../../contracts/api-fixtures/diary-feedback-response.json";
import expression from "../../../../contracts/api-fixtures/saved-expression.json";
import coach from "../../../../contracts/api-fixtures/coach-help-response.json";
import today from "../../../../contracts/api-fixtures/today-writing-status.json";
import report from "../../../../contracts/api-fixtures/learning-report.json";
import funnel from "../../../../contracts/api-fixtures/admin-learning-funnel.json";

const answer = { promptId: "p1", answer: "I take a walk." };
const question = { promptId: coach.promptId, question: coach.userQuestion };

it("문답 완료의 교정 팁과 직접 쓴 저장 표현을 유지한다", async () => {
  respond(feedback);
  const result: Feedback = await submitFeedback(answer);
  // JSON에서 string으로 읽힌 열거값은 실제 응답과 대조하면서 타입도 검사한다.
  const expected: Feedback = {
    ...feedback,
    inlineFeedback: feedback.inlineFeedback.map((part) => ({ ...part, type: "REPLACE" })),
    completion: {
      ...feedback.completion,
      minorTips: feedback.completion.minorTips.map((tip) => ({ ...tip, kind: "GRAMMAR_LOCAL" }))
    }
  };
  expect(result).toMatchObject(expected);
  expect(result.completion?.minorTips?.[0].kind).toBe("GRAMMAR_LOCAL");
  expect(result.savedExpressionPractice?.expressions[0].id).toBe(expression.id);
});

it("일기 응답에 펼쳐진 적립 결과와 저장 표현을 읽는다", async () => {
  respond(diary);
  const result: DiaryFeedback = await requestDiaryFeedback(diary.entryId, { bodyText: answer.answer });
  const expected: DiaryFeedback = {
    ...diary,
    diaryAnswerBand: "DIARY_CLEAR_BASIC",
    loopPoints: { ...diary.loopPoints, activity: "diary" }
  };
  expect(result).toEqual(expected);
  expect(result.savedExpressionPractice?.expressions).toEqual(diary.savedExpressionPractice.expressions);
});

it("일기 표현의 연습 이력과 복습 후보를 유지한다", async () => {
  respond([expression]);
  const [item]: SavedExpression[] = await getSavedExpressions();
  const expected: SavedExpression = { ...expression, sourceType: "DIARY_EXPRESSION", practiceRank: 1 };
  expect(item).toEqual(expected);
});

it("코치 표현에 식별자를 붙이고 응답 출처를 유지한다", async () => {
  respond(coach);
  const result: CoachHelpResponse = await requestCoachHelp(question);
  const expected: Omit<CoachHelpResponse, "expressions"> = coach;
  expect(result.responseSource).toBe(expected.responseSource);
  expect(result.coachReply).toBe(expected.coachReply);
  expect(result.expressions[0]).toMatchObject({ id: expect.any(String), expression: expression.expression });
});

it("통합 연속 기록과 완료 모드를 읽는다", async () => {
  respond(today);
  const result: TodayWritingStatus | null = await getTodayWritingStatus();
  const expected: TodayWritingStatus = { ...today, todayCompletedModes: ["QUESTION", "DIARY"] };
  expect(result).toEqual(expected);
});

it("학습 리포트의 기준일, 일별과 월별 추이, 최근 사례를 유지한다", async () => {
  respond(report);
  const result: LearningReport = await getLearningReport();
  const expected: LearningReport = {
    ...report,
    weaknesses: report.weaknesses.map((item) => ({
      ...item,
      recentExamples: item.recentExamples.map((example) => ({ ...example, source: "DIARY" }))
    }))
  };
  expect(result).toEqual(expected);
  expect(result.summary.currentDate).toBe(today.date);
  expect(result.dailyGroupTrends?.[0].points[0].periodStartDate).toBe(today.date);
  expect(result.monthlyGroupTrends?.[0].points[0].periodStartDate).toBe("2026-12-01");
  expect(result.weaknesses[0].recentExamples?.[0].after).toBe("took");
});

it("관리자 학습 퍼널의 전환과 재방문 지표를 읽는다", async () => {
  respond(funnel satisfies AdminLearningFunnelMetrics);
  expect(await getAdminLearningFunnelMetrics()).toEqual(funnel);
});

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

function respond(body: unknown) {
  jest.mocked(apiFetch).mockResolvedValueOnce({ ok: true, status: 200, json: async () => body } as Response);
}

function without<T extends object>(body: T, ...fields: (keyof T)[]) {
  const legacy: Partial<T> = { ...body };
  for (const field of fields) delete legacy[field];
  return legacy;
}

it("옛 서버가 완료 팁, 저장 표현, 코치 출처를 보내지 않아도 읽는다", async () => {
  respond({
    ...without(feedback, "savedExpressionPractice"),
    completion: without(feedback.completion, "minorTips")
  });
  const result = await submitFeedback(answer);
  expect(result.completion?.headline).toBe(feedback.completion.headline);
  expect(result.completion?.minorTips).toBeUndefined();
  expect(result.savedExpressionPractice).toBeUndefined();

  respond(without(diary, "savedExpressionPractice"));
  const entry = await requestDiaryFeedback(diary.entryId, { bodyText: answer.answer });
  expect(entry.entryId).toBe(diary.entryId);
  expect(entry.savedExpressionPractice).toBeUndefined();

  respond(without(coach, "responseSource"));
  const help = await requestCoachHelp(question);
  expect(help.coachReply).toBe(coach.coachReply);
  expect(help.responseSource).toBeUndefined();
});

it("옛 서버의 표현에 연습 기본값을 채우고 기존 연속 기록을 보존한다", async () => {
  const legacy = without(expression, "practiceCount", "lastPracticedAt", "lastPracticedSourceType",
    "lastPracticedSnippet", "practiceRank", "reviewCandidate");
  respond([{ ...legacy, sourceType: "USED_EXPRESSION" }]);
  expect(await getSavedExpressions()).toEqual([{
    ...legacy, sourceType: "USED_EXPRESSION", practiceCount: 0, lastPracticedAt: null,
    lastPracticedSourceType: null, lastPracticedSnippet: null, practiceRank: null, reviewCandidate: false
  }]);

  const status = without(today, "unifiedCompletedToday", "unifiedStreakDays", "questionStreakDays",
    "diaryStreakDays", "nowStreakDays", "todayCompletedModes");
  respond(status);
  expect(await getTodayWritingStatus()).toEqual(status);
});

it("옛 리포트는 최근 사례가 비어 있고 일별과 월별 추이가 없어도 읽는다", async () => {
  respond({
    ...without(report, "dailyGroupTrends", "monthlyGroupTrends"),
    summary: without(report.summary, "currentDate"),
    weaknesses: report.weaknesses.map((item) => without(item, "recentExamples"))
  });
  const result = await getLearningReport();
  expect(result.summary.currentDate).toBeUndefined();
  expect(result.dailyGroupTrends).toBeUndefined();
  expect(result.monthlyGroupTrends).toBeUndefined();
  expect(result.weaknesses[0].recentExamples).toEqual([]);
});
