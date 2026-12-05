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
// 구역 차례(건물 땅의 왼쪽 x, 앞 z)와 반올림은 저장된 시드 형식의 일부다: 북서·북동·서·동·남서·남·남동.
const districts: Point[] = [[9, 12], [41, 9], [5, 29], [47, 29], [10, 46], [26, 49], [42, 46]];
const doorOffsets: Record<Building["id"], number> = {
  home: 2.5, furnitureShop: 5, clothingShop: 5.2, hairSalon: 3.65, makeupShop: 3.95,
  oliverHouse: 6 * 0.4400070671, hazelHouse: 6 * 0.35017348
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

function placeBuildings(random: () => number): Building[] | null {
  const slots = shuffle(districts, random);
  const buildings: Building[] = [];
  for (const [i, original] of base.buildings.entries()) {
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
function connectDoors(buildings: Building[]): Rect[] | null {
  const layout = { ...base, buildings, trees: [], paths: [] };
  // 시드 마을은 섬이 아닌 시드 마을 경계 원으로 계산한다(같은 시드면 같은 마을)
  const { solidTiles } = buildVillageData(layout, { island: false });
  const { width, depth } = layout;
  const road = new Uint8Array(width * depth);
  const passable = new Uint8Array(width * depth);
  const paths: Rect[] = [];
  function paint([left, back, right, front]: Rect) {
    for (let z = Math.floor(back); z < Math.ceil(front); z++) road.fill(1, z * width + Math.floor(left), z * width + Math.ceil(right));
  }
  // 광장 포장 안쪽(둥근 모서리를 피해 모서리 반지름만큼 줄인 가로·세로 띠)을 길의 뿌리로 둔다
  const [px0, pz0, px1, pz1] = plaza;
  const corner = Math.ceil(base.plaza.corner);
  paint([px0 + corner, pz0, px1 - corner, pz1]);
  paint([px0, pz0 + corner, px1, pz1 - corner]);
  for (let z = 0; z < depth - 1; z++) {
    for (let x = 0; x < width - 1; x++) {
      if (![x, x + 1].some((c) => [z, z + 1].some((r) => solidTiles.has(`${c},${r}`)))) passable[z * width + x] = 1;
    }
  }
  for (const b of buildings) {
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
  const radius = base.boundary.radius - TREE_INSET;
  const trees: Point[] = [];
  for (let i = 0; i < 5000 && trees.length < base.treeKinds.length; i++) {
    const x = 1 + Math.floor(random() * 560) / 10;
    const z = 1 + Math.floor(random() * 560) / 10;
    if (!inside(x, z, radius) || trees.some(([tx, tz]) => (x - tx) ** 2 + (z - tz) ** 2 < 3.4 ** 2)) continue;
    const crown = (base.treeKinds[trees.length] === "A" ? 0.9 : 0.94) * 1.845;
    if (reserved.some((r) => gap([x, z, x, z], r) < crown)) continue;
    // 문 앞 두 칸(드나드는 자리)도 비운다
    if (buildings.some((b) => gap([x, z, x, z], [b.door - 1, b.rect[3], b.door + 1, b.rect[3] + 2]) < crown)) continue;
    if (gap([x - 0.4, z - 0.4, x + 0.4, z + 0.4], rock) === 0) continue;
    trees.push([x, z]);
  }
  return trees.length === base.treeKinds.length ? trees : null;
}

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
    const { places, start, size, solidTiles } = buildVillageData(layout, { island: false });
    if (Object.values(places).filter((place) => place.id !== "oliverMailbox").every(({ approach }) => isFree(approach[0].x, approach[0].z, solidTiles, size)
      && findPath(start, approach, solidTiles, size) !== null)) return layout;
  }
  return base;
}
