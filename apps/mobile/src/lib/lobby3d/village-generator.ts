import { findPath, isFree } from "./engine";
import { buildVillageData, DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from "./village";

type Building = VillageLayout["buildings"][number];
type Rect = Building["rect"];
type Point = readonly [number, number];
const base = DEFAULT_VILLAGE_LAYOUT;
const plaza: Rect = [30, 18, 42, 28];
const ring: Rect[] = [[30, 18, 42, 20], [30, 26, 42, 28], [30, 20, 32, 26], [40, 20, 42, 26]];
const rock: Rect = [45.1, 11.1, 46.9, 12.9];
// V1 candidate order and rounding are part of the persisted seed format.
const districts: Point[] = [[33, 12], [8, 31], [44, 22], [42, 41], [29, 48], [15, 12], [15, 44]];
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
      if ([plaza, rock].some((r) => gap(r, rect) === 0 || gap(r, entrance) === 0)) continue;
      if (buildings.some((b) => gap(rect, b.rect) < 6)) continue;
      buildings.push({ ...original, rect, door });
      break;
    }
    if (buildings.length === i) return null;
  }
  return buildings;
}

// Search with a two-tile-wide brush. A reached brush overlaps the already connected road.
function connectDoors(buildings: Building[]): Rect[] | null {
  const layout = { ...base, buildings, trees: [], paths: ring };
  // 시드 마을은 예전 경계(섬 확장 전) 그대로 계산한다(같은 시드면 같은 마을)
  const { solidTiles } = buildVillageData(layout, { island: false });
  const { width, depth } = layout;
  const road = new Uint8Array(width * depth);
  const passable = new Uint8Array(width * depth);
  const paths = [...ring];
  function paint([left, back, right, front]: Rect) {
    for (let z = back; z < front; z++) road.fill(1, z * width + left, z * width + right);
  }
  ring.forEach(paint);
  for (let z = 0; z < depth - 1; z++) {
    for (let x = 0; x < width - 1; x++) {
      if (x + 2 > 32 && x < 40 && z + 2 > 20 && z < 26) continue;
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
    // Coalesce straight runs into rectangles for the renderer and canopy clearance checks.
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
  const reserved = [plaza, ...paths, ...buildings.map((b) => b.rect)];
  const trees: Point[] = [];
  for (let i = 0; i < 5000 && trees.length < base.treeKinds.length; i++) {
    const x = 4 + Math.floor(random() * 500) / 10;
    const z = 1 + Math.floor(random() * 500) / 10;
    if (!inside(x, z, 24.5) || trees.some(([tx, tz]) => (x - tx) ** 2 + (z - tz) ** 2 < 3.4 ** 2)) continue;
    const crown = (base.treeKinds[trees.length] === "A" ? 0.9 : 0.94) * 1.845;
    if (reserved.some((r) => gap([x, z, x, z], r) < crown)) continue;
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
