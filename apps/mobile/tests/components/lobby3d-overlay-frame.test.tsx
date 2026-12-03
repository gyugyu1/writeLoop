// 이름표·말풍선 자리 갱신 최적화(src/components/lobby3d/lobby3d-screen.tsx의 onOverlayFrame):
// 같은 투영 결과(정지 중 캐시)는 다시 보내지 않고, 화면 밖 이름표는 값을 바꾸지 않으며, 가려진 동안은 값을 바꾸지 않다가 다시 보일 때 한 번에 보낸다.
// 3D 그리기(lobby3d-canvas)는 가짜로 두고, 가짜가 받은 onFrame·onOverlayFrame으로 3D의 프레임을 흉내 낸다.
import { Animated, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, screen } from "@testing-library/react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen, { type Lobby3dScreenProps } from "@/components/lobby3d/lobby3d-screen";

const mockCanvas: { props: Lobby3dCanvasProps | null; holdShown: boolean } = { props: null, holdShown: false };

jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  function MockLobby3dCanvas(props: Lobby3dCanvasProps) {
    mockCanvas.props = props;
    const onRoomShown = props.onRoomShown;
    const sent = React.useRef(false);
    React.useEffect(() => {
      if (sent.current || !onRoomShown || mockCanvas.holdShown) return;
      sent.current = true;
      onRoomShown();
    }, [onRoomShown]);
    return React.createElement("Lobby3dCanvasMock");
  }
  return { __esModule: true, default: MockLobby3dCanvas };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);


const NOW = new Date("2026-11-30T03:00:00.000Z");

function canvas() {
  expect(mockCanvas.props).not.toBeNull();
  return mockCanvas.props!;
}

async function frames(seconds: number) {
  for (let index = 0; index < Math.round(seconds / 0.05); index += 1) {
    await act(async () => {
      jest.advanceTimersByTime(50);
      canvas().onFrame(0.05, Date.now());
    });
  }
}

async function enter(props: Partial<Lobby3dScreenProps> = {}) {
  await render(<Lobby3dScreen devPanel={false} {...props} />);
  await act(async () => {
    await Promise.resolve();
  });
  await frames(0.25);
}

const overlay = (labels: Parameters<NonNullable<Lobby3dCanvasProps["onOverlayFrame"]>>[1], bubble = { x: 200, y: 300 }) =>
  act(async () => {
    canvas().onOverlayFrame?.(bubble, labels, null, null);
  });

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  mockCanvas.props = null;
  mockCanvas.holdShown = false;
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/** setValue로 보낸 값 목록(보낸 차례대로). */
const sentValues = (spy: jest.SpyInstance) => spy.mock.calls.map((call) => call[0] as number);

describe("장소 안내 말풍선의 네이티브 투명도", () => {
  it("React가 다시 그리기 전에도 프레임의 장소가 바뀌면 해당 안내만 즉시 보인다", async () => {
    // Jest가 스타일을 숫자로 풀기 전에 실제 말풍선에 연결된 Animated.Value를 잡는다.
    const animated: { readonly View: typeof Animated.View | typeof View } = Animated;
    jest.spyOn(animated, "View", "get").mockReturnValue(View);
    await enter();
    function opacityOf(prompt: RegExp): Animated.Value {
      const opacities = [];
      for (let node = screen.getByText(prompt, { includeHiddenElements: true }).parent; node; node = node.parent) {
        const opacity = StyleSheet.flatten(node.props.style)?.opacity;
        if (opacity !== undefined) opacities.push(opacity);
      }
      expect(opacities).toHaveLength(1);
      expect(opacities[0]).toBeInstanceOf(Animated.Value);
      expect(opacities[0]).toHaveProperty("__isNative", true);
      return opacities[0];
    }
    const board = opacityOf(/오늘의 질문 게시판이야/);
    const desk = opacityOf(/일기 책상이야/);
    const showBoard = jest.spyOn(board, "setValue");
    const showDesk = jest.spyOn(desk, "setValue");
    const { sim, onFrame } = canvas();
    const snapshot = sim.snapshot(Date.now());
    const read = jest.spyOn(sim, "snapshot");
    await act(async () => {
      function frame(place: "board" | "desk" | null) {
        read.mockReturnValue({ ...snapshot, place });
        onFrame(0.05, Date.now());
      }
      frame("board");
      expect(sentValues(showBoard)).toEqual([1]);
      expect(showDesk).not.toHaveBeenCalled();
      frame("desk");
      expect(sentValues(showBoard)).toEqual([1, 0]);
      expect(sentValues(showDesk)).toEqual([1]);
      frame(null);
      expect(sentValues(showDesk)).toEqual([1, 0]);
    });
  });
});

