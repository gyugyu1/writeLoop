import { reachableGoals } from "./engine";
import { buildVillageData, DEFAULT_VILLAGE_LAYOUT, NON_DOOR_PLACE_IDS, type VillageLayout } from "./village";
import { islandGrassDistance } from "./village-island";
import { generateIslandTerrain, islandTerrain, type IslandTerrain, type IslandTerrainSpec } from "./village-terrain";

// 시드 마을 생성기(layoutVersion 1). 같은 시드면 늘 같은 마을이다.
// 마을 가운데의 중앙 광장(plaza)과 그 북쪽 마을 시청(townHall)은 늘 같은 자리이고, 둘레에 여유(PLAZA_MARGIN)를 둔 예약 구역에는 건물을 두지 않는다.
// 2026-12-06 동물의 숲식 시드 지형: 먼저 섬 지형(둥근 사각형 윤곽·반도·만, 하구 두 곳의 강, 연못, 나무 다리 셋, 남쪽 부두, 해안 바위,
// village-terrain)을 정하고, 건물 열한 채를 강·연못·바위·다리·모래사장을 피해 풀밭(광장 둘레 반지름 약 25~44칸)에 섞어 놓는다.
// 건물끼리는 BUILDING_GAP칸 넘게 띄우고(자리가 모자라면 MIN_BUILDING_GAP칸), 문 앞과 다리 양 끝에서 광장 가장자리(또는 먼저 이은 길)까지
// 흙길을 잇고(강은 다리로만 건넌다), 나무(배치 파일 treeKinds 수만큼)를 심는다. 같은 시드의 예전 배치와 다르다(사용자 요청).

type Building = VillageLayout["buildings"][number];
type Rect = Building["rect"];
type Point = readonly [number, number];
const base = DEFAULT_VILLAGE_LAYOUT;
/** 광장·시청 둘레에서 건물(문 앞 두 칸 포함)을 띄울 여유(칸). */
const PLAZA_MARGIN = 5;
/** 건물 땅끼리 띄울 간격(칸). 열한 채 모두 같다. 자리가 모자란 시드는 MIN_BUILDING_GAP까지 줄여 다시 놓는다. */
export const BUILDING_GAP = 10;
export const MIN_BUILDING_GAP = 8;
const plaza: Rect = base.plaza.rect;
const hall: Rect = base.townHall.rect;
const center = base.boundary;
/** 건물·문 앞을 두지 않는 가운데 예약 구역: 광장과 시청을 감싸는 상자에 여유를 더한 것. */
export const VILLAGE_RESERVED: Rect = [
  Math.min(plaza[0], hall[0]) - PLAZA_MARGIN,
  Math.min(plaza[1], hall[1]) - PLAZA_MARGIN,
  Math.max(plaza[2], hall[2]) + PLAZA_MARGIN,
  Math.max(plaza[3], hall[3]) + PLAZA_MARGIN
];
const rock: Rect = [45.1, 11.1, 46.9, 12.9];
/** 건물(문 앞 포함)이 강·연못 물가, 풀밭 가장자리(모래), 다리 끝·바위에서 띄울 거리(칸). */
const WATER_CLEAR = 2.5;
const GRASS_CLEAR = 2;
const BRIDGE_CLEAR = 3;
const ROCK_CLEAR = 1.5;
/** 건물 자리 후보: 광장 가운데에서 이 반지름들의 고리, 고리 둘레 약 2.5칸마다. */
const RINGS = [37.5, 42.75, 48, 53.25, 58.5, 63.75];
const RING_STEP = 2.5;
/** 마을 안 나무를 심는 반지름(시드 마을 경계보다 이만큼 안쪽)과 나무끼리 띄울 거리(칸), 물가에서 띄울 거리(칸). */
const TREE_RADIUS = base.boundary.radius - 1.5;
const TREE_GAP = 3.4;
const TREE_WATER_CLEAR = 1.6;
const doorOffsets: Record<Building["id"], number> = {
  home: 2.5, furnitureShop: 5, clothingShop: 5.2, hairSalon: 3.65, makeupShop: 3.95,
  oliverHouse: 6 * 0.4400070671, hazelHouse: 6 * 0.35017348,
  miloHouse: 6 * 0.5613049541, lunaHouse: 6 * 0.5251424509, kyleHouse: 6 * 0.5391410375,
  // interior-shop.glb 문 가운데 비율(door-manifest.json doorXRatio, 벽 둘레와 외곽 가로가 같다)
  interiorShop: 6 * 0.26113919
};
const directions: Point[] = [[0, -1], [-1, 0], [1, 0], [0, 1]];

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function gap(a: Rect, b: Rect) {
  const dx = Math.max(a[0] - b[2], b[0] - a[2], 0);
  const dz = Math.max(a[1] - b[3], b[1] - a[3], 0);
  return Math.sqrt(dx * dx + dz * dz);
}

