import { reachableGoals } from "./engine";
import { buildVillageData, DEFAULT_VILLAGE_LAYOUT, NON_DOOR_PLACE_IDS, villageSeedGrid, type VillageLayout } from "./village";

// 시드 마을 생성기(layoutVersion 1). 같은 시드면 늘 같은 마을이다.
// 마을 가운데의 중앙 광장(plaza)과 그 북쪽 마을 시청(townHall)은 늘 같은 자리이고, 둘레에 여유(PLAZA_MARGIN)를 둔 예약 구역에는 건물을 두지 않는다.
// 건물 열 채는 광장을 둘러싼 열 구역(districts, 광장 가운데에서 반지름 약 32칸 고리)에 섞어 놓고, 서로 BUILDING_GAP칸 넘게 띄운다.
// 문 앞에서 광장 가장자리(또는 먼저 이은 길)까지 흙길을 잇고, 나무(배치 파일 treeKinds 수만큼)를 심는다.
// 2026-12-05 시청·광장 개편으로 시드 마을 경계를 반지름 26에서 30으로 넓혔고, 같은 날 새 이웃 셋(마일로·루나·카일)이 오며
// 마을을 1.5배(경계 반지름 45)로 넓혀 열 채를 한 번에 고르게 놓는다(같은 시드의 예전 배치와 다르다. 사용자 요청).
// 2026-12-06 브루노의 인테리어 공방(interiorShop)이 11번째 건물로 오며 고리를 열한 구역으로 다시 나눴다(같은 시드의 예전 배치와 다르다).

type Building = VillageLayout["buildings"][number];
type Rect = Building["rect"];
type Point = readonly [number, number];
const base = DEFAULT_VILLAGE_LAYOUT;
/** 광장·시청 둘레에서 건물(문 앞 두 칸 포함)을 띄울 여유(칸). */
const PLAZA_MARGIN = 5;
/** 건물 땅끼리 띄울 가장 작은 간격(칸). 열한 채 모두 같다. */
export const BUILDING_GAP = 10;
const plaza: Rect = base.plaza.rect;
const hall: Rect = base.townHall.rect;
/** 건물·문 앞을 두지 않는 가운데 예약 구역: 광장과 시청을 감싸는 상자에 여유를 더한 것. */
export const VILLAGE_RESERVED: Rect = [
  Math.min(plaza[0], hall[0]) - PLAZA_MARGIN,
  Math.min(plaza[1], hall[1]) - PLAZA_MARGIN,
  Math.max(plaza[2], hall[2]) + PLAZA_MARGIN,
  Math.max(plaza[3], hall[3]) + PLAZA_MARGIN
];
const rock: Rect = [45.1, 11.1, 46.9, 12.9];
/** 마을 안 나무를 심는 반지름(시드 마을 경계보다 이만큼 안쪽). */
const TREE_INSET = 1.5;
const TREE_RADIUS = base.boundary.radius - TREE_INSET;
/** 마을 안 나무끼리 띄울 거리(칸). */
const TREE_GAP = 3.4;
const grid = villageSeedGrid(base);
/**
 * 구역(6칸 건물 땅의 왼쪽 x, 앞 z): 광장 가운데(29, 26)에서 반지름 32칸 고리를 열하나로 나눈 자리(북쪽에서 반 칸(약 16.4도) 돌려 시청 바로 뒤를 비운다).
 * 이웃 구역 가운데끼리 18칸 남짓(땅 간격 12칸 남짓)이라, 흔들어도 BUILDING_GAP(10칸)을 지킬 자리가 있다.
 * 차례와 반올림은 시드 형식의 일부다. 건물은 구역에서 가로·세로 ±3칸 안에서 자리를 고른다.
 */
const districts: Point[] = [[35, -2], [50, 8], [58, 24], [55, 42], [43, 56], [26, 61], [9, 56], [-3, 42], [-6, 24], [2, 8], [17, -2]];
const JITTER = 3;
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
  return Math.hypot(Math.max(a[0] - b[2], b[0] - a[2], 0), Math.max(a[1] - b[3], b[1] - a[3], 0));
}

function inside(x: number, z: number, radius = base.boundary.radius) {
  return (x - base.boundary.x) ** 2 + (z - base.boundary.z) ** 2 <= radius ** 2;
}

/** 문 앞 두 칸(드나드는 자리). */
const entranceOf = (b: Pick<Building, "door" | "rect">): Rect => [Math.round(b.door) - 1, b.rect[3], Math.round(b.door) + 1, b.rect[3] + 2];

