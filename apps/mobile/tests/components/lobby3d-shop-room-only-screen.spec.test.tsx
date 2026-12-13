// [spec] qa 테스트(작업 092 홈쇼핑은 방에서만, 기능 변경, 모바일): 로비 화면(Lobby3dScreen) 단위.
// 기대값은 private 작업 폴더 092-2026-11-14-홈쇼핑-방에서만/01-main-spec.md(바뀌는 동작·그대로여야 할 동작)에서만 가져온다.
// - 바뀌는 동작: '홈쇼핑' 버튼과 "N룹" 잔액 칩은 방(집 안)에서만 보인다. 마을에서는 둘 다 없다. '꾸미기'와 같은 규칙이고 방으로 돌아오면 다시 보인다.
// - 그대로여야 할 동작: 방의 '홈쇼핑' 버튼·"N룹" 칩(누르면 홈쇼핑을 연다), 마을의 연속 기록 칩·카메라 거리 설정, '꾸미기'가 방에서만 보이는 것.
// 홈 화면 단위(가짜 API로 잔액 120)는 tests/app/home-lobby-travel.spec.test.tsx의 H1이 본다.
//
// 지금 코드(5dbd9aa)에서 읽은 것은 부르는 방법뿐이다: 위 줄은 onSaveLayout과 onOpenShop이 있어야 '꾸미기'·'홈쇼핑'이 보이고,
// 칩은 shopBalance가 숫자일 때 글 "N룹", 접근 이름 "N룹, 홈쇼핑 열기"인 버튼이다. 방↔마을은 '밖으로'의 '나가기', 라룹이 집의 '들어가기'로 오간다.
// (로비 메뉴 개편 2026-11-30) '홈쇼핑'은 오른쪽 둥근 버튼 '꾸미기'의 메뉴 줄로 옮기고 위 줄 "N룹" 칩은 없앴다. 잔액은 그 줄 아래 글 "N룹 있어요"로 보인다.
// '꾸미기' 버튼은 지금처럼 방에서만 보이므로, 방에서만 홈쇼핑·잔액이 보이는 규칙은 그대로다. 카메라 거리는 '옵션' 메뉴에 있다.
// (2026-11-30 사용자 결정) 위 줄 잔액은 연속 칩 옆 알약(글 "N룹", 이름 "N룹, 홈쇼핑 열기")으로 다시 두고, '홈쇼핑' 줄과 같이 방에서만 보인다.
// (2026-11-30 사용자 요청 "집을 나서면 오른쪽 위에 룹이 표시가 안 돼, 표시가 되게") 알약은 마을에서도 글 "N룹"으로 보인다.
// 마을에서는 누를 수 없어 이름 "N룹, 홈쇼핑 열기"인 버튼은 없다. '홈쇼핑' 줄·'꾸미기'가 방에서만인 것은 그대로다.
// 3D 그리기 가짜와 프레임 넣기는 tests/components/lobby3d-travel-screen.spec.test.tsx와 같다(처음 그려진 뒤 onRoomShown, 마을로 바뀌면 onVillageReady).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen, { type Lobby3dScreenProps } from "@/components/lobby3d/lobby3d-screen";
import { DOOR_ENTER_SECONDS, MARKS, applyArea, isFree, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { VILLAGE, VILLAGE_PLACES, VILLAGE_SOLID_TILES, VILLAGE_START } from "@/lib/lobby3d/village";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };

jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
    Redirect: (props: object) => React.createElement("Redirect", props)
  };
});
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
    }, [area]);
    return React.createElement("Lobby3dCanvasMock");
  }
  return { __esModule: true, default: MockLobby3dCanvas };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

// ---------- 시험이 정한 값 ----------

const NOW = new Date(2026, 10, 14, 12, 0);
/** 연속 칩(5일, 오늘 씀)의 이름. */
const STREAK = "작문 5일 연속 이어가는 중";
/** 시험이 정한 잔액. */
const BALANCE = 120;
/** 마을에 있는 동안 바뀐 잔액(시험이 정한 값). */
const NEXT_BALANCE = 150;
const ALL = { includeHiddenElements: true } as const;

// ---------- 도우미 ----------

async function flushAsync() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function canvas(): Lobby3dCanvasProps {
  expect(mockCanvas.props).not.toBeNull();
  return mockCanvas.props!;
}

function sim() {
  return canvas().sim;
}

function area() {
  return canvas().area ?? "room";
}

function pos(): FloorPoint {
  return { x: sim().x, z: sim().z };
}

function dist(a: FloorPoint, b: FloorPoint) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

async function frames(seconds: number) {
  const count = Math.round(seconds / 0.05);
  await act(async () => {
    for (let i = 0; i < count; i += 1) {
      jest.advanceTimersByTime(50);
      canvas().onFrame(0.05, Date.now());
    }
  });
}

async function step() {
  await act(async () => {
    jest.advanceTimersByTime(50);
    canvas().onFrame(0.05, Date.now());
  });
}

async function steps(seconds: number) {
  const count = Math.round(seconds / 0.05);
  for (let i = 0; i < count; i += 1) await step();
}

