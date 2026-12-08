// 살아있는 마을: 홈 로비의 우체통 버튼(미개봉 점)·엽서 창·은은한 답례 안내와 조용한 잔액 교체·계정 전환 초기화.
// 가짜로 두는 것은 home-lobby-records.spec.test.tsx와 같고, 엽서·표현 저장·룹 잔액 API를 더한다.
// 가짜 시계: 2026-11-12T03:00:00Z = 서울 2026-11-12(목) 12:00.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { AppState } from "react-native";
import HomeScreen from "@/app/index";
import { WeeklyLetterProvider } from "@/lib/weekly-letter-arrival";
import { getSessionStorageOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { setHomeReadUser } from "@/lib/api/home-read-cache";
import { generateWeeklyLetter, openWeeklyLetter, getWeeklyLetterStatus, type WeeklyLetter } from "@/lib/api";
import { useLocalSearchParams } from "expo-router";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import {
  getDiaryCalendarSummary,
  getFeaturedDailyPrompt,
  getMobileHomeSnapshot,
  getLoopPoints,
  getMonthWritingStatus,
  getSavedExpressions,
  getTodayVillagePostcard,
  getTodayWritingStatus,
  getWritingDraft,
  openTodayVillagePostcard,
  saveExpression,
  trackDailyPromptClick
} from "@/lib/api";
import { useAppOverlayStatus } from "@/lib/app-overlay-status";
import { completeHomeTutorial, consumeHomeTutorialReplay, hasCompletedHomeTutorial } from "@/lib/home-tutorial";
import { clearIncompleteLoop, getIncompleteLoop } from "@/lib/incomplete-loop";
import { getNowInEnglishSummary, type NowInEnglishSummary } from "@/lib/now-in-english";
import { hydratePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type { AuthUser, MobileHomeSnapshot, TodayWritingStatus, VillagePostcard } from "@/lib/types";
import { getLocalWritingDraft } from "@/lib/writing-drafts";

const mockFocus = { focused: true, listeners: new Set<() => void>() };
const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };

jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    useLocalSearchParams: jest.fn(() => ({})),
    router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), back: jest.fn(), canDismiss: jest.fn(() => false), dismissAll: jest.fn(), setParams: jest.fn() },
    Redirect: (props: object) => React.createElement("Redirect", props)
  };
});
jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  function useFocusEffect(effect: () => void | (() => void)) {
    const [focused, setFocused] = React.useState(mockFocus.focused);
    React.useEffect(() => {
      const listener = () => setFocused(mockFocus.focused);
      mockFocus.listeners.add(listener);
      return () => {
        mockFocus.listeners.delete(listener);
      };
    }, []);
    React.useEffect(() => {
      if (!focused) {
        return undefined;
      }
      return effect();
    }, [focused, effect]);
  }
  return { useFocusEffect };
});
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  // 처음 그려진 뒤 '방이 보였다'를 한 번 알린다(작업 079 03 결정)
  function MockLobby3dCanvas(props: Lobby3dCanvasProps) {
    mockCanvas.props = props;
    const onRoomShown = (props as Lobby3dCanvasProps & { onRoomShown?: () => void }).onRoomShown;
    const roomShownSent = React.useRef(false);
    React.useEffect(() => {
      if (roomShownSent.current || !onRoomShown) return;
      roomShownSent.current = true;
      onRoomShown();
    }, [onRoomShown]);
    return React.createElement("Lobby3dCanvasMock");
  }
  return { __esModule: true, default: MockLobby3dCanvas };
});
jest.mock("@/lib/api", () => ({
  generateWeeklyLetter: jest.fn(), openWeeklyLetter: jest.fn(), getWeeklyLetterStatus: jest.fn(),
  getVillage: jest.fn(async () => ({ seed: 7, layoutVersion: 1 })),
  getDiaryCalendarSummary: jest.fn(),
  getFeaturedDailyPrompt: jest.fn(),
  getLobbyLayout: jest.fn(() => Promise.resolve(null)),
  getLoopPoints: jest.fn(),
  getMobileHomeSnapshot: jest.fn(),
  getMonthWritingStatus: jest.fn(),
  getSavedExpressions: jest.fn(),
  getTodayVillagePostcard: jest.fn(),
  getTodayWritingStatus: jest.fn(),
  getWritingDraft: jest.fn(),
  openTodayVillagePostcard: jest.fn(),
  saveExpression: jest.fn(),
  trackDailyPromptClick: jest.fn()
}));
jest.mock("@/lib/app-overlay-status", () => ({ useAppOverlayStatus: jest.fn() }));
jest.mock("@/lib/home-tutorial", () => ({
  completeHomeTutorial: jest.fn(),
  consumeHomeTutorialReplay: jest.fn(),
  hasCompletedHomeTutorial: jest.fn()
}));
jest.mock("@/lib/incomplete-loop", () => ({ clearIncompleteLoop: jest.fn(), getIncompleteLoop: jest.fn() }));
jest.mock("@/lib/now-in-english", () => ({
  NOW_IN_ENGLISH_NOTIFICATION_BODY: "지금 뭐하고 있나요?, 무슨 생각하고 있나요?",
  getNowInEnglishSummary: jest.fn()
}));
jest.mock("@/lib/practice-feedback-state", () => ({ hydratePracticeFeedbackState: jest.fn() }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/writing-drafts", () => ({ getLocalWritingDraft: jest.fn() }));

// ---------- 고정 데이터 ----------

const NOW = new Date("2026-11-12T03:00:00.000Z");
const TODAY_KEY = "2026-11-12";
const user7: AuthUser = { id: 7, email: "learner@example.com", displayName: "학습자", admin: false };
const user8: AuthUser = { id: 8, email: "other@example.com", displayName: "다른 학습자", admin: false };

const card: VillagePostcard = {
  postcardDate: TODAY_KEY, senderId: "oliver", messageEn: "Good morning from the clouds!", messageKo: "구름 위에서 좋은 아침!",
  suggestedExpression: { expression: "from the clouds", meaningKo: "구름 위에서", exampleEn: "I wave from the clouds." }, opened: false
};
const reward = { activity: "villagePostcard", earned: 5, balance: 105, dailyLimitReached: false } as const;

function todayStatus(): TodayWritingStatus {
  return { date: TODAY_KEY, completed: true, completedSessions: 1, startedSessions: 1, streakDays: 2, totalAnswerSessions: 12, totalWrittenSentences: 30 };
}
function homeSnapshot(): MobileHomeSnapshot {
  return { todayStatus: todayStatus(), diaryCalendarSummary: { totalEntries: 0, days: [] }, featuredRecommendation: null };
}
function nowSummary(): NowInEnglishSummary {
  return {
    entries: [], todayEntries: [], todayCount: 0,
    settings: {
      enabled: false, intervalHours: 2, scheduleMode: "HOURLY_ANCHOR", notificationIds: [], scheduledReminderAts: [],
      quietHours: { enabled: true, startHour: 23, endHour: 8 }, updatedAt: "2026-11-01T00:00:00.000Z"
    }
  };
}

const refreshSession = jest.fn<Promise<AuthUser | null>, []>();
function setSessionUser(currentUser: AuthUser | null) {
  jest.mocked(useSession).mockReturnValue({
    currentUser, isHydrating: false, refreshSession, setSessionUser: jest.fn(), signIn: jest.fn(),
    signInWithApple: jest.fn(), signInWithSocial: jest.fn(), signOut: jest.fn()
  });
}

async function flushAsync() {
  for (let index = 0; index < 12; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}
async function renderHome() {
  const view = await render(<HomeScreen />);
  await flushAsync();
  return view;
}
const postcardButton = () => screen.queryByTestId("lobby-postcard-button");
const badge = () => screen.queryByTestId("lobby-postcard-button-badge");
const homeBalance = () => screen.getByTestId("lobby-balance-pill").props.accessibilityLabel as string;

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  jest.spyOn(AppState, "addEventListener");
  await AsyncStorage.clear();
  mockFocus.focused = true;
  mockCanvas.props = null;
  jest.mocked(getMobileHomeSnapshot).mockReset().mockResolvedValue(homeSnapshot());
  jest.mocked(getTodayWritingStatus).mockReset().mockResolvedValue(todayStatus());
  jest.mocked(getDiaryCalendarSummary).mockReset().mockResolvedValue({ totalEntries: 0, days: [] });
  jest.mocked(getFeaturedDailyPrompt).mockReset().mockRejectedValue(new Error("추천 질문은 이 테스트에서 보지 않음"));
  jest.mocked(getMonthWritingStatus).mockReset().mockResolvedValue(null);
  jest.mocked(getWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(trackDailyPromptClick).mockReset().mockResolvedValue(undefined);
  jest.mocked(getIncompleteLoop).mockReset().mockResolvedValue(null);
  jest.mocked(clearIncompleteLoop).mockReset().mockResolvedValue(undefined);
  jest.mocked(getLocalWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(hydratePracticeFeedbackState).mockReset().mockResolvedValue(null);
  jest.mocked(getNowInEnglishSummary).mockReset().mockResolvedValue(nowSummary());
  jest.mocked(consumeHomeTutorialReplay).mockReset().mockResolvedValue(false);
  jest.mocked(hasCompletedHomeTutorial).mockReset().mockResolvedValue(true);
  jest.mocked(completeHomeTutorial).mockReset().mockResolvedValue(undefined);
  jest.mocked(getLoopPoints).mockReset().mockResolvedValue({ balance: 100 } as never);
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset().mockResolvedValue({} as never);
  jest.mocked(getTodayVillagePostcard).mockReset().mockResolvedValue(card);
  jest.mocked(openTodayVillagePostcard).mockReset().mockResolvedValue({ postcard: { ...card, opened: true }, loopReward: reward });
  refreshSession.mockReset().mockResolvedValue(user7);
  setSessionUser(user7);
  jest.mocked(useAppOverlayStatus).mockReturnValue({ appUpdateNoticePhase: "settled", setAppUpdateNoticePhase: jest.fn() });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("홈 로비 우체통", () => {
  it("로그인하면 우체통 버튼이 있고, 오늘 엽서가 미개봉이면 새 엽서 점이 보인다", async () => {
    await renderHome();
    expect(getTodayVillagePostcard).toHaveBeenCalled();
    expect(postcardButton()).toBeOnTheScreen();
    expect(badge()).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "우체통, 새 엽서가 도착했어요" })).toBeOnTheScreen();
  });

  it("엽서를 이미 열었으면 점이 없고, 엽서 조회에 실패해도 점만 없이 홈은 그대로다", async () => {
    jest.mocked(getTodayVillagePostcard).mockResolvedValue({ ...card, opened: true });
    const view = await renderHome();
    expect(postcardButton()).toBeOnTheScreen();
    expect(badge()).toBeNull();
    await view.unmount();
    jest.mocked(getTodayVillagePostcard).mockRejectedValue(new Error("offline"));
    await renderHome();
    expect(postcardButton()).toBeOnTheScreen();
    expect(badge()).toBeNull();
  });

  it("누르면 엽서 창이 열려 개봉 API를 한 번 부르고, 숫자 없는 답례 안내와 함께 홈 잔액을 105룹으로 바꾸며 점이 사라진다", async () => {
    await renderHome();
    expect(homeBalance()).toBe("100룹, 홈쇼핑 열기");
    await fireEvent.press(screen.getByRole("button", { name: "우체통, 새 엽서가 도착했어요" }));
    await flushAsync();
    expect(openTodayVillagePostcard).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Good morning from the clouds!")).toBeOnTheScreen();
    expect(screen.getByText("올리버 · 구름 우체부")).toBeOnTheScreen();
    expect(screen.getByText("엽서와 함께 작은 답례가 도착했어요.")).toBeOnTheScreen();
    expect(screen.queryByText(/\+5룹|쌓였어요/)).toBeNull();
    expect(homeBalance()).toBe("105룹, 홈쇼핑 열기");
    expect(badge()).toBeNull();
  });

  it("다시 열면(loopReward null) 배너도 잔액 덧셈도 없다", async () => {
    jest.mocked(getTodayVillagePostcard).mockResolvedValue({ ...card, opened: true });
    jest.mocked(openTodayVillagePostcard).mockResolvedValue({ postcard: { ...card, opened: true }, loopReward: null });
    await renderHome();
    await fireEvent.press(screen.getByRole("button", { name: "우체통" }));
    await flushAsync();
    expect(screen.getByText("Good morning from the clouds!")).toBeOnTheScreen();
    expect(screen.queryByText("엽서와 함께 작은 답례가 도착했어요.")).toBeNull();
    expect(homeBalance()).toBe("100룹, 홈쇼핑 열기");
  });

  it("엽서 표현을 한 번에 저장하고 닫았다 다시 열면 저장됨으로 복원된다", async () => {
    await renderHome();
    await fireEvent.press(screen.getByRole("button", { name: "우체통, 새 엽서가 도착했어요" }));
    await flushAsync();
    await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
    await fireEvent.press(screen.getByRole("button", { name: "from the clouds 표현 저장" }));
    await flushAsync();
    expect(saveExpression).toHaveBeenCalledWith(expect.objectContaining({ expression: "from the clouds", sourceType: "VILLAGE_POSTCARD" }));
    expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
    // 닫았다 다시 열면 내 표현함 목록과 대조해 저장됨을 복원한다
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    await flushAsync();
    expect(screen.queryByText("Good morning from the clouds!")).toBeNull();
    jest.mocked(getSavedExpressions).mockResolvedValue([{ expression: "From The  Clouds" }] as never);
    jest.mocked(openTodayVillagePostcard).mockResolvedValue({ postcard: { ...card, opened: true }, loopReward: null });
    await fireEvent.press(screen.getByRole("button", { name: "우체통" }));
    await flushAsync();
    await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
    expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
  });

  it("앱을 배경에 뒀다가 다음 날 아침 앞으로 돌아오면 오늘 엽서를 다시 조회해 새 엽서 점이 생긴다", async () => {
    // 전날 엽서를 열어 둔 상태(점 없음)로 앱을 켜 두었다
    jest.mocked(getTodayVillagePostcard).mockResolvedValue({ ...card, postcardDate: "2026-11-11", opened: true });
    const callIndex = jest.mocked(AppState.addEventListener).mock.calls.length;
    await renderHome();
    expect(badge()).toBeNull();
    expect(getTodayVillagePostcard).toHaveBeenCalledTimes(1);
    const listeners = jest
      .mocked(AppState.addEventListener)
      .mock.calls.slice(callIndex)
      .filter(([type]) => type === "change")
      .map(([, listener]) => listener as (state: string) => void);
    expect(listeners.length).toBeGreaterThan(0);

    // 밤사이 새 엽서가 도착했다. 홈 포커스는 그대로이고 앱만 배경 → 앞으로 돌아온다
    jest.mocked(getTodayVillagePostcard).mockResolvedValue({ ...card, postcardDate: TODAY_KEY, opened: false });
    await act(async () => {
      listeners.forEach((listener) => listener("background"));
    });
    await flushAsync();
    expect(getTodayVillagePostcard).toHaveBeenCalledTimes(1);
    await act(async () => {
      listeners.forEach((listener) => listener("active"));
    });
    await flushAsync();

    expect(getTodayVillagePostcard).toHaveBeenCalledTimes(2);
    expect(badge()).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "우체통, 새 엽서가 도착했어요" })).toBeOnTheScreen();
  });

  it("계정이 바뀌면 앞 계정의 점·열린 창을 바로 지우고 새 계정의 엽서를 다시 조회한다", async () => {
    const view = await renderHome();
    await fireEvent.press(screen.getByRole("button", { name: "우체통, 새 엽서가 도착했어요" }));
    await flushAsync();
    expect(screen.getByText("Good morning from the clouds!")).toBeOnTheScreen();
    jest.mocked(getTodayVillagePostcard).mockResolvedValue({ ...card, senderId: "arthur", opened: true });
    setSessionUser(user8);
    await view.rerender(<HomeScreen />);
    await flushAsync();
    expect(screen.queryByText("Good morning from the clouds!")).toBeNull();
    expect(badge()).toBeNull();
    expect(getTodayVillagePostcard).toHaveBeenCalledTimes(2);
  });
});

