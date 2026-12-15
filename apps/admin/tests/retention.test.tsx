import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { RetentionCell, RetentionMetrics } from "../src/api/types";
import { Reply, mockApi, renderApp } from "./helpers";

const cell = (eligible: number, retained: number): RetentionCell => ({
  eligible,
  retained,
  rate: eligible === 0 ? null : retained / eligible
});
const none = cell(0, 0);

const retention: RetentionMetrics = {
  from: "2026-11-16",
  to: "2026-12-15",
  days: 30,
  granularity: "WEEKLY",
  provider: "ALL",
  platform: "ALL",
  stickiness: {
    avgDau: 12.5,
    wau: 40,
    mau: 90,
    dauPerWau: 0.3125,
    dauPerMau: 0.139,
    weeklyActiveDaysDistribution: [
      { bucket: "1d", label: "1일", users: 20, share: 0.5 },
      { bucket: "2_3d", label: "2~3일", users: 12, share: 0.3 },
      { bucket: "4_5d", label: "4~5일", users: 6, share: 0.15 },
      { bucket: "6_7d", label: "6~7일", users: 2, share: 0.05 }
    ]
  },
  cohorts: [
    {
      cohortStart: "2026-11-16",
      cohortEnd: "2026-11-22",
      label: "11/16 주",
      size: 20,
      exactDays: { d1: cell(20, 10), d3: cell(20, 8), d7: cell(20, 6), d14: cell(20, 4), d30: none },
      windows: { d1To3: cell(20, 12), d4To7: cell(20, 9), d8To14: cell(20, 5), d15To30: none },
      weeks: { w1: cell(20, 11), w2: cell(20, 7), w3: cell(20, 5), w4: none }
    }
  ],
  cohortSummary: {
    totalCohortUsers: 20,
    exactDays: { d1: cell(20, 10), d3: cell(20, 8), d7: cell(20, 6), d14: cell(20, 4), d30: none },
    windows: { d1To3: cell(20, 12), d4To7: cell(20, 9), d8To14: cell(20, 5), d15To30: none },
    weeks: { w1: cell(20, 11), w2: cell(20, 7), w3: cell(20, 5), w4: none }
  },
  activation: {
    signedUp: 100,
    firstDayWritten: 60,
    firstDayWrittenRate: 0.6,
    firstDayLoopCompleted: 30,
    firstDayLoopCompletedRate: 0.3,
    returnedWithin7d: 25,
    returnedWithin7dEligible: 80,
    returnedWithin7dRate: 0.3125,
    d7ReturnByFirstDayLoop: {
      loopCompleted: cell(20, 12),
      firstAttemptOnly: cell(30, 9),
      noWritingOnDay0: cell(30, 4)
    }
  },
  segments: {
    asOf: "2026-12-15",
    totalUsers: 100,
    items: [
      { key: "NEW_7D", label: "신규(7일 내)", users: 10, share: 0.1 },
      { key: "CORE_HABIT", label: "핵심 습관", users: 15, share: 0.15 },
      { key: "CASUAL", label: "가끔 작성", users: 25, share: 0.25 },
      { key: "AT_RISK", label: "이탈 위험", users: 20, share: 0.2 },
      { key: "DORMANT", label: "휴면", users: 20, share: 0.2 },
      { key: "UNACTIVATED", label: "미활성", users: 10, share: 0.1 }
    ]
  },
  streaks: {
    asOf: "2026-12-15",
    activeStreakUsers: 33,
    currentBuckets: [
      { bucket: "0", label: "0일", users: 60, share: 0.6 },
      { bucket: "1", label: "1일", users: 20, share: 0.2 },
      { bucket: "14_PLUS", label: "14일+", users: 5, share: 0.05 }
    ],
    brokenLongestBuckets: [{ bucket: "2_3", label: "2~3일", users: 7, share: 0.7 }]
  },
  notificationConversion: {
    tappedEvents: 50,
    tappedUsers: 30,
    convertedWithin30m: 10,
    convertedWithin30mRate: 0.2,
    convertedSameDay: 25,
    convertedSameDayRate: 0.5
  },
  guests: {
    uniqueGuests: 40,
    multiDayGuests: 8,
    multiDayRate: 0.2,
    sessionsStarted: 60,
    sessionsCompleted: 30,
    completionRate: 0.5
  }
};

const routes = {
  "GET /api/admin/metrics/retention": retention,
  "GET /api/admin/metrics/daily-kpi": {
    from: "2026-12-13",
    to: "2026-12-13",
    days: 1,
    summary: {
      totalUsers: 1234, periodNewUsers: 0, avgDau: 0, wau: 0, periodActiveUsers: 0, periodAnswerSessions: 0,
      periodAnswerAttempts: 0, periodAnswerCompleted: 0, periodDiarySubmissions: 0, periodNowEntries: 0,
      periodUserFeedback: 0, periodLlmCalls: 0, periodLlmFailedCalls: 0, periodLlmFailureRate: null,
      periodInputTokens: 0, periodCachedInputTokens: 0, periodOutputTokens: 0
    },
    items: []
  }
};