async function tap(point: FloorPoint | null, mark: PointerHit["mark"] = null) {
  const hit: PointerHit = { point, mark, onCharacter: false };
  await act(async () => {
    canvas().onPointer("down", hit, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
}

async function walkTo(point: FloorPoint, mark: PointerHit["mark"] = null, seconds = 40) {
  await tap(point, mark);
  await frames(seconds);
  expect(dist(pos(), point)).toBeLessThanOrEqual(0.06);
}

function villageFreeNear(target: FloorPoint): FloorPoint {
  let best: FloorPoint | null = null;
  for (let c = 0; c < VILLAGE.width; c += 1) {
    for (let r = 0; r < VILLAGE.depth; r += 1) {
      const p = { x: c + 0.5, z: r + 0.5 };
      if (isFree(p.x, p.z, VILLAGE_SOLID_TILES, VILLAGE) && (!best || dist(p, target) < dist(best, target))) best = p;
    }
  }
  expect(best).not.toBeNull();
  return best!;
}

function farVillageFloor(): FloorPoint {
  const p = villageFreeNear({ x: VILLAGE_START.x + 4, z: VILLAGE_START.z + 3 });
  expect(dist(p, VILLAGE_START)).toBeGreaterThan(3);
  return p;
}

/** '나가기'를 눌러 마을로 나가고 밝아짐이 끝날 때까지 기다린다. */
async function goOut() {
  await walkTo(MARKS.door.approach[0], "door", 10);
  expect(sim().snapshot(Date.now()).bubbleButton).toBe("나가기");
  await fireEvent.press(screen.getByRole("button", { name: "나가기" }));
  await steps(1.2);
  expect(area()).toBe("village");
}

/** 마을에서 라룹이 집에 도착해 '들어가기'를 누르고 밝아짐이 끝날 때까지 기다린다. */
async function goHome() {
  await walkTo(farVillageFloor());
  await walkTo(VILLAGE_PLACES.home.approach[0], "home");
  await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
  // 2026-12-04: 문을 밀어 열고 걸어 들어가는 연출(DOOR_ENTER_SECONDS) 뒤 어두워진다
  await steps(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe("room");
}

const onOpenShop = jest.fn();
const onSaveLayout = jest.fn(async (layout: LobbyLayout) => layout);

function lobby(extra: Partial<Lobby3dScreenProps> = {}) {
  return (
    <Lobby3dScreen
      devPanel={false}
      streak={{ completed: true, streakDays: 5 }}
      onSaveLayout={onSaveLayout}
      onOpenShop={onOpenShop}
      shopBalance={BALANCE}
      {...extra}
    />
  );
}

async function renderLobby(extra: Partial<Lobby3dScreenProps> = {}) {
  const view = await render(lobby(extra));
  await flushAsync();
  return view;
}

/**
 * 위 줄 잔액 알약(글 "balance룹", 이름 "balance룹, 홈쇼핑 열기")과, '꾸미기' 메뉴의 '홈쇼핑' 줄·잔액 글 "balance룹 있어요"가
 * 몇 개 있는지(숨긴 것까지 센다). '꾸미기' 버튼이 있으면 그 메뉴를 열어 세고 닫는다.
 */
async function shopCounts(balance: number) {
  const pill = {
    pillText: screen.queryAllByText(`${balance}룹`, ALL).length,
    pillButton: screen.queryAllByLabelText(`${balance}룹, 홈쇼핑 열기`, ALL).length
  };
  const decorate = screen.queryAllByRole("button", { name: "꾸미기" });
  if (decorate.length > 0) await fireEvent.press(decorate[0]);
  const counts = {
    ...pill,
    shopButton: screen.queryAllByRole("button", { name: "홈쇼핑", ...ALL }).length,
    shopText: screen.queryAllByText("홈쇼핑", ALL).length,
    balanceText: screen.queryAllByText(`${balance}룹 있어요`, ALL).length
  };
  if (decorate.length > 0) await fireEvent.press(screen.getByRole("button", { name: "메뉴 닫기" }));
  return counts;
}

const SHOWN = { pillText: 1, pillButton: 1, shopButton: 1, shopText: 1, balanceText: 1 };
const HIDDEN = { pillText: 0, pillButton: 0, shopButton: 0, shopText: 0, balanceText: 0 };
/** 마을: 알약 글만 있고(누를 수 없음) 홈쇼핑은 없다 */
const OUTSIDE = { ...HIDDEN, pillText: 1 };

/** '꾸미기' 메뉴에서 '홈쇼핑'을 누른다. */
async function pressShop() {
  await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
  await fireEvent.press(screen.getByRole("button", { name: "홈쇼핑" }));
}

function useJsAnimation() {
  const realTiming = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  mockCanvas.props = null;
  onOpenShop.mockReset();
  onSaveLayout.mockClear();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  useJsAnimation();
});

afterEach(() => {
  applyArea("room");
  jest.restoreAllMocks();
  jest.useRealTimers();
});

// ---------- 바뀌는 동작 ----------

describe("[spec] 092 홈쇼핑은 방에서만, 룹 알약은 마을에서 보이기만(바뀌는 동작)", () => {
  // 2026-12-13 마을 소지품: 마을에서는 '꾸미기' 대신 '소지품'(마을 소품 주머니)만 있다.
  it("B1: 방에서는 '홈쇼핑'과 '120룹' 칩이 있고, '나가기'로 마을에 나가면 '홈쇼핑'은 없고('꾸미기' 대신 '소지품'만) 칩은 글만 있으며 눌러도 홈쇼핑을 열지 않는다", async () => {
    await renderLobby();
    expect(area()).toBe("room");
    expect(await shopCounts(BALANCE)).toEqual(SHOWN);
    expect(screen.queryAllByRole("button", { name: "꾸미기" })).toHaveLength(1);

    await goOut();
    expect(await shopCounts(BALANCE)).toEqual(OUTSIDE);
    expect(screen.queryAllByRole("button", { name: "꾸미기", ...ALL })).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "소지품" }));
    expect(screen.getByTestId("outdoor-pocket-sheet")).toBeTruthy();
    expect(screen.queryByText("홈쇼핑")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "소지품 닫기" }));
    await fireEvent.press(screen.getByTestId("lobby-balance-pill"));
    expect(onOpenShop).not.toHaveBeenCalled();
  });

  it("B2: 마을에서 몇 초 지나도 '홈쇼핑'은 계속 없고 칩 글은 계속 있다", async () => {
    await renderLobby();
    await goOut();
    await frames(3);
    expect(area()).toBe("village");
    expect(await shopCounts(BALANCE)).toEqual(OUTSIDE);
  });

  it("B3: 마을에 있는 동안 잔액이 150으로 바뀌면 칩 글이 '150룹'이 되고, '들어가기'로 방에 돌아오면 '홈쇼핑'과 '150룹' 칩(버튼)이 다시 있다", async () => {
    const view = await renderLobby();
    await goOut();
    await view.rerender(lobby({ shopBalance: NEXT_BALANCE }));
    await flushAsync();
    expect(area()).toBe("village");
    expect(await shopCounts(NEXT_BALANCE)).toEqual(OUTSIDE);
    expect(await shopCounts(BALANCE)).toEqual(HIDDEN);

    await goHome();
    expect(await shopCounts(NEXT_BALANCE)).toEqual(SHOWN);
    expect(screen.queryAllByRole("button", { name: "꾸미기" })).toHaveLength(1);
  });

  it("B4: 동작 줄이기면 '나가기'를 누르고 짧은 페이드(0.12초) 뒤 마을이고 '홈쇼핑'이 없고 칩은 글만 있으며, '들어가기'로 돌아오면 바로 다시 있다", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    await renderLobby();
    await walkTo(MARKS.door.approach[0], "door", 10);
    await fireEvent.press(screen.getByRole("button", { name: "나가기" }));
    await steps(0.3);
    expect(area()).toBe("village");
    expect(await shopCounts(BALANCE)).toEqual(OUTSIDE);

    await walkTo(farVillageFloor());
    await walkTo(VILLAGE_PLACES.home.approach[0], "home");
    await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
    await steps(0.3);
    expect(area()).toBe("room");
    expect(await shopCounts(BALANCE)).toEqual(SHOWN);
  });
});

