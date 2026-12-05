// 메인 세션 테스트(NPC 인사·Idle, 2026-11-30): 로비 화면이 가게 NPC 인사 신호(sim.npcGreets)를 언제 보내는지.
// 들어올 때(밝아지기 시작할 때, 옷집은 마을→1층만), 출입문 '나가기'(인사 뒤 약 0.6초 기다렸다 어두워짐, 그동안 막음), 가구점 '인사하기', 동작 줄이기.
// 3D 그리기는 가짜로 바꾼다. 가짜는 마을이면 onVillageReady, 가게면 mockShop.mode에 따라 onShopReady·onClothingReady(ready)를 부르고 pending이면 기다린다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { cancelNpcVoice, playNpcCharBlip } from "@/lib/audio/npc-voice";
import { playSfx } from "@/lib/audio/sfx";
import { DOOR_EXIT_SECONDS, DOOR_ENTER_SECONDS, MARKS, applyArea, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import { resetShopDisplay } from "@/lib/lobby3d/shop";
import { VILLAGE_PLACES } from "@/lib/lobby3d/village";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };
const mockShop: { mode: "ready" | "pending" | "failed" } = { mode: "ready" };

// 효과음(2026-12-04): 소리 재생은 가짜로 두고 어떤 소리를 부르는지만 본다(나머지 효과음 모듈은 진짜)
jest.mock("@/lib/audio/sfx", () => ({ ...jest.requireActual<typeof import("@/lib/audio/sfx")>("@/lib/audio/sfx"), playSfx: jest.fn() }));
// NPC 말소리(2026-12-05): 가게·이웃 집 안의 말풍선 영어 줄은 한 글자씩 나타나고, 글자마다 그 NPC의 블립을 낸다. 어떤 NPC·글자로 부르는지만 본다
jest.mock("@/lib/audio/npc-voice", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/npc-voice")>("@/lib/audio/npc-voice"),
  playNpcCharBlip: jest.fn(),
  cancelNpcVoice: jest.fn()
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
      const shop = area === "shop";
      const clothing = area === "clothing1" || area === "clothing2";
      if (!shop && !clothing) return;
      if (mockShop.mode === "ready") (shop ? mockCanvas.props?.onShopReady : mockCanvas.props?.onClothingReady)?.();
      else if (mockShop.mode === "failed") (shop ? mockCanvas.props?.onShopFailed : mockCanvas.props?.onClothingFailed)?.();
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
const greets = () => sim().npcGreets;
const pos = (): FloorPoint => ({ x: sim().x, z: sim().z });
const dist = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);

let reduceMotion = false;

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

/** 장소 이름표를 누른 것처럼 그 장소의 서는 자리로 걸어간다. */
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

/** 동작 줄이기면 시간을 넣지 않아도 바뀐다. 아니면 어두워졌다 밝아질 때까지. */
async function settle() {
  // 동작 줄이기도 조리개 대신 짧은 페이드(0.12초 + 0.12초)를 거친다
  if (reduceMotion) await frames(0.3);
  // 마을 건물 문 열기·걸어 들어가기(DOOR_ENTER_SECONDS)와 걸어 나오기(DOOR_EXIT_SECONDS)까지 기다린다
  else await frames(1.2 + DOOR_ENTER_SECONDS + DOOR_EXIT_SECONDS);
}

async function toVillage() {
  await goToPlace("door", MARKS.door.approach[0]);
  await press("나가기");
  await settle();
  expect(area()).toBe("village");
}

async function enterShop() {
  await toVillage();
  await goToPlace("furnitureShop", VILLAGE_PLACES.furnitureShop.approach[0]);
  await press("들어가기");
  await settle();
  expect(area()).toBe("shop");
}

async function enterClothing() {
  await toVillage();
  await goToPlace("clothingShop", VILLAGE_PLACES.clothingShop.approach[0]);
  await press("들어가기");
  await settle();
  expect(area()).toBe("clothing1");
}

async function renderLobby(extra: Partial<React.ComponentProps<typeof Lobby3dScreen>> = {}) {
  await render(<Lobby3dScreen devPanel={false} {...extra} />);
  await flushAsync();
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 5, 21, 12, 30) });
  await AsyncStorage.clear();
  mockCanvas.props = null;
  mockShop.mode = "ready";
  reduceMotion = false;
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockImplementation(async () => reduceMotion);
  const realTiming = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
});

