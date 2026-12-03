// 맵 이동 원형 조리개 전환: 기하(구멍 크기), 닫힘·대기·열림 움직임, 동작 줄이기 페이드, 취소·연속 이동·언마운트 정리, 목적지 문구, 누르기 차단.
import { act, render, screen } from "@testing-library/react-native";
import { Animated, StyleSheet } from "react-native";
import MapIrisTransition, {
  IRIS_CLOSE_MS,
  IRIS_COVER_COLOR,
  IRIS_COVER_TEST_ID,
  IRIS_DEFAULT_TEXT,
  IRIS_FADE_MS,
  IRIS_OPEN_MS,
  irisGeometry,
  travelLoadingTextOf,
  useIrisController,
  type IrisController
} from "@/components/lobby3d/map-iris-transition";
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
  it("이동 중이 아니면 누르기를 통과시키고, 이동 중이면 막는다. 덮개는 따뜻한 코코아 색이다", async () => {
    const view = await render(<Harness active={false} loadingText={null} />);
    expect(screen.getByTestId(IRIS_COVER_TEST_ID, { includeHiddenElements: true }).props.pointerEvents).toBe("none");
    await view.rerender(<Harness active loadingText={null} />);
    const cover = screen.getByTestId(IRIS_COVER_TEST_ID, { includeHiddenElements: true });
    expect(cover.props.pointerEvents).toBe("auto");
    const fill = StyleSheet.flatten(cover.props.style) as Record<string, unknown>;
    expect([fill.top, fill.left, fill.right, fill.bottom]).toEqual([0, 0, 0, 0]);
    expect(IRIS_COVER_COLOR.toLowerCase()).not.toBe("#000000");
    expect(IRIS_COVER_COLOR).toBe("#2B1810");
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