function placeBuildings(random: () => number): Building[] | null {
  const slots = shuffle(districts, random);
  const buildings: Building[] = [];
  const offsets: Point[] = [];
  for (let dz = -JITTER; dz <= JITTER; dz++) for (let dx = -JITTER; dx <= JITTER; dx++) offsets.push([dx, dz]);
  for (const [i, original] of base.buildings.entries()) {
    const [left, back, right, front] = original.rect;
    const [sx, sz] = slots[i];
    for (const [dx, dz] of shuffle(offsets, random)) {
      const x = sx + dx, z = sz + dz;
      const rect: Rect = [x, Math.round((z - (front - back)) * 10) / 10, x + (right - left), z];
      const door = x + doorOffsets[original.id];
      const entrance = entranceOf({ door, rect });
      if (![rect, entrance].every(([x0, z0, x1, z1]) =>
        inside(x0, z0) && inside(x0, z1) && inside(x1, z0) && inside(x1, z1))) continue;
      // 시드 마을 칸 안에 한 칸 넘게 들어와야 길을 이을 수 있다
      if (rect[0] < grid.originX + 1 || rect[1] < grid.originZ + 1 || rect[2] > grid.originX + grid.width - 1 || entrance[3] > grid.originZ + grid.depth - 1) continue;
      if ([VILLAGE_RESERVED, rock].some((r) => gap(r, rect) === 0 || gap(r, entrance) === 0)) continue;
      if (buildings.some((b) => gap(rect, b.rect) < BUILDING_GAP || gap(entrance, b.rect) === 0)) continue;
      buildings.push({ ...original, rect, door });
      break;
    }
    if (buildings.length === i) return null;
  }
  return buildings;
}

// 두 칸 폭 붓으로 찾는다. 붓이 광장(또는 먼저 이은 길)에 닿으면 멈춘다. 광장은 돌 포장이라 길 사각형(paths)에 넣지 않는다.
// 칸 배열은 시드 마을 칸의 시작(originX·originZ)을 0으로 둔다.
function connectDoors(buildings: Building[]): Rect[] | null {
  const layout = { ...base, buildings, trees: [], paths: [] };
  // 시드 마을은 섬이 아닌 시드 마을 경계 원으로 계산한다(같은 시드면 같은 마을)
  const { solidTiles } = buildVillageData(layout, { island: false });
  const { originX: ox, originZ: oz, width, depth } = grid;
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
  for (const b of buildings) {
    const start = (b.rect[3] - oz) * width + Math.round(b.door) - 1 - ox;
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

function plantTrees(buildings: Building[], paths: Rect[], random: () => number): Point[] | null {
  const reserved = [plaza, hall, ...paths, ...buildings.map((b) => b.rect)];
  const trees: Point[] = [];
  const span = (grid.width - 2) * 10;
  for (let i = 0; i < 8000 && trees.length < base.treeKinds.length; i++) {
    const x = grid.originX + 1 + Math.floor(random() * span) / 10;
    const z = grid.originZ + 1 + Math.floor(random() * span) / 10;
    if (!inside(x, z, TREE_RADIUS) || trees.some(([tx, tz]) => (x - tx) ** 2 + (z - tz) ** 2 < TREE_GAP ** 2)) continue;
    const crown = (base.treeKinds[trees.length] === "A" ? 0.9 : 0.94) * 1.845;
    if (reserved.some((r) => gap([x, z, x, z], r) < crown)) continue;
    // 문 앞 두 칸(드나드는 자리)도 비운다
    if (buildings.some((b) => gap([x, z, x, z], [b.door - 1, b.rect[3], b.door + 1, b.rect[3] + 2]) < crown)) continue;
    if (gap([x - 0.4, z - 0.4, x + 0.4, z + 0.4], rock) === 0) continue;
    trees.push([x, z]);
  }
  return trees.length === base.treeKinds.length ? trees : null;
}

/** 시드 마을의 장소(우체통·건의 게시판 밖 모두)가 비어 있고 집 앞에서 걸어갈 수 있는지(설 수 없는 자리는 갈 수 없는 것으로 본다). */
function reachable(layout: VillageLayout): boolean {
  const { places, start, size, solidTiles } = buildVillageData(layout, { island: false });
  const goals = Object.values(places).filter((place) => !NON_DOOR_PLACE_IDS.includes(place.id)).map(({ approach }) => approach[0]);
  return reachableGoals(start, goals, solidTiles, size).every(Boolean);
}

/**
 * 시드 마을(열한 채와 가운데 시청). 같은 시드면 늘 같다. 열두 번 시도해도 만들지 못하면(길이 막히거나 나무를 다 심지 못하면) 기본 배치(배치 파일)를 쓴다.
 */
export function generateVillageLayout(seed: number, layoutVersion: number): VillageLayout {
  if (layoutVersion !== 1 || !Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) return base;
  const random = mulberry32(seed);
  for (let attempt = 0; attempt < 12; attempt++) {
    const buildings = placeBuildings(random);
    if (!buildings) continue;
    const paths = connectDoors(buildings);
    if (!paths) continue;
    const trees = plantTrees(buildings, paths, random);
    if (!trees) continue;
    const layout = { ...base, buildings, paths, trees };
    if (reachable(layout)) return layout;
  }
  return base;
}