function inside(x: number, z: number, radius = base.boundary.radius) {
  return (x - base.boundary.x) ** 2 + (z - base.boundary.z) ** 2 <= radius ** 2;
}

/** 문 앞 두 칸(드나드는 자리). */
const entranceOf = (b: Pick<Building, "door" | "rect">): Rect => [Math.round(b.door) - 1, b.rect[3], Math.round(b.door) + 1, b.rect[3] + 2];

/** 건물 자리 후보(땅 가운데). 차례는 시드가 섞는다. */
const CANDIDATES: Point[] = RINGS.flatMap((r) => {
  const count = Math.round((2 * Math.PI * r) / RING_STEP);
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return [center.x + Math.cos(a) * r, center.z + Math.sin(a) * r] as const;
  });
});

/** 사각형이 지형(강·연못 물가, 모래사장·바다, 다리 끝, 바위)을 피했는지: 1칸 간격 점들로 본다. */
function clearOfTerrain(t: IslandTerrain, [x0, z0, x1, z1]: Rect): boolean {
  for (let x = x0; x <= x1 + 1e-6; x += Math.min(1, x1 - x0 || 1)) {
    for (let z = z0; z <= z1 + 1e-6; z += Math.min(1, z1 - z0 || 1)) {
      if (t.terraces?.reserved(x, z, 2)) return false;
      if (t.waterDepth(x, z) > -WATER_CLEAR) return false;
      if (islandGrassDistance(x, z, t.shape) < GRASS_CLEAR) return false;
      if (t.rockAt(x, z, ROCK_CLEAR)) return false;
    }
  }
  const box: Rect = [x0, z0, x1, z1];
  if (t.spec.bridges.some((b) => gap(b.rect, box) < BRIDGE_CLEAR)) return false;
  return !(t.spec.pier && gap(t.spec.pier.rect, box) < BRIDGE_CLEAR);
}

function placeBuildings(random: () => number, t: IslandTerrain, minGap: number): Building[] | null {
  const slots = shuffle(CANDIDATES, random);
  const buildings: Building[] = [];
  const hillLots = t.spec.terraces?.hillLots;
  for (const original of base.buildings) {
    const lot = hillLots?.[original.id as keyof typeof hillLots];
    if (!lot) continue;
    const [x, z] = lot;
    buildings.push({ ...original, rect: [x, z, x + original.rect[2] - original.rect[0], z + original.rect[3] - original.rect[1]],
      door: x + doorOffsets[original.id] });
  }
  for (const original of base.buildings) {
    if (buildings.some(b => b.id === original.id)) continue;
    const [left, back, right, front] = original.rect;
    const w = right - left;
    const d = front - back;
    for (const [cx, cz] of slots) {
      const x = Math.round(cx - w / 2) || 0;
      const z = Math.round(cz + d / 2) || 0;
      const rect: Rect = [x, Math.round((z - d) * 10) / 10, x + w, z];
      const door = x + doorOffsets[original.id];
      const entrance = entranceOf({ door, rect });
      if ([VILLAGE_RESERVED, rock].some((r) => gap(r, rect) === 0 || gap(r, entrance) === 0)) continue;
      if (buildings.some((b) => gap(rect, b.rect) < minGap || gap(entrance, b.rect) === 0 || gap(rect, entranceOf(b)) === 0)) continue;
      if (!clearOfTerrain(t, rect) || !clearOfTerrain(t, entrance)) continue;
      buildings.push({ ...original, rect, door });
      break;
    }
    if (buildings.at(-1)?.id !== original.id) return null;
  }
  return base.buildings.map(original => buildings.find(b => b.id === original.id)!);
}

/** 다리 양 끝에서 길을 잇기 시작하는 두 칸 붓 자리(왼쪽 위 칸). */
function bridgeEnds(t: IslandTerrain): Point[] {
  return t.spec.bridges.flatMap(({ rect: [x0, z0, x1, z1], axis }) =>
    axis === "x" ? [[x0 - 2, z0 + 1], [x1, z0 + 1]] as Point[] : [[x0 + 1, z0 - 2], [x0 + 1, z1]] as Point[]);
}

