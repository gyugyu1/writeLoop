// 리포트 화면과 전역 도착 알림: 알림 점, 주간 리포트 자동·수동 발행, 상세 열기와 읽음 처리, 분석 해금 전후, 비로그인·실패 처리.
import { useIsFocused } from "@react-navigation/native";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import ReportScreen from "@/app/report";
import { HomeUtilityRow } from "@/components/home/home-sections";
import MobileNavBar from "@/components/mobile-nav-bar";
import {
  generateWeeklyLearningReport,
  getFeaturedDailyPrompt,
  getLearningReport,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "@/lib/api";
import { NotificationOwnerContext } from "@/lib/notification-owner";
import { ArrivalContext } from "@/lib/now-in-english/arrival-context";
import { ReportArrivalProvider } from "@/lib/report-arrival";
import { currentConfirmedOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { useSession } from "@/lib/session";
import type { LearningReport, WeeklyLearningReport } from "@/lib/types";

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    setParams: jest.fn(),
    canDismiss: jest.fn(() => false),
    dismissAll: jest.fn()
  },
  useLocalSearchParams: jest.fn(() => ({}))
}));
jest.mock("@react-navigation/native", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  const useIsFocused = jest.fn(() => true);
  return {
    useFocusEffect: (effect: React.EffectCallback) => {
      const focused = useIsFocused();
      useEffect(() => (focused ? effect() : undefined), [effect, focused]);
    },
    useIsFocused
  };
});
jest.mock("expo-symbols", () => ({ SymbolView: () => null }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("expo-notifications", () => ({}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  generateWeeklyLearningReport: jest.fn(),
  getFeaturedDailyPrompt: jest.fn(),
  getLearningReport: jest.fn(),
  getWeeklyLearningReport: jest.fn(),
  openWeeklyLearningReport: jest.fn()
}));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));

const WEEK = "2026-11-02";
const RANGE = "11월 2일 ~ 11월 8일";
const PUBLISH = "지난주 리포트 발행하기";

const activities = {
  activities: [
    { type: "QUESTION", displayLabel: "질문 답변", count: 1 },
    { type: "DIARY", displayLabel: "영어 일기", count: 0 },
    { type: "NOW", displayLabel: "지금 영어로", count: 0 }
  ],
  totalCount: 1
};

function liveReport(overrides: Partial<LearningReport> = {}): LearningReport {
  return {
    summary: {
      recent28dDraftCount: 2,
      requiredDraftCount: 5,
      analysisUnlocked: false,
      draftsNeededForAnalysis: 3,
      currentWeekStartDate: "2026-11-09",
      currentWeekActivities: activities
    },
    groupTrends: [],
    weaknesses: [],
    improvements: [],
    rewriteStats: { evaluatedCount: 0, resolvedCount: 0, resolutionRate: null, assistedCount: null },
    weeklyStatus: {
      weekStartDate: WEEK,
      weekEndDate: "2026-11-08",
      activityCount: 1,
      requiredCount: 2,
      eligible: false,
      generated: false,
      opened: false,
      unreadCount: 0
    },
    weeklyReports: [],
    ...overrides
  };
}

function publishable(): LearningReport {
  const base = liveReport();
  return { ...base, weeklyStatus: { ...base.weeklyStatus, activityCount: 3, eligible: true } };
}

function withUnreadReport(): LearningReport {
  const base = publishable();
  return {
    ...base,
    weeklyStatus: { ...base.weeklyStatus, generated: true, unreadCount: 1 },
    weeklyReports: [
      { weekStartDate: WEEK, weekEndDate: "2026-11-08", reportVersion: 1, activityCount: 3, opened: false }
    ]
  };
}

function weeklyReport(overrides: Partial<WeeklyLearningReport> = {}): WeeklyLearningReport {
  return {
    weekStartDate: WEEK,
    weekEndDate: "2026-11-08",
    reportVersion: 1,
    opened: false,
    metrics: {
      activities: { ...activities, totalCount: 3 },
      groupTrends: [
        {
          group: "GRAMMAR_ACCURACY",
          weeks: [{ weekStartDate: WEEK, exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: -25 }]
        }
      ],
      weaknesses: [
        {
          tag: "ARTICLE",
          group: "GRAMMAR_ACCURACY",
          displayLabel: "a·an·the 골라 쓰기",
          errorCount: 2,
          errorRate: 0.5,
          latestSuggestion: "a book"
        }
      ],
      improvements: [],
      rewriteStats: { evaluatedCount: 4, resolvedCount: 3, resolutionRate: 0.75, assistedCount: null }
    },
    ...overrides
  };
}

