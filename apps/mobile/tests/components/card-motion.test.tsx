// 도장 카드 화면의 움직임 부품(2026-11-30): 피드백 도착 연출(차례로 올라옴·말풍선 바뀜·형광펜·체크·폴짝)과 기다리는 동안의 갸웃.
// 움직임(full), 동작 줄이기(fade: 페이드만), 키보드가 올라와 있음(none: 바로 보임), 연출 없음(처음부터 보임)을 나눠 본다.
import { AccessibilityInfo, Animated, Keyboard, LayoutAnimation, StyleSheet, Text, View } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import {
  BubbleSwap,
  CheckDraw,
  RiseIn,
  animateLayoutChange,
  currentMotionMode,
  riseDelay,
  setCardIdleMotionAllowed,
  setReduceMotionForTest,
  useHighlighterSweep,
  useShake,
  type ArrivalMotion
} from "@/components/loop-card/card-motion";
import MascotBubble from "@/components/loop-card/mascot-bubble";

type Instance = ReturnType<typeof screen.getByTestId>;

function styleOf(node: Instance) {
  return StyleSheet.flatten(node.props.style) as Record<string, unknown> & {
    transform?: Record<string, unknown>[];
  };
}

function translateYOf(node: Instance) {
  return styleOf(node).transform?.find((item) => "translateY" in item)?.translateY;
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

const full: ArrivalMotion = { key: "s:2", mode: "full" };
const fade: ArrivalMotion = { key: "s:2", mode: "fade" };
const none: ArrivalMotion = { key: "s:2", mode: "none" };

// jest는 네이티브 움직임을 JS로 돌리지 않아 값이 그대로다. 값이 움직이게 JS로 돌리고, 넘긴 길이·지연을 모아 본다
let timings: Animated.TimingAnimationConfig[] = [];

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest.spyOn(Keyboard, "isVisible").mockReturnValue(false);
  timings = [];
  const realTiming = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => {
    timings.push(config);
    return realTiming(value, { ...config, useNativeDriver: false });
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  setCardIdleMotionAllowed(false);
  setReduceMotionForTest(null);
});

describe("움직임 길이", () => {
  it("도착 연출의 움직임은 하나하나 0.2~0.4초 안에 끝나고, 네이티브로 돌린다", async () => {
    await render(
      <>
        <BubbleSwap motion={full}>
          <Text>미션</Text>
        </BubbleSwap>
        <RiseIn motion={full} delay={riseDelay(1)}>
          <Text>잘한 점</Text>
        </RiseIn>
        <CheckDraw motion={full} delay={0}>
          <View />
        </CheckDraw>
      </>
    );
    expect(timings.length).toBe(3);
    for (const config of timings) {
      expect(config.duration).toBeGreaterThanOrEqual(200);
      expect(config.duration).toBeLessThanOrEqual(400);
      expect(config.useNativeDriver).toBe(true);
    }
    // 말풍선이 먼저 바뀌고, 그 뒤에 칸이 올라온다
    expect(timings[0].delay).toBeLessThan(timings[1].delay ?? 0);
    // 첫 칸은 말풍선이 바뀌기 시작한 직후(0.2초)부터 올라와, 말풍선 아래가 비어 있는 동안이 길지 않다(2026-12-01 2차 촬영)
    expect(riseDelay(0)).toBeLessThanOrEqual(200);
  });
});

describe("currentMotionMode", () => {
  it("키보드가 올라와 있으면 움직이지 않고, 동작 줄이기(또는 아직 모름)면 페이드만, 아니면 움직인다", () => {
    const visible = jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    expect(currentMotionMode(false)).toBe("none");
    visible.mockReturnValue(false);
    expect(currentMotionMode(true)).toBe("fade");
    expect(currentMotionMode(null)).toBe("fade");
    expect(currentMotionMode(false)).toBe("full");
  });
});

