import { findPath, isFree } from "./engine";
import { buildVillageData, DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from "./village";

// 시드 마을 생성기(layoutVersion 1). 같은 시드면 늘 같은 마을이다.
// 마을 가운데의 중앙 광장(plaza)과 그 북쪽 마을 시청(townHall)은 늘 같은 자리이고, 둘레에 여유(PLAZA_MARGIN)를 둔 예약 구역에는 건물을 두지 않는다.
// 건물 7채는 광장을 둘러싼 일곱 구역(districts)에 섞어 놓고, 문 앞에서 광장 가장자리(또는 먼저 이은 길)까지 흙길을 잇고, 나무 28그루를 심는다.
// 2026-12-05 시청·광장 개편으로 시드 마을 경계를 반지름 26에서 30으로 넓히고 구역을 바깥으로 옮겼다(같은 시드의 예전 배치와 다르다. 사용자 승인).

type Building = VillageLayout["buildings"][number];
type Rect = Building["rect"];
type Point = readonly [number, number];
const base = DEFAULT_VILLAGE_LAYOUT;
/** 광장 둘레에서 건물을 띄울 여유(칸). */
const PLAZA_MARGIN = 2.5;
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
// 구역 차례(건물 땅의 왼쪽 x, 앞 z)와 반올림은 저장된 시드 형식의 일부다: 북서·북동·서·동·남서·남·남동.
const districts: Point[] = [[9, 12], [41, 9], [5, 29], [47, 29], [10, 46], [26, 49], [42, 46]];
const doorOffsets: Record<Building["id"], number> = {
  home: 2.5, furnitureShop: 5, clothingShop: 5.2, hairSalon: 3.65, makeupShop: 3.95,
  oliverHouse: 6 * 0.4400070671, hazelHouse: 6 * 0.35017348,
  miloHouse: 6 * 0.5613049541, lunaHouse: 6 * 0.5251424509, kyleHouse: 6 * 0.5391410375
};
/**
 * V1 시드가 무작위로 놓는 건물(배치 파일 앞의 일곱, districts 차례). 2026-12-05에 더한 이웃집 셋(마일로·루나·카일)은
 * V1 배치가 끝난 뒤 남는 빈자리(광장·시청 예약 구역 밖)에 따로 놓는다(addedHouses).
 */
const v1Buildings = base.buildings.slice(0, districts.length);
const addedHouses = base.buildings.slice(districts.length);
/** 새 이웃집과 다른 건물 땅 사이의 가장 작은 간격(칸). */
const ADDED_HOUSE_GAP = 3;
/** 새 이웃집 자리 후보를 시드 차례로 보다가 이만큼 모이면 멈춘다(기기에서 마을을 여는 시간을 줄인다). */
const ADDED_HOUSE_CANDIDATES = 60;
/** 새 이웃집 셋 놓기를 다시 해 보는 횟수(처음 시도는 예전과 같은 난수). */
const ADDED_HOUSE_ATTEMPTS = 4;
/** 새 집·길에 걸린 나무를 옮길 때 먼저 찾아보는 반지름(칸)과 걸음(칸). 없으면 마을 전체를 성긴 걸음으로 찾는다. */
const TREE_MOVE_RADIUS = 8;
const TREE_MOVE_STEP = 0.25;
const TREE_MOVE_FAR_STEP = 0.5;

/** 나무를 옮겨 볼 가까운 자리(원래 자리에서의 차이, 가까운 차례). 처음 쓸 때 한 번 만든다. */
let nearOffsetCache: Point[] | null = null;
function nearOffsets(): readonly Point[] {
  if (!nearOffsetCache) {
    const steps = Math.round(TREE_MOVE_RADIUS / TREE_MOVE_STEP);
    const points: Point[] = [];
    for (let a = -steps; a <= steps; a++) {
      for (let b = -steps; b <= steps; b++) {
        if (a * a + b * b <= steps * steps) points.push([a * TREE_MOVE_STEP, b * TREE_MOVE_STEP]);
      }
    }
    nearOffsetCache = points.sort((p, q) => p[0] ** 2 + p[1] ** 2 - (q[0] ** 2 + q[1] ** 2));
  }
  return nearOffsetCache;
}

/** 가까이에 빈자리가 없을 때 찾아볼 마을 전체 자리(나무 반지름 안, 성긴 걸음). */
function farPoints(): Point[] {
  const { x: cx, z: cz } = base.boundary;
  const steps = Math.round(TREE_RADIUS / TREE_MOVE_FAR_STEP);
  const points: Point[] = [];
  for (let a = -steps; a <= steps; a++) {
    for (let b = -steps; b <= steps; b++) {
      if (a * a + b * b <= steps * steps) points.push([cx + a * TREE_MOVE_FAR_STEP, cz + b * TREE_MOVE_FAR_STEP]);
    }
  }
  return points;
}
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

/** 점 (x, z)에서 사각형까지 거리의 제곱(안이면 0). 새 집·나무 옮기기가 자주 불러 제곱근·배열 없이 잰다(V1은 gap을 그대로 쓴다). */
function pointGapSq(x: number, z: number, r: Rect) {
  const dx = Math.max(r[0] - x, x - r[2], 0);
  const dz = Math.max(r[1] - z, z - r[3], 0);
  return dx * dx + dz * dz;
}

/** 두 사각형이 넓이를 나눠 겹치는지(변만 맞닿으면 겹치지 않는다). */
function overlaps(a: Rect, b: Rect) {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
}

/** 두 사각형 사이 거리의 제곱(닿거나 겹치면 0). */
function rectGapSq(a: Rect, b: Rect) {
  const dx = Math.max(a[0] - b[2], b[0] - a[2], 0);
  const dz = Math.max(a[1] - b[3], b[1] - a[3], 0);
  return dx * dx + dz * dz;
}

function inside(x: number, z: number, radius = base.boundary.radius) {
  return (x - base.boundary.x) ** 2 + (z - base.boundary.z) ** 2 <= radius ** 2;
}

function placeBuildings(random: () => number): Building[] | null {
  const slots = shuffle(districts, random);
  const buildings: Building[] = [];
  for (const [i, original] of v1Buildings.entries()) {
    const [left, back, right, front] = original.rect;
    const [sx, sz] = slots[i];
    const offsets: Point[] = [];
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) offsets.push([dx, dz]);
    for (const [dx, dz] of shuffle(offsets, random)) {
      const x = sx + dx, z = sz + dz;
      const rect: Rect = [x, Math.round((z - (front - back)) * 10) / 10, x + (right - left), z];
      const door = x + doorOffsets[original.id];
      const entranceX = Math.round(door) - 1;
      const entrance: Rect = [entranceX, z, entranceX + 2, z + 2];
      if (![rect, entrance].every(([x0, z0, x1, z1]) =>
        inside(x0, z0) && inside(x0, z1) && inside(x1, z0) && inside(x1, z1))) continue;
      // 걷기 격자(배치 파일 칸 0~width·0~depth) 안에 한 칸 넘게 들어와야 길을 이을 수 있다
      if (rect[0] < 1 || rect[1] < 1 || rect[2] > base.width - 1 || entrance[3] > base.depth - 1) continue;
      if ([VILLAGE_RESERVED, rock].some((r) => gap(r, rect) === 0 || gap(r, entrance) === 0)) continue;
      if (buildings.some((b) => gap(rect, b.rect) < 6)) continue;
      buildings.push({ ...original, rect, door });
      break;
    }
    if (buildings.length === i) return null;
  }
  return buildings;
}

