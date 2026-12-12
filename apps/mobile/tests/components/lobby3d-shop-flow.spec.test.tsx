// [spec] qa 테스트(작업 128 가구점 실내, 새 기능, 모바일): 로비 화면(Lobby3dScreen) 흐름. 2026-11-29 진열 바꾸기를 없애고 가구 사기 흐름으로 고쳤다.
// 작업 130(새 매장 스폰 (16.01, 14.65), 진열대 여섯, 새 상품 이름)에 맞게 고쳤다(06 결정 1).
// 기대값은 private 작업 폴더 128-2026-11-19-가구점-실내/01-main-spec.md와 02-qa-scenarios.md에서만 가져온다(S번호는 시나리오 번호).
// 3D 그리기는 Jest에서 돌지 않으므로 가짜로 바꾼다. 가짜는 구역이 마을이면 onVillageReady, 가구점이면 mockShop.mode에 따라
// onShopReady("ready")·onShopFailed("failed")를 부르고 "pending"이면 부르지 않는다(테스트가 나중에 부른다).
// 구현에서 읽은 것은 부르는 방법뿐이다: 가짜가 받는 area·onShopReady·onShopFailed, 말풍선 버튼 이름, 위 줄 버튼 이름.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated } from "react-native";
import DevLobby3dRoute from "@/app/dev/lobby-3d";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { setVillageBgmArea } from "@/lib/audio/village-bgm";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { DOOR_EXIT_SECONDS, DOOR_ENTER_SECONDS, MARKS, applyArea, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { furnitureCart, resetShopDisplay, setShopOwner, shopDisplay, shopSlotPrice } from "@/lib/lobby3d/shop";
import type { FurnitureShop } from "@/lib/types";
import { VILLAGE_PLACES } from "@/lib/lobby3d/village";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };
const mockShop: { mode: "ready" | "pending" | "failed" } = { mode: "ready" };

jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
    Redirect: (props: object) => React.createElement("Redirect", props)
  };
});
jest.mock("@/lib/audio/village-bgm", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/village-bgm")>("@/lib/audio/village-bgm"),
  setVillageBgmArea: jest.fn()
}));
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
      if (area === "room") mockCanvas.props?.onRoomReady?.();
      if (area === "village") mockCanvas.props?.onVillageReady?.();
      if (area !== "shop") return;
      if (mockShop.mode === "ready") mockCanvas.props?.onShopReady?.();
      else if (mockShop.mode === "failed") mockCanvas.props?.onShopFailed?.();
    }, [area]);
    return React.createElement("Lobby3dCanvasMock");
  }
  return { __esModule: true, default: MockLobby3dCanvas };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const ALL = { includeHiddenElements: true } as const;
const SPAWN: FloorPoint = { x: 16.01, z: 14.65 };

