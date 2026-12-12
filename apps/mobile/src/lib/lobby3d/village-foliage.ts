import type { VillageLayout, VillagePlace } from "./village";
import { islandGrassDistance } from "./village-island";
import { rockHash, rockReach, type RockPlacement } from "./village-rocks";
import type { IslandTerrain } from "./village-terrain";

export const FOLIAGE_PARTS = ["bush-round", "bush-flowering", "bush-low-spread", "reeds-clump", "wildflower-tuft"] as const;
export type FoliagePart = typeof FOLIAGE_PARTS[number];
export interface FoliageSpot {
  part: FoliagePart;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
}
const footprints: Record<FoliagePart, readonly [number, number]> = {
  "bush-round": [0.55, 0.55], "bush-flowering": [0.57, 0.57], "bush-low-spread": [0.68, 0.54],
  "reeds-clump": [0, 0], "wildflower-tuft": [0, 0]
};
const visualRadius: Record<FoliagePart, number> = {
  "bush-round": 0.62, "bush-flowering": 0.65, "bush-low-spread": 0.75, "reeds-clump": 0.53, "wildflower-tuft": 0.45
};
/** 포기 그림이 덮는 반지름(칸, 배율 반영). 마을 꾸밈 소품(village-enrichment)이 수풀과 겹치지 않게 쓴다. */
export const foliageReach = (spot: Pick<FoliageSpot, "part" | "scale">) => visualRadius[spot.part] * spot.scale;
type Rect = readonly [number, number, number, number];
const gap = (x: number, z: number, [x0, z0, x1, z1]: Rect) =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

export function placeFoliage(layout: VillageLayout, terrain: IslandTerrain, rocks: readonly RockPlacement[],
    places: readonly VillagePlace[], solid: ReadonlySet<string>): FoliageSpot[] {
  const spots: FoliageSpot[] = [];
  const clear: Rect[] = [layout.plaza.rect, ...layout.paths, ...terrain.spec.bridges.map(b => b.rect)];
  for (const r of terrain.spec.terraces?.inclines ?? []) clear.push([r.x - 1, r.z - 1, r.x + 5, r.z + 5]);
  const doors = places.flatMap(p => [p.faceTo, ...p.approach]);
  const plant = (part: FoliagePart, x: number, z: number) => {
    const random = rockHash(x, z, 19);
    const scale = 0.85 + random() * 0.3;
    const radius = visualRadius[part] * scale;
    if (terrain.waterDepth(x, z) >= -radius || islandGrassDistance(x, z, terrain.shape) < radius ||
      clear.some(r => gap(x, z, r) < radius + 0.5) ||
      doors.some(p => Math.hypot(x - p.x, z - p.z) < radius + 1.4) ||
      rocks.some(r => Math.hypot(x - r.x, z - r.z) < radius + rockReach(r)) ||
      spots.some(s => Math.hypot(x - s.x, z - s.z) < radius + visualRadius[s.part] * s.scale + 0.15) ||
      (terrain.terraces && !terrain.terraces.canTravel(x, z, x, z, radius + 0.12))) return false;
    for (let c = Math.floor(x - radius); c <= Math.floor(x + radius); c++) {
      for (let r = Math.floor(z - radius); r <= Math.floor(z + radius); r++) if (solid.has(c + "," + r)) return false;
    }
    spots.push({ part, x, z, y: terrain.getTerrainHeight(x, z), scale, rotationY: random() * 2 * Math.PI });
    return true;
  };
  for (const [i, house] of layout.buildings.entries()) {
    const [l, back, r, front] = house.rect;
    const part = i % 2 ? "bush-flowering" : "bush-round";
    if (!plant(part, l + 0.2, front + 1.7)) plant(part, r + 1.6, front - 1.1);
    plant("wildflower-tuft", l - 1.6, back + 1.8);
  }
  for (const b of terrain.spec.bridges) {
    const [l, back, r, front] = b.rect;
    for (const end of [-1, 1]) {
      const shoulder = (along: number, across: number) => [-1, 1].some(side => {
        const x = b.axis === "x" ? (end < 0 ? l : r) + end * along : (side < 0 ? l : r) + side * across;
        const z = b.axis === "z" ? (end < 0 ? back : front) + end * along : (side < 0 ? back : front) + side * across;
        return plant("bush-round", x, z);
      });
      // 진입로가 굽거나 바위가 있는 쪽은 입구를 비우고 마른 둑을 따라 자리를 찾는다.
      for (const along of [2, 3, 4]) {
        if ([1.6, 2.6, 3.6].some(across => shoulder(along, across))) break;
      }
    }
  }
  for (const { samples } of terrain.rivers) {
    for (let i = 10; i + 1 < samples.length; i += 28) {
      const p = samples[i], q = samples[i + 1];
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      if (!len) continue;
      const offset = (p.hw + 1.55) / len;
      for (const side of [1, -1]) if (plant("reeds-clump", p.x + side * (q.z - p.z) * offset, p.z - side * (q.x - p.x) * offset)) break;
    }
  }
  const pond = terrain.spec.pond;
  if (pond) for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const x = (pond.rx + 1.6) * Math.cos(a), z = (pond.rz + 1.6) * Math.sin(a);
    plant(i % 2 ? "wildflower-tuft" : "bush-low-spread", pond.x + x * Math.cos(pond.rot) - z * Math.sin(pond.rot),
      pond.z + z * Math.cos(pond.rot) + x * Math.sin(pond.rot));
  }
  for (const r of rocks.filter(r => islandGrassDistance(r.x, r.z, terrain.shape) > 2)) {
    plant("wildflower-tuft", r.x + rockReach(r) + 1.15, r.z + 0.4);
    plant("bush-low-spread", r.x - rockReach(r) - 1.4, r.z + 0.7);
  }
  // Place a pair above and below a straight face on each inhabited terrace.
  for (const r of terrain.spec.terraces?.inclines ?? []) {
    const east = r.facing === "east" ? 1 : r.facing === "west" ? -1 : 0;
    if (!east) continue;
    for (const side of [-1, 1]) plant("bush-low-spread", r.x + 2 - east * (2 + 1.5 * side), r.z - 2.4);
  }
  return spots;
}