describe("RiseIn", () => {
  function renderRise(motion: ArrivalMotion | null) {
    return render(
      <RiseIn motion={motion} delay={riseDelay(1)}>
        <Text testID="content">내용</Text>
      </RiseIn>
    );
  }

  it("도착 연출이 없으면(처음부터 보임) 그대로 보인다", async () => {
    await renderRise(null);
    const wrapper = screen.getByTestId("content").parent!;
    expect(styleOf(wrapper).opacity).toBe(1);
    expect(translateYOf(wrapper)).toBeUndefined();
  });

  // 2026-12-01 2차 촬영: 투명(0)하게 기다리면 도착 순간 말풍선 아래가 비어 보여, 흐리게(0.3) 자리에 둔다
  it("움직임이면 아래에서 흐리게 기다렸다가 차례가 되면 올라오며 또렷해진다(빈 자리로 보이지 않음)", async () => {
    await renderRise(full);
    const wrapper = () => screen.getByTestId("content").parent!;
    expect(styleOf(wrapper()).opacity).toBe(0.3);
    expect(translateYOf(wrapper())).toBe(12);

    await advance(riseDelay(1) + 400);
    expect(styleOf(wrapper()).opacity).toBe(1);
    expect(translateYOf(wrapper())).toBe(0);
  });

  it("동작 줄이기면 올라오지 않고 페이드만 한다", async () => {
    await renderRise(fade);
    const wrapper = () => screen.getByTestId("content").parent!;
    expect(styleOf(wrapper()).opacity).toBe(0.3);
    expect(translateYOf(wrapper())).toBeUndefined();
    await advance(300);
    expect(styleOf(wrapper()).opacity).toBe(1);
  });

  it("키보드가 올라와 있으면 움직이지 않고 바로 보인다", async () => {
    await renderRise(none);
    const wrapper = screen.getByTestId("content").parent!;
    expect(styleOf(wrapper).opacity).toBe(1);
    expect(translateYOf(wrapper)).toBeUndefined();
  });

  it("같은 도착은 한 번만 연출한다(다시 그려져도 다시 숨기지 않는다)", async () => {
    const view = await renderRise(full);
    await advance(1000);
    await view.rerender(
      <RiseIn motion={full} delay={riseDelay(1)}>
        <Text testID="content">내용</Text>
      </RiseIn>
    );
    expect(styleOf(screen.getByTestId("content").parent!).opacity).toBe(1);
  });
});

describe("BubbleSwap", () => {
  it("움직임이면 눌린 모양(세로로 줄어듦)에서 시작해 제 크기로 돌아온다", async () => {
    await render(
      <BubbleSwap motion={full}>
        <Text testID="bubble">미션</Text>
      </BubbleSwap>
    );
    const wrapper = () => screen.getByTestId("bubble").parent!;
    const scaleY = () => styleOf(wrapper()).transform?.find((item) => "scaleY" in item)?.scaleY;
    expect(scaleY()).toBeCloseTo(0.88);
    await advance(800);
    expect(scaleY()).toBe(1);
  });

  it("동작 줄이기면 모양은 그대로 두고 페이드만 한다", async () => {
    await render(
      <BubbleSwap motion={fade}>
        <Text testID="bubble">미션</Text>
      </BubbleSwap>
    );
    expect(styleOf(screen.getByTestId("bubble").parent!).transform).toBeUndefined();
  });
});

describe("CheckDraw", () => {
  it("움직임이면 작게 기울어 있다가 그려지고, 연출이 없으면 그대로 보인다", async () => {
    const view = await render(
      <CheckDraw motion={full} delay={0}>
        <View />
      </CheckDraw>
    );
    const scale = () =>
      styleOf(screen.getByTestId("previous-mission-check")).transform?.find((item) => "scale" in item)?.scale;
    expect(scale()).toBeCloseTo(0.2);
    await advance(600);
    expect(scale()).toBe(1);

    await view.rerender(
      <CheckDraw motion={null} delay={0}>
        <View />
      </CheckDraw>
    );
    expect(styleOf(screen.getByTestId("previous-mission-check")).opacity).toBe(1);
  });
});

describe("useHighlighterSweep", () => {
  function Probe({ motion, total }: { motion: ArrivalMotion | null; total: number }) {
    const drawn = useHighlighterSweep(total, motion, 100);
    return <Text testID="drawn">{String(drawn)}</Text>;
  }
  const drawn = () => screen.getByTestId("drawn").props.children as string;

  it("움직임이면 0에서 시작해 앞 글자부터 차례로 칠하고, 끝나면 전부 칠한다", async () => {
    await render(<Probe motion={full} total={10} />);
    expect(drawn()).toBe("0");
    await advance(100 + 60);
    const middle = Number(drawn());
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(10);
    await advance(400);
    expect(drawn()).toBe("Infinity");
  });

  it("동작 줄이기·키보드·연출 없음이면 처음부터 전부 칠해 둔다", async () => {
    for (const motion of [fade, none, null]) {
      const view = await render(<Probe motion={motion} total={10} />);
      expect(drawn()).toBe("Infinity");
      await view.unmount();
    }
  });
});

