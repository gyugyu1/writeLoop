// 홈의 오늘의 가구 버프 연결: 로비에 오늘 상태(알약)·열기·가구 상호작용 처리기를 넘기고, 시트가 열린 동안 로비 입력을 막으며,
// 가구 알림은 서버 API로 보내 안내 글을 돌려준다(조명 끄기는 보내지 않는다). 틀은 home-interior-shop.test.tsx와 같다.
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
  getFurnitureBuffsToday,
  getWritingDraft,
  interactWithFurniture,
  trackDailyPromptClick
} from "@/lib/api";
import { useAppOverlayStatus } from "@/lib/app-overlay-status";
import { completeHomeTutorial, consumeHomeTutorialReplay, hasCompletedHomeTutorial } from "@/lib/home-tutorial";
import { DEFAULT_HOUSE_LOOK, DEFAULT_HOUSE_STATE } from "@/lib/house-upgrade";
import { clearIncompleteLoop, getIncompleteLoop } from "@/lib/incomplete-loop";
import { getNowInEnglishSummary, type NowInEnglishSummary } from "@/lib/now-in-english";
import { hydratePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { SessionProvider } from "@/lib/session";
import type { FurnitureInteractionEvent } from "@/lib/lobby3d/furniture-interactions";
import type { AuthUser, FeaturedDailyPromptRecommendation, FurnitureBuff, FurnitureBuffCategory, FurnitureInteractionResult, MobileHomeSnapshot, TodayWritingStatus } from "@/lib/types";
import { getLocalWritingDraft } from "@/lib/writing-drafts";

const mockLobby: { props: Lobby3dScreenProps | null } = { props: null };
const mockHouse: { current: HouseUpgradeController | null } = { current: null };

jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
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
  getFurnitureShop: jest.fn(() => Promise.resolve({ slots: [] })),
  getFurnitureBuffsToday: jest.fn(),
  interactWithFurniture: jest.fn()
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
  jest.mocked(getFurnitureBuffsToday).mockReset().mockResolvedValue(todayBuffs());
  jest.mocked(interactWithFurniture).mockReset();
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

const LABELS: Record<FurnitureBuffCategory, [string, string]> = {
  BED: ["꿀잠 버프", "질문 답변"], DESK: ["집중 버프", "일기 첫 피드백"], LIGHT: ["아늑한 불빛 버프", "지금 영어로"], PLANT: ["싱그러운 돌봄 버프", "NPC 활동"]
};
const buff = (category: FurnitureBuffCategory, patch: Partial<FurnitureBuff> = {}): FurnitureBuff => ({
  category, status: "NONE", furnitureType: null, furnitureItemId: null, bonusAmount: 0, buffLabel: LABELS[category][0], targetActivityLabel: LABELS[category][1],
  activatedAt: null, consumedAt: null, ...patch
});
const todayBuffs = (overrides: Partial<Record<FurnitureBuffCategory, Partial<FurnitureBuff>>> = {}) => ({
  buffDate: "2026-06-21",
  todayBuffs: (["BED", "DESK", "LIGHT", "PLANT"] as const).map((category) => buff(category, overrides[category]))
});
const lampEvent: FurnitureInteractionEvent = { itemId: "lamp", type: "lamp", kind: "toggleLight", category: "LIGHT", bonus: 5, lightOn: true };
const LAMP_ON = { status: "ACTIVE", furnitureType: "lamp", furnitureItemId: "lamp", bonusAmount: 5 } as const;

describe("홈의 오늘의 가구 버프", () => {
  it("오늘 상태를 읽으면 로비에 알약용 상태와 열기를 넘기고, 읽기 전에는 알약이 없다", async () => {
    jest.mocked(getFurnitureBuffsToday).mockReset().mockRejectedValue(new Error("offline"));
    await renderHome();
    expect(lobby().furnitureBuffs).toBeNull();
    jest.mocked(getFurnitureBuffsToday).mockResolvedValue(todayBuffs({ BED: { status: "ACTIVE", furnitureType: "bed", furnitureItemId: "bed-1", bonusAmount: 15 } }));
    await act(async () => lobby().onOpenFurnitureBuffs!());
    await flushAsync();
    expect(lobby().furnitureBuffs?.map((item) => item.category)).toEqual(["BED", "DESK", "LIGHT", "PLANT"]);
    expect(lobby().furnitureBuffs?.[0]).toMatchObject({ status: "ACTIVE", bonusAmount: 15 });
  });

  it("알약으로 시트를 열면 네 카테고리가 보이고 로비 입력이 막히며, 닫으면 풀린다", async () => {
    await renderHome();
    expect(lobby().furnitureBuffs).not.toBeNull();
    expect(screen.queryByText("오늘의 가구 버프")).toBeNull();
    expect(lobby().inputBlocked).toBe(false);
    await act(async () => lobby().onOpenFurnitureBuffs!());
    await flushAsync();
    expect(screen.getByText("오늘의 가구 버프")).toBeOnTheScreen();
    expect(screen.getByText("꿀잠 버프 · 질문 답변")).toBeOnTheScreen();
    expect(screen.getByText("싱그러운 돌봄 버프 · NPC 활동")).toBeOnTheScreen();
    expect(lobby().inputBlocked).toBe(true);
    await fireEvent.press(screen.getByLabelText("닫기"));
    await flushAsync();
    expect(screen.queryByText("오늘의 가구 버프")).toBeNull();
    expect(lobby().inputBlocked).toBe(false);
  });

  it("가구 알림을 서버에 알려 안내 글을 돌려주고, 새 상태를 알약에 맞춘다", async () => {
    jest.mocked(interactWithFurniture).mockResolvedValue({ outcome: "ACTIVATED", ...todayBuffs({ LIGHT: LAMP_ON }), buff: buff("LIGHT", LAMP_ON) } as FurnitureInteractionResult);
    await renderHome();
    let message: unknown;
    await act(async () => { message = await lobby().onFurnitureInteract!(lampEvent); });
    expect(interactWithFurniture).toHaveBeenCalledWith({ itemId: "lamp", furnitureType: "lamp" });
    expect(message).toBe("아늑한 불빛 버프가 켜졌어요! 오늘 지금 영어로 완료 시 +5룹");
    await flushAsync();
    expect(lobby().furnitureBuffs?.[2]).toMatchObject({ status: "ACTIVE", bonusAmount: 5 });
  });

  it("조명을 끌 때는 서버에 알리지 않는다", async () => {
    await renderHome();
    let message: unknown = "x";
    await act(async () => { message = await lobby().onFurnitureInteract!({ ...lampEvent, lightOn: false }); });
    expect(interactWithFurniture).not.toHaveBeenCalled();
    expect(message).toBeNull();
  });

  it("서버 오류(보관함 가구)는 한국어 안내 글로 돌려준다", async () => {
    jest.mocked(interactWithFurniture).mockRejectedValue(Object.assign(new Error("x"), { status: 409, code: "FURNITURE_IN_STORAGE" }));
    await renderHome();
    let message: unknown;
    await act(async () => { message = await lobby().onFurnitureInteract!(lampEvent); });
    expect(message).toBe("보관함에 있는 가구예요. 방에 놓은 뒤에 써 주세요");
  });
});
