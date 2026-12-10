import type { VillageData, VillagePoint } from "./village";
import { ISLAND_MAX_SHORE, islandExtent, islandZoneAt, type IslandZone } from "./village-island";

/** 지도 땅 칠: 풀밭·모래사장(바다는 바탕색)과 강·연못 물, 해안 바위. */
export type VillageMapSurface = Exclude<IslandZone, "sea"> | "river" | "rock";

/** 지도 한 점의 땅. 바다는 "sea"(바탕색으로 비워 둔다). 바다에 반쯤 잠긴 해안 바위는 바위로 그린다. */
export function villageMapSurfaceAt(data: VillageData, x: number, z: number): VillageMapSurface | "sea" {
  const zone = data.island ? islandZoneAt(x, z, data.shape) : "grass";
  const terrain = data.terrain;
  if (terrain?.rockAt(x, z)) return "rock";
  if (zone === "sea") return "sea";
  if (terrain && (terrain.terraces?.waterAt(x, z) || terrain.waterDepth(x, z) > 0)) return "river";
  return zone;
}

// A square, north-up viewport in world tiles, including a small rim of water.
// 동물의 숲식 시드 섬(둥근 사각형·반도)은 해안선이 가장 멀리 나가는 곳과 남쪽 부두 끝까지 덮는다.
export function villageMapViewport(data: VillageData) {
  const { x, z } = data.layout.boundary;
  const pier = data.terrain?.spec.pier?.rect;
  const pierReach = pier ? Math.max(Math.abs(pier[3] - z), Math.abs(pier[0] - x), Math.abs(pier[2] - x)) : 0;
  const radius = Math.max(data.shape.spec ? islandExtent(data.shape).maxShore : ISLAND_MAX_SHORE, pierReach) + 2;
  return { left: x - radius, top: z - radius, span: radius * 2 };
}

type Viewport = ReturnType<typeof villageMapViewport>;

export function projectVillagePoint(view: Viewport, point: VillagePoint, size: number) {
  return { left: (point.x - view.left) * size / view.span, top: (point.z - view.top) * size / view.span };
}

export function buildVillageMap(data: VillageData, size: number, rows: number) {
  const view = villageMapViewport(data);
  const cell = size / rows;
  const terrain: { surface: VillageMapSurface; left: number; top: number; width: number; height: number }[] = [];
  // Draw contiguous strips of the same surface using the 3D island's shoreline sampler.
  for (let row = 0; row < rows; row++) {
    const z = view.top + (row + 0.5) * view.span / rows;
    let start = 0;
    let surface: VillageMapSurface | "sea" = "sea";
    for (let col = 0; col <= rows; col++) {
      const x = view.left + (col + 0.5) * view.span / rows;
      const next = col === rows ? "sea" : villageMapSurfaceAt(data, x, z);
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
  const spec = data.terrain?.spec;
  return {
    view, terrain, roads: data.layout.paths.map(rect), plaza,
    fountain: rect([x - radius, z - radius, x + radius, z + radius]),
    // 나무 다리(강을 건너는 판)와 남쪽 부두: 흙길·강 위, 건물 아래에 그린다
    bridges: (spec?.bridges ?? []).map((b) => ({ axis: b.axis, ...rect(b.rect) })),
    pier: spec?.pier ? rect(spec.pier.rect) : null,
    buildings: data.buildings.map(({ id, label, rect: footprint }) => ({ id, label, ...rect(footprint) }))
  };
}
