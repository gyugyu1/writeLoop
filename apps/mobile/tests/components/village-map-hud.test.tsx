import { Profiler } from "react";
import { Animated, StyleSheet } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import { ActivityHudProvider, HudEdge, type HudActivity } from "@/components/lobby3d/screen/activity-hud";
import { VillageMapHud } from "@/components/lobby3d/screen/village-map";
import { createStore } from "@/components/lobby3d/screen/store";
import { LobbySim } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

it.each([false, true])("이동 프레임은 렌더 없이 마커만 옮기고 HUD 복귀를 공유한다 (동작 줄이기 %s)", async reduceMotion => {
  jest.useFakeTimers();
  const timing = jest.spyOn(Animated, "timing").mockImplementation((value, config) => ({
    start: done => {
      (value as Animated.Value).setValue(Number(config.toValue));
      done?.({ finished: true });
    }, stop: jest.fn(), reset: jest.fn()
  }));
  const sim = new LobbySim();
  const activity = createStore<HudActivity>("idle");
  const frame: { current: (() => void) | null } = { current: null };
  const commit = jest.fn();
  const update = jest.spyOn(Animated.Value.prototype, "setValue");
  const mini = () => screen.queryByTestId("village-minimap", { includeHiddenElements: true });
  const icon = () => screen.queryByRole("button", { name: "마을 지도 열기" });
  const hud = () => screen.getByTestId("fixed", { includeHiddenElements: true }).props.pointerEvents;
  try {
    const mounted = await render(<ActivityHudProvider activity={activity} enabled reduceMotion={reduceMotion}>
      <HudEdge testID="fixed" edge="right" />
      <Profiler id="map" onRender={commit}>
        <VillageMapHud data={DEFAULT_VILLAGE_DATA} sim={sim} frame={frame} iconTop={100} open={false}
          reduceMotion={reduceMotion} onOpen={jest.fn()} onClose={jest.fn()} onWalk={jest.fn()} />
      </Profiler>
    </ActivityHudProvider>);
    expect(icon()).toBeTruthy();
    await act(() => activity.set("walking"));
    expect(mini()?.props.pointerEvents).toBe("none");
    expect(icon()).toBeNull();
    expect(hud()).toBe("none");
    const style = StyleSheet.flatten(mini()!.props.style);
    expect(style.opacity).toBe(1);
    expect(Boolean(style.transform)).toBe(!reduceMotion);
    expect(timing.mock.calls.every(([, config]) => config.useNativeDriver)).toBe(true);
    commit.mockClear();
    update.mockClear();
    // Each callback is the same subscriber the canvas calls after updating the sim.
    for (let i = 0; i < 60; i++) {
      await act(() => { sim.x += 0.1; sim.z += 0.05; frame.current!(); });
    }
    expect(update).toHaveBeenCalledTimes(120);
    expect(commit).not.toHaveBeenCalled();
    await act(() => { activity.set("idle"); jest.advanceTimersByTime(399); });
    expect(mini()).toBeTruthy();
    expect(icon()).toBeNull();
    await act(() => { activity.set("walking"); jest.advanceTimersByTime(500); });
    expect(mini()).toBeTruthy();
    expect(hud()).toBe("none");
    await act(() => { activity.set("idle"); jest.advanceTimersByTime(400); });
    expect(mini()).toBeNull();
    expect(icon()).toBeTruthy();
    expect(hud()).toBe("box-none");
    await act(() => activity.set("walking"));
    await act(() => activity.set("busy"));
    expect(mini()).toBeNull();
    expect(icon()).toBeNull();
    await act(() => activity.set("idle"));
    await mounted.unmount();
    expect(frame.current).toBeNull();
    jest.advanceTimersByTime(500);
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
});