function signIn(user: { id: number } | null) {
  setActiveStorageOwnerScope(user?.id);
  jest.mocked(useSession).mockReturnValue({
    currentUser: user ? { id: user.id, email: "a@example.com", displayName: "학습자", admin: false } : null,
    isHydrating: false,
    refreshSession: jest.fn()
  } as unknown as ReturnType<typeof useSession>);
}

async function settle() {
  await act(async () => {
    for (let index = 0; index < 10; index += 1) await Promise.resolve();
  });
}

function screenTree(options: {
  showReport?: boolean;
  reflectionDate?: string;
  owner?: ReturnType<typeof currentConfirmedOwner> | undefined;
} = {}) {
  const { showReport = true, reflectionDate } = options;
  const owner = "owner" in options ? options.owner : currentConfirmedOwner();
  return (
    <NotificationOwnerContext.Provider value={owner}>
      <ReportArrivalProvider>
        <ArrivalContext.Provider value={{
          yesterday: reflectionDate ?? "", unread: reflectionDate !== undefined, hasEntries: reflectionDate !== undefined,
          refresh: jest.fn(), markSeen: jest.fn()
        }}>
          <HomeUtilityRow />
        </ArrivalContext.Provider>
        {showReport ? <ReportScreen /> : <MobileNavBar activeTab="home" />}
      </ReportArrivalProvider>
    </NotificationOwnerContext.Provider>
  );
}

async function renderReport() {
  await render(screenTree());
  await settle();
}

async function press(text: string) {
  await fireEvent.press(screen.getByText(text));
  await settle();
}

async function pullToRefresh() {
  const [scroll] = screen.container.queryAll((instance) => instance.type === "RCTScrollView");
  await act(async () => {
    scroll.props.refreshControl.props.onRefresh();
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useIsFocused).mockReturnValue(true);
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  jest.mocked(router.setParams).mockReset();
  jest.mocked(router.canDismiss).mockReturnValue(false);
  jest.mocked(generateWeeklyLearningReport).mockReset();
  jest.mocked(getWeeklyLearningReport).mockReset();
  jest.mocked(openWeeklyLearningReport).mockReset();
  jest.mocked(getLearningReport).mockReset();
  jest.mocked(router.push).mockClear();
  jest.mocked(getFeaturedDailyPrompt).mockReset();
  // 기본은 맞는 질문이 없어 홈으로 돌아간다
  jest.mocked(getFeaturedDailyPrompt).mockResolvedValue({ recommendedDate: "2026-11-12", difficulty: "I", featured: null });
  signIn({ id: 7 });
  jest.mocked(getLearningReport).mockResolvedValue(liveReport());
});

it("비로그인에게는 로그인 안내를 보이고 리포트를 부르지 않는다", async () => {
  signIn(null);
  await renderReport();

  expect(screen.getByText("학습 리포트는 로그인한 뒤 볼 수 있어요.")).toBeOnTheScreen();
  await press("로그인 하기");

  expect(router.push).toHaveBeenCalledWith("/login?redirectTo=%2Freport");
  expect(getLearningReport).not.toHaveBeenCalled();
});

it("자격 미달·분석 전에는 안내와 진행률, 1건짜리 활동을 보인다. 알림 점과 발행 호출은 없다", async () => {
  await renderReport();

  expect(screen.getByText("지난주 활동을 2건 이상 남기면 주간 리포트가 발행돼요 (현재 1/2건)")).toBeOnTheScreen();
  expect(screen.getByText("예시 그래프")).toBeOnTheScreen();
  expect(screen.getByText("질문 답변·영어 일기 5편이면 그래프가 열려요 (2/5)")).toBeOnTheScreen();
  expect(screen.getByRole("progressbar")).toHaveAccessibilityValue({ min: 0, max: 5, now: 2 });
  expect(screen.getByText("질문 답변")).toBeOnTheScreen();
  expect(screen.getByText("모두 1건")).toBeOnTheScreen();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(generateWeeklyLearningReport).not.toHaveBeenCalled();
  expect(screen.getByRole("header", { name: "리포트" })).toBeOnTheScreen();
  expect(screen.getByRole("tab", { name: "리포트", selected: true })).toBeOnTheScreen();
  await press("오늘 질문 쓰러 가기");
  expect(router.replace).toHaveBeenCalledWith("/");
});

