// 3D 화면(방·마을·가게)의 Android 뒤로 키(2026-12-01 화면 점검 1차 묶음): 열린 창·메뉴 → 가게에서 마을 순으로 하나씩 닫고,
// 마을·방에서는 종료를 확인한다(마을에서 뒤로 키로 집에 돌아가지 않는다. 2026-12-04 사용자 결정). 이동 중(어두운 화면)에는 이동을 겹쳐 일으키지 않는다. 화면이 가려져 있으면(paused·inputBlocked) 가로채지 않는다.
// 3D 그리기는 가짜로 바꾼다. 가짜는 구역이 마을이면 onVillageReady, 가구점이면 onShopReady, 옷집 층이면 onClothingReady를 부른다.
// Android 뒤로 키는 BackHandler에 건 처리기를 늦게 건 것부터 불러 흉내 낸다. 아무도 가로채지 않으면(false) 기기는 앱을 닫는다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, BackHandler } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { DOOR_EXIT_SECONDS, DOOR_ENTER_SECONDS, CLOTHING_MARKS, MARKS, applyArea, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import { CLOTHING_PRODUCTS, clothingDisplayed } from "@/lib/lobby3d/clothing-stock";
import { resetShopDisplay } from "@/lib/lobby3d/shop";
import { VILLAGE_PLACES } from "@/lib/lobby3d/village";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };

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
      if (area === "room") mockCanvas.props?.onRoomReady?.();
      if (area === "village") mockCanvas.props?.onVillageReady?.();
      if (area === "shop") mockCanvas.props?.onShopReady?.();
      if (area === "clothing1" || area === "clothing2") mockCanvas.props?.onClothingReady?.();
    }, [area]);
    return React.createElement("Lobby3dCanvasMock");
  }
  return { __esModule: true, default: MockLobby3dCanvas };
});
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const ALL = { includeHiddenElements: true } as const;

const canvas = () => mockCanvas.props!;
const sim = () => canvas().sim;
const area = () => canvas().area ?? "room";
const pos = (): FloorPoint => ({ x: sim().x, z: sim().z });
const dist = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);

type BackListener = () => boolean | null | undefined;
let backListeners: BackListener[] = [];
let exitSpy: jest.SpyInstance;

/** 기기 뒤로 키 한 번. 가로챈 처리기가 있으면 true, 없으면 false(기기가 앱을 닫는다). */
async function pressBack(): Promise<boolean> {
  let consumed = false;
  await act(async () => {
    for (const listener of [...backListeners].reverse()) {
      if (listener()) {
        consumed = true;
        break;
      }
    }
  });
  await flushAsync();
  return consumed;
}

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
  await frames(20);
  expect(dist(pos(), point)).toBeLessThanOrEqual(0.06);
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole("button", { name }));
}

async function goVillage() {
  await walkTo(MARKS.door.approach[0], "door");
  await press("나가기");
  await frames(1.2 + DOOR_EXIT_SECONDS);
  expect(area()).toBe("village");
}

async function goClothing1() {
  await goVillage();
  await walkTo(VILLAGE_PLACES.clothingShop.approach[0], "clothingShop");
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe("clothing1");
}

/** 옷집 1층의 진열 상품 하나 앞에 서서 상품 창(상호작용 칸)을 연다. */
async function openProductPanel() {
  const displayed = clothingDisplayed();
  const product = CLOTHING_PRODUCTS.find((p) => p.floor === 1 && displayed[p.id])!;
  await act(async () => {
    canvas().onPointer("down", { point: product.approach, mark: null, onCharacter: false, onScenery: true, building: null, product: product.id }, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
  await frames(20);
  expect(screen.queryAllByText("입어보기", ALL).length).toBeGreaterThan(0);
}

async function renderLobby(props: Partial<React.ComponentProps<typeof Lobby3dScreen>> = {}) {
  const view = await render(<Lobby3dScreen devPanel={false} confirmExitOnBack {...props} />);
  await flushAsync();
  return view;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 5, 21, 12, 30) });
  await AsyncStorage.clear();
  mockCanvas.props = null;
  backListeners = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation(((_event: string, listener: BackListener) => {
    backListeners.push(listener);
    return {
      remove: () => {
        backListeners = backListeners.filter((l) => l !== listener);
      }
    };
  }) as never);
  exitSpy = jest.spyOn(BackHandler, "exitApp").mockImplementation(() => {});
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  const realTiming = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
});

