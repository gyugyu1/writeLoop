// 살아있는 마을: 상점 NPC 넷(아서·클로이·레오·셀린)이 들어올 때 눈에 보이는 것(방 가구·입은 옷·외모)에 반응하는 영어+한국어 말풍선,
// 로비 우체통 버튼(미개봉 점)과 마을 올리버 집 앞 우체통이 같은 엽서 창을 여는 것.
// 3D 그리기는 가짜로 바꾼다(lobby3d-npc-greet-screen.test.tsx와 같은 방식).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { DOOR_ENTER_SECONDS, MARKS, applyArea, markInfo, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import { DEFAULT_APPEARANCE, setPlayerAppearance } from "@/lib/lobby3d/appearance";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { CLOTHING_NODES } from "@/lib/lobby3d/clothing-shop";
import { GiftHandoffFx } from "@/lib/lobby3d/gift-handoff";
import { SHOP_NODES, resetShopDisplay } from "@/lib/lobby3d/shop";
import { NPC_DIALOGUE_COLORS } from "@/lib/npc-dialogue";
import { NO_LOOK, wearOfLook, type WearLook } from "@/lib/lobby3d/wear";
import { VILLAGE_PLACES } from "@/lib/lobby3d/village";
import { RESIDENT_INTERIORS } from "@/lib/lobby3d/resident-interiors";
import { setVillageBgmArea } from "@/lib/audio/village-bgm";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };

jest.mock("@/lib/audio/village-bgm", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/village-bgm")>("@/lib/audio/village-bgm"),
  setVillageBgmArea: jest.fn()
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  function MockLobby3dCanvas(props: Lobby3dCanvasProps) {
    mockCanvas.props = props;
    const onRoomShown = props.onRoomShown;
    const sent = React.useRef(false);
    React.useEffect(() => {
      if (sent.current || !onRoomShown) return;
      sent.current = true;
      onRoomShown();
    }, [onRoomShown]);
    const area = props.area ?? "room";
    React.useEffect(() => {
      if (area === "village") mockCanvas.props?.onVillageReady?.();
      if (area === "shop" || area === "hairSalon" || area === "makeupShop" || area === "interiorShop") mockCanvas.props?.onShopReady?.();
      if (area === "clothing1" || area === "clothing2") mockCanvas.props?.onClothingReady?.();
    }, [area]);
    return React.createElement("Lobby3dCanvasMock");
  }
  return { __esModule: true, default: MockLobby3dCanvas };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const canvas = () => mockCanvas.props!;
const sim = () => canvas().sim;
const area = () => canvas().area ?? "room";
const npcText = () => sim().snapshot(Date.now()).npcText;

async function flushAsync() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function frames(seconds: number) {
  const count = Math.round(seconds / 0.05);
  for (let i = 0; i < count; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(50);
      canvas().onFrame(0.05, Date.now());
    });
  }
}

async function goToPlace(id: NonNullable<PointerHit["mark"]>, point: FloorPoint | null = null) {
  await act(async () => {
    canvas().onPointer("down", { point, mark: id, onCharacter: false }, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
  await frames(25);
  expect(sim().snapshot(Date.now()).arrived).toBe(id);
}

/** 실내에서 출구 통로 안(바닥 점)까지 걸어 들어간다(2026-12-06 출구 통로: 들어선 자리에서는 '나가기'가 뜨지 않는다). */
async function walkIntoExit() {
  const here = area();
  const exit = here === "shop" ? markInfo("shopExit") : markInfo(RESIDENT_INTERIORS[here as "hairSalon"].exit.id);
  const point = exit.approach[0];
  await act(async () => {
    canvas().onPointer("down", { point, mark: null, onCharacter: false }, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
  await frames(10);
  expect(Math.hypot(sim().x - point.x, sim().z - point.z)).toBeLessThanOrEqual(0.06);
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole("button", { name }));
}

async function toVillage() {
  await goToPlace("door", MARKS.door.approach[0]);
  await press("나가기");
  await frames(1.2);
  expect(area()).toBe("village");
}

async function enter(id: "furnitureShop" | "clothingShop" | "hairSalon" | "makeupShop" | "interiorShop", inside: string) {
  await toVillage();
  await goToPlace(id, VILLAGE_PLACES[id].approach[0]);
  await press("들어가기");
  // 가게는 남의 집이 아니라 노크하지 않고 바로 문을 민다(노크는 이웃 집 5채만)
  expect(mockCanvas.props!.sim.doorway?.knockTaps ?? 0).toBe(0);
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe(inside);
}

async function renderLobby(extra: Partial<React.ComponentProps<typeof Lobby3dScreen>> = {}) {
  await render(<Lobby3dScreen devPanel={false} {...extra} />);
  await flushAsync();
}

/** 보이는 말풍선(숨김 포함)에서 글을 찾는다. */
const afterEachRestore: Array<() => void> = [];
const bubbleHas = (text: string | RegExp) => screen.queryAllByText(text, { includeHiddenElements: true }).length > 0;
const lookOf = (patch: Partial<WearLook>): WearLook => ({ ...NO_LOOK, ...patch });

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 5, 21, 9, 30) });
  await AsyncStorage.clear();
  mockCanvas.props = null;
  setPlayerAppearance(null);
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  const realTiming = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
});

