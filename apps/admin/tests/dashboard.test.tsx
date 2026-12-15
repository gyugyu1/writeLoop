import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import fixture from "../../../contracts/api-fixtures/admin-learning-funnel.json";
import type { DailyKpi, FeedbackMetrics, LearningFunnel } from "../src/api/types";
import { mockApi, renderApp } from "./helpers";

// 백엔드와 함께 쓰는 계약 파일. 필드가 빠지거나 타입이 바뀌면 타입 검사에서 걸린다.
const funnel: LearningFunnel = fixture;

const day = {
  date: "2026-12-13",
  newUsers: 2,
  activeUsers: 5,
  answerSessions: 3,
  answerAttempts: 6,
  answerCompleted: 2,
  diarySubmissions: 1,
  nowEntries: 4,
  userFeedbackCount: 1,
  llmCalls: 20,
  llmFailedCalls: 2,
  llmInputTokens: 1000,
  llmCachedInputTokens: 400,
  llmOutputTokens: 500
};

const kpi: DailyKpi = {
  from: "2026-12-13",
  to: "2026-12-13",
  days: 1,
  summary: {
    totalUsers: 1234,
    periodNewUsers: 2,
    avgDau: 5,
    wau: 17,
    periodActiveUsers: 5,
    periodAnswerSessions: 3,
    periodAnswerAttempts: 6,
    periodAnswerCompleted: 2,
    periodDiarySubmissions: 1,
    periodNowEntries: 4,
    periodUserFeedback: 1,
    periodLlmCalls: 20,
    periodLlmFailedCalls: 2,
    periodLlmFailureRate: 0.1,
    periodInputTokens: 1000,
    periodCachedInputTokens: 400,
    periodOutputTokens: 500
  },
  items: [day]
};

const metrics: FeedbackMetrics = {
  startDate: "2026-12-13",
  endDate: "2026-12-13",
  totalCalls: 20,
  totalFailedCalls: 2,
  failureRate: 0.1,
  answerContractRetries: 3,
  answerProviderRetries: 1,
  items: [
    {
      feedbackType: "ANSWER",
      calls: 20,
      failedCalls: 2,
      failureRate: 0.1,
      p50ElapsedMs: 1500,
      p95ElapsedMs: 4200,
      callsWithTokens: 18,
      inputTokens: 1000,
      cachedInputTokens: 400,
      cachedInputRate: 0.4,
      outputTokens: 500
    }
  ]
};

const routes = {
  "GET /api/admin/metrics/daily-kpi": kpi,
  "GET /api/admin/metrics/learning-funnel": funnel,
  "GET /api/admin/feedback-metrics": metrics
};

describe("대시보드", () => {
  it("KPI 요약, 학습 퍼널, AI 호출 지표를 보여준다", async () => {
    mockApi(routes);
    renderApp("/");

    expect(await screen.findByRole("group", { name: "총 회원" })).toHaveTextContent("1,234");
    expect(screen.getByRole("group", { name: "총 작성량" })).toHaveTextContent("11");
    expect(screen.getByRole("group", { name: "AI 호출" })).toHaveTextContent("실패 2 (10%)");
    expect(screen.getByRole("group", { name: "토큰" })).toHaveTextContent("1.5K");

    const practice = await screen.findByRole("region", { name: "문답" });
    expect(practice).toHaveTextContent("전환율 50%");
    expect(practice).toHaveTextContent("완료율 30%");
    expect(screen.getByRole("region", { name: "재방문" })).toHaveTextContent("60%");

    const ai = screen.getByRole("region", { name: "AI 피드백 호출" });
    expect(await within(ai).findByText("4.2초")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "일자별 지표" })).toHaveTextContent("2026-12-13");
  });

  it("기간 프리셋을 바꾸면 그 기간으로 다시 요청한다", async () => {
    const server = mockApi(routes);
    renderApp("/");
    await screen.findByRole("group", { name: "총 회원" });

    await userEvent.click(screen.getByRole("button", { name: "7일" }));

    const last = server.find("GET", "/api/admin/metrics/daily-kpi").at(-1)!;
    const span = (Date.parse(last.query.get("to")!) - Date.parse(last.query.get("from")!)) / 86_400_000 + 1;
    expect(span).toBe(7);
  });
});