// 두 칸 폭 붓으로 찾는다. 붓이 광장(또는 먼저 이은 길)에 닿으면 멈춘다. 광장은 돌 포장이라 길 사각형(paths)에 넣지 않는다.
// connect는 길을 이을 건물(기본은 모두)이고, roads는 이미 있는 길이다.
function connectDoors(buildings: Building[], roads: readonly Rect[] = [], connect: readonly Building[] = buildings): Rect[] | null {
  const layout = { ...base, buildings, trees: [], paths: roads };
  // 시드 마을은 섬이 아닌 시드 마을 경계 원으로 계산한다(같은 시드면 같은 마을)
  const { solidTiles } = buildVillageData(layout, { island: false });
  const { width, depth } = layout;
  const road = new Uint8Array(width * depth);
  const passable = new Uint8Array(width * depth);
  const paths: Rect[] = [...roads];
  function paint([left, back, right, front]: Rect) {
    for (let z = Math.floor(back); z < Math.ceil(front); z++) road.fill(1, z * width + Math.floor(left), z * width + Math.ceil(right));
  }
  // 광장 포장 안쪽(둥근 모서리를 피해 모서리 반지름만큼 줄인 가로·세로 띠)을 길의 뿌리로 둔다
  const [px0, pz0, px1, pz1] = plaza;
  const corner = Math.ceil(base.plaza.corner);
  paint([px0 + corner, pz0, px1 - corner, pz1]);
  paint([px0, pz0 + corner, px1, pz1 - corner]);
  roads.forEach(paint);
  for (let z = 0; z < depth - 1; z++) {
    for (let x = 0; x < width - 1; x++) {
      if (![x, x + 1].some((c) => [z, z + 1].some((r) => solidTiles.has(`${c},${r}`)))) passable[z * width + x] = 1;
    }
  }
  for (const b of connect) {
    const start = b.rect[3] * width + Math.round(b.door) - 1;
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
      const x = at % width, z = Math.floor(at / width);
      const tx = tip % width, tz = Math.floor(tip / width);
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
  for (let i = 0; i < 5000 && trees.length < base.treeKinds.length; i++) {
    const x = 1 + Math.floor(random() * 560) / 10;
    const z = 1 + Math.floor(random() * 560) / 10;
    if (!inside(x, z, TREE_RADIUS) || trees.some(([tx, tz]) => (x - tx) ** 2 + (z - tz) ** 2 < 3.4 ** 2)) continue;
    const crown = (base.treeKinds[trees.length] === "A" ? 0.9 : 0.94) * 1.845;
    if (reserved.some((r) => gap([x, z, x, z], r) < crown)) continue;
    // 문 앞 두 칸(드나드는 자리)도 비운다
    if (buildings.some((b) => gap([x, z, x, z], [b.door - 1, b.rect[3], b.door + 1, b.rect[3] + 2]) < crown)) continue;
    if (gap([x - 0.4, z - 0.4, x + 0.4, z + 0.4], rock) === 0) continue;
    trees.push([x, z]);
  }
  return trees.length === base.treeKinds.length ? trees : null;
}

/** 시드 마을의 장소(only가 있으면 그 건물들, 없으면 우체통 밖 모두)가 비어 있고 집 앞에서 걸어갈 수 있는지. */
function reachable(layout: VillageLayout, only?: ReadonlySet<string>): boolean {
  const { places, start, size, solidTiles } = buildVillageData(layout, { island: false });
  return Object.values(places).filter((place) => place.id !== "oliverMailbox" && (!only || only.has(place.id)))
    .every(({ approach }) => isFree(approach[0].x, approach[0].z, solidTiles, size) && findPath(start, approach, solidTiles, size) !== null);
}

/** 문 앞 두 칸(드나드는 자리). */
const entranceOf = (b: Building): Rect => [b.door - 1, b.rect[3], b.door + 1, b.rect[3] + 2];

const crownOf = (kind: VillageLayout["treeKinds"][number]) => (kind === "A" ? 0.9 : 0.94) * 1.845;

/**
 * 새 집·길의 수관 여유 안에 든 나무를 가까운 빈자리(마을 안, 다른 나무와 3.4칸 이상, 건물·길·광장과 수관만큼, 바위에 닿지 않음)로 옮긴다.
 * 가까이(TREE_MOVE_RADIUS 안)에 없으면 마을 전체에서 가장 가까운 빈자리를 찾고, 그래도 없으면 그 종류와 함께 뺀다.
 * 늘 같은 순서로 찾아 같은 시드면 같은 결과다.
 */
function moveTrees(layout: VillageLayout, added: readonly Rect[]): Pick<VillageLayout, "trees" | "treeKinds"> {
  const reserved = [plaza, hall, ...layout.paths, ...layout.buildings.map((b) => b.rect), ...layout.buildings.map(entranceOf)];
  const trees: (Point | null)[] = [...layout.trees];
  const fits = (i: number, x: number, z: number, rects: readonly Rect[]) => {
    const crown = crownOf(layout.treeKinds[i]) ** 2;
    for (const r of rects) if (pointGapSq(x, z, r) < crown) return false;
    return true;
  };
  const trunkClear = (x: number, z: number) => rectGapSq([x - 0.4, z - 0.4, x + 0.4, z + 0.4], rock) > 0;
  const spaced = (i: number, x: number, z: number) => {
    for (let j = 0; j < trees.length; j++) {
      const t = trees[j];
      if (j !== i && t !== null && (x - t[0]) ** 2 + (z - t[1]) ** 2 < 3.4 ** 2) return false;
    }
    return true;
  };
  const free = (i: number, x: number, z: number) => inside(x, z, TREE_RADIUS) && spaced(i, x, z) && trunkClear(x, z) && fits(i, x, z, reserved);
  // 가까운 차례로 늘어놓은 자리(같은 거리면 격자 차례)를 앞에서부터 보고 처음 빈자리를 쓴다
  const nearest = (i: number, x0: number, z0: number, points: readonly Point[]): Point | null => {
    for (const [dx, dz] of points) {
      const x = Math.round((x0 + dx) * 100) / 100;
      const z = Math.round((z0 + dz) * 100) / 100;
      if (free(i, x, z)) return [x, z];
    }
    return null;
  };
  layout.trees.forEach(([x0, z0], i) => {
    if (fits(i, x0, z0, added)) return;
    trees[i] = nearest(i, x0, z0, nearOffsets())
      ?? nearest(i, x0, z0, farPoints().map(([x, z]) => [x - x0, z - z0] as Point)
        .sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2)));
  });
  const kept = layout.trees.map((_, i) => i).filter((i) => trees[i] !== null);
  return { trees: kept.map((i) => trees[i]!), treeKinds: kept.map((i) => layout.treeKinds[i]) };
}