describe("MascotBubble 얼굴 움직임", () => {
  const rotateOf = () =>
    styleOf(screen.getByTestId("bubble-face", { includeHiddenElements: true })).transform?.find((item) => "rotate" in item)
      ?.rotate;
  const translateOf = () =>
    styleOf(screen.getByTestId("bubble-face", { includeHiddenElements: true })).transform?.find(
      (item) => "translateY" in item
    )?.translateY;

  it("기다리는 동안 얼굴이 갸웃한다", async () => {
    setCardIdleMotionAllowed(true);
    await render(
      <MascotBubble testID="bubble" waiting>
        <Text>기다리는 중</Text>
      </MascotBubble>
    );
    await flush();
    await advance(150);
    expect(rotateOf()).not.toBe("0deg");
  });

  it("동작 줄이기면 갸웃하지 않는다", async () => {
    setCardIdleMotionAllowed(true);
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    await render(
      <MascotBubble testID="bubble" waiting>
        <Text>기다리는 중</Text>
      </MascotBubble>
    );
    await flush();
    await advance(150);
    expect(rotateOf()).toBe("0deg");
  });

  it("키보드가 올라와 있으면 갸웃하지 않는다", async () => {
    setCardIdleMotionAllowed(true);
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    await render(
      <MascotBubble testID="bubble" waiting>
        <Text>기다리는 중</Text>
      </MascotBubble>
    );
    await flush();
    await advance(150);
    expect(rotateOf()).toBe("0deg");
  });

  it("좋은 소식이면 한 번 폴짝 뛰고(움직임일 때만) 제자리로 돌아온다", async () => {
    const view = await render(
      <MascotBubble testID="bubble" hop={{ motion: full, delay: 0 }}>
        <Text>잘했어요</Text>
      </MascotBubble>
    );
    await advance(100);
    expect(translateOf()).toBeLessThan(0);
    await advance(600);
    expect(translateOf()).toBeCloseTo(0);
    await view.unmount();

    await render(
      <MascotBubble testID="bubble" hop={{ motion: fade, delay: 0 }}>
        <Text>잘했어요</Text>
      </MascotBubble>
    );
    await advance(100);
    expect(translateOf()).toBeCloseTo(0);
  });
});

describe("animateLayoutChange: 눌러서 늘고 줄 때 다음 화면 반영을 네이티브로 부드럽게", () => {
  it("움직임이면 0.2~0.4초 LayoutAnimation을 건다", () => {
    setReduceMotionForTest(false);
    const configure = jest.spyOn(LayoutAnimation, "configureNext").mockImplementation(() => undefined);
    animateLayoutChange();
    expect(configure).toHaveBeenCalledTimes(1);
    const config = configure.mock.calls[0][0];
    expect(config.duration).toBeGreaterThanOrEqual(200);
    expect(config.duration).toBeLessThanOrEqual(400);
    expect(config.update).toBeDefined();
  });

  it("동작 줄이기(또는 아직 모름)면 걸지 않아 바로 바뀐다", () => {
    const configure = jest.spyOn(LayoutAnimation, "configureNext").mockImplementation(() => undefined);
    setReduceMotionForTest(true);
    animateLayoutChange();
    setReduceMotionForTest(null);
    animateLayoutChange();
    expect(configure).not.toHaveBeenCalled();
  });
});

describe("useShake: 빈 답 오류의 좌우 흔들림", () => {
  function ShakeBox({ signal }: { signal: number }) {
    const translateX = useShake(signal);
    return <Animated.View testID="shake-box" style={{ transform: [{ translateX }] }} />;
  }
  const translateXOf = () => styleOf(screen.getByTestId("shake-box")).transform?.find((item) => "translateX" in item)?.translateX;

  it("신호가 커질 때마다 한 번 좌우로 흔들고(0.2~0.4초, 네이티브) 제자리로 돌아온다", async () => {
    setReduceMotionForTest(false);
    const view = await render(<ShakeBox signal={0} />);
    expect(translateXOf()).toBe(0);
    await view.rerender(<ShakeBox signal={1} />);
    await advance(60);
    expect(Math.abs(Number(translateXOf()))).toBeGreaterThan(0);
    const total = timings.reduce((sum, config) => sum + config.duration!, 0);
    expect(total).toBeGreaterThanOrEqual(200);
    expect(total).toBeLessThanOrEqual(400);
    expect(timings.every((config) => config.useNativeDriver === true)).toBe(true);
    await advance(600);
    expect(translateXOf()).toBeCloseTo(0);
  });

  it("같은 신호로 다시 그려도, 동작 줄이기에서도 흔들지 않는다", async () => {
    setReduceMotionForTest(false);
    const view = await render(<ShakeBox signal={0} />);
    await view.rerender(<ShakeBox signal={0} />);
    expect(timings).toHaveLength(0);
    setReduceMotionForTest(true);
    await view.rerender(<ShakeBox signal={1} />);
    expect(timings).toHaveLength(0);
  });
});
