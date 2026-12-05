/** @jest-environment node */
import { buildVillageData } from "@/lib/lobby3d/village";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { buildVillageMap, projectVillagePoint } from "@/lib/lobby3d/village-map";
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
      const x = map.view.left + (strip.left + strip.width / 2) / scale;
      const z = map.view.top + (strip.top + strip.height / 2) / scale;
      expect(strip.surface).toBe(islandZoneAt(x, z, data.layout.boundary));
    }
    return map;
  });
  expect(maps[0].buildings).not.toEqual(maps[1].buildings);
  expect(maps[0].roads).not.toEqual(maps[1].roads);
});
