// 맵 이동 라룹이 얼굴 조리개 전환: 기하(역마스크 scale 범위), 4방향 크림 날개, 닫힘·대기·열림 움직임, 동작 줄이기 페이드, 취소·연속 이동·언마운트 정리, 목적지 문구, 누르기 차단.
import { act, render, screen } from "@testing-library/react-native";
import { Animated, Dimensions, StyleSheet } from "react-native";
import MapIrisTransition, {
  IRIS_CLOSE_MS,
  IRIS_COVER_COLOR,
  IRIS_COVER_TEST_ID,
  IRIS_DEFAULT_TEXT,
  IRIS_DOTS_CYCLE_MS,
  IRIS_FADE_MS,
  IRIS_MASK_TEST_ID,
  IRIS_SOLID_TEST_ID,
  IRIS_OPEN_MS,
  IRIS_WING_TEST_IDS,
  EDGE_HALF_RATIO,
  INSC_RADIUS_RATIO,
  IRIS_TEXT_COLOR,
  irisGeometry,
  travelLoadingTextOf,
  useIrisController,
  type IrisController
} from "@/components/lobby3d/map-iris-transition";
import { setLobbyHudIdleMotionAllowed } from "@/components/lobby-hud/use-hud-motion";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";

const read = (value: Animated.Value) => (value as unknown as { __getValue(): number }).__getValue();

/** Jest에는 네이티브 애니메이션 쪽이 없어, useNativeDriver: true인 움직임이 바로 끝난다. 시간·값을 재려고 시험에서만 JS 쪽에서 돌린다. */
function useJsAnimation() {
  const realTiming = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
}

let controller: IrisController;
function Harness({ active, loadingText, reduceMotion = false }: { active: boolean; loadingText: string | null; reduceMotion?: boolean }) {
  controller = useIrisController();
  return <MapIrisTransition controller={controller} active={active} loadingText={loadingText} reduceMotion={reduceMotion} />;
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  useJsAnimation();
});

