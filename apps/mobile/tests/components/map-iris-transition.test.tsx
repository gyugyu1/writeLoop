// 맵 이동 원형 조리개 전환: 기하(구멍 크기), 닫힘·대기·열림 움직임, 동작 줄이기 페이드, 취소·연속 이동·언마운트 정리, 목적지 문구, 누르기 차단.
import { act, render, screen } from "@testing-library/react-native";
import { Animated, StyleSheet } from "react-native";
import MapIrisTransition, {
  IRIS_CLOSE_MS,
  IRIS_COVER_COLOR,
  IRIS_COVER_TEST_ID,
  IRIS_DEFAULT_TEXT,
  IRIS_FADE_MS,
  IRIS_LOGO_PULSE_MS,
  IRIS_LOGO_SCALE_MAX,
  IRIS_LOGO_SCALE_MIN,
  IRIS_OPEN_MS,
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
  it("열린 구멍은 화면 모서리 밖까지, 닫힌 구멍은 거의 점이며 닫힌 때 바깥 테두리가 모서리까지 덮는다", () => {
    for (const [width, height] of [[360, 800], [412, 915], [800, 1280], [1280, 800]]) {
      const corner = Math.hypot(width, height) / 2;
      const geometry = irisGeometry(width, height);
      expect(geometry.openRadius).toBeGreaterThan(corner);
      expect(geometry.openRadius).toBeLessThan(corner * 1.1);
      expect(geometry.closedRadius).toBeLessThan(corner * 0.02);
      // 판의 한 변(1000)의 절반 × scale = 바깥 반지름
      expect(500 * geometry.closedScale).toBeGreaterThanOrEqual(corner);
      expect(geometry.openScale).toBeGreaterThan(geometry.closedScale);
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

  it("원형 테두리와 채움 판이 모두 크림색이라 경계가 이어진다", async () => {
    await render(<Harness active loadingText={null} />);
    const cover = screen.getByTestId(IRIS_COVER_TEST_ID, { includeHiddenElements: true });
    const colors: unknown[] = [];
    const walk = (node: { props?: { style?: unknown }; children?: unknown[] } | string) => {
      if (typeof node === "string") return;
      const style = StyleSheet.flatten(node.props?.style as never) as Record<string, unknown> | undefined;
      if (style?.borderColor) colors.push(style.borderColor);
      if (style?.backgroundColor && style.backgroundColor !== "transparent") colors.push(style.backgroundColor);
      (node.children as never[] | undefined)?.forEach(walk);
    };
    walk(cover as never);
    expect(colors.length).toBeGreaterThanOrEqual(3);
    for (const color of colors) expect(color).toBe(IRIS_COVER_COLOR);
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

  it("기다릴 때 WriteLoop 로고가 0.90↔1.05로 작아졌다 커지고, 문구는 짙은 잉크색이다", async () => {
    setLobbyHudIdleMotionAllowed(true);
    await render(<Harness active loadingText="마을로 나가는 중…" />);
    expect(screen.getByTestId("map-iris-logo").props.source).toBeTruthy();
    // 렌더된 속성은 이미 계산된 숫자라, 그때그때 다시 찾아 읽는다
    const sample = () => (StyleSheet.flatten(screen.getByTestId("map-iris-logo").props.style) as { transform: { scale: number }[] }).transform[0].scale;
    expect(sample()).toBeCloseTo(IRIS_LOGO_SCALE_MIN, 2);
    await advance(IRIS_LOGO_PULSE_MS);
    expect(sample()).toBeCloseTo(IRIS_LOGO_SCALE_MAX, 2);
    await advance(IRIS_LOGO_PULSE_MS);
    expect(sample()).toBeCloseTo(IRIS_LOGO_SCALE_MIN, 2);
    expect((StyleSheet.flatten(screen.getByText("마을로 나가는 중…").props.style) as { color: string }).color).toBe("#2B1810");
  });

  it("동작 줄이기면 로고는 움직이지 않고 문구와 함께 정적으로 보인다", async () => {
    await render(<Harness active loadingText="마을로 나가는 중…" reduceMotion />);
    const logo = screen.getByTestId("map-iris-logo");
    expect((StyleSheet.flatten(logo.props.style) as { transform?: unknown }).transform).toBeUndefined();
    expect(screen.getByText("마을로 나가는 중…")).toBeTruthy();
  });

  it("로더가 사라지거나 화면이 사라지면 로고 반복 움직임을 멈춘다", async () => {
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
  it("닫힘은 약 0.24초, 열림은 약 0.26초이고 끝나야 콜백을 부른다", async () => {
    await render(<Harness active loadingText={null} />);
    expect(IRIS_CLOSE_MS).toBeGreaterThanOrEqual(220);
    expect(IRIS_CLOSE_MS).toBeLessThanOrEqual(260);
    expect(IRIS_OPEN_MS).toBeGreaterThanOrEqual(240);
    expect(IRIS_OPEN_MS).toBeLessThanOrEqual(280);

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