// ---------- 그대로여야 할 동작 ----------

describe("[spec] 092 그대로여야 할 동작", () => {
  it("K1: 방에서 '꾸미기' 메뉴의 '홈쇼핑'을 누를 때마다 홈쇼핑 열기가 1번씩 불린다", async () => {
    await renderLobby();
    await pressShop();
    expect(onOpenShop).toHaveBeenCalledTimes(1);
    await pressShop();
    expect(onOpenShop).toHaveBeenCalledTimes(2);
  });

  it("K2: 마을에 다녀온 뒤 방에서도 '꾸미기' 메뉴의 '홈쇼핑'을 누르면 홈쇼핑 열기가 1번씩 불리고, 마을에 있는 동안에는 불리지 않았다", async () => {
    await renderLobby();
    await goOut();
    await goHome();
    expect(onOpenShop).not.toHaveBeenCalled();
    await pressShop();
    expect(onOpenShop).toHaveBeenCalledTimes(1);
    await pressShop();
    expect(onOpenShop).toHaveBeenCalledTimes(2);
  });

  it("K3: 마을에서도 연속 기록 칩(5일)과 '옵션'(카메라 거리) 버튼은 있다", async () => {
    await renderLobby();
    await goOut();
    expect(screen.getByRole("button", { name: STREAK })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "옵션" }));
    expect(screen.getByRole("adjustable", { name: "카메라 거리" })).toBeTruthy();
  });

  it("K4: 방에서 잔액을 아직 모르면(null) '꾸미기' 메뉴에 '홈쇼핑'만 있고 잔액 글은 없다", async () => {
    await renderLobby({ shopBalance: null });
    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    expect(screen.queryAllByRole("button", { name: "홈쇼핑" })).toHaveLength(1);
    expect(screen.queryAllByText(/룹$/, ALL)).toHaveLength(0);
    expect(screen.queryAllByText(/룹 있어요$/, ALL)).toHaveLength(0);
  });
});