afterEach(() => {
  setLobbyHudIdleMotionAllowed(false);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("irisGeometry", () => {
  it("열린 scale은 귀 사이 가장 오목한 곳까지 화면 모서리 밖으로, 닫힌 scale은 거의 점이다", () => {
    expect(INSC_RADIUS_RATIO).toBe(0.225);
    for (const [width, height] of [[360, 800], [412, 915], [800, 1280], [1280, 800]]) {
      const corner = Math.hypot(width, height) / 2;
      const geometry = irisGeometry(width, height);
      expect(geometry.baseSize).toBe(Math.max(width, height));
      // 구멍의 가장 오목한 곳(내접 반지름)도 화면 모서리 밖
      expect(geometry.baseSize * INSC_RADIUS_RATIO * geometry.maxScale).toBeGreaterThan(corner);
      expect(geometry.maxScale).toBeCloseTo((corner / (geometry.baseSize * INSC_RADIUS_RATIO)) * 1.06, 6);
      expect(geometry.minScale).toBeLessThan(0.05);
      expect(geometry.midScale).toBeLessThan(geometry.maxScale);
      expect(geometry.midScale).toBeGreaterThan(geometry.minScale);
      expect(geometry.edgeHalf).toBeCloseTo(geometry.baseSize * EDGE_HALF_RATIO, 6);
    }
  });

  it("크기를 모르거나 0이어도 유한한 값을 낸다", () => {
    const geometry = irisGeometry(0, 0);
    for (const value of Object.values(geometry)) expect(Number.isFinite(value)).toBe(true);
  });
});

describe("travelLoadingTextOf", () => {
  it("이동 대상마다 문구가 다르고, 대상을 모르면 기본 문구다", () => {
    expect(travelLoadingTextOf("village")).toBe("마을로 나가는 중…");
    expect(travelLoadingTextOf("room")).toBe("내 방으로 돌아가는 중…");
    expect(travelLoadingTextOf("shop")).toBe("가구점에 들어가는 중…");
    expect(travelLoadingTextOf("clothing1")).toBe("옷집에 들어가는 중…");
    expect(travelLoadingTextOf("clothing2")).toBe("옷집에 들어가는 중…");
    expect(travelLoadingTextOf("hairSalon")).toBe("미용실에 들어가는 중…");
    expect(travelLoadingTextOf("makeupShop")).toBe("메이크업 숍에 들어가는 중…");
    expect(travelLoadingTextOf("oliverHouse", DEFAULT_VILLAGE_DATA)).toBe(`${DEFAULT_VILLAGE_DATA.places.oliverHouse.label}에 들어가는 중…`);
    expect(travelLoadingTextOf(null)).toBe(IRIS_DEFAULT_TEXT);
    expect(travelLoadingTextOf(undefined)).toBe(IRIS_DEFAULT_TEXT);
    expect(travelLoadingTextOf("oliverHouse")).toBe(IRIS_DEFAULT_TEXT);
  });
});

describe("MapIrisTransition 덮개", () => {
  it("이동 중이 아니면 누르기를 통과시키고, 이동 중이면 막는다. 덮개는 시작 화면과 같은 따뜻한 크림 색이다", async () => {
    const view = await render(<Harness active={false} loadingText={null} />);
    expect(screen.getByTestId(IRIS_COVER_TEST_ID, { includeHiddenElements: true }).props.pointerEvents).toBe("none");
    await view.rerender(<Harness active loadingText={null} />);
    const cover = screen.getByTestId(IRIS_COVER_TEST_ID, { includeHiddenElements: true });
    expect(cover.props.pointerEvents).toBe("auto");
    const fill = StyleSheet.flatten(cover.props.style) as Record<string, unknown>;
    expect([fill.top, fill.left, fill.right, fill.bottom]).toEqual([0, 0, 0, 0]);
    expect(IRIS_COVER_COLOR.toLowerCase()).not.toBe("#000000");
    expect(IRIS_COVER_COLOR).toBe("#F7F1E8");
    expect(IRIS_TEXT_COLOR).toBe("#2B1810");
  });

  it("역마스크 이미지와 4방향 크림 날개가 있고, 날개와 채움 판이 모두 크림색이라 경계가 이어진다", async () => {
    await render(<Harness active loadingText={null} />);
    expect(screen.getByTestId(IRIS_MASK_TEST_ID, { includeHiddenElements: true }).props.source).toBeTruthy();
    for (const id of IRIS_WING_TEST_IDS) {
      const wing = screen.getByTestId(id, { includeHiddenElements: true });
      expect((StyleSheet.flatten(wing.props.style) as { backgroundColor: string }).backgroundColor).toBe(IRIS_COVER_COLOR);
    }
  });

  it("스텐실은 화면 긴 변의 정사각형이고, 날개 안쪽 끝은 모든 진행값에서 스텐실 불투명 테두리 안(0.352~0.5)에 겹쳐 따라간다", async () => {
    await render(<Harness active loadingText={null} />);
    const { width, height } = Dimensions.get("window");
    const geometry = irisGeometry(width, height);
    const view = (id: string) => screen.getByTestId(id, { includeHiddenElements: true });
    const flat = (id: string) => StyleSheet.flatten(view(id).props.style) as { width: number; height: number; transform: Record<string, number>[] };
    expect(flat(IRIS_MASK_TEST_ID).width).toBe(geometry.baseSize);
    expect(flat(IRIS_MASK_TEST_ID).height).toBe(geometry.baseSize);
    const thickness = flat(IRIS_WING_TEST_IDS[0]).height;
    for (const progress of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      await act(async () => controller.iris.setValue(progress));
      const scale = flat(IRIS_MASK_TEST_ID).transform[0].scale;
      const top = flat(IRIS_WING_TEST_IDS[0]).transform[0].translateY;
      const bottom = flat(IRIS_WING_TEST_IDS[1]).transform[0].translateY;
      const left = flat(IRIS_WING_TEST_IDS[2]).transform[0].translateX;
      const right = flat(IRIS_WING_TEST_IDS[3]).transform[0].translateX;
      // 날개 안쪽 끝 = 중심 거리 - 두께/2 = edgeHalf × scale (스텐실 테두리 구간 0.352~0.5 × scale 안)
      expect(-top - thickness / 2).toBeCloseTo(geometry.baseSize * 0.46 * scale, 3);
      expect(bottom - thickness / 2).toBeCloseTo(geometry.baseSize * 0.46 * scale, 3);
      expect(-left - thickness / 2).toBeCloseTo(geometry.baseSize * 0.46 * scale, 3);
      expect(right - thickness / 2).toBeCloseTo(geometry.baseSize * 0.46 * scale, 3);
      expect(geometry.baseSize * 0.46 * scale).toBeGreaterThan(geometry.baseSize * 0.352 * scale);
      expect(geometry.baseSize * 0.46 * scale).toBeLessThan(geometry.baseSize * 0.5 * scale);
      // 날개 바깥 끝은 어느 크기에서도 화면 반쪽 변(≤ baseSize/2)을 넘어 덮는다(날개가 화면 안에 있을 때)
      expect(thickness / 2).toBeGreaterThanOrEqual(geometry.baseSize / 2);
    }
    await act(async () => controller.iris.setValue(0));
    expect(flat(IRIS_MASK_TEST_ID).transform[0].scale).toBeCloseTo(geometry.maxScale, 3);
    await act(async () => controller.iris.setValue(1));
    expect(flat(IRIS_MASK_TEST_ID).transform[0].scale).toBeCloseTo(geometry.minScale, 3);
  });

  it("닫히기 직전에만 크림 채움 판이 나타난다", async () => {
    await render(<Harness active loadingText={null} />);
    const opacity = () => (StyleSheet.flatten(screen.getByTestId(IRIS_SOLID_TEST_ID, { includeHiddenElements: true }).props.style) as { opacity: number; backgroundColor: string }).opacity;
    await act(async () => controller.iris.setValue(0.5));
    expect(opacity()).toBe(0);
    await act(async () => controller.iris.setValue(0.9));
    expect(opacity()).toBe(0);
    await act(async () => controller.iris.setValue(1));
    expect(opacity()).toBe(1);
    expect((StyleSheet.flatten(screen.getByTestId(IRIS_SOLID_TEST_ID, { includeHiddenElements: true }).props.style) as { backgroundColor: string }).backgroundColor).toBe(IRIS_COVER_COLOR);
  });

  it("로더 문구는 loadingText가 있을 때만 보이고, 없으면 덮개가 접근성에서 숨는다", async () => {
    const view = await render(<Harness active loadingText={null} />);
    expect(screen.queryByText("마을로 나가는 중…")).toBeNull();
    expect(screen.getByTestId(IRIS_COVER_TEST_ID, { includeHiddenElements: true }).props.importantForAccessibility).toBe("no-hide-descendants");
    await view.rerender(<Harness active loadingText="마을로 나가는 중…" />);
    expect(screen.getByText("마을로 나가는 중…")).toBeTruthy();
    expect(screen.getByTestId(IRIS_COVER_TEST_ID).props.importantForAccessibility).toBe("auto");
    await view.rerender(<Harness active={false} loadingText={null} />);
    expect(screen.queryByText("마을로 나가는 중…")).toBeNull();
  });

  it("로고 펄스는 없고, 기다릴 때 문구는 짙은 잉크색이며 점 3개가 번갈아 튄다", async () => {
    setLobbyHudIdleMotionAllowed(true);
    await render(<Harness active loadingText="마을로 나가는 중…" />);
    expect(screen.queryByTestId("map-iris-logo", { includeHiddenElements: true })).toBeNull();
    expect((StyleSheet.flatten(screen.getByText("마을로 나가는 중…").props.style) as { color: string }).color).toBe("#2B1810");
    const dotY = (index: number) => (StyleSheet.flatten(screen.getByTestId(`map-iris-dot-${index}`).props.style) as { transform: { translateY: number }[] }).transform[0].translateY;
    for (const index of [0, 1, 2]) expect(dotY(index)).toBe(0);
    // 첫 점이 꼭대기(주기의 0.2)일 때 나머지는 아직 올라오는 중이거나 쉬는 중이다
    await advance(IRIS_DOTS_CYCLE_MS * 0.2);
    expect(dotY(0)).toBeCloseTo(-6, 0);
    expect(dotY(1)).toBeCloseTo(0, 0);
    await advance(IRIS_DOTS_CYCLE_MS * 0.2);
    expect(dotY(1)).toBeCloseTo(-6, 0);
    expect(dotY(2)).toBeCloseTo(0, 0);
  });

  it("동작 줄이기면 점 없이 문구만 정적으로 보인다", async () => {
    await render(<Harness active loadingText="마을로 나가는 중…" reduceMotion />);
    expect(screen.queryByTestId("map-iris-dot-0")).toBeNull();
    expect(screen.getByText("마을로 나가는 중…")).toBeTruthy();
  });

  it("로더가 사라지거나 화면이 사라지면 점 반복 움직임을 멈춘다", async () => {
    setLobbyHudIdleMotionAllowed(true);
    const stops: jest.Mock[] = [];
    const realLoop = Animated.loop;
    jest.spyOn(Animated, "loop").mockImplementation((animation, config) => {
      const loop = realLoop(animation, config);
      const stop = jest.spyOn(loop, "stop");
      stops.push(stop as unknown as jest.Mock);
      return loop;
    });
    const view = await render(<Harness active loadingText="마을로 나가는 중…" />);
    expect(stops.length).toBe(1);
    await view.rerender(<Harness active loadingText={null} />);
    expect(stops[0]).toHaveBeenCalled();
    await view.rerender(<Harness active loadingText="마을로 나가는 중…" />);
    expect(stops.length).toBe(2);
    await view.unmount();
    expect(stops[1]).toHaveBeenCalled();
  });
});

describe("조리개 움직임(useIrisController)", () => {
  it("닫힘은 약 0.27초, 열림은 약 0.29초이고 끝나야 콜백을 부른다", async () => {
    await render(<Harness active loadingText={null} />);
    expect(IRIS_CLOSE_MS).toBeGreaterThanOrEqual(260);
    expect(IRIS_CLOSE_MS).toBeLessThanOrEqual(280);
    expect(IRIS_OPEN_MS).toBeGreaterThanOrEqual(280);
    expect(IRIS_OPEN_MS).toBeLessThanOrEqual(300);

    const closed = jest.fn();
    await act(async () => controller.close(false, closed));
    await advance(IRIS_CLOSE_MS / 2);
    expect(closed).not.toHaveBeenCalled();
    expect(read(controller.iris)).toBeGreaterThan(0);
    expect(read(controller.iris)).toBeLessThan(1);
    await advance(IRIS_CLOSE_MS);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(read(controller.iris)).toBe(1);
    expect(read(controller.fade)).toBe(0);

    const opened = jest.fn();
    await act(async () => controller.open(false, opened));
    await advance(IRIS_OPEN_MS / 2);
    expect(opened).not.toHaveBeenCalled();
    await advance(IRIS_OPEN_MS);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(read(controller.iris)).toBe(0);
  });

  it("닫힌 채 기다리는 동안(hold)은 닫힌 그대로이고, 연 뒤에는 완전히 열린다", async () => {
    await render(<Harness active loadingText={null} />);
    await act(async () => controller.close(false));
    await advance(IRIS_CLOSE_MS + 50);
    await act(async () => controller.hold(false));
    await advance(2000);
    expect(read(controller.iris)).toBe(1);
    await act(async () => controller.open(false));
    await advance(IRIS_OPEN_MS + 50);
    expect(read(controller.iris)).toBe(0);
  });

  it("동작 줄이기면 조리개는 움직이지 않고 짧은 페이드로 덮고 연다", async () => {
    await render(<Harness active loadingText={null} reduceMotion />);
    const closed = jest.fn();
    await act(async () => controller.close(true, closed));
    await advance(IRIS_FADE_MS / 2);
    expect(read(controller.iris)).toBe(0);
    expect(read(controller.fade)).toBeGreaterThan(0);
    expect(closed).not.toHaveBeenCalled();
    await advance(IRIS_FADE_MS);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(read(controller.fade)).toBe(1);
    expect(read(controller.iris)).toBe(0);

    const opened = jest.fn();
    await act(async () => controller.open(true, opened));
    await advance(IRIS_FADE_MS + 50);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(read(controller.fade)).toBe(0);
  });

  it("닫는 도중 다시 닫거나 열거나 정리하면 앞 움직임의 콜백은 불리지 않는다(연속 이동·취소 때 옛 콜백이 끼지 않는다)", async () => {
    await render(<Harness active loadingText={null} />);
    const first = jest.fn();
    const second = jest.fn();
    await act(async () => controller.close(false, first));
    await advance(IRIS_CLOSE_MS / 2);
    await act(async () => controller.close(false, second));
    await advance(IRIS_CLOSE_MS + 50);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    const opened = jest.fn();
    await act(async () => controller.open(false, opened));
    await advance(IRIS_OPEN_MS / 2);
    await act(async () => controller.reset());
    await advance(IRIS_OPEN_MS * 2);
    expect(opened).not.toHaveBeenCalled();
    expect(read(controller.iris)).toBe(0);
    expect(read(controller.fade)).toBe(0);
  });

  it("닫는 도중 동작 줄이기가 바뀌어도 열면 덮개가 남지 않는다", async () => {
    await render(<Harness active loadingText={null} />);
    await act(async () => controller.close(false));
    await advance(IRIS_CLOSE_MS + 50);
    const opened = jest.fn();
    await act(async () => controller.open(true, opened));
    await advance(IRIS_FADE_MS + 50);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(read(controller.iris)).toBe(0);
    expect(read(controller.fade)).toBe(0);
  });

  it("화면이 사라지면 움직임을 멈춰 콜백이 불리지 않는다", async () => {
    const view = await render(<Harness active loadingText={null} />);
    const closed = jest.fn();
    await act(async () => controller.close(false, closed));
    await advance(IRIS_CLOSE_MS / 2);
    await view.unmount();
    await advance(IRIS_CLOSE_MS * 2);
    expect(closed).not.toHaveBeenCalled();
  });
});
