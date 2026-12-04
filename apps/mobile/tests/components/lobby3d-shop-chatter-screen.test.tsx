// 살아있는 마을: 상점 NPC 넷(아서·클로이·레오·셀린)이 들어올 때 눈에 보이는 것(방 가구·입은 옷·외모)에 반응하는 영어+한국어 말풍선,
// 로비 우체통 버튼(미개봉 점)과 마을 올리버 집 앞 우체통이 같은 엽서 창을 여는 것.
// 3D 그리기는 가짜로 바꾼다(lobby3d-npc-greet-screen.test.tsx와 같은 방식).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { DOOR_ENTER_SECONDS, MARKS, applyArea, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import { DEFAULT_APPEARANCE, setPlayerAppearance } from "@/lib/lobby3d/appearance";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { resetShopDisplay } from "@/lib/lobby3d/shop";
import { NPC_DIALOGUE_COLORS } from "@/lib/npc-dialogue";
import { NO_LOOK, wearOfLook, type WearLook } from "@/lib/lobby3d/wear";
import { VILLAGE_PLACES } from "@/lib/lobby3d/village";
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
      if (area === "shop" || area === "hairSalon" || area === "makeupShop") mockCanvas.props?.onShopReady?.();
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

async function press(name: string) {
  await fireEvent.press(screen.getByRole("button", { name }));
}

async function toVillage() {
  await goToPlace("door", MARKS.door.approach[0]);
  await press("나가기");
  await frames(1.2);
  expect(area()).toBe("village");
}