it("탭을 열기 전에는 알림 점만 켜고, 탭에 들어오면 한 번만 자동 발행한다", async () => {
  jest.mocked(getLearningReport).mockResolvedValue(publishable());
  jest.mocked(generateWeeklyLearningReport).mockResolvedValue(weeklyReport());
  const { rerender } = await render(screenTree({ showReport: false }));
  await settle();

  expect(screen.getByTestId("report-tab-dot")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "리포트 도착" })).toBeOnTheScreen();
  expect(generateWeeklyLearningReport).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("tab", { name: "리포트" }));
  expect(router.replace).toHaveBeenCalledWith("/report");

  await rerender(screenTree());
  await settle();
  expect(generateWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  expect(screen.getByText(RANGE)).toBeOnTheScreen();
  expect(screen.getByText("새 리포트")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "리포트 도착" })).toBeOnTheScreen();
  // 현재 보고 있는 탭이 리포트이므로 하단 탭의 도착 점은 숨긴다
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(screen.queryByText(PUBLISH)).toBeNull();

  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  await pullToRefresh();
  expect(generateWeeklyLearningReport).toHaveBeenCalledTimes(1);
  expect(getLearningReport).toHaveBeenCalledTimes(3);
});

it("자동 발행이 실패하면 버튼으로 다시 발행한다", async () => {
  jest.mocked(getLearningReport).mockResolvedValue(publishable());
  jest
    .mocked(generateWeeklyLearningReport)
    .mockRejectedValueOnce(new Error("서버에 연결하지 못했어요."))
    .mockResolvedValueOnce(weeklyReport());
  await renderReport();

  expect(screen.getByText("서버에 연결하지 못했어요.")).toBeOnTheScreen();
  expect(generateWeeklyLearningReport).toHaveBeenCalledTimes(1);

  await press(PUBLISH);

  expect(generateWeeklyLearningReport).toHaveBeenCalledTimes(2);
  expect(screen.getByText(RANGE)).toBeOnTheScreen();
  expect(screen.queryByText("서버에 연결하지 못했어요.")).toBeNull();
});

it("발행이 409면 상태를 다시 불러오고 이전 발행 오류를 지운다", async () => {
  jest.mocked(getLearningReport).mockResolvedValueOnce(publishable()).mockResolvedValueOnce(liveReport());
  jest
    .mocked(generateWeeklyLearningReport)
    .mockRejectedValue(Object.assign(new Error("직전 완료 주의 리포트만 발행할 수 있어요."), { status: 409 }));
  await renderReport();

  expect(getLearningReport).toHaveBeenCalledTimes(2);
  expect(screen.getByText("지난주 활동을 2건 이상 남기면 주간 리포트가 발행돼요 (현재 1/2건)")).toBeOnTheScreen();
  expect(screen.queryByText(PUBLISH)).toBeNull();
  expect(screen.queryByText("직전 완료 주의 리포트만 발행할 수 있어요.")).toBeNull();
});

it("발행이 401이면 로그인 안내를 보이고 알림 점을 지운다", async () => {
  jest.mocked(getLearningReport).mockResolvedValue(publishable());
  jest.mocked(generateWeeklyLearningReport).mockRejectedValue(Object.assign(new Error("인증 만료"), { status: 401 }));
  await renderReport();

  expect(generateWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  expect(screen.getByText("학습 리포트는 로그인한 뒤 볼 수 있어요.")).toBeOnTheScreen();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  await press("로그인 하기");
  expect(router.push).toHaveBeenCalledWith("/login?redirectTo=%2Freport");
});

it.each(["상세 조회", "읽음 처리"])("%s가 401이면 상세를 닫고 로그인 안내를 보인다", async (step) => {
  const unauthorized = Object.assign(new Error("인증 만료"), { status: 401 });
  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  if (step === "상세 조회") {
    jest.mocked(getWeeklyLearningReport).mockRejectedValue(unauthorized);
  } else {
    jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport());
    jest.mocked(openWeeklyLearningReport).mockRejectedValue(unauthorized);
  }
  await renderReport();

  await press(RANGE);

  expect(screen.getByText("학습 리포트는 로그인한 뒤 볼 수 있어요.")).toBeOnTheScreen();
  expect(screen.queryByText("닫기")).toBeNull();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
});

