// 홈의 가구점 주문(onFurnitureOrder): 주문 응답이 오기 전에 세션이 바뀌면(홈이 빠진 뒤 로그아웃한 것 포함) 그 잔액·배치를 적용하지 않고,
// 앞 계정의 배치를 기기에 기억하지 않는다. 세션이 그대로면 잔액·배치를 적용하고 주문 뒤 진열을 돌려준다.
// 틀(가짜로 두는 것)은 home-lobby-no-village.spec.test.tsx와 같고, 로비 화면은 넘긴 props만 적어 두는 가짜로 바꾼다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { AppState, Button } from "react-native";
import HomeScreen from "@/app/index";
import type { Lobby3dScreenProps } from "@/components/lobby3d/lobby3d-screen";
import {
  getCurrentUser,
  getDiaryCalendarSummary,
  getFeaturedDailyPrompt,
  getMobileHomeSnapshot,
  getMonthWritingStatus,
  getTodayWritingStatus,
  getWritingDraft,
  orderFurnitureShop,
  trackDailyPromptClick
} from "@/lib/api";
import { useAppOverlayStatus } from "@/lib/app-overlay-status";
import { completeHomeTutorial, consumeHomeTutorialReplay, hasCompletedHomeTutorial } from "@/lib/home-tutorial";
import { clearIncompleteLoop, getIncompleteLoop } from "@/lib/incomplete-loop";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { getNowInEnglishSummary, type NowInEnglishSummary } from "@/lib/now-in-english";
import { hydratePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { SessionProvider, useSession } from "@/lib/session";
import type { AuthUser, FeaturedDailyPromptRecommendation, FurnitureShopOrderResult, MobileHomeSnapshot, TodayWritingStatus } from "@/lib/types";
import { getLocalWritingDraft } from "@/lib/writing-drafts";

const mockLobby: { props: Lobby3dScreenProps | null } = { props: null };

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
  orderFurnitureShop: jest.fn(),
  orderClothingShop: jest.fn(),
  saveWardrobeEquipped: jest.fn()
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
  return {
    date: TODAY_KEY,
    completed: true,
    completedSessions: 1,
    startedSessions: 1,
    streakDays: 2,
    totalAnswerSessions: 10,
    totalWrittenSentences: 20
  };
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

const devGlobal = globalThis as unknown as { __DEV__: boolean };
const originalDev = devGlobal.__DEV__;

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

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  mockLobby.props = null;
  jest.mocked(getCurrentUser).mockResolvedValue(signedInUser);
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: jest.fn() }));
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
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
  devGlobal.__DEV__ = originalDev;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const LAYOUT_KEY = "writeloop.lobby3d.layout.v1.7";

function SignOutButton() {
  const { signOut } = useSession();
  return <Button title="로그아웃" onPress={signOut} />;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function orderResult(): FurnitureShopOrderResult {
  return {
    items: [{ type: "cloudDesk", price: 220, itemId: "cloudDesk-1" }],
    total: 220,
    balance: 280,
    layout: { ...DEFAULT_LOBBY_LAYOUT, stored: [{ id: "bed-1", type: "bed" }] },
    shop: { slots: [null] }
  };
}

describe("가구점 주문 응답과 세션", () => {
  it("세션이 그대로면 잔액·배치를 적용하고 기기에 배치를 기억하며 주문 뒤 진열을 돌려준다", async () => {
    jest.mocked(orderFurnitureShop).mockReset().mockResolvedValue(orderResult());
    await render(<SessionProvider><HomeScreen /></SessionProvider>);
    await flushAsync();
    let shop: unknown = undefined;
    await act(async () => {
      shop = await lobby().onFurnitureOrder!([{ type: "cloudDesk", price: 220 }]);
    });
    await flushAsync();
    expect(shop).toEqual({ slots: [null] });
    expect(lobby().shopBalance).toBe(280);
    expect(await AsyncStorage.getItem(LAYOUT_KEY)).toContain("bed-1");
  });

  it("홈을 떠나 로그아웃이 배치를 지우는 동안 주문 응답이 와도 앞 계정의 배치를 되살리지 않고 null을 돌려준다", async () => {
    const response = deferred<FurnitureShopOrderResult>();
    jest.mocked(orderFurnitureShop).mockReturnValueOnce(response.promise);
    const view = await render(<SessionProvider><HomeScreen /></SessionProvider>);
    await flushAsync();
    const order = lobby().onFurnitureOrder!;
    let pending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      pending = order([{ type: "cloudDesk", price: 220 }]);
    });
    await view.rerender(<SessionProvider><SignOutButton /></SessionProvider>);
    const removed = deferred<void>();
    const releaseRemoval = deferred<void>();
    // 기기에서는 지워졌지만 삭제 완료가 JS에 돌아오기 전인 구간을 고정한다.
    jest.mocked(AsyncStorage.multiRemove).mockImplementationOnce(async (keys) => {
      await Promise.all(keys.map((key) => AsyncStorage.removeItem(key)));
      removed.resolve();
      await releaseRemoval.promise;
    });
    const signedOut = fireEvent.press(screen.getByText("로그아웃"));
    let shop: unknown;
    try {
      await removed.promise;
      response.resolve(orderResult());
      shop = await pending;
    } finally {
      releaseRemoval.resolve();
      await signedOut;
    }
    expect(await AsyncStorage.getItem(LAYOUT_KEY)).toBeNull();
    expect(shop).toBeNull();
  });
});
