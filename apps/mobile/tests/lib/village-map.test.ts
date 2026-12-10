/** @jest-environment node */
import { buildVillageData } from "@/lib/lobby3d/village";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { buildVillageMap, projectVillagePoint, villageMapSurfaceAt } from "@/lib/lobby3d/village-map";
import { islandZoneAt } from "@/lib/lobby3d/village-island";

it("같은 축척으로 시드별 건물·흙길·광장 분수와 해안선을 투영한다", () => {
  const maps = [1, 0xffffffff].map(seed => {
    const data = buildVillageData(generateVillageLayout(seed, 1));
    const size = 360;
    const map = buildVillageMap(data, size, 64);
    const scale = size / map.view.span;
    expect(projectVillagePoint(map.view, data.layout.boundary, size)).toEqual({ left: size / 2, top: size / 2 });
    expect(map.buildings).toHaveLength(data.buildings.length);
    for (const [i, building] of data.buildings.entries()) {
      const [x, z, x1, z1] = building.rect;
      expect(map.buildings[i]).toMatchObject({ id: building.id, label: building.label, ...projectVillagePoint(map.view, { x, z }, size) });
      expect(map.buildings[i].width).toBeCloseTo((x1 - x) * scale);
      expect(map.buildings[i].height).toBeCloseTo((z1 - z) * scale);
    }
    expect(map.roads).toHaveLength(data.layout.paths.length);
    for (const [i, [x, z]] of data.layout.paths.entries()) {
      expect(map.roads[i]).toMatchObject(projectVillagePoint(map.view, { x, z }, size));
    }
    const center = projectVillagePoint(map.view, data.layout.fountain, size);
    expect(map.fountain.left + map.fountain.width / 2).toBeCloseTo(center.left);
    expect(map.fountain.top + map.fountain.height / 2).toBeCloseTo(center.top);
    for (const strip of map.terrain) {
      for (let offset = map.view.span / 128; offset < strip.width / scale; offset += map.view.span / 64) {
      const x = map.view.left + strip.left / scale + offset;
      const z = map.view.top + (strip.top + strip.height / 2) / scale;
      // 2026-12-06 시드 섬: 풀밭·모래에 강·연못(river)·해안 바위(rock)도 칠한다(지도 칠 규칙 villageMapSurfaceAt)
      expect(strip.surface).toBe(villageMapSurfaceAt(data, x, z));
      if (strip.surface === "grass" || strip.surface === "sand") expect(strip.surface).toBe(islandZoneAt(x, z, data.shape));
      }
    }
    return map;
  });
  expect(maps[0].buildings).not.toEqual(maps[1].buildings);
  expect(maps[0].roads).not.toEqual(maps[1].roads);
});

it("지도에 가운데 돌 포장 광장(둥근 사각형)과 그 북쪽 마을 시청이 건물 열한 채와 함께 잘리지 않고 그려진다", () => {
  const data = buildVillageData(generateVillageLayout(7, 1));
  const size = 360;
  const map = buildVillageMap(data, size, 64);
  const scale = size / map.view.span;
  const [x, z, x1, z1] = data.layout.plaza.rect;
  expect(map.plaza).toMatchObject(projectVillagePoint(map.view, { x, z }, size));
  expect(map.plaza.width).toBeCloseTo((x1 - x) * scale);
  expect(map.plaza.height).toBeCloseTo((z1 - z) * scale);
  expect(map.plaza.borderRadius).toBeCloseTo(data.layout.plaza.corner * scale);
  // 광장은 지도 한가운데에 있고 지도 안쪽에 온전히 든다
  expect(map.plaza.left).toBeGreaterThan(0);
  expect(map.plaza.top + map.plaza.height).toBeLessThan(size);
  expect(map.plaza.left + map.plaza.width / 2).toBeCloseTo(size / 2);
  // 시청은 건물 핀 가운데 하나(건물 열한 채 다음, 12번째 핀)이고, 광장 바로 위에 붙는다. 인테리어 공방(2026-12-06)도 핀이 있다
  expect(map.buildings.map((b) => b.id)).toHaveLength(12);
  expect(map.buildings.find((b) => b.id === "interiorShop")?.label).toBe("인테리어 공방");
  const hall = map.buildings.find((b) => b.id === "townHall")!;
  expect(hall.label).toBe("마을 시청");
  expect(hall.top + hall.height).toBeCloseTo(map.plaza.top);
  for (const b of map.buildings) {
    expect(b.left).toBeGreaterThan(0);
    expect(b.top).toBeGreaterThan(0);
    expect(b.left + b.width).toBeLessThan(size);
    expect(b.top + b.height).toBeLessThan(size);
  }
});