it("미읽음 리포트를 열면 상세를 보이고 읽음 처리해 배지와 알림 점을 지운다", async () => {
  const pendingList = deferred<LearningReport>();
  const pendingOpen = deferred<WeeklyLearningReport>();
  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport());
  jest.mocked(openWeeklyLearningReport).mockReturnValue(pendingOpen.promise);
  await render(screenTree({ reflectionDate: "2026-11-11" }));
  await settle();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(screen.getByRole("button", { name: "리포트 도착" })).toBeOnTheScreen();

  jest.mocked(getLearningReport).mockReturnValueOnce(pendingList.promise);
  await pullToRefresh();

  await press(RANGE);

  expect(openWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  const modal = screen.container.queryAll((instance) => instance.type === "Modal")[0];
  expect(within(modal).getByText("실수 없이 쓴 비율")).toBeOnTheScreen();
  expect(within(modal).getByText("문법 정확도")).toBeOnTheScreen();
  expect(within(modal).getByText("75%")).toBeOnTheScreen();
  expect(within(modal).getByText("지난주보다 25%p 올랐어요")).toBeOnTheScreen();
  await fireEvent.press(within(modal).getByRole("button", { name: /a·an·the 골라 쓰기/ }));
  expect(screen.container.queryAll((instance) => instance.type === "Modal")).toHaveLength(1);
  const guideOverlay = within(modal).getByTestId("habit-guide-inline-overlay");
  expect(within(guideOverlay).getByText("이렇게 써 보세요: a book")).toBeOnTheScreen();
  await fireEvent.press(within(guideOverlay).getByRole("button", { name: "닫기" }));
  expect(within(modal).queryByTestId("habit-guide-inline-overlay")).toBeNull();
  expect(screen.queryByText(/GRAMMAR_ACCURACY|ARTICLE/)).toBeNull();
  await press("닫기");
  expect(screen.getByText("새 리포트")).toBeOnTheScreen();

  await act(() => pendingOpen.resolve(weeklyReport({ opened: true })));
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(screen.queryByRole("button", { name: "리포트 도착" })).toBeNull();
  expect(screen.getByRole("button", { name: "회고 도착" })).toBeOnTheScreen();
  expect(screen.queryByText("새 리포트")).toBeNull();

  await act(() => pendingList.resolve(withUnreadReport()));
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(screen.queryByRole("button", { name: "리포트 도착" })).toBeNull();
  expect(screen.queryByText("새 리포트")).toBeNull();
});

it("상세 조회가 이미 읽은 리포트를 돌려주면 추가 개봉 없이 도착 표시를 지운다", async () => {
  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));
  await renderReport();
  await press(RANGE);
  await press("닫기");

  expect(openWeeklyLearningReport).not.toHaveBeenCalled();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(screen.queryByRole("button", { name: "리포트 도착" })).toBeNull();
});

it("다른 계정으로 바꾸거나 로그아웃하면 도착을 바로 지우고 이전 세션의 응답을 무시한다", async () => {
  const lateReport = deferred<LearningReport>();
  jest.mocked(getLearningReport).mockResolvedValueOnce(withUnreadReport()).mockReturnValueOnce(lateReport.promise);
  const { rerender } = await render(screenTree());
  await settle();

  expect(screen.getByRole("button", { name: "리포트 도착" })).toBeOnTheScreen();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  await pullToRefresh();
  signIn({ id: 9 });
  await rerender(screenTree());
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(screen.queryByRole("button", { name: "리포트 도착" })).toBeNull();
  await act(() => lateReport.resolve(withUnreadReport()));
  expect(screen.queryByRole("button", { name: "리포트 도착" })).toBeNull();

  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  await pullToRefresh();
  expect(screen.getByRole("button", { name: "리포트 도착" })).toBeOnTheScreen();
  signIn(null);
  await rerender(screenTree());
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(screen.queryByRole("button", { name: "리포트 도착" })).toBeNull();
  expect(getLearningReport).toHaveBeenCalledTimes(4);
});

it.each([
  { reflectionDate: undefined, reportArrived: false },
  { reflectionDate: "2026-11-11", reportArrived: false },
  { reflectionDate: "", reportArrived: false },
  { reflectionDate: undefined, reportArrived: true },
  { reflectionDate: "2026-11-11", reportArrived: true }
])("홈 도착 칩의 표시와 이동 경로 %j", async ({ reflectionDate, reportArrived }) => {
  jest.mocked(getLearningReport).mockResolvedValue(reportArrived ? withUnreadReport() : liveReport());
  await render(screenTree({ showReport: false, reflectionDate }));
  await settle();

  const reflection = screen.queryByRole("button", { name: "회고 도착" });
  const report = screen.queryByRole("button", { name: "리포트 도착" });
  const feedback = screen.getByRole("button", { name: "라이트루프에 의견 보내기" });
  expect(!!reflection).toBe(reflectionDate !== undefined);
  expect(!!report).toBe(reportArrived);
  expect(feedback).toHaveStyle({ flexShrink: 0 });
  if (reflection) {
    await fireEvent.press(reflection);
    expect(router.push).toHaveBeenLastCalledWith(reflectionDate
      ? { pathname: "/now", params: { date: reflectionDate } }
      : "/now");
  }
  if (report) {
    await fireEvent.press(report);
    expect(router.replace).toHaveBeenLastCalledWith({ pathname: "/report", params: { openLatest: "1" } });
  }
  if (reflection && report) {
    expect(reflection.parent).toBe(report.parent);
    expect(reflection.parent).toHaveStyle({ flexWrap: "wrap", flexShrink: 1 });
  }
});

