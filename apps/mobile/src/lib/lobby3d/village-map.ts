import type { VillageData, VillagePoint } from "./village";
import { ISLAND_MAX_SHORE, islandZoneAt } from "./village-island";

// A square, north-up viewport in world tiles, including a small rim of water.
export function villageMapViewport(data: VillageData) {
  const { x, z } = data.layout.boundary;
  const radius = ISLAND_MAX_SHORE + 2;
  return { left: x - radius, top: z - radius, span: radius * 2 };
}

type Viewport = ReturnType<typeof villageMapViewport>;

export function projectVillagePoint(view: Viewport, point: VillagePoint, size: number) {
  return { left: (point.x - view.left) * size / view.span, top: (point.z - view.top) * size / view.span };
}

export function buildVillageMap(data: VillageData, size: number, rows: number) {
  const view = villageMapViewport(data);
  const cell = size / rows;
  const terrain = [];
  // Draw contiguous strips of the same surface using the 3D island's shoreline sampler.
  for (let row = 0; row < rows; row++) {
    const z = view.top + (row + 0.5) * view.span / rows;
    let start = 0;
    let surface: ReturnType<typeof islandZoneAt> = "sea";
    for (let col = 0; col <= rows; col++) {
      const x = view.left + (col + 0.5) * view.span / rows;
      const next = col === rows ? "sea" : islandZoneAt(x, z, data.layout.boundary);
      if (surface === next) continue;
      if (surface !== "sea") terrain.push({ surface, left: start * cell, top: row * cell, width: (col - start) * cell, height: cell });
      start = col;
      surface = next;
    }
  }
  const rect = ([x, z, endX, endZ]: readonly number[]) => ({
    ...projectVillagePoint(view, { x, z }, size), width: (endX - x) * size / view.span, height: (endZ - z) * size / view.span
  });
  const { x, z, radius } = data.layout.fountain;
  // 중앙 광장 돌 포장(둥근 사각형). 흙길 위, 분수·건물 아래에 그린다
  const plaza = { ...rect(data.layout.plaza.rect), borderRadius: data.layout.plaza.corner * size / view.span };
  return {
    view, terrain, roads: data.layout.paths.map(rect), plaza,
    fountain: rect([x - radius, z - radius, x + radius, z + radius]),
    buildings: data.buildings.map(({ id, label, rect: footprint }) => ({ id, label, ...rect(footprint) }))
  };
}