afterEach(() => {
  applyArea("room");
  resetShopDisplay();
  setPlayerAppearance(null);
  while (afterEachRestore.length) afterEachRestore.pop()?.();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("상점 NPC 머리 위 말풍선은 뜨지 않는다", () => {
  it.each([
    ["furnitureShop", "shop", "아서"],
    ["clothingShop", "clothing1", "클로이"],
    ["hairSalon", "hairSalon", "레오"],
    ["makeupShop", "makeupShop", "셀린"]
  ] as const)("%s에 들어와도 머리 위 말풍선(이름 칩·번역 버튼 포함)이 없다", async (id, inside, name) => {
    await renderLobby({ layout: { ...DEFAULT_LOBBY_LAYOUT, items: DEFAULT_LOBBY_LAYOUT.items.slice(0, 3) } });
    await enter(id, inside);
    await frames(1);
    expect(npcText()).toBe("");
    expect(screen.queryByTestId("npc-bubble-name-chip", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId("npc-bubble-line", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId("npc-bubble-translate", { includeHiddenElements: true })).toBeNull();
    expect(bubbleHas(name)).toBe(false);
  });

  it("장소 말풍선('나가기')은 NPC 말풍선 없이 그대로 뜬다", async () => {
    await renderLobby();
    await enter("furnitureShop", "shop");
    // 들어선 자리에서는 뜨지 않고 출구 통로 안에 들어서면 뜬다(2026-12-06 출구 통로)
    expect(screen.queryByRole("button", { name: "나가기" })).toBeNull();
    await walkIntoExit();
    expect(screen.getByRole("button", { name: "나가기" })).toBeTruthy();
  });

  it("계산대에 다가서도 NPC 한마디가 뜨지 않는다(대화창은 말을 걸었을 때만 열린다)", async () => {
    await renderLobby({ layout: DEFAULT_LOBBY_LAYOUT });
    await enter("furnitureShop", "shop");
    await goToPlace("shopExit");
    await act(async () => {
      canvas().onPointer("down", { point: null, mark: "shopCounter", onCharacter: false }, 100, 100);
    });
    await act(async () => {
      jest.advanceTimersByTime(30);
      canvas().onPointer("up", null, 100, 100);
    });
    await frames(10);
    expect(npcText()).toBe("");
    expect(screen.queryByTestId("npc-bubble-name-chip", { includeHiddenElements: true })).toBeNull();
  });

  it("실내에서 마을로 나가도 NPC 말풍선이 마을에 남지 않는다", async () => {
    await renderLobby();
    await enter("furnitureShop", "shop");
    await walkIntoExit();
    await press("나가기");
    await frames(1.2);
    expect(area()).toBe("village");
    expect(npcText()).toBe("");
    expect(screen.queryByTestId("npc-bubble-name-chip", { includeHiddenElements: true })).toBeNull();
  });

  it.each(["hazelHouse", "oliverHouse"] as const)("주민 집(%s) 안에서도 가게 NPC 이름이나 말풍선이 뜨지 않는다", async (house) => {
    await renderLobby({ layout: DEFAULT_LOBBY_LAYOUT });
    await toVillage();
    const door = VILLAGE_PLACES[house].approach[0];
    await act(async () => {
      canvas().onPointer("down", { point: door, mark: house, onCharacter: false }, 100, 100);
    });
    await act(async () => {
      jest.advanceTimersByTime(30);
      canvas().onPointer("up", null, 100, 100);
    });
    await frames(20);
    expect(Math.hypot(sim().x - door.x, sim().z - door.z)).toBeLessThanOrEqual(0.06);
    await press("들어가기");
    await frames(1.2 + DOOR_ENTER_SECONDS);
    expect(area()).toBe(house);
    expect(npcText()).toBe("");
    for (const name of ["아서", "클로이", "레오", "셀린"]) expect(bubbleHas(name)).toBe(false);
    expect(screen.queryByTestId("npc-bubble-name-chip", { includeHiddenElements: true })).toBeNull();
  });
});

// 미용실·메이크업 숍 배경음악(2026-12-04): 두 실내는 가게 공용 곡이 아니라 각자의 곡 구역으로 알린다
describe("미용실·메이크업 숍 배경음악 구역", () => {
  it.each(["hairSalon", "makeupShop"] as const)("%s에 들어가면 배경음악 구역을 그 실내로 알리고, 마을로 나오면 마을로 되돌린다", async (id) => {
    const bgm = setVillageBgmArea as jest.Mock;
    bgm.mockClear();
    await renderLobby();
    await enter(id, id);
    expect(bgm.mock.calls.at(-1)?.[0]).toBe(id);
    expect(bgm.mock.calls.filter((call) => call[0] === "shop")).toHaveLength(0);
    await walkIntoExit();
    await press("나가기");
    await frames(1.2);
    expect(area()).toBe("village");
    expect(bgm.mock.calls.at(-1)?.[0]).toBe("village");
  });
});

describe("우체통", () => {
  it("로비 우체통 버튼은 미개봉이면 점과 안내를 달고, 누르면 엽서 창을 연다", async () => {
    const open = jest.fn();
    await renderLobby({ onOpenPostcard: open, postcardUnopened: true });
    expect(screen.getByTestId("lobby-postcard-button-badge")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "우체통, 새 엽서가 도착했어요" }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("이미 연 엽서면 점이 없다", async () => {
    await renderLobby({ onOpenPostcard: jest.fn(), postcardUnopened: false });
    expect(screen.queryByTestId("lobby-postcard-button-badge")).toBeNull();
    expect(screen.getByRole("button", { name: "우체통" })).toBeOnTheScreen();
  });

  it("엽서 창을 열 수 없으면(손님·개발 화면) 우체통 버튼이 없다", async () => {
    await renderLobby();
    expect(screen.queryByRole("button", { name: "우체통" })).toBeNull();
  });

  it("마을 올리버 집 앞 우체통: 문 옆에 서서 '엽서 열기'를 누르면 같은 엽서 창을 연다", async () => {
    const open = jest.fn();
    await renderLobby({ onOpenPostcard: open, postcardUnopened: true });
    await toVillage();
    const mailbox = VILLAGE_PLACES.oliverMailbox!;
    expect(mailbox.label).toBe("우체통");
    expect(mailbox.approach[0].x).toBeGreaterThan(VILLAGE_PLACES.oliverHouse.approach[0].x);
    await goToPlace("oliverMailbox", mailbox.approach[0]);
    expect(open).not.toHaveBeenCalled();
    await press("엽서 열기");
    expect(open).toHaveBeenCalledTimes(1);
    expect(area()).toBe("village");
  });
});

describe("마을 시청(1단계 준비 중 안내)", () => {
  it("현관 앞에 서서 '안내 보기'를 누르면 준비 중 안내 카드가 뜨고 들어가지 않으며, '기다릴게요'로 닫힌다", async () => {
    await renderLobby();
    await toVillage();
    const hall = VILLAGE_PLACES.townHall;
    expect(hall.label).toBe("마을 시청");
    await goToPlace("townHall", hall.approach[0]);
    expect(screen.queryByTestId("town-hall-notice")).toBeNull();
    await press("안내 보기");
    await frames(0.3);
    expect(screen.getByTestId("town-hall-notice")).toBeOnTheScreen();
    expect(screen.getByText("마을 시청 · 준비 중")).toBeOnTheScreen();
    expect(screen.getByText(/이웃들과 영어로 쓴 기록을 나누고/)).toBeOnTheScreen();
    // 실내로 들어가지 않고(구역 그대로) 문 드나들기 연출도 없다
    expect(area()).toBe("village");
    expect(sim().doorway).toBeNull();
    await press("기다릴게요");
    await frames(0.3);
    expect(screen.queryByTestId("town-hall-notice")).toBeNull();
  });

  it("안내 카드가 떠 있을 때 시청 앞을 떠나 걸으면 카드를 거둔다", async () => {
    await renderLobby();
    await toVillage();
    await goToPlace("townHall", VILLAGE_PLACES.townHall.approach[0]);
    await press("안내 보기");
    await frames(0.3);
    expect(screen.getByTestId("town-hall-notice")).toBeOnTheScreen();
    await goToPlace("home", VILLAGE_PLACES.home.approach[0]);
    await frames(0.3);
    expect(screen.queryByTestId("town-hall-notice")).toBeNull();
  });
});

test.each([
  ["furnitureShop", "shop", "arthur", SHOP_NODES.checkoutNpc],
  ["clothingShop", "clothing1", "chloe", CLOTHING_NODES.checkoutNpc],
  ["hairSalon", "hairSalon", "leo", RESIDENT_INTERIORS.hairSalon.stand],
  ["makeupShop", "makeupShop", "celine", RESIDENT_INTERIORS.makeupShop.stand],
  ["interiorShop", "interiorShop", "bruno", RESIDENT_INTERIORS.interiorShop.stand]
] as const)("%s의 대화에서 두 방향 선물이 실제 점원 위치를 사용한다", async (building, inside, npcId, stand) => {
  const view = await render(<Lobby3dScreen devPanel={false} />);
  await flushAsync();
  await enter(building, inside);
  const fx = new GiftHandoffFx();
  for (const [id, direction] of (["npc-to-player", "player-to-npc"] as const).entries()) {
    const handoff = { id, direction };
    await view.rerender(<Lobby3dScreen devPanel={false} missionNpc={npcId} giftHandoff={handoff} />);
    expect(sim().dialogue?.npc).toMatchObject({ x: stand.x, z: stand.z });
    expect(fx.request(canvas().giftHandoff, sim(), sim().dialogue, Date.now())).toBe(true);
  }
});