/**
 * V1 마을에 새 이웃집 셋(배치 파일 뒤의 건물)을 더한다. V1의 난수와 따로 시드에서 만든 난수로, 다른 건물과 ADDED_HOUSE_GAP칸 넘게
 * 떨어지고 길·광장·시청 예약 구역·바위에 닿지 않으며 시드 마을 경계 안(걷기 격자 안)인 빈자리를 고른다(나무가 가장 적게 걸리는 자리들 가운데 하나). 문 앞에서 가까운 길까지
 * 새 길을 잇고, 걸린 나무는 옮긴다. 놓을 수 없으면 null(호출하는 쪽이 기본 배치로 돌아간다).
 */
function addNeighborHouses(layout: VillageLayout, seed: number, attempt = 0): VillageLayout | null {
  const random = mulberry32(((seed ^ 0x5bd1e995) + Math.imul(attempt, 0x9e3779b9)) >>> 0);
  const buildings: Building[] = [...layout.buildings];
  let paths: Rect[] = [...layout.paths];
  const added: Rect[] = [];
  for (const original of addedHouses) {
    const [left, back, right, front] = original.rect;
    const width = right - left, depth = front - back;
    const candidates: { rect: Rect; door: number; trees: number }[] = [];
    const spots: Point[] = [];
    for (let z = Math.ceil(base.boundary.z - base.boundary.radius + depth); z <= base.boundary.z + base.boundary.radius - 2; z++) {
      for (let x = base.boundary.x - base.boundary.radius; x + width <= base.boundary.x + base.boundary.radius; x++) spots.push([x, z]);
    }
    for (const [x, z] of shuffle(spots, random)) {
      if (candidates.length >= ADDED_HOUSE_CANDIDATES) break;
      const door = x + doorOffsets[original.id];
      const entranceX = Math.round(door) - 1;
      // 땅 뒤 모서리 둘과 문 앞 두 칸 끝까지 늘인 앞 모서리 둘이 마을 원 안이어야 한다(원은 볼록이라 그 사이 땅·문 앞도 안이다)
      if (!(inside(x, z - depth) && inside(x + width, z - depth) && inside(x, z + 2) && inside(x + width, z + 2)
        && inside(entranceX, z + 2) && inside(entranceX + 2, z + 2))) continue;
      const rect: Rect = [x, z - depth, x + width, z];
      const entrance: Rect = [entranceX, z, entranceX + 2, z + 2];
      if (rect[0] < 1 || rect[1] < 1 || rect[2] > base.width - 1 || entrance[3] > base.depth - 1) continue;
      // 길과는 겹치지만 않으면 된다(맞닿아 길 옆에 서도 된다)
      if (rectGapSq(VILLAGE_RESERVED, rect) === 0 || rectGapSq(rock, rect) === 0 || paths.some((r) => overlaps(r, rect))) continue;
      if (rectGapSq(VILLAGE_RESERVED, entrance) === 0 || rectGapSq(rock, entrance) === 0) continue;
      if (buildings.some((b) => rectGapSq(rect, b.rect) <= (ADDED_HOUSE_GAP - 1e-9) ** 2 || rectGapSq(entrance, b.rect) === 0)) continue;
      let trees = 0;
      layout.trees.forEach(([tx, tz], i) => {
        if (pointGapSq(tx, tz, rect) < crownOf(layout.treeKinds[i]) ** 2) trees += 1;
      });
      candidates.push({ rect, door, trees });
    }
    const fewest = Math.min(...candidates.map((c) => c.trees));
    const choices = candidates.filter((c) => c.trees === fewest);
    let placed = false;
    for (const choice of choices.slice(0, 8)) {
      const building = { ...original, rect: choice.rect, door: choice.door };
      const next = connectDoors([...buildings, building], paths, [building]);
      if (!next) continue;
      buildings.push(building);
      added.push(choice.rect, entranceOf(building), ...next.slice(paths.length));
      paths = next;
      placed = true;
      break;
    }
    if (!placed) return null;
  }
  const next = { ...layout, buildings, paths };
  const result = { ...next, ...moveTrees(next, added) };
  // V1 장소는 길 위에 서고, 새 집·옮긴 나무는 길을 막지 않으므로 새 집 셋만 다시 본다
  return reachable(result, new Set(addedHouses.map((b) => b.id))) ? result : null;
}

/** V1 시드 마을(일곱 채, 시청·광장 개편 기준). 못 만들면 null. */
export function generateVillageLayoutV1(seed: number): VillageLayout | null {
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) return null;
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
  return null;
}

/**
 * 시드 마을. V1 일곱 채를 광장 둘레 구역에 놓고(generateVillageLayoutV1) 새 이웃집 셋을 빈자리에 더한다(모두 열 채와 가운데 시청).
 * V1을 만들지 못하거나 새 집을 놓지 못하면 기본 배치(배치 파일, 열 채)를 쓴다(V1 일곱 채만 쓰지 않는다).
 */
export function generateVillageLayout(seed: number, layoutVersion: number): VillageLayout {
  if (layoutVersion !== 1) return base;
  const v1 = generateVillageLayoutV1(seed);
  if (!v1) return base;
  // 새 집 셋을 놓을 빈자리가 모자라면 시도 번호를 섞은 다른 난수로 다시 고른다(같은 시드면 늘 같은 차례로 시도한다)
  for (let attempt = 0; attempt < ADDED_HOUSE_ATTEMPTS; attempt++) {
    const layout = addNeighborHouses(v1, seed, attempt);
    if (layout) return layout;
  }
  return base;
}