// 두 칸 폭 붓으로 찾는다. 붓이 광장(또는 먼저 이은 길)에 닿으면 멈춘다. 광장은 돌 포장이라 길 사각형(paths)에 넣지 않는다.
// 강·연못·바다는 막혀 있어 강 건너 건물로 가는 길은 다리를 지난다. 다리 양 끝에서도 길을 이어 다리가 흙길과 이어진다.
function connectDoors(buildings: Building[], terrain: IslandTerrainSpec): Rect[] | null {
  const layout: VillageLayout = { ...base, buildings, trees: [], paths: [], terrain };
  const { solidTiles, size } = buildVillageData(layout, { decorations: false });
  const t = islandTerrain(terrain, center);
  const { originX: ox, originZ: oz, width, depth } = size;
  const road = new Uint8Array(width * depth);
  const passable = new Uint8Array(width * depth);
  const paths: Rect[] = [];
  function paint([left, back, right, front]: Rect) {
    for (let z = Math.floor(back); z < Math.ceil(front); z++) road.fill(1, (z - oz) * width + Math.floor(left) - ox, (z - oz) * width + Math.ceil(right) - ox);
  }
  // 광장 포장 안쪽(둥근 모서리를 피해 모서리 반지름만큼 줄인 가로·세로 띠)을 길의 뿌리로 둔다
  const [px0, pz0, px1, pz1] = plaza;
  const corner = Math.ceil(base.plaza.corner);
  paint([px0 + corner, pz0, px1 - corner, pz1]);
  paint([px0, pz0 + corner, px1, pz1 - corner]);
  for (let z = 0; z < depth - 1; z++) {
    for (let x = 0; x < width - 1; x++) {
      if (![x, x + 1].some((c) => [z, z + 1].some((r) => solidTiles.has(`${c + ox},${r + oz}`)))) passable[z * width + x] = 1;
    }
  }
  // 길은 모래사장으로 나가지 않는다(풀밭 안)
  for (let z = 0; z < depth; z++) {
    for (let x = 0; x < width; x++) {
      const cx = x + ox + 1, cz = z + oz + 1;
      if (passable[z * width + x] && t.terraces && !t.terraces.canTravel(cx, cz, cx, cz, 1 - 1e-6)) passable[z * width + x] = 0;
      if (passable[z * width + x] && islandGrassDistance(x + ox + 1, z + oz + 1, t.shape) < Math.SQRT2) passable[z * width + x] = 0;
    }
  }
  const starts: Point[] = [
    ...buildings.map((b) => [Math.round(b.door) - 1, b.rect[3]] as const),
    ...bridgeEnds(t),
    ...(terrain.terraces?.inclines ?? []).map(r => [r.x + 1, r.z + 1] as const)
  ];
  for (const [sx, sz] of starts) {
    const start = (sz - oz) * width + sx - ox;
    if (!passable[start]) return null;
    const prev = new Int32Array(width * depth).fill(-1);
    prev[start] = start;
    const queue = [start];
    let end = -1;
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i];
      if (road[at] || road[at + 1] || road[at + width] || road[at + width + 1]) {
        end = at;
        break;
      }
      for (const [dx, dz] of directions) {
        const next = at + dz * width + dx;
        if (passable[next] && prev[next] === -1) {
          prev[next] = at;
          queue.push(next);
        }
      }
    }
    if (end === -1) return null;
    // 곧은 구간을 사각형으로 묶는다(그리기와 나무 둘레 확인에 쓴다)
    let at = end;
    do {
      const tip = at;
      const step = prev[at] - at;
      while (at !== start && prev[at] - at === step) at = prev[at];
      const x = at % width + ox, z = Math.floor(at / width) + oz;
      const tx = tip % width + ox, tz = Math.floor(tip / width) + oz;
      const rect: Rect = [Math.min(x, tx), Math.min(z, tz), Math.max(x, tx) + 2, Math.max(z, tz) + 2];
      paths.push(rect);
      paint(rect);
    } while (at !== start);
  }
  return paths;
}

