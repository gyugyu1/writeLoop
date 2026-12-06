import { useState } from "react";
import { Dimensions, StyleSheet } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { ActivityHudProvider, type HudActivity } from "@/components/lobby3d/screen/activity-hud";
import { VillageMapHud } from "@/components/lobby3d/screen/village-map";
import { createStore } from "@/components/lobby3d/screen/store";
import { findPath, LobbySim } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA, type VillageBuildingId } from "@/lib/lobby3d/village";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

// 2026-12-06 동물의 숲식 시드 섬: 마을 지도(미니맵·길찾기 지도)에 강·연못, 나무 다리, 남쪽 부두가 그려지고,
// 강 건너 건물 핀을 누르면 그 건물로 걸어가며 그 길은 다리를 건넌다.

const data = DEFAULT_VILLAGE_DATA;
const terrain = data.terrain!;

function MapScreen({ onWalk }: { onWalk: (id: VillageBuildingId) => void }) {
  const [open, setOpen] = useState(false);
  const activity = createStore<HudActivity>("idle");
  return <ActivityHudProvider activity={activity} enabled reduceMotion>
    <VillageMapHud data={data} sim={new LobbySim()} frame={{ current: null }} iconTop={100} open={open}
      reduceMotion onOpen={() => setOpen(true)} onClose={() => setOpen(false)} onWalk={onWalk} />
  </ActivityHudProvider>;
}

it("지도에 나무 다리(강을 건너는 쪽 양옆 난간 선)와 남쪽 부두가 그려지고, 강 건너 건물 핀을 누르면 다리를 건너 걸어간다", async () => {
  const window = { ...Dimensions.get("window"), width: 390, height: 844 };
  const dimensions = jest.spyOn(Dimensions, "get").mockReturnValue(window);
  const onWalk = jest.fn();
  try {
    await render(<MapScreen onWalk={onWalk} />);
    await fireEvent.press(screen.getByRole("button", { name: "마을 지도 열기" }));
    terrain.spec.bridges.forEach((bridge, i) => {
      const style = StyleSheet.flatten(screen.getByTestId(`village-map-bridge-${i}`).props.style);
      expect(style.backgroundColor).toBe("#B07A45");
      // 건너는 방향(x면 동서)과 나란한 양옆에 난간 선이 있다
      if (bridge.axis === "x") expect(style.borderTopWidth).toBe(1);
      else expect(style.borderLeftWidth).toBe(1);
      expect(style.width).toBeGreaterThan(0);
      expect(style.height).toBeGreaterThan(0);
    });
    expect(screen.queryByTestId(`village-map-bridge-${terrain.spec.bridges.length}`)).toBeNull();
    const pier = StyleSheet.flatten(screen.getByTestId("village-map-pier").props.style);
    // 부두는 남쪽(+z, 지도 아래쪽)으로 길다
    expect(pier.height).toBeGreaterThan(pier.width);

    // 집 앞에서 가는 길이 나무 다리를 건너는 건물(강 건너 건물)을 찾아 핀을 누른다
    const crosses = (id: VillageBuildingId) => {
      const path = findPath(data.start, data.places[id].approach, data.solidTiles, data.size);
      if (!path) return false;
      const points = [data.start, ...path];
      return points.slice(1).some((p, k) => Array.from({ length: 21 }, (_, s) => s / 20)
        .some((t) => terrain.bridgeAt(points[k].x + (p.x - points[k].x) * t, points[k].z + (p.z - points[k].z) * t) !== null));
    };
    const across = data.buildings.find((b) => crosses(b.id));
    expect(across).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`map-pin-${across!.id}`));
    expect(onWalk).toHaveBeenLastCalledWith(across!.id);
  } finally {
    dimensions.mockRestore();
  }
}, 30000);
