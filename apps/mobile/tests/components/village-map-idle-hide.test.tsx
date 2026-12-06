import { Animated } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import { ActivityHudProvider, HudEdge, type HudActivity } from "@/components/lobby3d/screen/activity-hud";
import { VillageMapHud } from "@/components/lobby3d/screen/village-map";
import { createStore } from "@/components/lobby3d/screen/store";
import { LobbySim } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

it.each([false, true])("실제 Animated 타이밍에서도 멈추면 미니맵이 사라진다 (동작 줄이기 %s)", async reduceMotion => {
  jest.useFakeTimers();
  const activity = createStore<HudActivity>("idle");
  const sim = new LobbySim();
  const mini = () => screen.queryByTestId("village-minimap", { includeHiddenElements: true });
  const icon = () => screen.queryByRole("button", { name: "마을 지도 열기" });
  try {
    await render(<ActivityHudProvider activity={activity} enabled reduceMotion={reduceMotion}>
      <HudEdge testID="fixed" edge="right" />
      <VillageMapHud data={DEFAULT_VILLAGE_DATA} sim={sim} frame={{ current: null }} iconTop={100} open={false}
        reduceMotion={reduceMotion} onOpen={jest.fn()} onClose={jest.fn()} onWalk={jest.fn()} />
    </ActivityHudProvider>);
    for (let round = 0; round < 3; round++) {
      await act(() => activity.set("walking"));
      await act(() => { jest.advanceTimersByTime(600); });
      expect(mini()).toBeTruthy();
      await act(() => activity.set("idle"));
      await act(() => { jest.advanceTimersByTime(400); });
      await act(() => { jest.advanceTimersByTime(600); });
      expect(mini()).toBeNull();
      expect(icon()).toBeTruthy();
    }
  } finally {
    jest.useRealTimers();
  }
});

it("걷다가 busy를 거쳐 멈춰도(접히는 중에 미니맵이 해제돼도) 미니맵이 남지 않는다", async () => {
  jest.useFakeTimers();
  const activity = createStore<HudActivity>("idle");
  const sim = new LobbySim();
  const mini = () => screen.queryByTestId("village-minimap", { includeHiddenElements: true });
  const icon = () => screen.queryByRole("button", { name: "마을 지도 열기" });
  try {
    await render(<ActivityHudProvider activity={activity} enabled reduceMotion={false}>
      <VillageMapHud data={DEFAULT_VILLAGE_DATA} sim={sim} frame={{ current: null }} iconTop={100} open={false}
        reduceMotion={false} onOpen={jest.fn()} onClose={jest.fn()} onWalk={jest.fn()} />
    </ActivityHudProvider>);
    // 멈추는 순간 걷기가 busy(남은 속도)로 바뀌고 미니맵은 접히는 도중에 내려간다.
    for (const wait of [0, 90, 600]) {
      await act(() => activity.set("walking"));
      await act(() => { jest.advanceTimersByTime(wait || 600); });
      await act(() => activity.set("busy"));
      await act(() => { jest.advanceTimersByTime(wait); });
      await act(() => activity.set("idle"));
      await act(() => { jest.advanceTimersByTime(400); });
      await act(() => { jest.advanceTimersByTime(600); });
      expect(mini()).toBeNull();
      expect(icon()).toBeTruthy();
    }
  } finally {
    jest.useRealTimers();
  }
});