function plantTrees(buildings: Building[], paths: Rect[], t: IslandTerrain, random: () => number): Point[] | null {
  const reserved = [plaza, hall, ...paths, ...buildings.map((b) => b.rect), ...t.spec.bridges.map((b) => b.rect)];
  const trees: Point[] = [];
  const reach = Math.ceil(TREE_RADIUS);
  const span = reach * 2 * 10;
  for (let i = 0; i < 8000 && trees.length < base.treeKinds.length; i++) {
    const x = center.x - reach + Math.floor(random() * span) / 10;
    const z = center.z - reach + Math.floor(random() * span) / 10;
    if (!inside(x, z, TREE_RADIUS) || trees.some(([tx, tz]) => (x - tx) ** 2 + (z - tz) ** 2 < TREE_GAP ** 2)) continue;
    const crown = (base.treeKinds[trees.length] === "A" ? 0.9 : 0.94) * 1.845;
    if (t.terraces?.reserved(x, z, crown + 2)) continue;
    if (reserved.some((r) => gap([x, z, x, z], r) < crown)) continue;
    // 문 앞 두 칸(드나드는 자리)도 비운다
    if (buildings.some((b) => gap([x, z, x, z], [b.door - 1, b.rect[3], b.door + 1, b.rect[3] + 2]) < crown)) continue;
    if (gap([x - 0.4, z - 0.4, x + 0.4, z + 0.4], rock) === 0) continue;
    // 강·연못 물가, 모래사장, 바위를 피한다
    if (t.waterDepth(x, z) > -TREE_WATER_CLEAR || islandGrassDistance(x, z, t.shape) < 1.5 || t.rockAt(x, z, 1)) continue;
    trees.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
  }
  return trees.length === base.treeKinds.length ? trees : null;
}

/** 다리 판 가운데와 부두 끝·반도 끝(걸어서 닿아야 하는 지형 자리). */
export function terrainGoals(t: IslandTerrain): { x: number; z: number }[] {
  const goals = t.spec.bridges.map(({ rect: [x0, z0, x1, z1] }) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 }));
  for (const r of t.spec.terraces?.inclines ?? []) {
    const dx = Number(r.facing === "east") - Number(r.facing === "west");
    const dz = Number(r.facing === "south") - Number(r.facing === "north");
    for (const d of [-3, 0, 3]) goals.push({ x: r.x + 2 + d * dx, z: r.z + 2 + d * dz });
  }
  const pier = t.spec.pier?.rect;
  if (pier) goals.push({ x: (pier[0] + pier[2]) / 2, z: pier[3] - 0.6 });
  const p = t.spec.shape.peninsula;
  if (p) {
    // 반도 끝 풀밭(끝 둥근 부분 가운데)
    goals.push({ x: t.shape.x + Math.cos(p.angle) * p.reach, z: t.shape.z + Math.sin(p.angle) * p.reach });
  }
  return goals;
}

/** 시드 마을의 장소(우체통·건의 게시판 밖 모두)와 다리·부두·반도 끝에 광장 스폰에서 걸어갈 수 있는지(설 수 없는 자리는 갈 수 없는 것으로 본다). */
function reachable(layout: VillageLayout): boolean {
  const data = buildVillageData(layout);
  const { places, plazaSpawn, size, solidTiles } = data;
  const goals = Object.values(places).filter((place) => !NON_DOOR_PLACE_IDS.includes(place.id)).map(({ approach }) => approach[0]);
  if (data.terrain) goals.push(...terrainGoals(data.terrain));
  return reachableGoals(plazaSpawn, goals, solidTiles, size).every(Boolean);
}

/**
 * 시드 마을(지형, 열한 채와 가운데 시청). 같은 시드면 늘 같다. 열두 번 시도해도 만들지 못하면(지형·길이 막히거나 나무를 다 심지 못하면) 기본 배치(배치 파일)를 쓴다.
 * 건물 간격은 앞 여덟 번은 BUILDING_GAP, 그 뒤는 MIN_BUILDING_GAP으로 놓는다.
 */
export function generateVillageLayout(seed: number, layoutVersion: number): VillageLayout {
  if (layoutVersion !== 1 || !Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) return base;
  const random = mulberry32(seed);
  for (let attempt = 0; attempt < 12; attempt++) {
    const terrain = generateIslandTerrain(random, center);
    if (!terrain) continue;
    const t = islandTerrain(terrain, center);
    const buildings = placeBuildings(random, t, attempt < 8 ? BUILDING_GAP : MIN_BUILDING_GAP);
    if (!buildings) continue;
    const paths = connectDoors(buildings, terrain);
    if (!paths) continue;
    const trees = plantTrees(buildings, paths, t, random);
    if (!trees) continue;
    const layout: VillageLayout = { ...base, buildings, paths, trees, terrain };
    if (reachable(layout)) return layout;
  }
  return base;
}