test("빈 우체통을 열면 배지와 개봉 보상 없이 오늘의 안내와 보관함 버튼이 뜬다", async () => {
  const messageKo = "아직 도착한 새 편지가 없어요. 이웃들과 더 친해지면 편지가 올지도 몰라요.";
  jest.mocked(getTodayVillagePostcard).mockResolvedValue({ ...card, messageKo, opened: true, emptyMailbox: true });
  await renderHome();
  expect(badge()).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "우체통" }));
  await flushAsync();
  expect(screen.getByText(messageKo)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "우표북 · 보관함 보기" })).toBeOnTheScreen();
  expect(openTodayVillagePostcard).not.toHaveBeenCalled();
});

const weeklyStatus = { weekStartDate: "2026-11-02", activityCount: 2, eligible: true, generated: false, opened: false,
  currentWeekStartDate: "2026-11-09", currentWeekActivityCount: 0, currentWeekGoalMet: false };
const letter: WeeklyLetter = {
  weekStartDate: weeklyStatus.weekStartDate, opened: true, headlineKo: "정원에서 온 편지", greetingKo: "반가워요.",
  bestLines: [{ sentenceEn: "We planted tulips.", praiseKo: "정원이 떠올라요.", sourceLabelKo: "영어 일기" }],
  gentleHabitKo: "시간을 더해 보세요.", gentleHabitExampleEn: "We planted tulips on Sunday.",
  masteredExpressions: [], suggestedExpression: { expression: "in bloom", meaningKo: "꽃이 핀", exampleEn: "The tulips are in bloom." },
  closingKo: "다음 산책도 기다릴게요.", loopReward: { activity: "weeklyGrowthLetter", earned: 15, balance: 215, dailyLimitReached: false }
};