async function enter(id: "furnitureShop" | "clothingShop" | "hairSalon" | "makeupShop", inside: string) {
  await toVillage();
  await goToPlace(id, VILLAGE_PLACES[id].approach[0]);
  await press("들어가기");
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

describe("상점 NPC 반응 말풍선", () => {
  it("아서: 가구점에 들어오면 방 가구 수에 반응하는 영어+한국어 말풍선이 아서 이름과 함께 뜬다", async () => {
    await renderLobby({ layout: { ...DEFAULT_LOBBY_LAYOUT, items: DEFAULT_LOBBY_LAYOUT.items.slice(0, 3) } });
    await enter("furnitureShop", "shop");
    expect(npcText().split("\n")).toEqual([
      "Your room is neat and simple. Maybe one more chair?", "방이 깔끔하고 단출하네. 의자 하나 더 어때?"
    ]);
    expect(bubbleHas("Your room is neat and simple. Maybe one more chair?")).toBe(true);
    // 기본은 영어만 보이고, 한국어는 번역 버튼을 눌러야 보인다
    expect(bubbleHas("방이 깔끔하고 단출하네. 의자 하나 더 어때?")).toBe(false);
    expect(bubbleHas("아서")).toBe(true);
    expect(screen.getByTestId("npc-bubble-name-chip")).toHaveStyle({ backgroundColor: NPC_DIALOGUE_COLORS.arthur, borderWidth: 2 });
  });

  it("번역 버튼: 누르면 한국어 ↔ 영어 원문으로 바뀌고, 새 말이 뜨면 영어로 돌아간다", async () => {
    await renderLobby({ layout: { ...DEFAULT_LOBBY_LAYOUT, items: DEFAULT_LOBBY_LAYOUT.items.slice(0, 3) } });
    await enter("furnitureShop", "shop");
    const en = "Your room is neat and simple. Maybe one more chair?";
    const ko = "방이 깔끔하고 단출하네. 의자 하나 더 어때?";
    const button = () => screen.getByRole("button", { name: /한국어 번역 보기|영어 원문 보기/ });
    expect(button().props.accessibilityLabel).toBe("한국어 번역 보기");
    expect(button().props.hitSlop).toBeGreaterThanOrEqual(10);
    await fireEvent.press(button());
    expect(bubbleHas(ko)).toBe(true);
    expect(bubbleHas(en)).toBe(false);
    expect(button().props.accessibilityLabel).toBe("영어 원문 보기");
    await fireEvent.press(button());
    expect(bubbleHas(en)).toBe(true);
    expect(bubbleHas(ko)).toBe(false);
    // 한국어로 바꿔 둔 채 새 말이 뜨면 다시 영어로 시작한다
    await fireEvent.press(button());
    await act(async () => {
      sim().sayNpc("Hello there!" + String.fromCharCode(10) + "안녕하세요!", Date.now());
      jest.advanceTimersByTime(100);
    });
    await frames(0.2);
    expect(bubbleHas("Hello there!")).toBe(true);
    expect(bubbleHas("안녕하세요!")).toBe(false);
  });

  it("번역문이 없는 한 줄 말이면 번역 버튼을 숨기고 그대로 보인다", async () => {
    await renderLobby();
    await enter("furnitureShop", "shop");
    await act(async () => {
      sim().sayNpc("Only English here.", Date.now());
      jest.advanceTimersByTime(100);
    });
    await frames(0.2);
    expect(bubbleHas("Only English here.")).toBe(true);
    expect(screen.queryByTestId("npc-bubble-translate")).toBeNull();
  });

  it.each(["furnitureShop", "makeupShop"] as const)("실내(%s)에서 NPC 말풍선이 떠 있는 채 마을로 나가면 말풍선이 마을에 남지 않는다", async (id) => {
    const inside = id === "furnitureShop" ? "shop" : id;
    await renderLobby();
    await enter(id, inside);
    expect(npcText()).not.toBe("");
    // 나가기 직전에 말을 새로 띄워 둔다(말풍선이 시간이 다 돼 저절로 사라진 것과 구분한다)
    await act(async () => {
      sim().sayNpc("Come again soon!" + String.fromCharCode(10) + "또 와!", Date.now());
    });
    expect(npcText()).not.toBe("");
    expect(screen.queryByTestId("npc-bubble-name-chip", { includeHiddenElements: true })).not.toBeNull();
    // 말풍선이 닫히는 연출(사라지는 동안 마지막 글을 남겨 두는 전환)이 끝나지 않아도 마을에는 그리지 않아야 한다
    const animated = Animated as unknown as { timing: typeof Animated.timing };
    const realTiming = animated.timing;
    animated.timing = ((value, config) =>
      config.isInteraction === false && config.duration === 180
        ? ({ start: () => undefined, stop: () => undefined, reset: () => undefined } as unknown as Animated.CompositeAnimation)
        : realTiming(value, config)) as typeof Animated.timing;
    afterEachRestore.push(() => { animated.timing = realTiming; });
    await press("나가기");
    await frames(1.2);
    expect(area()).toBe("village");
    expect(npcText()).toBe("");
    expect(screen.queryByTestId("npc-bubble-name-chip", { includeHiddenElements: true })).toBeNull();
    await frames(1);
    expect(screen.queryByTestId("npc-bubble-name-chip", { includeHiddenElements: true })).toBeNull();
  });

  it("나가는 중에 늦게 불린 NPC 한마디(이미 구역이 바뀐 가게)는 무시한다", async () => {
    await renderLobby();
    await enter("furnitureShop", "shop");
    await press("나가기");
    await frames(1.2);
    expect(area()).toBe("village");
    expect(npcText()).toBe("");
  });

  it.each(["hazelHouse", "oliverHouse"] as const)(
    "주민 집(%s) 안에서는 가게 NPC 말풍선도 가게 NPC 이름(아서 등)도 뜨지 않는다(늦게 불린 가게 한마디가 있어도 마찬가지)", async (house) => {
      await renderLobby({ layout: DEFAULT_LOBBY_LAYOUT });
      await toVillage();
      // 주민 집 문 앞까지 걸어 들어간다(이웃 집 테스트와 같은 방식)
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
      // 주민 집에는 말하는 가게 NPC가 없다
      expect(npcText()).toBe("");
      // 늦게 불린 가게 NPC 한마디(예전엔 가구점 아서 이름으로 뜨던 말)가 있어도 말풍선도 이름 칩도 그리지 않는다
      await act(async () => {
        sim().sayNpc("5 days in a row! Keep the streak going today!" + String.fromCharCode(10) + "5일 연속이야! 오늘도 이어 가자!", Date.now());
        jest.advanceTimersByTime(100);
      });
      await frames(0.3);
      expect(npcText()).not.toBe("");
      for (const name of ["아서", "클로이", "레오", "셀린"]) expect(bubbleHas(name)).toBe(false);
      expect(bubbleHas(/days in a row/)).toBe(false);
      expect(screen.queryByTestId("npc-bubble-name-chip", { includeHiddenElements: true })).toBeNull();
    }
  );

  it("클로이: 옷집에 들어오면 입은 옷에 반응하고 이름은 클로이다", async () => {
    const look = lookOf({ hat: "beanie", top: "tee", bottom: "jeans" });
    await renderLobby({ look, wear: wearOfLook(look) });
    await enter("clothingShop", "clothing1");
    expect(npcText()).toBe("Ooh, a full outfit! You look like a model.\n우와, 풀 착장이네! 모델 같아.");
    expect(bubbleHas("클로이")).toBe(true);
    expect(bubbleHas("아서")).toBe(false);
  });

  it("레오: 미용실에 들어오면 바꾼 머리에 반응하고, 기본 머리면 새 스타일을 권한다", async () => {
    setPlayerAppearance({ ...DEFAULT_APPEARANCE, hair: "bob", hairColor: "mint" });
    await renderLobby();
    await enter("hairSalon", "hairSalon");
    expect(npcText().split("\n")[0]).toBe("Nice hair! That style really suits you.");
    expect(bubbleHas("레오")).toBe(true);
  });

  it("레오(기본 머리)와 셀린(기본 얼굴)은 새 모습을 권한다", async () => {
    setPlayerAppearance(DEFAULT_APPEARANCE);
    await renderLobby();
    await enter("hairSalon", "hairSalon");
    expect(npcText().split("\n")[0]).toBe("Your hair is classic. Want to try a new style?");
  });

  it("레오: 외모를 정하지 않았으면(null) 기본 외모로 보고 새 스타일을 권한다", async () => {
    setPlayerAppearance(null);
    await renderLobby();
    await enter("hairSalon", "hairSalon");
    expect(npcText().split("\n")[0]).toBe("Your hair is classic. Want to try a new style?");
  });

  it("셀린: 메이크업 숍에 들어오면 바꾼 얼굴에 반응한다", async () => {
    setPlayerAppearance({ ...DEFAULT_APPEARANCE, mouth: "smile", skin: "wheat" });
    await renderLobby();
    await enter("makeupShop", "makeupShop");
    expect(npcText().split("\n")[0]).toBe("Your look is lovely! So unique and fresh.");
    expect(bubbleHas("셀린")).toBe(true);
  });

  it("상태를 아무것도 넘기지 않아도(손님·불러오기 전) 안전한 영어+한국어 말이 나온다", async () => {
    await renderLobby();
    await enter("furnitureShop", "shop");
    const [en, ko] = npcText().split("\n");
    expect(en).toMatch(/[A-Za-z]/);
    expect(ko).toMatch(/[가-힣]/);
  });

  it("다음에 계산대에 다가서면(들어올 때와 8초 쉼 뒤) 다른 한마디가 나오고, 학습 통계·연속 일수 말은 하지 않는다", async () => {
    await renderLobby({ layout: DEFAULT_LOBBY_LAYOUT });
    await enter("furnitureShop", "shop");
    const entry = npcText();
    expect(entry).not.toBe("");
    expect(entry).not.toMatch(/in a row|streak|연속|오늘 (글|일기)/);
    // 말풍선이 사라진 뒤 계산대에서 멀어졌다 다시 다가서면 다음 말이 나온다
    await frames(6);
    expect(npcText()).toBe("");
    await goToPlace("shopExit");
    // 계산대로 걸어가다 앞에 다가서는 순간 말이 나온다(도착을 기다리지 않는다)
    await act(async () => {
      canvas().onPointer("down", { point: null, mark: "shopCounter", onCharacter: false }, 100, 100);
    });
    await act(async () => {
      jest.advanceTimersByTime(30);
      canvas().onPointer("up", null, 100, 100);
    });
    let next = "";
    for (let i = 0; i < 60 && next === ""; i += 1) {
      await frames(0.5);
      next = npcText();
    }
    expect(next).not.toBe("");
    expect(next).not.toBe(entry);
    expect(next).not.toMatch(/in a row|streak|연속|오늘 (글|일기)/);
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