describe("대시보드 리텐션 탭", () => {
  it("개요와 리텐션 탭을 오간다", async () => {
    const server = mockApi(routes);
    renderApp("/");
    expect(await screen.findByRole("group", { name: "총 회원" })).toBeInTheDocument();
    expect(server.find("GET", "/api/admin/metrics/retention")).toHaveLength(0);

    await userEvent.click(screen.getByRole("tab", { name: "리텐션" }));
    expect(await screen.findByRole("group", { name: "DAU/WAU 고착도" })).toHaveTextContent("31.3%");
    expect(screen.queryByRole("group", { name: "총 회원" })).not.toBeInTheDocument();
    const first = server.find("GET", "/api/admin/metrics/retention")[0];
    expect(first.query.get("granularity")).toBe("WEEKLY");
    expect(first.query.get("provider")).toBe("ALL");
    expect(first.query.get("platform")).toBe("ALL");

    await userEvent.click(screen.getByRole("tab", { name: "개요" }));
    expect(await screen.findByRole("group", { name: "총 회원" })).toBeInTheDocument();
  });

  it("?tab=retention으로 바로 리텐션 탭을 연다", async () => {
    mockApi(routes);
    renderApp("/?tab=retention");
    expect(await screen.findByRole("group", { name: "DAU/MAU 고착도" })).toHaveTextContent("13.9%");
    expect(screen.getByRole("tab", { name: "리텐션" })).toHaveAttribute("aria-selected", "true");
  });

  it("핵심 요약 타일을 보여준다", async () => {
    mockApi(routes);
    renderApp("/?tab=retention");
    expect(await screen.findByRole("group", { name: "첫날 작성 전환율" })).toHaveTextContent("60%");
    expect(screen.getByRole("group", { name: "첫날 루프 완료율" })).toHaveTextContent("30%");
    expect(screen.getByRole("group", { name: "7일 내 재방문율" })).toHaveTextContent("31.3%");
    expect(screen.getByRole("group", { name: "활성 스트릭 유저" })).toHaveTextContent("33");
    expect(screen.getByRole("group", { name: "알림→당일 작성 전환율" })).toHaveTextContent("50%");
  });

  it("필터를 바꾸면 그 값으로 다시 요청한다", async () => {
    const server = mockApi(routes);
    renderApp("/?tab=retention");
    await screen.findByRole("group", { name: "DAU/WAU 고착도" });

    await userEvent.click(within(screen.getByRole("group", { name: "코호트 단위" })).getByRole("button", { name: "일별" }));
    await userEvent.click(within(screen.getByRole("group", { name: "가입 수단" })).getByRole("button", { name: "카카오" }));
    await userEvent.click(within(screen.getByRole("group", { name: "기기" })).getByRole("button", { name: "미기록" }));
    await userEvent.click(within(screen.getByRole("group", { name: "기간" })).getByRole("button", { name: "90일" }));

    const last = server.find("GET", "/api/admin/metrics/retention").at(-1)!;
    expect(last.query.get("granularity")).toBe("DAILY");
    expect(last.query.get("provider")).toBe("KAKAO");
    expect(last.query.get("platform")).toBe("UNRECORDED");
    const span = (Date.parse(last.query.get("to")!) - Date.parse(last.query.get("from")!)) / 86_400_000 + 1;
    expect(span).toBe(90);
  });

  it("180일을 넘는 직접 입력은 요청하지 않고 안내한다", async () => {
    const server = mockApi(routes);
    renderApp("/?tab=retention");
    await screen.findByRole("group", { name: "DAU/WAU 고착도" });
    const before = server.find("GET", "/api/admin/metrics/retention").length;

    const from = screen.getByLabelText("시작일");
    await userEvent.clear(from);
    await userEvent.type(from, "2026-01-01");
    await userEvent.click(screen.getByRole("button", { name: "적용" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("기간은 최대 180일까지예요.");
    expect(server.find("GET", "/api/admin/metrics/retention")).toHaveLength(before);
  });

  it("코호트 보기를 전환하고 값이 없는 칸은 —로 표시한다", async () => {
    mockApi(routes);
    renderApp("/?tab=retention");
    const card = await screen.findByRole("region", { name: "가입 코호트 리텐션" });

    expect(within(card).getByRole("tab", { name: "주간" })).toHaveAttribute("aria-selected", "true");
    expect(within(card).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["코호트", "W1", "W2", "W3", "W4"]);
    const rows = within(card).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("전체 합산");
    expect(rows[2]).toHaveTextContent("11/16 주");
    expect(rows[2]).toHaveTextContent("55%");
    expect(rows[2]).toHaveTextContent("11/20");
    expect(within(rows[2]).getAllByLabelText("데이터 없음")).toHaveLength(1);
    expect(within(rows[2]).getByLabelText("데이터 없음")).toHaveTextContent("—");

    await userEvent.click(within(card).getByRole("tab", { name: "구간" }));
    expect(within(card).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "코호트", "D1-3", "D4-7", "D8-14", "D15-30"
    ]);
    await userEvent.click(within(card).getByRole("tab", { name: "정확한 일차" }));
    expect(within(card).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "코호트", "D1", "D3", "D7", "D14", "D30"
    ]);
    expect(within(card).getAllByLabelText("데이터 없음").length).toBe(2);
  });

  it("첫날 활성화 퍼널과 행동별 7일 내 재방문율을 보여준다", async () => {
    mockApi(routes);
    renderApp("/?tab=retention");
    const funnel = await screen.findByRole("region", { name: "첫날 활성화 퍼널" });
    expect(funnel).toHaveTextContent("첫날 작성");
    expect(funnel).toHaveTextContent("60명 · 60%");
    expect(funnel).toHaveTextContent("집계 대상 80명");

    const compare = screen.getByRole("region", { name: "첫날 행동별 7일 내 재방문율" });
    const rows = within(compare).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("첫날 루프 완료");
    expect(rows[0]).toHaveTextContent("60% · 12/20");
    expect(rows[1]).toHaveTextContent("1차만 작성");
    expect(rows[1]).toHaveTextContent("30% · 9/30");
    expect(rows[2]).toHaveTextContent("첫날 미작성");
    expect(rows[2]).toHaveTextContent("13.3% · 4/30");
  });

  it("세그먼트, 주간 작성 일수, 스트릭 분포를 보여준다", async () => {
    mockApi(routes);
    renderApp("/?tab=retention");
    const seg = await screen.findByRole("region", { name: "유저 상태 세그먼트" });
    const segRows = within(within(seg).getByRole("list", { name: "유저 상태" })).getAllByRole("listitem");
    expect(segRows).toHaveLength(6);
    expect(segRows[3]).toHaveTextContent("이탈 위험");
    expect(segRows[3]).toHaveClass("retention-bar-warning");
    expect(segRows[4]).toHaveTextContent("휴면");
    expect(segRows[4]).toHaveClass("retention-bar-critical");
    expect(within(within(seg).getByRole("list", { name: "주간 작성 일수" })).getAllByRole("listitem")).toHaveLength(4);

    const streak = screen.getByRole("region", { name: "스트릭 분포" });
    expect(streak).toHaveTextContent("활성 스트릭 33명");
    expect(within(within(streak).getByRole("list", { name: "현재 연속 학습" })).getAllByRole("listitem")).toHaveLength(3);
    expect(within(streak).getByRole("list", { name: "끊긴 최장 스트릭" })).toHaveTextContent("2~3일");
  });

  it("주간 작성 일수와 끊긴 최장 스트릭의 모든 구간이 0명이면 빈 상태를 안내한다", async () => {
    const { stickiness, streaks } = retention;
    mockApi({
      ...routes,
      "GET /api/admin/metrics/retention": {
        ...retention,
        stickiness: {
          ...stickiness,
          wau: 0,
          weeklyActiveDaysDistribution: stickiness.weeklyActiveDaysDistribution.map((b) => ({ ...b, users: 0, share: null }))
        },
        streaks: {
          ...streaks,
          brokenLongestBuckets: streaks.brokenLongestBuckets.map((b) => ({ ...b, users: 0, share: null }))
        }
      }
    });
    renderApp("/?tab=retention");
    expect(await screen.findByText("이번 주에 작성한 회원이 없어요.")).toBeInTheDocument();
    expect(screen.getByText("끊긴 스트릭 기록이 없어요.")).toBeInTheDocument();
  });

  it("알림 전환과 게스트 요약을 보여준다", async () => {
    mockApi(routes);
    renderApp("/?tab=retention");
    const noti = await screen.findByRole("region", { name: "알림 탭 → 작성 전환" });
    expect(within(noti).getByRole("group", { name: "30분 내 작성" })).toHaveTextContent("20%");
    expect(within(noti).getByRole("group", { name: "당일 작성" })).toHaveTextContent("50%");

    const guest = screen.getByRole("region", { name: "게스트 요약" });
    expect(guest).toHaveTextContent("게스트는 기간·기기 필터만 적용돼요. 가입 수단·코호트 단위 필터와 무관해요.");
    expect(within(guest).getByRole("group", { name: "게스트 재방문율" })).toHaveTextContent("20%");
    expect(within(guest).getByRole("group", { name: "게스트 완료율" })).toHaveTextContent("30/60");
  });

  it("코호트가 없으면 빈 상태를 안내한다", async () => {
    mockApi({ ...routes, "GET /api/admin/metrics/retention": { ...retention, cohorts: [] } });
    renderApp("/?tab=retention");
    const card = await screen.findByRole("region", { name: "가입 코호트 리텐션" });
    expect(card).toHaveTextContent("이 기간에 가입한 코호트가 없어요.");
  });

  it("조회에 실패하면 오류를 보여주고 다시 시도할 수 있다", async () => {
    let fail = true;
    const server = mockApi({
      ...routes,
      "GET /api/admin/metrics/retention": () => (fail ? new Reply(500, { message: "서버 오류" }) : retention)
    });
    renderApp("/?tab=retention");
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("group", { name: "DAU/WAU 고착도" })).toBeInTheDocument();
    expect(server.find("GET", "/api/admin/metrics/retention")).toHaveLength(2);
  });
});