describe("이름표 자리 갱신(화면)", () => {
  it("화면 안 이름표는 받은 자리를 보내고, 같은 투영 결과(정지 중 캐시)가 다시 오면 값을 다시 보내지 않는다", async () => {
    await enter();
    const labels = { board: { x: 120, y: 240 }, desk: { x: 260, y: 400 } };
    // 펫·상품 이름표 보임 같은 처음 한 번의 값은 먼저 보내 둔다
    await overlay({});
    const spy = jest.spyOn(Animated.Value.prototype, "setValue");
    await overlay(labels);
    expect(sentValues(spy)).toEqual([120, 240, 260, 400]);
    spy.mockClear();
    // 3D가 정지 중이라 같은 labels 객체를 계속 준다: 이름표 때문에 setValue를 부르지 않는다
    await overlay(labels);
    await overlay(labels);
    expect(spy).not.toHaveBeenCalled();
    // 카메라가 움직여 새 결과가 오면 바뀐 값만 보낸다
    await overlay({ board: { x: 130, y: 250 }, desk: { x: 260, y: 400 } });
    expect(sentValues(spy)).toEqual([130, 250]);
  });

  it("화면 밖으로 멀리 벗어난 이름표에는 값을 보내지 않고, 화면 안으로 돌아오면 그때 보낸다", async () => {
    await enter();
    await overlay({ board: { x: 120, y: 240 } });
    const spy = jest.spyOn(Animated.Value.prototype, "setValue");
    await overlay({ board: { x: -5000, y: 240 } });
    await overlay({ board: { x: 120, y: 9000 } });
    expect(spy).not.toHaveBeenCalled();
    await overlay({ board: { x: 150, y: 260 } });
    expect(sentValues(spy)).toEqual([150, 260]);
  });

  it("방이 보이기 전(가려진 동안)에는 값을 보내지 않고, 보이면 마지막 자리를 한 번에 보낸다", async () => {
    mockCanvas.holdShown = true;
    await render(<Lobby3dScreen devPanel={false} />);
    await act(async () => {
      await Promise.resolve();
    });
    const spy = jest.spyOn(Animated.Value.prototype, "setValue");
    await act(async () => {
      canvas().onOverlayFrame?.({ x: 200, y: 300 }, { board: { x: 99, y: 88 } }, null, null);
    });
    expect(sentValues(spy)).not.toContain(99);
    mockCanvas.holdShown = false;
    await act(async () => {
      canvas().onRoomShown?.();
      await Promise.resolve();
    });
    await frames(0.25);
    expect(sentValues(spy)).toEqual(expect.arrayContaining([99, 88]));
  });

  it("플레이어·펫 말풍선 자리가 계속 움직여도 정착 타이머(150ms)는 하나만 남는다", async () => {
    await enter();
    const set = jest.spyOn(global, "setTimeout");
    const cleared: unknown[] = [];
    const clear = jest.spyOn(global, "clearTimeout").mockImplementation(((id: unknown) => {
      cleared.push(id);
    }) as typeof clearTimeout);
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        canvas().onOverlayFrame?.({ x: 100 + i * 20, y: 300 }, {}, null, { x: 180 + i * 20, y: 420 });
      });
    }
    const settle = set.mock.results.filter((r, index) => set.mock.calls[index][1] === 150).map((r) => r.value as unknown);
    expect(settle.length).toBeGreaterThan(0);
    const pending = settle.filter((id) => !cleared.includes(id));
    expect(pending).toHaveLength(1);
    clear.mockRestore();
  });
});