afterEach(() => {
  applyArea("room");
  resetShopDisplay();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("들어올 때 인사", () => {
  it("가구점: 실내가 뜰 때까지 어두운 동안은 보내지 않고, 밝아지기 시작할 때 한 번 보낸다", async () => {
    mockShop.mode = "pending";
    await renderLobby();
    await toVillage();
    await goToPlace("furnitureShop", VILLAGE_PLACES.furnitureShop.approach[0]);
    const before = greets();
    await press("들어가기");
    await frames(1 + DOOR_ENTER_SECONDS);
    expect(area()).toBe("shop");
    expect(greets()).toBe(before);
    await act(async () => {
      canvas().onShopReady?.();
    });
    expect(greets()).toBe(before + 1);
    await frames(1);
    expect(greets()).toBe(before + 1);
  });

  it("가구점을 읽지 못해 마을로 돌아오면 보내지 않는다", async () => {
    mockShop.mode = "failed";
    await renderLobby();
    await toVillage();
    await goToPlace("furnitureShop", VILLAGE_PLACES.furnitureShop.approach[0]);
    const before = greets();
    await press("들어가기");
    await frames(1.2 + DOOR_ENTER_SECONDS);
    expect(area()).toBe("village");
    expect(greets()).toBe(before);
  });

  it("옷집: 마을에서 1층으로 들어올 때만 보내고, 1층↔2층 계단으로 옮길 때는 보내지 않는다", async () => {
    await renderLobby();
    await toVillage();
    await goToPlace("clothingShop", VILLAGE_PLACES.clothingShop.approach[0]);
    const before = greets();
    await press("들어가기");
    await frames(1.2 + DOOR_ENTER_SECONDS);
    expect(area()).toBe("clothing1");
    expect(greets()).toBe(before + 1);
    await goToPlace("clothingUp");
    await press("올라가기");
    await frames(1.2);
    expect(area()).toBe("clothing2");
    await goToPlace("clothingDown");
    await press("내려가기");
    await frames(1.2);
    expect(area()).toBe("clothing1");
    expect(greets()).toBe(before + 1);
  });
});

describe("나갈 때 인사", () => {
  it.each([
    { where: "가구점", enter: enterShop, exit: "shopExit" as const, inside: "shop" },
    { where: "옷집 1층", enter: enterClothing, exit: "clothingExit" as const, inside: "clothing1" }
  ])("$where: '나가기'를 누르면 바로 인사를 보내고 약 0.6초 뒤 어두워지기 시작한다. 그동안 다시 누르거나 걸을 수 없다", async ({ enter, exit, inside }) => {
    await renderLobby();
    await enter();
    await goToPlace(exit);
    const before = greets();
    const at = pos();
    await press("나가기");
    expect(greets()).toBe(before + 1);
    expect(area()).toBe(inside);
    // 기다리는 동안: '나가기'가 남아 있어도 다시 누르면 아무 일도 없고, 바닥을 눌러도 걷지 않는다
    for (const button of screen.queryAllByRole("button", { name: "나가기" })) await fireEvent.press(button);
    await act(async () => {
      canvas().onPointer("down", { point: { x: at.x + 1, z: at.z }, mark: null, onCharacter: false }, 100, 100);
    });
    await act(async () => {
      jest.advanceTimersByTime(30);
      canvas().onPointer("up", null, 100, 100);
    });
    await frames(0.5);
    expect(greets()).toBe(before + 1);
    expect(dist(pos(), at)).toBeLessThan(1e-6);
    // 0.6초 + 어두워지기 0.3초가 지나기 전에는 아직 가게
    await frames(0.25);
    expect(area()).toBe(inside);
    await frames(0.6);
    expect(area()).toBe("village");
    expect(greets()).toBe(before + 1);
  });
});

describe("가구점 '인사하기'(손님)", () => {
  it("아서 대화창(동물의 숲 대화창)과 함께 아서가 손을 흔드는 신호를 보낸다", async () => {
    await renderLobby({ signedIn: false });
    await enterShop();
    await goToPlace("shopCounter");
    const before = greets();
    await press("인사하기");
    expect(greets()).toBe(before + 1);
    expect(screen.getByTestId("shop-npc-dialogue")).toBeTruthy();
    expect(screen.getByText("아서 · 가구점 주인")).toBeTruthy();
  });
});

describe("말풍선 소리", () => {
  const bubbleClicks = () => jest.mocked(playSfx).mock.calls.filter(([id]) => id === "npcBubble");
  // 말풍선 글은 "영어\n한국어"다
  const WELCOME = ["Welcome!", "어서 와!"].join("\n");
  const TRY_ON = ["Try this on?", "입어 볼래?"].join("\n");
  const HELLO = ["Hello!", "안녕!"].join("\n");

  const blips = () => jest.mocked(playNpcCharBlip).mock.calls;

  it("아서의 말풍선 영어 줄은 한 글자씩 나타나며 글자마다 아서의 블립을 내고(일반 말풍선 소리는 내지 않고), 말풍선이 없을 때는 내지 않는다", async () => {
    await renderLobby({ signedIn: false });
    await enterShop();
    await goToPlace("shopCounter");
    // 인사 말풍선이 사라질 때까지 기다린 뒤 센다
    await frames(8);
    expect(sim().snapshot(Date.now()).npcText).toBe("");
    jest.mocked(playSfx).mockClear();
    jest.mocked(playNpcCharBlip).mockClear();
    await frames(1);
    expect(blips()).toHaveLength(0);
    expect(bubbleClicks()).toHaveLength(0);
    // 아서의 머리 위 한마디(가까이 갈 때·들어올 때 하는 말)
    await act(async () => sim().sayNpc(WELCOME, Date.now()));
    await frames(0.1);
    expect(sim().snapshot(Date.now()).npcText).not.toBe("");
    // 처음엔 아직 한두 글자만 나왔다(영어 줄 "Welcome!"이 글자마다 나온다)
    expect(blips().length).toBeGreaterThan(0);
    expect(blips().length).toBeLessThan("Welcome!".length);
    await frames(1);
    // 영어 줄의 글자만, 순서대로 아서의 블립으로 부른다(한국어 줄은 치지 않는다). ! 앞 글자와 !는 강조 블립이다
    expect(blips()).toEqual([
      ["arthur", "W", false], ["arthur", "e", false], ["arthur", "l", false], ["arthur", "c", false],
      ["arthur", "o", false], ["arthur", "m", false], ["arthur", "e", true], ["arthur", "!", true]
    ]);
    expect(bubbleClicks()).toHaveLength(0);
  });

  it("옷집 말풍선은 클로이의 블립을 낸다", async () => {
    await renderLobby({ signedIn: false });
    await enterClothing();
    await frames(8);
    jest.mocked(playSfx).mockClear();
    jest.mocked(playNpcCharBlip).mockClear();
    await act(async () => sim().sayNpc(TRY_ON, Date.now()));
    await frames(1.5);
    expect(blips().map(([npc]) => npc)).toEqual(Array.from("Try this on?").map(() => "chloe"));
    expect(blips().map(([, ch]) => ch).join("")).toBe("Try this on?");
    // ? 앞 글자(n)와 ?는 강조, 나머지는 일반
    expect(blips().filter(([, , emphasized]) => emphasized).map(([, ch]) => ch)).toEqual(["n", "?"]);
    expect(bubbleClicks()).toHaveLength(0);
  });

  it("말풍선이 다른 말로 바뀌면 앞 말의 남은 글자는 치지 않고 켜진 블립을 멈춘다", async () => {
    await renderLobby({ signedIn: false });
    await enterClothing();
    await frames(8);
    jest.mocked(playNpcCharBlip).mockClear();
    jest.mocked(cancelNpcVoice).mockClear();
    await act(async () => sim().sayNpc(TRY_ON, Date.now()));
    await frames(0.2);
    const typedBefore = blips().length;
    expect(typedBefore).toBeGreaterThan(0);
    expect(typedBefore).toBeLessThan("Try this on?".length);
    jest.mocked(cancelNpcVoice).mockClear();
    await act(async () => sim().sayNpc(HELLO, Date.now()));
    await frames(0.1);
    expect(jest.mocked(cancelNpcVoice)).toHaveBeenCalled();
    jest.mocked(playNpcCharBlip).mockClear();
    await frames(1.5);
    // 그 뒤에 나온 블립은 새 말 "Hello!"의 글자뿐이다
    expect(blips().map(([, ch]) => ch).join("")).not.toContain("this");
  });

  it("NPC가 없는 구역(마을)의 말풍선은 NPC 블립이 아니라 기존 말풍선 소리를 낸다", async () => {
    await renderLobby({ signedIn: false });
    await toVillage();
    await frames(8);
    jest.mocked(playSfx).mockClear();
    jest.mocked(playNpcCharBlip).mockClear();
    await act(async () => sim().sayNpc(HELLO, Date.now()));
    await frames(0.1);
    expect(blips()).toHaveLength(0);
    expect(bubbleClicks()).toHaveLength(1);
  });
});

describe("동작 줄이기", () => {
  it("들어올 때·'인사하기'에 인사를 보내지 않고, '나가기'는 인사를 기다리지 않고 짧은 페이드 뒤 나간다", async () => {
    reduceMotion = true;
    await renderLobby({ signedIn: false });
    const before = greets();
    await enterShop();
    expect(greets()).toBe(before);
    await goToPlace("shopCounter");
    await press("인사하기");
    expect(greets()).toBe(before);
    // 기기의 동작 줄이기가 켜져 있어도 대사는 한 글자씩 치므로, 탭으로 다 보인 뒤에 선택지(대화 닫기)가 뜬다
    await press("대사 모두 보기");
    await press("대화 닫기");
    await goToPlace("shopExit");
    await press("나가기");
    await frames(0.3);
    expect(area()).toBe("village");
    expect(greets()).toBe(before);
  });
});
