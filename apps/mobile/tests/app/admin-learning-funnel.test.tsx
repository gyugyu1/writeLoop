import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AdminLearningFunnelCard } from "@/components/admin-learning-funnel-card";
import { getAdminLearningFunnelMetrics } from "@/lib/api";
import type { AdminLearningFunnelMetrics } from "@/lib/types";

jest.mock("@/lib/api", () => ({ getAdminLearningFunnelMetrics: jest.fn() }));

const getMetrics = jest.mocked(getAdminLearningFunnelMetrics);

const METRICS: AdminLearningFunnelMetrics = {
  from: "2026-12-07",
  to: "2026-12-13",
  days: 7,
  practice: {
    startedSessions: 3,
    firstAttemptCompletedSessions: 1,
    rewriteEligibleSessions: 2,
    rewriteAttemptedSessions: 1,
    completedSessions: 2,
    rewriteConversionRate: 0.5,
    completionRate: 0.6666666666666666
  },
  diary: { submittedEntries: 4, rewrittenEntries: 1, rewriteRate: 0.25 },
  nowInEnglish: { savedEntries: 0, polishedEntries: 0, polishRate: null },
  savedExpressions: { savedCount: 9 },
  retention: {
    activeUsers: 5,
    d1CohortUsers: 2,
    d1RetainedUsers: 1,
    d1RetentionRate: 0.5,
    d7CohortUsers: 0,
    d7RetainedUsers: 0,
    d7RetentionRate: null
  },
  events: { writingStarted: 11, notificationTapped: 12, hintExpanded: 13, coachOpened: 14, completeViewed: 15 }
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 13, 12), doNotFake: ["setTimeout", "setImmediate", "nextTick", "queueMicrotask"] });
  getMetrics.mockReset().mockResolvedValue(METRICS);
});

afterEach(() => jest.useRealTimers());

it("지표를 보여 주고 분모가 0인 비율은 '-'로 쓴다", async () => {
  await render(<AdminLearningFunnelCard />);

  expect(await screen.findByText("조회 기간 2026-12-07 ~ 2026-12-13")).toBeTruthy();
  for (const line of [
    "다시쓰기 대상 2 · 시도 1 · 전환율 50%",
    "최종 완료 2 · 완료율 66.7%",
    "다시쓰기 1 · 비율 25%",
    "다듬기 0 · 비율 -",
    "저장 9",
    "활성 사용자 5",
    "D1 대상 2 · 재방문 1 · 비율 50%",
    "D7 대상 0 · 재방문 0 · 비율 -",
    "쓰기 시작 11",
    "알림 열기 12",
    "힌트 펼침 13",
    "코치 열기 14",
    "완료 도달 15"
  ]) {
    expect(screen.getByText(line)).toBeTruthy();
  }
});

it("기간을 바꾸면 그 기간으로 다시 조회하고 새로고침도 된다", async () => {
  await render(<AdminLearningFunnelCard />);
  await waitFor(() => expect(getMetrics).toHaveBeenLastCalledWith({ from: "2026-12-07", to: "2026-12-13" }));

  await fireEvent.press(screen.getByText("30일"));
  await waitFor(() => expect(getMetrics).toHaveBeenLastCalledWith({ from: "2026-11-14", to: "2026-12-13" }));

  await fireEvent.press(await screen.findByText("새로고침"));
  await waitFor(() => expect(getMetrics).toHaveBeenCalledTimes(3));
});

it("조회에 실패하면 오류를 보여 준다", async () => {
  getMetrics.mockRejectedValue(new Error("조회 실패"));

  await render(<AdminLearningFunnelCard />);

  expect(await screen.findByText("조회 실패")).toBeTruthy();
});
