// 기록 화면의 '리포트' 탭: 알림 점, 주간 리포트 자동·수동 발행, 상세 열기와 읽음 처리, 분석 해금 전후, 비로그인·실패 처리.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import RecordsScreen from "@/app/records";
import {
  generateWeeklyLearningReport,
  getAnswerHistory,
  getDiaryEntries,
  getLearningReport,
  getSavedExpressions,
  getTodayWritingStatus,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "@/lib/api";
import { getNowInEnglishSummary } from "@/lib/now-in-english";
import { useSession } from "@/lib/session";
import type { LearningReport, WeeklyLearningReport } from "@/lib/types";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), canDismiss: jest.fn(() => false), dismissAll: jest.fn() },
  useLocalSearchParams: jest.fn()
}));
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
  deleteSavedExpression: jest.fn(),
  generateWeeklyLearningReport: jest.fn(),
  getAnswerHistory: jest.fn(),
  getDiaryEntries: jest.fn(),
  getLearningReport: jest.fn(),
  getSavedExpressions: jest.fn(),
  getTodayWritingStatus: jest.fn(),
  getWeeklyLearningReport: jest.fn(),
  openWeeklyLearningReport: jest.fn()
}));
jest.mock("@/lib/now-in-english", () => ({
  ...jest.requireActual<typeof import("@/lib/now-in-english")>("@/lib/now-in-english"),
  getNowInEnglishSummary: jest.fn()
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

async function renderRecords(tab?: string) {
  jest.mocked(useLocalSearchParams).mockReturnValue(tab ? { tab } : {});
  await render(<RecordsScreen />);
  await settle();
}

async function press(text: string) {
  await fireEvent.press(screen.getByText(text));
  await settle();
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(generateWeeklyLearningReport).mockReset();
  jest.mocked(getWeeklyLearningReport).mockReset();
  jest.mocked(openWeeklyLearningReport).mockReset();
  jest.mocked(getLearningReport).mockReset();
  signIn({ id: 7 });
  jest.mocked(getAnswerHistory).mockResolvedValue([]);
  jest.mocked(getSavedExpressions).mockResolvedValue([]);
  jest.mocked(getDiaryEntries).mockResolvedValue([]);
  jest.mocked(getTodayWritingStatus).mockRejectedValue(new Error("없음"));
  jest.mocked(getNowInEnglishSummary).mockResolvedValue({ entries: [] } as never);
  jest.mocked(getLearningReport).mockResolvedValue(liveReport());
});

it("비로그인에게는 로그인 안내를 보이고 리포트를 부르지 않는다", async () => {
  signIn(null);
  await renderRecords("report");

  expect(screen.getByText("학습 리포트는 로그인한 뒤 볼 수 있어요.")).toBeOnTheScreen();
  await press("로그인 하기");

  expect(router.push).toHaveBeenCalledWith("/login?redirectTo=%2Frecords%3Ftab%3Dreport");
  expect(getLearningReport).not.toHaveBeenCalled();
});

it("자격 미달·분석 전에는 안내와 진행률, 1건짜리 활동을 보인다. 알림 점과 발행 호출은 없다", async () => {
  await renderRecords("report");

  expect(screen.getByText("지난주 활동을 2건 이상 남기면 주간 리포트가 발행돼요 (현재 1/2건)")).toBeOnTheScreen();
  expect(screen.getByText("앞으로 3편 더 쓰면 나만의 약점 분석이 열려요")).toBeOnTheScreen();
  expect(screen.getByText("질문 답변")).toBeOnTheScreen();
  expect(screen.getByText("모두 1건")).toBeOnTheScreen();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  expect(generateWeeklyLearningReport).not.toHaveBeenCalled();
});

it("탭을 열기 전에는 알림 점만 켜고, 탭에 들어오면 한 번만 자동 발행한다", async () => {
  jest.mocked(getLearningReport).mockResolvedValue(publishable());
  jest.mocked(generateWeeklyLearningReport).mockResolvedValue(weeklyReport());
  await renderRecords();

  expect(screen.getByTestId("report-tab-dot")).toBeOnTheScreen();
  expect(generateWeeklyLearningReport).not.toHaveBeenCalled();

  await press("리포트");

  expect(generateWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  expect(screen.getByText(RANGE)).toBeOnTheScreen();
  expect(screen.getByText("새 리포트")).toBeOnTheScreen();
  expect(screen.queryByText(PUBLISH)).toBeNull();

  await press("영어 답변");
  await press("리포트");
  expect(generateWeeklyLearningReport).toHaveBeenCalledTimes(1);
  expect(getLearningReport).toHaveBeenCalledTimes(1);
});

it("자동 발행이 실패하면 버튼으로 다시 발행한다", async () => {
  jest.mocked(getLearningReport).mockResolvedValue(publishable());
  jest
    .mocked(generateWeeklyLearningReport)
    .mockRejectedValueOnce(new Error("서버에 연결하지 못했어요."))
    .mockResolvedValueOnce(weeklyReport());
  await renderRecords("report");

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
  await renderRecords("report");

  expect(getLearningReport).toHaveBeenCalledTimes(2);
  expect(screen.getByText("지난주 활동을 2건 이상 남기면 주간 리포트가 발행돼요 (현재 1/2건)")).toBeOnTheScreen();
  expect(screen.queryByText(PUBLISH)).toBeNull();
  expect(screen.queryByText("직전 완료 주의 리포트만 발행할 수 있어요.")).toBeNull();
});

it("발행이 401이면 로그인 안내를 보이고 알림 점을 지운다", async () => {
  jest.mocked(getLearningReport).mockResolvedValue(publishable());
  jest.mocked(generateWeeklyLearningReport).mockRejectedValue(Object.assign(new Error("인증 만료"), { status: 401 }));
  await renderRecords("report");

  expect(generateWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  expect(screen.getByText("학습 리포트는 로그인한 뒤 볼 수 있어요.")).toBeOnTheScreen();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
  await press("로그인 하기");
  expect(router.push).toHaveBeenCalledWith("/login?redirectTo=%2Frecords%3Ftab%3Dreport");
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
  await renderRecords("report");

  await press(RANGE);

  expect(screen.getByText("학습 리포트는 로그인한 뒤 볼 수 있어요.")).toBeOnTheScreen();
  expect(screen.queryByText("닫기")).toBeNull();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();
});

it("미읽음 리포트를 열면 상세를 보이고 읽음 처리해 배지와 알림 점을 지운다", async () => {
  jest.mocked(getLearningReport).mockResolvedValue(withUnreadReport());
  jest.mocked(getWeeklyLearningReport).mockResolvedValue(weeklyReport());
  jest.mocked(openWeeklyLearningReport).mockResolvedValue(weeklyReport({ opened: true }));
  await renderRecords("report");
  expect(screen.getByTestId("report-tab-dot")).toBeOnTheScreen();

  await press(RANGE);

  expect(openWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
  expect(screen.getByText("문법 정확도")).toBeOnTheScreen();
  expect(screen.getByText("지난주보다 25%p 줄었어요")).toBeOnTheScreen();
  expect(screen.getByText("이렇게 써 보세요: a book")).toBeOnTheScreen();
  expect(screen.queryByText(/GRAMMAR_ACCURACY|ARTICLE/)).toBeNull();
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();

  await press("닫기");
  expect(screen.queryByText("새 리포트")).toBeNull();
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
  await renderRecords("report");

  expect(screen.getByText("문장 구조")).toBeOnTheScreen();
  expect(screen.getByText("자연스러운 표현")).toBeOnTheScreen();
  expect(screen.getByText("내용 전개")).toBeOnTheScreen();
  expect(screen.getByText("40%")).toBeOnTheScreen();
  expect(screen.getByText("-")).toBeOnTheScreen();
  expect(screen.getByText("1. a·an·the 골라 쓰기")).toBeOnTheScreen();
  expect(screen.getByText("실수 비율이 50%에서 30%로 줄었어요")).toBeOnTheScreen();
  expect(screen.getByText("다시 쓴 4곳 중 3곳을 고쳤어요 (75%)")).toBeOnTheScreen();
  expect(screen.getByText("스스로 해결 2곳 · 참고 후 해결 1곳")).toBeOnTheScreen();
  expect(screen.queryByText(/약점 분석이 열려요/)).toBeNull();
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
  await renderRecords("report");

  expect(screen.getByText(/다시 쓴 3곳 중/)).toBeOnTheScreen();
  if (expected) {
    expect(screen.getByText(expected)).toBeOnTheScreen();
  } else {
    expect(screen.queryByText(/참고 후 해결/)).toBeNull();
  }
});

it("불러오기가 실패하면 다시 시도하고, 401이면 로그인 안내를 보인다", async () => {
  jest
    .mocked(getLearningReport)
    .mockRejectedValueOnce(new Error("서버에 연결하지 못했어요."))
    .mockRejectedValueOnce(Object.assign(new Error("로그인이 필요해요."), { status: 401 }));
  await renderRecords("report");
  expect(screen.getByText("리포트를 불러오지 못했어요")).toBeOnTheScreen();

  await press("다시 시도");

  expect(screen.getByText("학습 리포트는 로그인한 뒤 볼 수 있어요.")).toBeOnTheScreen();
});