const canvas = () => mockCanvas.props!;
const sim = () => canvas().sim;
const area = () => canvas().area ?? "room";
const pos = (): FloorPoint => ({ x: sim().x, z: sim().z });
const dist = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const angleGap = (a: number, b: number) => {
  const twoPi = Math.PI * 2;
  return Math.abs(((((a - b + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI);
};
const textCount = (text: string) => screen.queryAllByText(text, ALL).length;
const bubble = () => sim().snapshot(Date.now()).bubbleText;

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

async function walkTo(point: FloorPoint, mark: PointerHit["mark"]) {
  await act(async () => {
    canvas().onPointer("down", { point, mark, onCharacter: false }, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
  await frames(25);
  expect(dist(pos(), point)).toBeLessThanOrEqual(0.06);
}

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

/** 계산대 말풍선 '계산하기'는 점원 대화창(동물의 숲 대화창)을 열고, 대화창의 주 버튼 '계산하기'가 장바구니 창을 연다 */
async function checkout() {
  await press("계산하기");
  // 점원 대사가 한 글자씩 나오는 동안 대화창을 누르면 바로 다 나오고 선택지 말풍선이 뜬다
  await fireEvent.press(screen.getByTestId("npc-dialogue-panel"));
  await fireEvent.press(screen.getByTestId("shop-npc-action"));
}

/** 방 → 마을 → 가구점 문 앞. */
async function toShopDoor() {
  await walkTo(MARKS.door.approach[0], "door");
  await press("나가기");
  await frames(1.2 + DOOR_EXIT_SECONDS);
  expect(area()).toBe("village");
  await walkTo(VILLAGE_PLACES.furnitureShop.approach[0], "furnitureShop");
}

async function enterShop() {
  await toShopDoor();
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe("shop");
}

/** 가구점 안 장소의 서는 자리 좌표(엔진이 아니라 말풍선으로 장소를 찾는다: 서는 자리는 장소를 누를 때 sim이 안다). */
async function goToPlace(id: "shopExit" | "shopCounter" | "shopSlot1" | "shopSlot2" | "shopSlot3" | "shopSlot4" | "shopSlot5" | "shopSlot6") {
  // 장소 이름표를 누른 것과 같다: 점은 주지 않고 장소만 준다
  await act(async () => {
    canvas().onPointer("down", { point: null, mark: id, onCharacter: false }, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
  await frames(25);
  expect(sim().snapshot(Date.now()).arrived).toBe(id);
}

let reduceMotion = false;

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 5, 21, 12, 30) });
  await AsyncStorage.clear();
  mockCanvas.props = null;
  mockShop.mode = "ready";
  reduceMotion = false;
  (setVillageBgmArea as jest.Mock).mockClear();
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

async function renderLobby(extra: Partial<React.ComponentProps<typeof Lobby3dScreen>> = {}) {
  const view = await render(<Lobby3dScreen devPanel={false} {...extra} />);
  await flushAsync();
  return view;
}

describe("[spec] 입장(S10~S16)", () => {
  it("S10: 마을 가구점 문 앞 말풍선은 '가구점에 들어갈까?'와 '들어가기' 버튼이고, '곧 열려요'는 나오지 않는다", async () => {
    await renderLobby();
    await toShopDoor();
    expect(screen.getByText("가구점에 들어갈까?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "들어가기" })).toBeTruthy();
    expect(textCount("가구점은 곧 열려요")).toBe(0);
  });

  it("S11: 옷집 문 앞은 '옷집에 들어갈까?'와 '들어가기' 버튼이다(133 ① 03 결정 1)", async () => {
    await renderLobby();
    await walkTo(MARKS.door.approach[0], "door");
    await press("나가기");
    await frames(1.2 + DOOR_EXIT_SECONDS);
    const clothing = Object.entries(VILLAGE_PLACES).find(([, place]) => (place as { label?: string }).label === "옷집");
    expect(clothing).toBeDefined();
    await walkTo(clothing![1].approach[0], clothing![0] as PointerHit["mark"]);
    expect(screen.getByText("옷집에 들어갈까?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "들어가기" })).toBeTruthy();
    expect(textCount("옷집은 곧 열려요")).toBe(0);
  });

  it("S12: '들어가기'를 누르면 문을 밀어 열고 걸어 들어간 뒤(DOOR_ENTER_SECONDS, 2026-12-04) 어두워지고(약 0.3초) 구역이 shop으로 바뀐다", async () => {
    await renderLobby();
    await toShopDoor();
    await press("들어가기");
    expect(area()).toBe("village");
    await frames(0.1);
    expect(area()).toBe("village");
    await frames(DOOR_ENTER_SECONDS);
    expect(area()).toBe("village");
    await frames(0.5);
    expect(area()).toBe("shop");
  });

  it("S12: 동작 줄이기면 조리개 없이 짧은 페이드(0.12초) 뒤 shop이 된다", async () => {
    reduceMotion = true;
    await renderLobby();
    await toShopDoor();
    await press("들어가기");
    await frames(0.3);
    expect(area()).toBe("shop");
  });

  it("S13: 입장 후 라룹이는 (16.01, 14.65)에서 −Z(heading π)를 본다", async () => {
    await renderLobby();
    await enterShop();
    expect(dist(pos(), SPAWN)).toBeLessThan(0.01);
    expect(angleGap(sim().heading, Math.PI)).toBeLessThan(1e-3);
  });

  it("S14: 실내 모델을 아직 못 읽었으면 어두운 채 기다리고, 조금 넘게 걸리면 '가구점에 들어가는 중…'이 뜨고, 다 읽으면 사라진다", async () => {
    mockShop.mode = "pending";
    await renderLobby();
    await toShopDoor();
    await press("들어가기");
    // 구역이 바뀐 직후에는 아직 글이 없다(조금 넘게 걸릴 때만 뜬다)
    for (let i = 0; i < 40 && area() !== "shop"; i += 1) await frames(0.05);
    expect(area()).toBe("shop");
    expect(textCount("가구점에 들어가는 중…")).toBe(0);
    await frames(0.5);
    expect(textCount("가구점에 들어가는 중…")).toBe(1);
    await act(async () => {
      canvas().onShopReady?.();
    });
    await frames(0.6);
    expect(textCount("가구점에 들어가는 중…")).toBe(0);
    expect(area()).toBe("shop");
  });

  it("S15: 실내 모델을 읽지 못하면 마을 가구점 문 앞으로 돌아오고 '가구점을 불러오지 못했어요'가 나온다", async () => {
    mockShop.mode = "failed";
    await renderLobby();
    await toShopDoor();
    await press("들어가기");
    await frames(1.5 + DOOR_ENTER_SECONDS);
    expect(area()).toBe("village");
    expect(dist(pos(), VILLAGE_PLACES.furnitureShop.approach[0])).toBeLessThan(0.01);
    expect(textCount("가구점을 불러오지 못했어요")).toBe(1);
  });

  // 가게 배경음악(2026-11-29 사용자 요청)으로 바꿈: 가구점 안은 마을 곡이 아니라 가구점 곡이다
  it("S16: 가구점에 들어가면 배경음악 구역을 가구점으로 알린다(방·없음으로 알리지 않는다)", async () => {
    await renderLobby();
    await toShopDoor();
    const bgm = setVillageBgmArea as jest.Mock;
    expect(bgm.mock.calls.at(-1)?.[0]).toBe("village");
    bgm.mockClear();
    await press("들어가기");
    await frames(1.2 + DOOR_ENTER_SECONDS);
    expect(area()).toBe("shop");
    expect(bgm.mock.calls.filter((call) => call[0] === null)).toHaveLength(0);
    expect(bgm.mock.calls.at(-1)?.[0]).toBe("shop");
  });
});

describe("[spec] 실내 장소와 화면(S24·S25·S27·S28)", () => {
  // 2026-12-06 출구 통로(사용자 요청): 입장 직후 자리에서는 뜨지 않고, 출입문 앞 돌출 통로 안에 들어서야 뜬다
  it("S25: 입장 직후에는 '나가기'가 없고, 출구 통로 안에 들어서면 '마을로 나갈까?'와 '나가기' 버튼이 뜬다. 화면 위 이름표 '마을로'·'아서'·'진열대'는 없다", async () => {
    await renderLobby();
    await enterShop();
    expect(bubble()).toBe("");
    expect(screen.queryByRole("button", { name: "나가기" })).toBeNull();
    await goToPlace("shopExit");
    expect(bubble()).toBe("마을로 나갈까?");
    expect(screen.getByRole("button", { name: "나가기" })).toBeTruthy();
    expect(textCount("마을로")).toBe(0);
    // NPC 머리 위 말풍선(이름 칩 포함)은 뜨지 않는다
    expect(textCount("아서")).toBe(0);
    expect(textCount("진열대")).toBe(0);
  });

  it("S24: 이름표를 눌러 아서에게 가면 '계산할까?'와 '계산하기'가 뜬다. 서버 진열을 받기 전(개발 화면) 진열대는 상품 이름만 말하고 버튼이 없다('바꾸기'는 없앴다)", async () => {
    await renderLobby();
    await enterShop();
    await goToPlace("shopCounter");
    expect(bubble()).toBe("계산할까?");
    expect(screen.getByRole("button", { name: "계산하기" })).toBeTruthy();
    await goToPlace("shopSlot6");
    expect(bubble()).toBe("구름 책상이야.");
    await goToPlace("shopSlot2");
    expect(bubble()).toBe("고양이 편지 책상이야.");
    expect(screen.queryAllByRole("button", { name: "바꾸기" })).toHaveLength(0);
    expect(screen.queryAllByRole("button", { name: "담기" })).toHaveLength(0);
  });

  // (로비 메뉴 개편) 홈쇼핑은 '꾸미기' 메뉴 안에 있고 잔액은 그 줄 아래 "N룹 있어요"로 보인다(위 줄 잔액 칩은 없앰)
  it("S27: 실내에서는 '꾸미기'(그 메뉴의 홈쇼핑·잔액)가 숨겨지고, 방으로 돌아오면 다시 보인다", async () => {
    await renderLobby({ onSaveLayout: jest.fn(async (layout) => layout), onOpenShop: jest.fn(), shopBalance: 120 });
    expect(screen.queryAllByRole("button", { name: "꾸미기", ...ALL })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    expect(textCount("홈쇼핑")).toBe(1);
    expect(textCount("120룹 있어요")).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "메뉴 닫기" }));
    await enterShop();
    expect(screen.queryAllByRole("button", { name: "꾸미기", ...ALL })).toHaveLength(0);
    expect(textCount("홈쇼핑")).toBe(0);
    expect(screen.queryAllByLabelText("120룹, 홈쇼핑 열기", ALL)).toHaveLength(0);
  });

  it("S28: 실내에서 홈쇼핑 '바로 놓기'를 받으면 가구점에 머물지 않고 방으로 돌아온다", async () => {
    const props = { onSaveLayout: jest.fn(async (layout: LobbyLayout) => layout), onOpenShop: jest.fn(), shopBalance: 120 };
    const view = await renderLobby(props);
    await enterShop();
    await view.rerender(<Lobby3dScreen devPanel={false} {...props} placeRequest={{ key: 1, itemId: "none", type: "desk" }} />);
    await flushAsync();
    await frames(1.5);
    expect(area()).toBe("room");
  });
});

describe("[spec] 아서 인사(S37·S38, 로그인하지 않은 손님)", () => {
  it("S37: '인사하기'를 누르면 아서 머리 위 말풍선 대신 아서 대화창이 뜨고(영어 한마디·번역 보기·닫기만), 대화 카메라로 마주 보며 장소 말풍선은 거둔다", async () => {
    await renderLobby({ signedIn: false });
    await enterShop();
    await goToPlace("shopCounter");
    await press("인사하기");
    const dialog = screen.getByTestId("shop-npc-dialogue");
    expect(screen.getByText("아서")).toBeTruthy();
    expect(screen.getByRole("button", { name: "번역 보기" })).toBeTruthy();
    // 손님은 계산할 수 없으니 주 버튼 없이 닫기만 있다
    expect(screen.queryByTestId("shop-npc-action")).toBeNull();
    expect(dialog).toBeTruthy();
    expect(sim().dialogue).not.toBeNull();
    expect(screen.queryAllByText("아서에게 인사할까?")).toHaveLength(0);
    expect(textCount("어서 오세요. 찬찬히 만듦새를 살펴보시지요.")).toBe(0);
    // 대사가 다 나오기 전에는 선택지 말풍선이 없고, 대화창을 누르면 바로 다 나오며 '닫기'만 있는 선택지 말풍선이 뜬다
    expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
    await fireEvent.press(screen.getByTestId("npc-dialogue-panel"));
    expect(screen.getByText("닫기")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "대화 닫기" }));
    await frames(0.5);
    expect(sim().dialogue).toBeNull();
    expect(screen.queryByTestId("shop-npc-dialogue")).toBeNull();
    expect(bubble()).toBe("아서에게 인사할까?");
  });

  it("S38: 인사는 몇 번이든 다시 할 수 있다", async () => {
    await renderLobby({ signedIn: false });
    await enterShop();
    await goToPlace("shopCounter");
    for (let i = 0; i < 3; i += 1) {
      await press("인사하기");
      expect(screen.getByTestId("shop-npc-dialogue")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("npc-dialogue-panel"));
      await fireEvent.press(screen.getByRole("button", { name: "대화 닫기" }));
      await frames(0.5);
      expect(screen.queryByTestId("shop-npc-dialogue")).toBeNull();
    }
  });
});

/** 계정 바꾸기 시험마다 다른 계정(주인은 모듈에 남아 같은 계정이면 바뀌지 않는다). */
let ownerSwitches = 0;

/** 서버 진열(진열대 6: 구름 책상은 이미 가져서 빈 진열대). */
const SERVER_SHOP: FurnitureShop = {
  slots: [
    { type: "rainbootPlanter", price: 60 },
    { type: "catPostDesk", price: 220 },
    { type: "stargazerBed", price: 320 },
    { type: "walnutBed", price: 320 },
    { type: "grandmasFloorBedding", price: 200 },
    null
  ]
};

describe("가구 사기(진열대 '담기', 아서 계산대 '계산하기')", () => {
  it("마을에 나갈 때와 가구점에 들어갈 때 서버 진열을 받는다. 진열대는 이름·가격과 '담기', 빈 진열대는 준비 중 안내만 있다", async () => {
    const load = jest.fn(async () => SERVER_SHOP);
    await renderLobby({ onFurnitureShopLoad: load });
    await enterShop();
    await flushAsync();
    expect(load).toHaveBeenCalledTimes(2);
    expect([...shopDisplay()]).toEqual(["rainbootPlanter", "catPostDesk", "stargazerBed", "walnutBed", "grandmasFloorBedding", null]);
    await goToPlace("shopSlot2");
    expect(bubble()).toBe("고양이 편지 책상이야. 220룹.\n장바구니에 담을까?");
    expect(screen.getByRole("button", { name: "담기" })).toBeTruthy();
    await goToPlace("shopSlot6");
    expect(bubble()).toBe("다음 가구를 준비하고 있어.");
    expect(screen.queryAllByRole("button", { name: "담기" })).toHaveLength(0);
  });

  it("'담기'를 누르면 장바구니에 담기고 '장바구니 1' 칩이 보인다. 담은 진열대는 '담기'가 없다", async () => {
    await renderLobby({ onFurnitureShopLoad: async () => SERVER_SHOP });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot1");
    await press("담기");
    expect(textCount("장바구니에 담았어요")).toBe(1);
    expect([...furnitureCart()]).toEqual(["rainbootPlanter"]);
    expect(screen.getByLabelText("장바구니 1")).toBeTruthy();
    // 말풍선은 프레임마다 다시 맞춘다
    await frames(0.1);
    expect(bubble()).toBe("장화 화분이야. 60룹.\n장바구니에 담았어");
    expect(screen.queryAllByRole("button", { name: "담기" })).toHaveLength(0);
  });

  it("'계산하기'의 장바구니 창에서 '구매'하면 담은 순서로 주문하고, 장바구니를 비우고 주문 뒤 진열을 적용하며 아서가 고맙다고 한다", async () => {
    const after: FurnitureShop = { slots: [null, { type: "catPostDesk", price: 220 }, null, { type: "walnutBed", price: 320 }, { type: "grandmasFloorBedding", price: 200 }, null] };
    const order = jest.fn(async () => after);
    await renderLobby({ onFurnitureShopLoad: async () => SERVER_SHOP, onFurnitureOrder: order, shopBalance: 500 });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot3");
    await press("담기");
    await goToPlace("shopSlot1");
    await press("담기");
    await goToPlace("shopCounter");
    await checkout();
    expect(textCount("별지기 침대")).toBeGreaterThan(0);
    expect(textCount("합계 380룹")).toBe(1);
    expect(textCount("잔액 500룹")).toBe(1);
    await press("구매");
    await flushAsync();
    expect(order).toHaveBeenCalledWith([
      { type: "stargazerBed", price: 320 },
      { type: "rainbootPlanter", price: 60 }
    ]);
    expect([...furnitureCart()]).toEqual([]);
    expect(textCount("가구 2개를 샀어요. 방 보관함에 넣었어요")).toBe(1);
    // 아서의 고맙다는 말은 머리 위 말풍선으로 뜨지 않는다(손 흔드는 동작만 남는다)
    expect(textCount("고마워! 예쁘게 꾸며 보렴.")).toBe(0);
    expect([...shopDisplay()]).toEqual([null, "catPostDesk", null, "walnutBed", "grandmasFloorBedding", null]);
    expect(screen.queryAllByLabelText(/^장바구니 \d/)).toHaveLength(0);
  });

  it("주문이 실패하면 서버 안내를 보이고 장바구니와 창을 그대로 둔다", async () => {
    const order = jest.fn(async () => {
      throw new Error("룹이 모자라요.");
    });
    await renderLobby({ onFurnitureShopLoad: async () => SERVER_SHOP, onFurnitureOrder: order, shopBalance: 500 });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot1");
    await press("담기");
    await goToPlace("shopCounter");
    await checkout();
    await press("구매");
    await flushAsync();
    expect(textCount("룹이 모자라요.")).toBe(1);
    expect([...furnitureCart()]).toEqual(["rainbootPlanter"]);
    expect(screen.getByRole("button", { name: "구매" })).toBeTruthy();
  });

  it("잔액이 합계보다 적으면 모자란 룹을 보이고 '구매'를 누를 수 없다", async () => {
    const order = jest.fn(async () => SERVER_SHOP);
    await renderLobby({ onFurnitureShopLoad: async () => SERVER_SHOP, onFurnitureOrder: order, shopBalance: 100 });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot2");
    await press("담기");
    await goToPlace("shopCounter");
    await checkout();
    expect(textCount("룹이 120 모자라요")).toBe(1);
    await press("구매");
    expect(order).not.toHaveBeenCalled();
  });

  it("주문을 기다리는 동안 새로 담은 가구는 주문이 끝나도 장바구니에 남는다", async () => {
    let finish: (shop: FurnitureShop) => void = () => {};
    const order = jest.fn(() => new Promise<FurnitureShop>((resolve) => (finish = resolve)));
    await renderLobby({ onFurnitureShopLoad: async () => SERVER_SHOP, onFurnitureOrder: order, shopBalance: 500 });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot1");
    await press("담기");
    await goToPlace("shopCounter");
    await checkout();
    await press("구매");
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    await goToPlace("shopSlot2");
    await press("담기");
    await act(async () => {
      finish({ slots: [null, { type: "catPostDesk", price: 220 }, null, null, null, null] });
    });
    await flushAsync();
    expect(order).toHaveBeenCalledWith([{ type: "rainbootPlanter", price: 60 }]);
    expect([...furnitureCart()]).toEqual(["catPostDesk"]);
  });

  it("구매 전에 보낸 진열 응답이 구매 뒤에 오면 버리고 주문 뒤 진열을 쓴다", async () => {
    const pending: ((shop: FurnitureShop) => void)[] = [];
    const load: jest.Mock<Promise<FurnitureShop>, []> = jest.fn(() => (load.mock.calls.length <= 2 ? Promise.resolve(SERVER_SHOP) : new Promise<FurnitureShop>((resolve) => pending.push(resolve))));
    const after: FurnitureShop = { slots: [null, { type: "catPostDesk", price: 220 }, { type: "stargazerBed", price: 320 }, null, null, null] };
    await renderLobby({ onFurnitureShopLoad: load, onFurnitureOrder: async () => after, shopBalance: 500 });
    await enterShop();
    await flushAsync();
    // 나갔다 들어오며 보낸 진열 요청(아직 답이 없다)
    await goToPlace("shopExit");
    await press("나가기");
    await frames(1.2 + DOOR_EXIT_SECONDS);
    await press("들어가기");
    await frames(1.2 + DOOR_ENTER_SECONDS);
    await goToPlace("shopSlot1");
    await press("담기");
    await goToPlace("shopCounter");
    await checkout();
    await press("구매");
    await flushAsync();
    expect([...shopDisplay()]).toEqual([null, "catPostDesk", "stargazerBed", null, null, null]);
    await act(async () => {
      for (const resolve of pending) resolve(SERVER_SHOP);
    });
    await flushAsync();
    expect([...shopDisplay()]).toEqual([null, "catPostDesk", "stargazerBed", null, null, null]);
  });

  it("진열을 받지 못하면 처음 진열(가격 없음)로 되돌아가 앞 진열의 가격이나 장바구니가 남지 않는다", async () => {
    let fail = false;
    const load = jest.fn(async () => {
      if (fail) throw new Error("network");
      return SERVER_SHOP;
    });
    await renderLobby({ onFurnitureShopLoad: load });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot1");
    await press("담기");
    fail = true;
    await goToPlace("shopExit");
    await press("나가기");
    await frames(1.2 + DOOR_EXIT_SECONDS);
    await flushAsync();
    expect([...shopDisplay()]).toEqual(["rainbootPlanter", "catPostDesk", "stargazerBed", "walnutBed", "grandmasFloorBedding", "cloudDesk"]);
    expect([...furnitureCart()]).toEqual([]);
    expect(shopSlotPrice(0)).toBeNull();
  });

  it("구매 뒤 보관함만 바뀐 배치를 받아도 구매 뒤에도 아서의 고맙다는 말은 머리 위 말풍선으로 뜨지 않는다", async () => {
    const props = {
      onFurnitureShopLoad: async () => SERVER_SHOP,
      onFurnitureOrder: async () => SERVER_SHOP,
      shopBalance: 500,
      layout: DEFAULT_LOBBY_LAYOUT,
      layoutReady: true
    };
    const view = await renderLobby(props);
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot1");
    await press("담기");
    await goToPlace("shopCounter");
    await checkout();
    await press("구매");
    await flushAsync();
    expect(textCount("고마워! 예쁘게 꾸며 보렴.")).toBe(0);
    await view.rerender(<Lobby3dScreen devPanel={false} {...props} layout={{ ...DEFAULT_LOBBY_LAYOUT, stored: [{ id: "rainbootPlanter-1", type: "rainbootPlanter" }] }} />);
    await flushAsync();
    await frames(0.5);
    expect(textCount("고마워! 예쁘게 꾸며 보렴.")).toBe(0);
  });

  it("로비 화면이 빠진 뒤(탭을 오감) 앞 화면의 진열 조회가 늦게 실패해도 장바구니·진열이 그대로다", async () => {
    let fail: (error: Error) => void = () => {};
    const load: jest.Mock<Promise<FurnitureShop>, []> = jest.fn(() =>
      load.mock.calls.length <= 2 ? Promise.resolve(SERVER_SHOP) : new Promise<FurnitureShop>((_, reject) => (fail = reject))
    );
    const view = await renderLobby({ onFurnitureShopLoad: load });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot1");
    await press("담기");
    // 마을로 나가 진열 조회가 시작되고, 답이 오기 전에 화면이 빠진다
    await goToPlace("shopExit");
    await press("나가기");
    await frames(1.2 + DOOR_EXIT_SECONDS);
    await view.unmount();
    await act(async () => {
      fail(new Error("network"));
    });
    await flushAsync();
    expect([...furnitureCart()]).toEqual(["rainbootPlanter"]);
    expect(shopSlotPrice(0)).toBe(60);
  });

  it("앞 계정의 진열 응답이 계정이 바뀐 뒤에 오면 버린다", async () => {
    const pending: ((shop: FurnitureShop) => void)[] = [];
    const load: jest.Mock<Promise<FurnitureShop>, []> = jest.fn(() => new Promise<FurnitureShop>((resolve) => pending.push(resolve)));
    await renderLobby({ onFurnitureShopLoad: load });
    await enterShop();
    await act(async () => {
      setShopOwner(`someone-else-${++ownerSwitches}`);
    });
    await act(async () => {
      for (const resolve of pending) resolve(SERVER_SHOP);
    });
    await flushAsync();
    expect([...shopDisplay()]).toEqual(["rainbootPlanter", "catPostDesk", "stargazerBed", "walnutBed", "grandmasFloorBedding", "cloudDesk"]);
    expect(shopSlotPrice(0)).toBeNull();
  });

  it("주문 응답이 계정이 바뀐 뒤에 오면 새 계정의 장바구니·진열을 건드리지 않고 안내도 하지 않는다", async () => {
    let finish: (shop: FurnitureShop) => void = () => {};
    const order = jest.fn(() => new Promise<FurnitureShop>((resolve) => (finish = resolve)));
    await renderLobby({ onFurnitureShopLoad: async () => SERVER_SHOP, onFurnitureOrder: order, shopBalance: 500 });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot1");
    await press("담기");
    await goToPlace("shopCounter");
    await checkout();
    await press("구매");
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    // 다른 계정으로 바뀌고 그 계정의 진열을 받아 같은 상품을 담았다
    await act(async () => {
      setShopOwner(`someone-else-${++ownerSwitches}`);
    });
    await goToPlace("shopExit");
    await press("나가기");
    await frames(1.2 + DOOR_EXIT_SECONDS);
    await press("들어가기");
    await frames(1.2 + DOOR_ENTER_SECONDS);
    await flushAsync();
    await goToPlace("shopSlot1");
    await press("담기");
    await act(async () => {
      finish({ slots: [null, null, null, null, null, null] });
    });
    await flushAsync();
    expect([...furnitureCart()]).toEqual(["rainbootPlanter"]);
    expect([...shopDisplay()]).toEqual(["rainbootPlanter", "catPostDesk", "stargazerBed", "walnutBed", "grandmasFloorBedding", null]);
    expect(textCount("가구 1개를 샀어요. 방 보관함에 넣었어요")).toBe(0);
  });

  it("로그인하지 않은 손님은 진열대에서 로그인 안내만 보고 '담기'가 없다", async () => {
    await renderLobby({ signedIn: false, onFurnitureShopLoad: async () => SERVER_SHOP });
    await enterShop();
    await flushAsync();
    await goToPlace("shopSlot1");
    expect(bubble()).toBe("장화 화분이야. 60룹.\n로그인하면 살 수 있어");
    expect(screen.queryAllByRole("button", { name: "담기" })).toHaveLength(0);
  });
});

describe("[spec] 퇴장(S29·S30·S32)", () => {
  it("S29·S30: 출입문 '나가기' → 어두워졌다 마을이 되고, 라룹이는 가구점 문 앞 서는 자리에서 heading 0을 본다", async () => {
    await renderLobby();
    await enterShop();
    await goToPlace("shopExit");
    await press("나가기");
    await frames(0.1);
    expect(area()).toBe("shop");
    await frames(1.2);
    expect(area()).toBe("village");
    expect(dist(pos(), VILLAGE_PLACES.furnitureShop.approach[0])).toBeLessThan(0.01);
    expect(angleGap(sim().heading, 0)).toBeLessThan(1e-3);
  });

  it("S29: 동작 줄이기면 조리개 없이 짧은 페이드 뒤 마을이 된다", async () => {
    reduceMotion = true;
    await renderLobby();
    await toShopDoor();
    await press("들어가기");
    await frames(0.3);
    expect(area()).toBe("shop");
    await goToPlace("shopExit");
    await press("나가기");
    await frames(0.5);
    expect(area()).toBe("village");
  });

  it("S32: 들어갔다 나오기를 여러 번 되풀이해도 장소·진열이 늘지 않고 매번 같은 스폰 자리·방향으로 들어온다", async () => {
    await renderLobby();
    await enterShop();
    for (let i = 0; i < 3; i += 1) {
      await goToPlace("shopExit");
      await press("나가기");
      await frames(1.2 + DOOR_EXIT_SECONDS);
      expect(area()).toBe("village");
      await press("들어가기");
      await frames(1.2 + DOOR_ENTER_SECONDS);
      expect(area()).toBe("shop");
      expect(dist(pos(), SPAWN)).toBeLessThan(0.01);
      expect(angleGap(sim().heading, Math.PI)).toBeLessThan(1e-3);
      expect(shopDisplay()).toHaveLength(6);
      expect(textCount("아서")).toBe(0);
    }
  });
});

describe("[spec] 개발 화면(S50)", () => {
  it("S50: 시험판 구역 버튼이 방·마을·가구점 셋이고, 가구점 버튼을 누르면 바로 실내로 들어간다(스폰 (16.01, 14.65), heading π)", async () => {
    const devGlobal = globalThis as unknown as { __DEV__: boolean };
    const original = devGlobal.__DEV__;
    devGlobal.__DEV__ = true;
    try {
      await render(<DevLobby3dRoute />);
      await flushAsync();
      await fireEvent.press(screen.getByText("시험판 펴기"));
      await flushAsync();
      expect(screen.getByRole("button", { name: "방" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "마을" })).toBeTruthy();
      // 마을 이름표 "가구점"과 헷갈리지 않는 글(03 결정 3: '가구점 실내')
      await fireEvent.press(screen.getByRole("button", { name: "가구점 실내" }));
      await flushAsync();
      expect(area()).toBe("shop");
      expect(dist(pos(), SPAWN)).toBeLessThan(0.01);
      expect(angleGap(sim().heading, Math.PI)).toBeLessThan(1e-3);
    } finally {
      devGlobal.__DEV__ = original;
    }
  });
});