describe("라룹이 주간 편지", () => {
  function tree(id: number | null) {
    setActiveStorageOwnerScope(id);
    setHomeReadUser(id);
    return <WeeklyLetterProvider owner={getSessionStorageOwner(id)}><HomeScreen /></WeeklyLetterProvider>;
  }
  beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({});
    jest.mocked(getWeeklyLetterStatus).mockReset().mockResolvedValue(weeklyStatus);
    jest.mocked(generateWeeklyLetter).mockReset().mockResolvedValue(letter);
    jest.mocked(openWeeklyLetter).mockReset().mockResolvedValue(letter);
    jest.mocked(getTodayVillagePostcard).mockResolvedValue({ ...card, opened: true });
    jest.mocked(openTodayVillagePostcard).mockResolvedValue({ postcard: { ...card, opened: true }, loopReward: null });
  });
  afterEach(() => { setHomeReadUser(null); setActiveStorageOwnerScope(null); });

  it("선제 생성과 배지, 화면의 주로 개봉 재시도, 최초 잔액 교체와 표현 저장", async () => {
    jest.mocked(openWeeklyLetter).mockRejectedValueOnce(new Error("503"));
    await render(tree(7));
    await flushAsync();
    expect(generateWeeklyLetter).toHaveBeenCalledWith(weeklyStatus.weekStartDate);
    await fireEvent.press(screen.getByLabelText("우체통, 주간 편지가 도착했어요"));
    await fireEvent.press(screen.getByText("새 편지 · 라룹이의 주간 편지"));
    await fireEvent.press(await screen.findByText("다시 열기"));
    expect(openWeeklyLetter).toHaveBeenLastCalledWith(weeklyStatus.weekStartDate);
    expect(await screen.findByText(letter.headlineKo)).toBeOnTheScreen();
    expect(screen.getByText("편지와 함께 작은 답례를 보냈어요.")).toBeOnTheScreen();
    expect(screen.queryByText("내 것이 된 표현")).toBeNull();
    expect(homeBalance()).toBe("215룹, 홈쇼핑 열기");
    expect(badge()).toBeNull();
    expect(generateWeeklyLetter).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByLabelText("in bloom 표현 저장"));
    expect(saveExpression).toHaveBeenCalledWith({ ...letter.suggestedExpression, sourceType: "WEEKLY_LETTER" });
    expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
  });

  it("알림은 아침 엽서를 개봉하지 않고 주간 편지를 열며 재개봉 보상이 없다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValueOnce({ weeklyMailbox: "7", week: weeklyStatus.weekStartDate });
    jest.mocked(openWeeklyLetter).mockResolvedValue({ ...letter, loopReward: null });
    jest.mocked(getSavedExpressions).mockResolvedValue([{ expression: " In  Bloom " }] as never);
    await render(tree(7));
    await flushAsync();
    expect(screen.getByText(letter.headlineKo)).toBeOnTheScreen();
    expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
    expect(openTodayVillagePostcard).not.toHaveBeenCalled();
    expect(screen.queryByText("편지와 함께 작은 답례를 보냈어요.")).toBeNull();
    expect(homeBalance()).toBe("100룹, 홈쇼핑 열기");
  });

  it("계정 전환 후 이전 계정의 늦은 상태와 알림 딥링크를 버린다", async () => {
    let resolve!: (s: typeof weeklyStatus) => void;
    jest.mocked(getWeeklyLetterStatus).mockReturnValueOnce(new Promise(r => { resolve = r; }))
      .mockResolvedValue({ ...weeklyStatus, eligible: false });
    const view = await render(tree(7));
    setSessionUser(user8);
    jest.mocked(useLocalSearchParams).mockReturnValue({ weeklyMailbox: "7", week: weeklyStatus.weekStartDate });
    await view.rerender(tree(8));
    await act(() => resolve(weeklyStatus));
    expect(badge()).toBeNull();
    expect(generateWeeklyLetter).not.toHaveBeenCalled();
    expect(openWeeklyLetter).not.toHaveBeenCalled();
  });

  it("지난 알림으로 새로 실행해도 최신 도착 주를 조회해서 연다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ weeklyMailbox: "7", week: "2026-10-26" });
    await render(tree(7));
    await flushAsync();
    expect(openWeeklyLetter).toHaveBeenCalledTimes(1);
    expect(openWeeklyLetter).toHaveBeenCalledWith(weeklyStatus.weekStartDate);
    expect(openTodayVillagePostcard).not.toHaveBeenCalled();
  });
});
