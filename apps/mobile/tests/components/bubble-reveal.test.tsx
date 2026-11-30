// 첫 작성에서 제출하는 순간 나타나는 기다림 말풍선 칸(2026-11-30, 2026-12-01 끊김 고침).
// 높이를 JS로 재고 움직이면 제출 순간 JS가 바빠 끊겨 보여서, 말풍선 자리는 처음부터 제 높이로 잡고
// 나타남·사라짐과 아래 내용이 내려가는 것은 네이티브 LayoutAnimation이 맡는다. 동작 줄이기면 페이드만 한다(네이티브).
import { Animated, LayoutAnimation, StyleSheet, Text } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import BubbleReveal, { animateBubbleReveal } from "@/components/stamp-card/bubble-reveal";

function reveal(visible: boolean, reduceMotion: boolean | null) {
  return (
    <BubbleReveal visible={visible} reduceMotion={reduceMotion}>
      <Text testID="content">기다리는 중</Text>
    </BubbleReveal>
  );
}

function wrapperStyle() {
  return StyleSheet.flatten(screen.getByTestId("bubble-reveal").props.style) as Record<string, unknown>;
}

let timings: Animated.TimingAnimationConfig[] = [];

beforeEach(() => {
  jest.useFakeTimers();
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
});

describe("animateBubbleReveal", () => {
  it("움직임이면 다음 화면 반영을 네이티브로 움직인다: 말풍선은 투명에서 나타나고 아래 내용은 새 자리로 미끄러진다", () => {
    const configure = jest.spyOn(LayoutAnimation, "configureNext").mockImplementation(() => undefined);
    animateBubbleReveal("enter", false);
    expect(configure).toHaveBeenCalledTimes(1);
    const config = configure.mock.calls[0][0];
    expect(config.duration).toBeGreaterThanOrEqual(200);
    expect(config.duration).toBeLessThanOrEqual(400);
    expect(config.create?.property).toBe(LayoutAnimation.Properties.opacity);
    expect(config.update).toBeDefined();

    animateBubbleReveal("leave", false);
    expect(configure).toHaveBeenCalledTimes(2);
    expect(configure.mock.calls[1][0].delete?.property).toBe(LayoutAnimation.Properties.opacity);
  });

  it("동작 줄이기(또는 아직 모름)면 움직이지 않는다", () => {
    const configure = jest.spyOn(LayoutAnimation, "configureNext").mockImplementation(() => undefined);
    animateBubbleReveal("enter", true);
    animateBubbleReveal("leave", null);
    expect(configure).not.toHaveBeenCalled();
  });
});

describe("BubbleReveal", () => {
  it("숨긴 채로 시작하면 아무것도 그리지 않는다", async () => {
    await render(reveal(false, false));
    expect(screen.queryByTestId("content", { includeHiddenElements: true })).toBeNull();
  });

  it("움직임이면 나타날 때 높이를 재거나 접어 두지 않고 처음부터 제 자리로 그린다(움직임은 네이티브가 맡음)", async () => {
    const view = await render(reveal(false, false));
    await view.rerender(reveal(true, false));

    expect(screen.getByTestId("content")).toBeOnTheScreen();
    const style = wrapperStyle();
    expect(style.opacity).toBe(1);
    expect(style).not.toHaveProperty("height");
    expect(style).not.toHaveProperty("overflow");
    expect(style).not.toHaveProperty("marginTop");
    // JS로 돌리는 움직임이 없다
    expect(timings).toHaveLength(0);
  });

  it("동작 줄이기면 자리를 바로 잡고 투명에서 페이드만 하며, 페이드는 네이티브로 돌린다", async () => {
    const view = await render(reveal(false, true));
    await view.rerender(reveal(true, true));

    expect(wrapperStyle().opacity).toBe(0);
    expect(wrapperStyle()).not.toHaveProperty("height");
    expect(timings).toHaveLength(1);
    expect(timings[0].useNativeDriver).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(wrapperStyle().opacity).toBe(1);
  });

  it("처음부터 보이면 움직이지 않고 그대로 그린다", async () => {
    await render(reveal(true, true));
    expect(wrapperStyle().opacity).toBe(1);
    expect(timings).toHaveLength(0);
  });

  it("숨기면 바로 그리지 않는다(사라지는 움직임은 네이티브가 맡음)", async () => {
    const view = await render(reveal(true, false));
    await view.rerender(reveal(false, false));
    expect(screen.queryByTestId("content", { includeHiddenElements: true })).toBeNull();
  });
});