it("분석이 열리면 추세·습관·나아진 점·다시 쓰기를 보인다", async () => {
  const base = liveReport();
  const detail = weeklyReport().metrics;
  jest.mocked(getLearningReport).mockResolvedValue({
    ...base,
    summary: { ...base.summary, analysisUnlocked: true, recent28dDraftCount: 6, draftsNeededForAnalysis: 0 },
    groupTrends: [
      {
        group: "SENTENCE_STRUCTURE",
        weeks: [
          { weekStartDate: "2026-11-02", exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
          { weekStartDate: "2026-11-09", exposureCount: 5, errorCount: 2, errorRate: 0.4, deltaPct: null }
        ]
      },
      { group: "NATURAL_EXPRESSION", weeks: [] },
      { group: "CONTENT_DEVELOPMENT", weeks: [] }
    ],
    weaknesses: detail.weaknesses,
    improvements: [
      {
        tag: "PREPOSITION",
        group: "GRAMMAR_ACCURACY",
        displayLabel: "시간·장소에 맞는 짧은 말 쓰기",
        previousErrorRate: 0.5,
        currentErrorRate: 0.3,
        deltaPct: -20
      }
    ],
    rewriteStats: { evaluatedCount: 4, resolvedCount: 3, resolutionRate: 0.75, assistedCount: 1 }
  });
  await renderReport();

  expect(screen.getByTestId("growth-legend-SENTENCE_STRUCTURE")).toBeOnTheScreen();
  expect(screen.getByTestId("growth-legend-NATURAL_EXPRESSION")).toBeOnTheScreen();
  expect(screen.getByTestId("growth-legend-CONTENT_DEVELOPMENT")).toBeOnTheScreen();
  expect(screen.getByTestId("growth-legend")).toBeOnTheScreen();
  expect(within(screen.getByTestId("growth-legend-SENTENCE_STRUCTURE")).getByText("60%")).toBeOnTheScreen();
  expect(within(screen.getByTestId("growth-legend-NATURAL_EXPRESSION")).getByText("–")).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId("growth-legend-SENTENCE_STRUCTURE"));
  expect(screen.getByTestId("growth-value-SENTENCE_STRUCTURE-2026-11-09")).toHaveTextContent("60%");
  expect(screen.getByText("기록 없음")).toBeOnTheScreen();
  expect(screen.getByText("1. a·an·the 골라 쓰기")).toBeOnTheScreen();
  expect(screen.getByText("실수 비율이 50%에서 30%로 줄었어요")).toBeOnTheScreen();
  expect(screen.getByText("다시 쓴 4곳 중 3곳을 고쳤어요 (75%)")).toBeOnTheScreen();
  expect(screen.getByText("스스로 해결 2곳 · 참고 후 해결 1곳")).toBeOnTheScreen();
  expect(screen.getByTestId("rewrite-resolution-bar")).toBeOnTheScreen();
  expect(screen.queryByText(/성장 그래프가 열려요/)).toBeNull();
  expect(screen.queryByRole("button", { name: "오늘 질문 쓰러 가기" })).toBeNull();

  for (const habit of [/a·an·the 골라 쓰기/, /시간·장소에 맞는 짧은 말 쓰기/]) {
    await fireEvent.press(screen.getByRole("button", { name: habit }));
    await press("오늘의 질문 바로 써 보기");
    expect(screen.queryByText("핵심 개념")).toBeNull();
  }
  expect(router.replace).toHaveBeenCalledTimes(2);
  expect(router.replace).toHaveBeenLastCalledWith("/");
  expect(router.dismissAll).not.toHaveBeenCalled();
});

