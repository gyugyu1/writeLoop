// 홈이 이웃 대화창(NpcMissionSheet)에 연결한 선물 콜백(2026-12-06, NPC 인터랙션 3-1): 옷을 건네면 로비 옷장(가진 옷·입은 옷)을 바로 맞추고,
// 가구를 건네면 방 배치를 적용하고 가구점 진열 응답을 무효화하며, 잔액은 조용히 갱신한다.
// 틀(가짜로 두는 것)은 home-furniture-order-session.test.tsx와 같고, 대화창은 넘긴 props만 적어 두는 가짜로 바꾼다.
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
import { beginShopLoad, isLatestShopLoad } from "@/lib/lobby3d/shop";
import { getNowInEnglishSummary, type NowInEnglishSummary } from "@/lib/now-in-english";
import { hydratePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { SessionProvider, useSession } from "@/lib/session";
import type { AuthUser, FeaturedDailyPromptRecommendation, MobileHomeSnapshot, TodayWritingStatus, Wardrobe } from "@/lib/types";
import type { ComponentProps } from "react";
import type NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { getLocalWritingDraft } from "@/lib/writing-drafts";

const mockLobby: { props: Lobby3dScreenProps | null } = { props: null };
const mockSheet: { props: ComponentProps<typeof NpcMissionSheet> | null } = { props: null };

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
jest.mock("@/components/home/npc-mission-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  function MockNpcMissionSheet(props: ComponentProps<typeof NpcMissionSheet>) {
    mockSheet.props = props;
    return React.createElement("NpcMissionSheetMock");
  }
  return { __esModule: true, default: MockNpcMissionSheet };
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
  mockSheet.props = null;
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


function sheet() {
  expect(mockSheet.props).not.toBeNull();
  return mockSheet.props!;
}

const wardrobe: Wardrobe = {
  items: [{ type: "capBlue", slot: "hat", acquiredAt: "2026-12-01T00:00:00Z" }],
  equipped: { hat: "capBlue" } as unknown as Wardrobe["equipped"]
};

describe("이웃 선물 콜백 연결", () => {
  it("옷 선물: 갱신된 옷장으로 가진 옷을 바로 맞추고, 잔액도 조용히 갱신한다", async () => {
    await render(<SessionProvider><HomeScreen /></SessionProvider>);
    await flushAsync();
    expect(lobby().ownedItems).toBeNull();
    await act(async () => {
      sheet().onWardrobeChange!(wardrobe);
      sheet().onBalance(120);
    });
    await flushAsync();
    expect(lobby().ownedItems).toEqual(["capBlue"]);
    expect(lobby().shopBalance).toBe(120);
  });

  it("가구 선물: 갱신된 배치를 바로 적용하고 가구점 진열 응답을 무효화한다", async () => {
    await render(<SessionProvider><HomeScreen /></SessionProvider>);
    await flushAsync();
    const staleLoad = beginShopLoad();
    expect(isLatestShopLoad(staleLoad)).toBe(true);
    const layout = { ...DEFAULT_LOBBY_LAYOUT, stored: [{ id: "bed-1", type: "bed" }] };
    await act(async () => {
      sheet().onLayoutChange!(layout);
    });
    await flushAsync();
    expect(lobby().layout).toEqual(layout);
    expect(isLatestShopLoad(staleLoad)).toBe(false);
  });

  it("두 콜백 모두 대화창에 연결돼 있다", async () => {
    await render(<SessionProvider><HomeScreen /></SessionProvider>);
    await flushAsync();
    expect(sheet().onWardrobeChange).toEqual(expect.any(Function));
    expect(sheet().onLayoutChange).toEqual(expect.any(Function));
  });
});

test("상점 대화 시트에서 보낸 두 방향의 선물 요청은 로비에 새 ID로 한 번씩 전달된다", async () => {
  await render(<SessionProvider><HomeScreen /></SessionProvider>);
  await flushAsync();
  await act(async () => lobby().onOpenNpcMission!("bruno"));
  expect(sheet().npcId).toBe("bruno");
  await act(async () => sheet().onGiftHandoff!("npc-to-player"));
  const first = lobby().giftHandoff!;
  expect(first.direction).toBe("npc-to-player");
  await act(async () => sheet().onGiftHandoff!("player-to-npc"));
  expect(lobby().giftHandoff).toEqual({ id: first.id + 1, direction: "player-to-npc" });
  await act(async () => sheet().onClose());
  expect(lobby().giftHandoff).toBeNull();
});

// 상점 NPC(아서·클로이·레오·셀린·브루노)도 대화창이 보낸 Talk·Surprised 반응을 로비 3D에 받는다(2026-12-11 S5)
test.each(["arthur", "chloe", "leo", "celine", "bruno", "oliver"] as const)("%s 대화창의 3D 반응이 로비로 전달된다", async (npcId) => {
  await render(<SessionProvider><HomeScreen /></SessionProvider>);
  await flushAsync();
  await act(async () => lobby().onOpenNpcMission!(npcId));
  await act(async () => sheet().onReaction("Surprised"));
  const first = lobby().npcReaction!;
  expect(first).toMatchObject({ npcId, clip: "Surprised" });
  await act(async () => sheet().onReaction("Talk"));
  expect(lobby().npcReaction).toEqual({ npcId, clip: "Talk", sequence: first.sequence + 1 });
  await act(async () => sheet().onClose());
  expect(lobby().npcReaction).toBeUndefined();
});