afterEach(() => {
  applyArea("room");
  resetShopDisplay();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("방", () => {
  it("뒤로 키를 가로채 앱을 바로 닫지 않고 종료 확인 창('취소'·'닫기')을 띄운다. '닫기'를 눌러야 앱을 닫는다", async () => {
    await renderLobby();
    expect(await pressBack()).toBe(true);
    expect(screen.getByText("WriteLoop을 닫을까요?")).toBeOnTheScreen();
    expect(screen.getByText("라룹이는 방에서 기다리고 있을게요.")).toBeOnTheScreen();
    const sheet = () => within(screen.getByTestId("exit-confirm"));
    expect(exitSpy).not.toHaveBeenCalled();
    await fireEvent.press(sheet().getByRole("button", { name: "취소" }));
    expect(exitSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
    expect(await pressBack()).toBe(true);
    await fireEvent.press(within(screen.getByTestId("exit-confirm")).getByRole("button", { name: "앱 닫기" }));
    expect(exitSpy).toHaveBeenCalledTimes(1);
    expect(area()).toBe("room");
  });

  it("오른쪽 메뉴(옵션)를 연 채 뒤로 키를 누르면 메뉴만 닫고 종료 확인 창은 띄우지 않는다. 한 번 더 누르면 종료 확인", async () => {
    await renderLobby();
    await press("옵션");
    expect(screen.queryAllByText("배경음악", ALL).length).toBeGreaterThan(0);
    expect(await pressBack()).toBe(true);
    expect(screen.queryByRole("switch", { name: "배경음악" })).toBeNull();
    await act(async () => { jest.advanceTimersByTime(250); });
    expect(screen.queryAllByText("배경음악", ALL)).toHaveLength(0);
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
    expect(await pressBack()).toBe(true);
    expect(screen.getByTestId("exit-confirm")).toBeOnTheScreen();
  });

  it("종료 확인을 맡지 않은 화면(개발 화면처럼 스택 위에 쌓인 화면)에서는 방에서 뒤로 키를 가로채지 않는다(내비게이션이 뒤로 간다)", async () => {
    await renderLobby({ confirmExitOnBack: false });
    expect(await pressBack()).toBe(false);
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
  });

  it("다른 화면 아래에 깔려 있거나(paused) 홈의 판이 열려 있으면(inputBlocked) 가로채지 않는다(2D 화면·판의 뒤로 가기 그대로)", async () => {
    const view = await renderLobby({ paused: true });
    expect(await pressBack()).toBe(false);
    await view.rerender(<Lobby3dScreen devPanel={false} confirmExitOnBack inputBlocked />);
    await flushAsync();
    expect(await pressBack()).toBe(false);
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
  });
});

describe("마을·가게", () => {
  it("마을 복귀 덮개가 떠 있는 동안 뒤로 키를 다시 눌러도 방 문 앞으로 이동하지 않는다", async () => {
    await renderLobby();
    await goVillage();
    await act(async () => { canvas().onSceneStart?.(); });
    expect(await pressBack()).toBe(true);
    await frames(1.2);
    expect(area()).toBe("village");
  });

  it("처음 도착한 마을에서 안내를 닫으면 로비를 다시 열어도 표시되지 않는다", async () => {
    const guide = "가고 싶은 곳을 누르면 그곳으로 걸어가요. 닫기";
    const view = await renderLobby();
    expect(screen.queryByLabelText(guide)).toBeNull();
    await goVillage();
    await fireEvent.press(screen.getByRole("button", { name: guide }));
    expect(screen.queryByLabelText(guide)).toBeNull();
    expect(area()).toBe("village");
    await view.unmount();
    await renderLobby();
    await goVillage();
    expect(screen.queryByLabelText(guide)).toBeNull();
  });

  it("마을에서 뒤로 키를 누르면 방으로 돌아가지 않고 방과 같은 종료 확인 창을 띄운다. '닫기'를 눌러야 앱을 닫는다", async () => {
    await renderLobby();
    await goVillage();
    expect(await pressBack()).toBe(true);
    await frames(1.2);
    expect(area()).toBe("village");
    expect(screen.getByText("WriteLoop을 닫을까요?")).toBeOnTheScreen();
    expect(exitSpy).not.toHaveBeenCalled();
    await fireEvent.press(within(screen.getByTestId("exit-confirm")).getByRole("button", { name: "취소" }));
    expect(exitSpy).not.toHaveBeenCalled();
    expect(area()).toBe("village");
    expect(await pressBack()).toBe(true);
    await fireEvent.press(within(screen.getByTestId("exit-confirm")).getByRole("button", { name: "앱 닫기" }));
    expect(exitSpy).toHaveBeenCalledTimes(1);
  });

  it("종료 확인을 맡지 않은 화면(개발 화면)에서는 마을에서도 뒤로 키를 가로채지 않고 방으로도 가지 않는다", async () => {
    await renderLobby({ confirmExitOnBack: false });
    await goVillage();
    expect(await pressBack()).toBe(false);
    await frames(1.2);
    expect(area()).toBe("village");
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
  });

  it("마을에서 오른쪽 메뉴(옵션)를 연 채 뒤로 키를 누르면 메뉴만 닫고 종료 확인 창은 띄우지 않는다. 한 번 더 누르면 종료 확인", async () => {
    await renderLobby();
    await goVillage();
    await press("옵션");
    expect(await pressBack()).toBe(true);
    await act(async () => { jest.advanceTimersByTime(250); });
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
    expect(await pressBack()).toBe(true);
    expect(screen.getByTestId("exit-confirm")).toBeOnTheScreen();
    expect(area()).toBe("village");
  });

  it("가구점에서 뒤로 키를 누르면 마을로, 한 번 더 누르면 방이 아니라 종료 확인 창이 뜬다", async () => {
    await renderLobby();
    await goVillage();
    await walkTo(VILLAGE_PLACES.furnitureShop.approach[0], "furnitureShop");
    await press("들어가기");
    await frames(1.2 + DOOR_ENTER_SECONDS);
    expect(area()).toBe("shop");
    expect(await pressBack()).toBe(true);
    await frames(2);
    expect(area()).toBe("village");
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
    expect(await pressBack()).toBe(true);
    await frames(1.2);
    expect(area()).toBe("village");
    expect(screen.getByTestId("exit-confirm")).toBeOnTheScreen();
  });

  it("옷집 2층에서 뒤로 키를 누르면 마을로 나간다", async () => {
    await renderLobby();
    await goClothing1();
    await walkTo(CLOTHING_MARKS.clothingUp.approach[0], "clothingUp");
    await press("올라가기");
    await frames(1.2);
    expect(area()).toBe("clothing2");
    expect(await pressBack()).toBe(true);
    await frames(2);
    expect(area()).toBe("village");
  });

  it("옷집에서 상품 창을 연 채 뒤로 키를 누르면 상품 창만 닫히고 옷집 그대로다. 한 번 더 누르면 마을로 나간다", async () => {
    await renderLobby();
    await goClothing1();
    await openProductPanel();
    expect(await pressBack()).toBe(true);
    await frames(0.2);
    expect(screen.queryAllByText("입어보기", ALL)).toHaveLength(0);
    expect(area()).toBe("clothing1");
    expect(await pressBack()).toBe(true);
    await frames(2);
    expect(area()).toBe("village");
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
  });

  // 2026-12-01 화면 점검 13번: 상품 창이 이름·가격을 보이는 동안 진열대 위 이름표를 숨겨 이름이 두 번 나오지 않게 한다
  it("옷집 상품 창이 떠 있는 동안에는 진열대 위 상품 이름표가 없고, 뒤로 키로 창을 닫으면 이름표가 보인다", async () => {
    await renderLobby();
    await goClothing1();
    await openProductPanel();
    expect(screen.queryAllByTestId("clothing-product-label", ALL)).toHaveLength(0);
    expect(await pressBack()).toBe(true);
    await frames(0.2);
    expect(screen.queryAllByText("입어보기", ALL)).toHaveLength(0);
    expect(screen.queryAllByTestId("clothing-product-label", ALL)).toHaveLength(1);
  });

  it("이동 중(어두운 화면)에는 뒤로 키를 가로채기만 하고 이동을 겹치지 않는다: 마을→방 이동 중 눌러도 종료 확인이 뜨지 않고 방에 머문다", async () => {
    await renderLobby();
    await goVillage();
    await walkTo(VILLAGE_PLACES.home.approach[0], "home");
    await press("들어가기");
    await frames(0.1);
    // 문을 밀어 열고 걸어 들어가는 동안(2026-12-04 문 열기 연출)도 이동 중이다
    expect(await pressBack()).toBe(true);
    await frames(DOOR_ENTER_SECONDS);
    expect(area()).toBe("village");
    expect(await pressBack()).toBe(true);
    await frames(0.3);
    // 방으로 바뀌었지만 아직 밝아지는 중
    expect(area()).toBe("room");
    expect(await pressBack()).toBe(true);
    await frames(1.2);
    expect(area()).toBe("room");
    expect(screen.queryByTestId("exit-confirm")).toBeNull();
  });
});