it.each([
  [{ evaluatedCount: 3, resolvedCount: 2, resolutionRate: 0.67, assistedCount: 0 }, "스스로 해결 2곳 · 참고 후 해결 0곳"],
  [{ evaluatedCount: 3, resolvedCount: 2, resolutionRate: 0.67, assistedCount: 2 }, "스스로 해결 0곳 · 참고 후 해결 2곳"],
  [{ evaluatedCount: 3, resolvedCount: 0, resolutionRate: 0, assistedCount: 0 }, null]
])("다시 쓰기 해결 구분의 경계(%j)", async (rewriteStats, expected) => {
  const base = liveReport();
  jest.mocked(getLearningReport).mockResolvedValue({
    ...base,
    summary: { ...base.summary, analysisUnlocked: true, draftsNeededForAnalysis: 0 },
    rewriteStats
  });
  await renderReport();

  expect(screen.getByText(/다시 쓴 3곳 중/)).toBeOnTheScreen();
  if (expected) {
    expect(screen.getByText(expected)).toBeOnTheScreen();
    expect(screen.getByTestId("rewrite-resolution-bar")).toBeOnTheScreen();
  } else {
    expect(screen.queryByText(/참고 후 해결/)).toBeNull();
    expect(screen.queryByTestId("rewrite-resolution-bar")).toBeNull();
  }
});

// 새 서버: 열람을 수집하지 않은 해결(해결 수와의 차이)은 구분에서 뺀다.
it.each([
  [{ evaluatedCount: 6, resolvedCount: 5, resolutionRate: 0.83, assistedCount: 1, selfResolvedCount: 2 }, "스스로 해결 2곳 · 참고 후 해결 1곳"],
  [{ evaluatedCount: 3, resolvedCount: 3, resolutionRate: 1, assistedCount: 0, selfResolvedCount: 0 }, null]
])("열람을 수집한 기록만 해결 구분에 넣는다(%j)", async (rewriteStats, expected) => {
  const base = liveReport();
  jest.mocked(getLearningReport).mockResolvedValue({
    ...base,
    summary: { ...base.summary, analysisUnlocked: true, draftsNeededForAnalysis: 0 },
    rewriteStats
  });
  await renderReport();

  expect(screen.getByText(/다시 쓴 \d곳 중/)).toBeOnTheScreen();
  if (expected) {
    expect(screen.getByText(expected)).toBeOnTheScreen();
    expect(screen.getByTestId("rewrite-resolution-bar")).toBeOnTheScreen();
  } else {
    expect(screen.queryByText(/참고 후 해결/)).toBeNull();
    expect(screen.queryByTestId("rewrite-resolution-bar")).toBeNull();
  }
});

it("불러오기가 실패하면 다시 시도하고, 401이면 로그인 안내를 보인다", async () => {
  jest
    .mocked(getLearningReport)
    .mockRejectedValueOnce(new Error("서버에 연결하지 못했어요."))
    .mockRejectedValueOnce(Object.assign(new Error("로그인이 필요해요."), { status: 401 }));
  await renderReport();
  expect(screen.getByText("리포트를 불러오지 못했어요")).toBeOnTheScreen();

  await press("다시 시도");

  expect(screen.getByText("학습 리포트는 로그인한 뒤 볼 수 있어요.")).toBeOnTheScreen();
});

it("세션 확인 중(owner=undefined)과 재시도 직후에는 로그인 안내 대신 로딩을, sessionCheckFailed일 때만 재시도 오류를 보인다", async () => {
  const refreshSession = jest.fn(() => Promise.resolve(null));
  setActiveStorageOwnerScope(7, false);
  jest.mocked(useSession).mockReturnValue({
    currentUser: { id: 7, email: "a@example.com", displayName: "학습자", admin: false },
    isHydrating: false,
    sessionCheckFailed: false,
    refreshSession
  } as unknown as ReturnType<typeof useSession>);

  // 1) 캐시 사용자 로드 직후 서버 세션 확인 진행 중(owner=undefined, isHydrating=false, sessionCheckFailed=false)
  const { rerender } = await render(screenTree({ owner: undefined }));
  await settle();

  expect(screen.getByText("리포트를 불러오고 있어요")).toBeOnTheScreen();
  expect(screen.queryByText("로그인이 필요해요")).toBeNull();
  expect(getLearningReport).not.toHaveBeenCalled();

  // 2) 서버 세션 확인 실패(sessionCheckFailed=true, owner=undefined) -> 재시도 오류 화면
  jest.mocked(useSession).mockReturnValue({
    currentUser: { id: 7, email: "a@example.com", displayName: "학습자", admin: false },
    isHydrating: false,
    sessionCheckFailed: true,
    refreshSession
  } as unknown as ReturnType<typeof useSession>);
  await rerender(screenTree({ owner: undefined }));
  await settle();

  expect(screen.getByText("로그인 상태를 확인하지 못했어요.")).toBeOnTheScreen();
  expect(screen.queryByText("로그인이 필요해요")).toBeNull();

  // 3) 다시 시도 클릭 -> refreshSession 호출 및 재시도 직후(sessionCheckFailed=false, owner=undefined) 로딩 표시
  await press("다시 시도");
  expect(refreshSession).toHaveBeenCalledTimes(1);

  jest.mocked(useSession).mockReturnValue({
    currentUser: { id: 7, email: "a@example.com", displayName: "학습자", admin: false },
    isHydrating: false,
    sessionCheckFailed: false,
    refreshSession
  } as unknown as ReturnType<typeof useSession>);
  await rerender(screenTree({ owner: undefined }));
  await settle();

  expect(screen.getByText("리포트를 불러오고 있어요")).toBeOnTheScreen();
  expect(screen.queryByText("로그인이 필요해요")).toBeNull();

  // 4) 세션 확인이 완료되면 리포트를 불러온다
  signIn({ id: 7 });
  await rerender(screenTree({ owner: currentConfirmedOwner() }));
  await settle();

  expect(getLearningReport).toHaveBeenCalledTimes(1);
  expect(screen.getByText("이번 주 활동")).toBeOnTheScreen();
});

