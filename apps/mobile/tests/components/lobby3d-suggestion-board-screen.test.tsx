// 시청 건의 게시판(로비 화면): 게시판을 누르면 게시판 앞으로 걸어가 도착할 때 onOpenSuggestionBoard를 부르고(이미 가까우면 바로),
// 게시판 앞 말풍선의 '게시판 보기'도 같은 일을 한다. 시청 정문 누르기는 그대로 시청 안내다. 3D 그리기는 가짜로 바꾼다(lobby3d-shop-chatter-screen과 같은 방식).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { MARKS, applyArea, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import { setPlayerAppearance } from "@/lib/lobby3d/appearance";
import { VILLAGE_PLACES } from "@/lib/lobby3d/village";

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
const board = VILLAGE_PLACES.suggestionBoard ?? null;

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

async function tap(hit: PointerHit) {
  await act(async () => {
    canvas().onPointer("down", hit, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
}

async function goToPlace(id: NonNullable<PointerHit["mark"]>, point: FloorPoint | null = null) {
  await tap({ point, mark: id, onCharacter: false });
  await frames(25);
  expect(sim().snapshot(Date.now()).arrived).toBe(id);
}

async function toVillage() {
  await goToPlace("door", MARKS.door.approach[0]);
  await fireEvent.press(screen.getByRole("button", { name: "나가기" }));
  await frames(1.2);
  expect(area()).toBe("village");
}

/** 바닥을 눌러 게시판 앞(장소 구역)까지 걸어간다(게시판을 누른 것이 아니라 열리지 않는다). */
async function walkToBoard() {
  await tap({ point: board!.approach[0], mark: null, onCharacter: false });
  await frames(25);
  expect(sim().snapshot(Date.now()).place).toBe("suggestionBoard");
}

/** 3D 판정이 게시판 누르기 상자를 돌려준 것과 같다(canvas/picking). */
const boardHit = (): PointerHit => ({ point: { x: 32.8, z: 19.5 }, mark: null, onCharacter: false, onScenery: true, building: "suggestionBoard" });

async function renderLobby(extra: Partial<React.ComponentProps<typeof Lobby3dScreen>> = {}) {
  await render(<Lobby3dScreen devPanel={false} {...extra} />);
  await flushAsync();
}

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
  setPlayerAppearance(null);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("시청 건의 게시판", () => {
  it("멀리서 게시판을 누르면 게시판 앞으로 걸어가고, 도착해 멈출 때 한 번 연다(누른 순간 3D 단서가 튀어 오른다)", async () => {
    const open = jest.fn();
    await renderLobby({ onOpenSuggestionBoard: open, suggestionBoardHasActivity: true });
    await toVillage();
    expect(canvas().suggestionBoard?.hasActivity).toBe(true);
    await tap(boardHit());
    expect(canvas().suggestionBoard?.tappedAt).toBeGreaterThan(0);
    expect(open).not.toHaveBeenCalled();
    expect(sim().walking).toBe(true);
    await frames(25);
    expect(sim().snapshot(Date.now()).arrived).toBe("suggestionBoard");
    expect(open).toHaveBeenCalledTimes(1);
    const stand = board!.approach[0];
    expect(Math.hypot(sim().x - stand.x, sim().z - stand.z)).toBeLessThan(0.1);
    // 시청 안내 카드는 뜨지 않고 마을에 그대로 있다
    expect(screen.queryByTestId("town-hall-notice")).toBeNull();
    expect(area()).toBe("village");
  });

  it("이미 게시판 앞이면 걸어가기를 기다리지 않고 바로 연다", async () => {
    const open = jest.fn();
    await renderLobby({ onOpenSuggestionBoard: open });
    await toVillage();
    await walkToBoard();
    expect(open).not.toHaveBeenCalled();
    await tap(boardHit());
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("게시판 앞 말풍선의 '게시판 보기'를 누르면 연다", async () => {
    const open = jest.fn();
    await renderLobby({ onOpenSuggestionBoard: open });
    await toVillage();
    await walkToBoard();
    expect(screen.getByText(/마을 건의 게시판이야/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "게시판 보기" }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("시청 정문을 누르면 그대로 시청 현관 앞으로 가고 게시판은 열지 않는다", async () => {
    const open = jest.fn();
    await renderLobby({ onOpenSuggestionBoard: open });
    await toVillage();
    await tap({ point: { x: 29, z: 19 }, mark: null, onCharacter: false, onScenery: true, building: "townHall" });
    await frames(25);
    expect(sim().snapshot(Date.now()).arrived).toBe("townHall");
    expect(open).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "안내 보기" }));
    await frames(0.3);
    expect(screen.getByTestId("town-hall-notice")).toBeOnTheScreen();
  });

  it("게시판으로 가는 중에 다른 곳을 누르면 도착해도 열지 않는다", async () => {
    const open = jest.fn();
    await renderLobby({ onOpenSuggestionBoard: open });
    await toVillage();
    await tap(boardHit());
    await frames(0.3);
    await tap({ point: VILLAGE_PLACES.home.approach[0], mark: null, onCharacter: false });
    await frames(25);
    expect(open).not.toHaveBeenCalled();
  });

  it("onOpenSuggestionBoard가 없으면(개발 화면) 준비 중 안내만 띄우고 오류 없이 마을에 남는다", async () => {
    await renderLobby();
    await toVillage();
    await walkToBoard();
    await fireEvent.press(screen.getByRole("button", { name: "게시판 보기" }));
    await frames(0.2);
    expect(screen.getByText("건의 게시판을 준비하고 있어요")).toBeTruthy();
    expect(area()).toBe("village");
  });
});