/** Segment against the rotated, body-padded ellipse in model space. Bucket lookup
 * keeps empty ground and long pathfinding shortcuts on the same collision rule. */
export function foliageTravel(spots: readonly FoliageSpot[]) {
  const buckets = new Map<number, { spot: FoliageSpot; cos: number; sin: number; rx: number; rz: number }[]>();
  const cell = (v: number) => Math.floor(v / 8);
  for (const spot of spots) {
    const [rx, rz] = footprints[spot.part];
    if (!rx) continue;
    const entry = { spot, cos: Math.cos(spot.rotationY), sin: Math.sin(spot.rotationY), rx: rx * spot.scale, rz: rz * spot.scale };
    for (let x = cell(spot.x - entry.rx); x <= cell(spot.x + entry.rx); x++) {
      for (let z = cell(spot.z - entry.rx); z <= cell(spot.z + entry.rx); z++) {
        const key = x * 65536 + z;
        const list = buckets.get(key);
        if (list) list.push(entry);
        else buckets.set(key, [entry]);
      }
    }
  }
  return (ax: number, az: number, bx: number, bz: number, pad: number) => {
    const right = cell(Math.max(ax, bx) + pad), front = cell(Math.max(az, bz) + pad);
    for (let x = cell(Math.min(ax, bx) - pad); x <= right; x++) for (let z = cell(Math.min(az, bz) - pad); z <= front; z++) {
      const entries = buckets.get(x * 65536 + z);
      if (!entries) continue;
      for (const { spot, cos, sin, rx, rz } of entries) {
        const dx = ax - spot.x, dz = az - spot.z;
        const u = (dx * cos - dz * sin) / (rx + pad), v = (dx * sin + dz * cos) / (rz + pad);
        const du = ((bx - ax) * cos - (bz - az) * sin) / (rx + pad), dv = ((bx - ax) * sin + (bz - az) * cos) / (rz + pad);
        const t = Math.max(0, Math.min(1, -(u * du + v * dv) / (du * du + dv * dv || 1)));
        if ((u + t * du) ** 2 + (v + t * dv) ** 2 < 1) return false;
      }
    }
    return true;
  };
}