it("오늘 질문 쓰러 가기를 누를 때 스택을 닫을 수 있으면 dismissAll 후 홈으로 replace한다", async () => {
  jest.mocked(router.canDismiss).mockReturnValue(true);
  await renderReport();

  await press("오늘 질문 쓰러 가기");

  expect(router.dismissAll).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith("/");
  expect(jest.mocked(router.dismissAll).mock.invocationCallOrder[0]).toBeLessThan(
    jest.mocked(router.replace).mock.invocationCallOrder[0]
  );
});

it("주간 습관 가이드에서 오늘의 질문으로 이동하면 상세가 닫히고 다시 열 때 선택이 비어 있다", async () => {
  jest.mocked(router.canDismiss).mockReturnValue(true);
  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));
  jest.mocked(openWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));
  await renderReport();
  await press(RANGE);
  const modal = () => within(screen.container.queryAll((instance) => instance.type === "Modal")[0]);
  const openGuide = () => fireEvent.press(modal().getByRole("button", { name: /a·an·the 골라 쓰기/ }));
  await openGuide();
  const headerClose = modal().getAllByRole("button", { name: "닫기" })[0];
  await fireEvent.press(headerClose);
  expect(screen.queryByText("닫기")).toBeNull();

  await press(RANGE);
  expect(modal().queryByTestId("habit-guide-inline-overlay")).toBeNull();
  await openGuide();
  await press("오늘의 질문 바로 써 보기");
  expect(screen.queryByText("닫기")).toBeNull();
  expect(screen.queryByTestId("habit-guide-inline-overlay")).toBeNull();
  expect(router.dismissAll).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith("/");

  await press(RANGE);
  expect(modal().queryByTestId("habit-guide-inline-overlay")).toBeNull();
});

it("홈 도착 칩(openLatest=1)으로 들어오면 미읽음 최신 리포트 상세를 바로 한 번만 연다", async () => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ openLatest: "1" });
  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport());
  jest.mocked(openWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));

  await renderReport();

  expect(getWeeklyLearningReport).toHaveBeenCalledTimes(1);
  expect(getWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  expect(screen.getByText("닫기")).toBeOnTheScreen();

  // 닫아도 같은 화면에 머무는 동안 다시 열리지 않는다
  await press("닫기");
  expect(screen.queryByText("닫기")).toBeNull();
  expect(getWeeklyLearningReport).toHaveBeenCalledTimes(1);
});

it("openLatest=1 소비 시 파라미터를 제거해 blur→focus 복귀 후 모달이 다시 열리지 않고, 새로 openLatest=1로 진입하면 다시 열린다", async () => {
  let params: { openLatest?: string } = { openLatest: "1" };
  jest.mocked(useLocalSearchParams).mockImplementation(() => ({ ...params }));
  jest.mocked(router.setParams).mockImplementation((next) => {
    params = { ...params, ...(next as { openLatest?: string }) };
  });
  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport());
  jest.mocked(openWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));

  const { rerender } = await render(screenTree());
  await settle();

  expect(getWeeklyLearningReport).toHaveBeenCalledTimes(1);
  expect(router.setParams).toHaveBeenCalledWith({ openLatest: undefined });
  // setParams 반영으로 openLatest가 지워진 리렌더에서도 열린 모달은 유지된다
  await rerender(screenTree());
  await settle();
  expect(screen.getByText("닫기")).toBeOnTheScreen();

  // 사용자가 모달을 닫은 뒤 다른 화면 push(blur) → 뒤로 가기 복귀(focus)해도 다시 열리지 않아야 한다
  await press("닫기");
  expect(screen.queryByText("닫기")).toBeNull();

  jest.mocked(useIsFocused).mockReturnValue(false);
  await rerender(screenTree());
  await settle();

  jest.mocked(useIsFocused).mockReturnValue(true);
  await rerender(screenTree());
  await settle();

  expect(screen.queryByText("닫기")).toBeNull();
  expect(getWeeklyLearningReport).toHaveBeenCalledTimes(1);

  // 새로 홈 '리포트 도착' 칩을 눌러 openLatest=1로 진입하면 정상적으로 다시 열린다
  jest.mocked(useIsFocused).mockReturnValue(false);
  await rerender(screenTree());
  await settle();

  params = { openLatest: "1" };
  jest.mocked(useIsFocused).mockReturnValue(true);
  await rerender(screenTree());
  await settle();

  expect(getWeeklyLearningReport).toHaveBeenCalledTimes(2);
  expect(router.setParams).toHaveBeenCalledTimes(2);
  expect(screen.getByText("닫기")).toBeOnTheScreen();
});

