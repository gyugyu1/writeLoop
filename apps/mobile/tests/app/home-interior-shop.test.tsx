// 홈의 인테리어 공방 연결: 로비의 '집 꾸미기'(onOpenInteriorShop)가 창을 열고(로비를 멈추고 입력을 막는다), 창을 닫으면 로비에
// 바꿨는지 알리며, 집 완공 소식(justCompletedLevel)은 홈에서 한 번 축하하고 확인하면 내린다(다른 창이 열려 있는 동안은 기다린다).
// 틀은 home-furniture-order-session.test.tsx와 같고, 집 상태 훅(useHouseUpgrade)과 로비 화면은 가짜로 바꾼다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";
import HomeScreen from "@/app/index";
import type { HouseUpgradeController } from "@/components/home/use-house-upgrade";
import type { Lobby3dScreenProps } from "@/components/lobby3d/lobby3d-screen";
import {
  getCurrentUser,
  getDiaryCalendarSummary,
  getFeaturedDailyPrompt,
  getMobileHomeSnapshot,
  getMonthWritingStatus,
  getTodayWritingStatus,
  getWritingDraft,
  trackDailyPromptClick
} from "@/lib/api";
import { useAppOverlayStatus } from "@/lib/app-overlay-status";
import { completeHomeTutorial, consumeHomeTutorialReplay, hasCompletedHomeTutorial } from "@/lib/home-tutorial";
import { DEFAULT_HOUSE_LOOK, DEFAULT_HOUSE_STATE } from "@/lib/house-upgrade";
import { clearIncompleteLoop, getIncompleteLoop } from "@/lib/incomplete-loop";
import { getNowInEnglishSummary, type NowInEnglishSummary } from "@/lib/now-in-english";
import { hydratePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { SessionProvider } from "@/lib/session";
import type { AuthUser, FeaturedDailyPromptRecommendation, MobileHomeSnapshot, TodayWritingStatus } from "@/lib/types";
import { getLocalWritingDraft } from "@/lib/writing-drafts";

const mockLobby: { props: Lobby3dScreenProps | null } = { props: null };
const mockHouse: { current: HouseUpgradeController | null } = { current: null };

jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    useLocalSearchParams: () => ({}),
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canDismiss: jest.fn(() => false), dismissAll: jest.fn() },
    Redirect: (props: object) => React.createElement("Redirect", props)
  };
});
jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  function useFocusEffect(effect: () => void | (() => void)) {
    React.useEffect(() => effect(), [effect]);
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
jest.mock("@/components/home/use-house-upgrade", () => ({ useHouseUpgrade: () => mockHouse.current }));
jest.mock("@/components/lobby3d/lobby3d-screen", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  function MockLobby3dScreen(props: Lobby3dScreenProps) {
    mockLobby.props = props;
    return React.createElement("Lobby3dScreenMock");
  }
  return { __esModule: true, default: MockLobby3dScreen };
});
jest.mock("@/lib/api", () => ({
  getCurrentUser: jest.fn(),
  logout: jest.fn(async () => {}),
  getDiaryCalendarSummary: jest.fn(),
  getFeaturedDailyPrompt: jest.fn(),
  getVillage: jest.fn().mockRejectedValue(new Error("offline")),
  getLobbyLayout: jest.fn(() => Promise.resolve(null)),
  getMobileHomeSnapshot: jest.fn(),
  getMonthWritingStatus: jest.fn(),
  getTodayWritingStatus: jest.fn(),
  getWritingDraft: jest.fn(),
  trackDailyPromptClick: jest.fn(),
  getLoopPoints: jest.fn(() => Promise.resolve(null)),
  getWardrobe: jest.fn(() => Promise.resolve(null)),
  getFurnitureShop: jest.fn(() => Promise.resolve({ slots: [] }))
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
jest.mock("@/lib/practice-feedback-state", () => ({ hydratePracticeFeedbackState: jest.fn(), clearPracticeFeedbackState: jest.fn() }));
jest.mock("@/lib/writing-drafts", () => ({ getLocalWritingDraft: jest.fn() }));

const NOW = new Date(2026, 5, 21, 12, 30);
const TODAY_KEY = "2026-06-21";
const signedInUser: AuthUser = { id: 7, email: "learner@example.com", displayName: "학습자", admin: false };

function todayStatus(): TodayWritingStatus {
  return { date: TODAY_KEY, completed: true, completedSessions: 1, startedSessions: 1, streakDays: 2, totalAnswerSessions: 10, totalWrittenSentences: 20 };
}

function nowSummary(): NowInEnglishSummary {
  return {
    entries: [],
    todayEntries: [],
    todayCount: 0,
    settings: {
      enabled: false,
      intervalHours: 2,
      scheduleMode: "HOURLY_ANCHOR",
      notificationIds: [],
      scheduledReminderAts: [],
      quietHours: { enabled: true, startHour: 23, endHour: 8 },
      updatedAt: "2026-06-01T00:00:00.000Z"
    }
  };
}

function homeSnapshot(): MobileHomeSnapshot {
  return { todayStatus: todayStatus(), diaryCalendarSummary: { totalEntries: 0, days: [] }, featuredRecommendation: null } as unknown as MobileHomeSnapshot;
}

function makeHouse(overrides: Partial<HouseUpgradeController> = {}): HouseUpgradeController {
  return {
    state: { ...DEFAULT_HOUSE_STATE, balance: 3000 },
    look: DEFAULT_HOUSE_LOOK,
    ready: true,
    fromServer: true,
    justCompletedLevel: null,
    acknowledgeCompletion: jest.fn(),
    refresh: jest.fn(async () => ({ ...DEFAULT_HOUSE_STATE, balance: 3000 })),
    upgrade: jest.fn(),
    repay: jest.fn(),
    buyStyle: jest.fn(),
    equipStyle: jest.fn(),
    ...overrides
  };
}

async function flushAsync() {
  for (let i = 0; i < 12; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function lobby(): Lobby3dScreenProps {
  expect(mockLobby.props).not.toBeNull();
  return mockLobby.props!;
}

async function renderHome() {
  const view = await render(<SessionProvider><HomeScreen /></SessionProvider>);
  await flushAsync();
  return view;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  mockLobby.props = null;
  mockHouse.current = makeHouse();
  jest.mocked(getCurrentUser).mockResolvedValue(signedInUser);
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: jest.fn() }));
  jest.mocked(getMobileHomeSnapshot).mockReset().mockResolvedValue(homeSnapshot());
  jest.mocked(getTodayWritingStatus).mockReset().mockResolvedValue(todayStatus());
  jest.mocked(getDiaryCalendarSummary).mockReset().mockResolvedValue({ totalEntries: 0, days: [] });
  jest.mocked(getFeaturedDailyPrompt).mockReset().mockResolvedValue(null as unknown as FeaturedDailyPromptRecommendation);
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
  jest.mocked(useAppOverlayStatus).mockReturnValue({ appUpdateNoticePhase: "settled", setAppUpdateNoticePhase: jest.fn() });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("홈의 인테리어 공방", () => {
  it("로비에 공방 열기를 넘기고, 열면 로비를 멈추고 창을 보이며, 닫으면 바꾸지 않았다고 알린다", async () => {
    await renderHome();
    expect(lobby().onOpenInteriorShop).toBeDefined();
    expect(lobby().paused).toBe(false);
    expect(screen.queryByText("인테리어 공방")).toBeNull();
    const onClosed = jest.fn();
    await act(async () => lobby().onOpenInteriorShop!(onClosed));
    await flushAsync();
    expect(screen.getByText("인테리어 공방")).toBeOnTheScreen();
    expect(screen.getByTestId("house-summary")).toBeOnTheScreen();
    expect(lobby().paused).toBe(true);
    expect(lobby().inputBlocked).toBe(true);
    await fireEvent.press(screen.getByLabelText("닫기"));
    await flushAsync();
    expect(onClosed).toHaveBeenCalledWith(false);
    expect(screen.queryByText("인테리어 공방")).toBeNull();
    expect(lobby().paused).toBe(false);
  });

  it("창에서 바꾼 것이 있으면 닫을 때 바꿨다고 알린다", async () => {
    const house = makeHouse();
    house.buyStyle = jest.fn(async () => ({ ...DEFAULT_HOUSE_STATE, balance: 2800, ownedStyles: [...DEFAULT_HOUSE_STATE.ownedStyles, "roof-terracotta"] }));
    mockHouse.current = house;
    await renderHome();
    const onClosed = jest.fn();
    await act(async () => lobby().onOpenInteriorShop!(onClosed));
    await flushAsync();
    await fireEvent.press(screen.getByTestId("tab-exterior"));
    await fireEvent.press(screen.getByTestId("style-buy-roof-terracotta"));
    await flushAsync();
    expect(house.buyStyle).toHaveBeenCalledWith("roof-terracotta");
    await fireEvent.press(screen.getByLabelText("닫기"));
    await flushAsync();
    expect(onClosed).toHaveBeenCalledWith(true);
  });

  it("완공 소식이 있으면 축하 창을 한 번 보이고, 확인하면 소식을 내린다", async () => {
    const acknowledge = jest.fn();
    mockHouse.current = makeHouse({
      justCompletedLevel: 2,
      acknowledgeCompletion: acknowledge,
      state: { ...DEFAULT_HOUSE_STATE, currentLevel: 2, house: { level: 2, name: "아늑한 확장 집", price: 1040, capacity: 60, width: 9, depth: 12, constructionDays: 0 } }
    });
    await renderHome();
    expect(screen.getByText("새 집이 완성됐어요!")).toBeOnTheScreen();
    expect(screen.getByText("Lv.2 아늑한 확장 집")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("completion-ok"));
    expect(acknowledge).toHaveBeenCalledTimes(1);
  });

  it("공방 창이 열려 있는 동안에는 축하를 기다렸다가 창이 닫히면 보인다", async () => {
    mockHouse.current = makeHouse();
    const view = await renderHome();
    await act(async () => lobby().onOpenInteriorShop!(jest.fn()));
    await flushAsync();
    mockHouse.current = makeHouse({ justCompletedLevel: 2 });
    await view.rerender(<SessionProvider><HomeScreen /></SessionProvider>);
    await flushAsync();
    expect(screen.queryByText("새 집이 완성됐어요!")).toBeNull();
    await fireEvent.press(screen.getByLabelText("닫기"));
    await flushAsync();
    expect(screen.getByText("새 집이 완성됐어요!")).toBeOnTheScreen();
  });
});
