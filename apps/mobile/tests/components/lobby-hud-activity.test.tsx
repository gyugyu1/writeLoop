import { act, render, screen } from "@testing-library/react-native";
import { Animated, StyleSheet } from "react-native";
import { ActivityHudProvider, HudEdge, type HudActivity } from "@/components/lobby3d/screen/activity-hud";
import { createStore } from "@/components/lobby3d/screen/store";
import { LobbySim } from "@/lib/lobby3d/engine";

const edges = ["top", "right", "bottom"] as const;
const edge = (id: string) => screen.getByTestId(id, { includeHiddenElements: true });

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("앉아서 가구를 사용하는 구간과 바닥에 앉아 쉬는 자세를 구분한다", () => {
  const sim = new LobbySim();
  expect(sim.hasPlayerActivity(0)).toBe(false);
  sim.startScene("desk", 0);
  for (let ms = 50; ms <= 2000; ms += 50) sim.update(0.05, ms);
  expect(sim.scene?.phase).toBe("hold");
  expect(sim.hasPlayerActivity(2000)).toBe(true);
  sim.endScene();
  expect(sim.hasPlayerActivity(2050)).toBe(true);
  for (let ms = 2050; ms <= 4000; ms += 50) sim.update(0.05, ms);
  expect(sim.hasPlayerActivity(4000)).toBe(false);
  sim.posture = { kind: "sitting-down", t: 0 };
  expect(sim.hasPlayerActivity(4050)).toBe(true);
  sim.posture = { kind: "sitting", t: 0 };
  expect(sim.hasPlayerActivity(5000)).toBe(false);
});

it.each([false, true])("활동 때 한 번 숨고, 다시 움직이면 복귀를 취소한다 (동작 줄이기 %s)", async (reduceMotion) => {
  const activity = createStore<HudActivity>("idle");
  // Jest에는 네이티브 프레임이 없으므로 드라이버가 목표값을 적용하는 부분만 대신한다.
  const timing = jest.spyOn(Animated, "timing").mockImplementation((value, config) => ({
    start: () => (value as Animated.Value).setValue(Number(config.toValue)),
    stop: jest.fn(), reset: jest.fn()
  }));
  const view = await render(
    <ActivityHudProvider activity={activity} enabled reduceMotion={reduceMotion}>
      {edges.map((side) => <HudEdge key={side} edge={side} testID={side} />)}
    </ActivityHudProvider>
  );
  expect(timing).not.toHaveBeenCalled();
  expect(edge("top").props.pointerEvents).toBe("box-none");
  await act(() => { activity.set("busy"); activity.set("busy"); });
  expect(timing).toHaveBeenCalledTimes(1);
  expect(timing.mock.calls[0][1]).toMatchObject({ toValue: 0, duration: 200, useNativeDriver: true });
  await act(() => jest.advanceTimersByTime(220));
  for (const side of edges) {
    expect(edge(side).props).toMatchObject({
      pointerEvents: "none", accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants"
    });
    const style = StyleSheet.flatten(edge(side).props.style);
    expect(style.opacity).toBe(0);
    if (reduceMotion) expect(style.transform).toBeUndefined();
    else expect(style.transform).toEqual(side === "right" ? [{ translateX: 20 }] : [{ translateY: side === "top" ? -20 : 20 }]);
  }
  await act(() => { activity.set("idle"); jest.advanceTimersByTime(399); activity.set("busy"); jest.advanceTimersByTime(500); });
  expect(edge("right").props.pointerEvents).toBe("none");
  expect(timing.mock.calls.some(([, config]) => config.toValue === 1)).toBe(false);
  await act(() => { activity.set("idle"); jest.advanceTimersByTime(399); });
  expect(edge("bottom").props.pointerEvents).toBe("none");
  await act(() => jest.advanceTimersByTime(1));
  expect(timing.mock.calls.at(-1)?.[1]).toMatchObject({ toValue: 1, duration: 300, useNativeDriver: true });
  await act(() => jest.advanceTimersByTime(320));
  for (const side of edges) {
    expect(edge(side).props.pointerEvents).toBe("box-none");
    expect(StyleSheet.flatten(edge(side).props.style).opacity).toBe(1);
  }
  await act(() => { activity.set("busy"); activity.set("idle"); });
  await view.unmount();
  const callsAtUnmount = timing.mock.calls.length;
  // 렌더러가 예약한 정리 작업까지 진행해도 복귀 애니메이션은 시작하지 않는다.
  jest.advanceTimersByTime(500);
  expect(timing).toHaveBeenCalledTimes(callsAtUnmount);
  expect(jest.getTimerCount()).toBe(0);
});