it("openLatest=1이고 지난주 리포트 자동 발행 대상이면 발행이 끝난 뒤 새 리포트 상세를 연다", async () => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ openLatest: "1" });
  jest.mocked(getLearningReport).mockResolvedValue(publishable());
  const pendingPublish = deferred<WeeklyLearningReport>();
  jest.mocked(generateWeeklyLearningReport).mockReturnValue(pendingPublish.promise);
  jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport());
  jest.mocked(openWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));

  await renderReport();
  expect(generateWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  expect(getWeeklyLearningReport).not.toHaveBeenCalled();

  await act(async () => {
    pendingPublish.resolve(weeklyReport());
  });
  await settle();

  expect(getWeeklyLearningReport).toHaveBeenCalledTimes(1);
  expect(getWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  expect(screen.getByText("닫기")).toBeOnTheScreen();
});

it("당겨서 새로고침 표시(refreshing)는 백그라운드 재조회에는 꺼져 있고 직접 당겼을 때만 켜진다", async () => {
  const initialPending = deferred<LearningReport>();
  const pullPending = deferred<LearningReport>();
  jest
    .mocked(getLearningReport)
    .mockReturnValueOnce(initialPending.promise)
    .mockReturnValueOnce(pullPending.promise);

  await render(screenTree());
  const getScroll = () => screen.container.queryAll((instance) => instance.type === "RCTScrollView")[0];
  expect(getScroll().props.refreshControl.props.refreshing).toBe(false);

  await act(async () => {
    initialPending.resolve(liveReport());
  });
  await settle();
  expect(getScroll().props.refreshControl.props.refreshing).toBe(false);

  await act(async () => {
    getScroll().props.refreshControl.props.onRefresh();
  });
  expect(getScroll().props.refreshControl.props.refreshing).toBe(true);

  await act(async () => {
    pullPending.resolve(liveReport());
  });
  await settle();
  expect(getScroll().props.refreshControl.props.refreshing).toBe(false);
});

describe("습관 가이드에서 약점에 맞는 질문으로", () => {
  const matched = {
    recommendedDate: "2026-11-12",
    difficulty: "I",
    featured: { prompt: { id: "prompt-article" } }
  } as unknown as Awaited<ReturnType<typeof getFeaturedDailyPrompt>>;

  async function startFromWeeklyGuide() {
    jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
    jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));
    jest.mocked(openWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));
    await renderReport();
    await press(RANGE);
    const modal = within(screen.container.queryAll((instance) => instance.type === "Modal")[0]);
    await fireEvent.press(modal.getByRole("button", { name: /a·an·the 골라 쓰기/ }));
    await press("오늘의 질문 바로 써 보기");
  }

  it("그 습관 태그의 추천 질문 쓰기 화면으로 바로 간다", async () => {
    jest.mocked(getFeaturedDailyPrompt).mockResolvedValue(matched);

    await startFromWeeklyGuide();

    expect(getFeaturedDailyPrompt).toHaveBeenCalledWith("I", { weakTag: "ARTICLE" });
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/practice/write",
      params: { difficulty: "I", promptId: "prompt-article" }
    });
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.queryByText("핵심 개념")).toBeNull();
  });

  it("질문을 불러오지 못하면 홈으로 간다", async () => {
    jest.mocked(getFeaturedDailyPrompt).mockRejectedValue(new Error("offline"));

    await startFromWeeklyGuide();

    expect(router.replace).toHaveBeenCalledWith("/");
    expect(router.push).not.toHaveBeenCalled();
  });
});
