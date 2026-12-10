/** Physical coordinates are unbent. Cells name their minimum X/Z corner, rotations are radians. */
export type Tier = 0 | 1 | 2;
export type Facing = "south" | "east" | "north" | "west";
export interface TerrainCell { x: number; z: number; tier: Tier }
export interface Incline extends TerrainCell { kind: "timber" | "stone"; facing: Facing }
export interface TerrainWater extends TerrainCell { kind: "fall" | "pool" | "channel" | "spring"; facing: Facing }
export interface TerraceSpec {
  /** North-west lot corners on the two inhabited hills. Absent in earlier layouts. */
  hillLots?: Partial<Record<"miloHouse" | "lunaHouse" | "interiorShop", readonly [number, number]>>;
  /** Sparse 2×2 height map. Omitted cells are tier zero. */
  cells: readonly TerrainCell[];
  /** 4×4 footprints, facing the toe. tier is the lower landing. */
  inclines: readonly Incline[];
  /** tier is the water's walking level, including the upper lip of a fall. */
  water: readonly TerrainWater[];
}
export type TerrainModule = "cliff-straight" | "cliff-corner-outer" | "cliff-corner-inner" | "cliff-plateau-fill"
  | "cliff-waterfall" | "waterfall-pool-connector" | "incline-timber" | "incline-stone";
export interface TerrainInstance {
  module: TerrainModule;
  position: { x: number; y: number; z: number };
  rotationY: number;
  /** Pivot level. For a cliff this is the lower walking level. */
  tier: Tier;
}
export interface CliffWallBox {
  instance: TerrainInstance;
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}
type Rect = readonly [number, number, number, number];
const directions = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
const faces: Facing[] = ["south", "east", "north", "west"];
const key = (x: number, z: number) => x + "," + z;
const snap = (x: number) => Math.floor(x / 2) * 2;
const pointIn = (x: number, z: number, r: Rect) => x >= r[0] && z >= r[1] && x <= r[2] && z <= r[3];

function edge(x: number, z: number, size: number, dir: number): Rect {
  const [dx, dz] = directions[dir];
  return [x + (dx > 0 ? size : 0), z + (dz > 0 ? size : 0), x + (dx < 0 ? 0 : size), z + (dz < 0 ? 0 : size)];
}

/** Slab intersection, including a stationary body and a segment parallel to a cliff. */
function crosses(ax: number, az: number, bx: number, bz: number, r: Rect, pad: number): boolean {
  const dx = bx - ax, dz = bz - az;
  if (Math.max(ax, bx) < r[0] - pad || Math.min(ax, bx) > r[2] + pad ||
      Math.max(az, bz) < r[1] - pad || Math.min(az, bz) > r[3] + pad) return false;
  const tx0 = dx ? (r[0] - pad - ax) / dx : -Infinity, tx1 = dx ? (r[2] + pad - ax) / dx : Infinity;
  const tz0 = dz ? (r[1] - pad - az) / dz : -Infinity, tz1 = dz ? (r[3] + pad - az) / dz : Infinity;
  return Math.max(0, Math.min(tx0, tx1), Math.min(tz0, tz1)) <= Math.min(1, Math.max(tx0, tx1), Math.max(tz0, tz1));
}

export function compileTerraces(spec: TerraceSpec) {
  const heights = new Map<string, Tier>();
  const occupied = new Map<string, TerrainWater>();
  const open = new Set<string>();
  const blockers: Rect[] = [];
  const instances: TerrainInstance[] = [];
  const cliffWallBoxes: CliffWallBox[] = [];
  const groundHoles: TerrainCell[] = [], fillHoles: TerrainCell[] = [];
  const footprints: Rect[] = [];
  for (const c of [...spec.cells, ...spec.inclines, ...spec.water]) {
    if (snap(c.x) !== c.x || snap(c.z) !== c.z) throw new Error("Terrain footprints require even coordinates");
  }
  for (const c of spec.cells) {
    if (heights.has(key(c.x, c.z))) throw new Error("Duplicate terrain cell");
    heights.set(key(c.x, c.z), c.tier);
    if (c.tier) footprints.push([c.x, c.z, c.x + 2, c.z + 2]);
  }
  const tierAt = (x: number, z: number): Tier => heights.get(key(snap(x), snap(z))) ?? 0;
  const place = (module: TerrainModule, x: number, z: number, tier: Tier, dir: number, size = 2) => {
    const instance = { module, tier, rotationY: dir * Math.PI / 2, position: { x: x + size / 2, y: tier * 2, z: z + size / 2 } };
    instances.push(instance);
    if (module.startsWith("cliff-") && module !== "cliff-plateau-fill") {
      // The concave fillet is in one corner of the LOW cell and extends underneath both lips.
      // For a straight face only the recessed earth band should intercept a sight line.
      const local: Rect = module === "cliff-corner-inner" ? [-1.18, -1.18, -0.5, -0.5]
        : module === "cliff-corner-outer" ? [-1, -1, 1, 1] : [-1, 0.82, 1, 1];
      const [sin, cos] = directions[dir];
      const { x: cx, y, z: cz } = instance.position;
      const x0 = local[0] * cos + local[1] * sin, x1 = local[2] * cos + local[3] * sin;
      const z0 = local[1] * cos - local[0] * sin, z1 = local[3] * cos - local[2] * sin;
      cliffWallBoxes.push({ instance, min: { x: cx + Math.min(x0, x1), y, z: cz + Math.min(z0, z1) },
        max: { x: cx + Math.max(x0, x1), y: y + 2, z: cz + Math.max(z0, z1) } });
    }
  };
  for (const w of spec.water) {
    if (tierAt(w.x, w.z) !== w.tier || occupied.has(key(w.x, w.z))) throw new Error("Invalid water cell");
    occupied.set(key(w.x, w.z), w);
    const rect: Rect = [w.x, w.z, w.x + 2, w.z + 2];
    blockers.push(rect);
    footprints.push(rect);
    if (w.kind === "fall") continue;
    (w.tier ? fillHoles : groundHoles).push(w);
    if (w.kind === "pool") place("waterfall-pool-connector", w.x, w.z, w.tier, faces.indexOf(w.facing));
  }
  const inclineCells = new Set<string>();
  const ramps = spec.inclines.map(r => {
    const dir = faces.indexOf(r.facing);
    const [dx, dz] = directions[dir];
    const rect: Rect = [r.x, r.z, r.x + 4, r.z + 4];
    for (const x of [r.x, r.x + 2]) for (const z of [r.z, r.z + 2]) {
      const cell = key(x, z);
      if (tierAt(x, z) !== r.tier || occupied.has(cell) || inclineCells.has(cell)) throw new Error("Incline needs four dry cells on its lower level");
      inclineCells.add(cell);
    }
    footprints.push(rect);
    for (const lateral of [-1, 1]) {
      const cx = r.x + 2 + lateral * dz, cz = r.z + 2 + lateral * dx;
      const x = snap(cx - dx * 3), z = snap(cz - dz * 3);
      if (tierAt(x, z) !== r.tier + 1 || tierAt(cx + dx * 3, cz + dz * 3) !== r.tier) throw new Error("Invalid incline landing");
      open.add([x, z, r.tier + 1, dir].join(","));
    }
    blockers.push(edge(r.x, r.z, 4, (dir + 1) % 4), edge(r.x, r.z, 4, (dir + 3) % 4));
    place(r.kind === "stone" ? "incline-stone" : "incline-timber", r.x, r.z, r.tier, dir, 4);
    return { r, rect, dx, dz };
  });
  const keepLower = new Set<string>();
  for (const level of [2, 1] as const) {
    const base = (level - 1) as Tier;
    const lows = new Map<string, { x: number; z: number }>();
    for (const { x, z, tier } of spec.cells) {
      if (tier < level) continue;
      const here = key(x, z);
      const exposed: number[] = [];
      directions.forEach(([dx, dz], dir) => {
        const nx = x + 2 * dx, nz = z + 2 * dz;
        if (tierAt(nx, nz) >= level || open.has([x, z, level, dir].join(","))) return;
        lows.set(key(nx, nz), { x: nx, z: nz });
        exposed.push(dir);
        blockers.push(edge(x, z, 2, dir));
      });
      const water = occupied.get(here);
      if (water?.tier === level && water.kind === "fall") {
        if (exposed.length !== 1 || exposed[0] !== faces.indexOf(water.facing)) throw new Error("Waterfall requires a straight exposed face");
        place("cliff-waterfall", x, z, base, exposed[0]);
      } else if (exposed.length === 1) {
        place("cliff-straight", x, z, base, exposed[0]);
      } else if (exposed.length) {
        const corner = exposed.find(dir => exposed.includes((dir + 1) % 4));
        if (exposed.length !== 2 || corner === undefined) throw new Error("Unsupported cliff junction at " + here);
        place("cliff-corner-outer", x, z, base, corner);
        if (level === 2) keepLower.add(here);
      } else if (tier > level && !keepLower.has(here)) {
        fillHoles.push({ x, z, tier: level });
      } else if (water?.tier !== level) {
        place("cliff-plateau-fill", x, z, base, 0);
      }
    }
    for (const { x, z } of lows.values()) {
      for (let rot = 0; rot < 4; rot++) {
        const a = (rot + 2) % 4, b = (rot + 3) % 4;
        const high = (dir: number) => {
          const [dx, dz] = directions[dir];
          const nx = x + dx * 2, nz = z + dz * 2;
          return tierAt(nx, nz) >= level && !open.has([nx, nz, level, (dir + 2) % 4].join(","));
        };
        if (!high(a) || !high(b)) continue;
        for (const side of [a, b]) {
          const [dx, dz] = directions[side];
          const neighbor = occupied.get(key(x + dx * 2, z + dz * 2));
          if (neighbor?.kind === "fall" && neighbor.tier === level) throw new Error("A waterfall cannot abut a concave corner");
        }
        place("cliff-corner-inner", x, z, base, rot);
      }
    }
  }
  const bounds = (rects: Rect[]): Rect => rects.reduce<Rect>((b, r) => [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  const extent = bounds(footprints);
  // Walking probes usually span a single tile. Index the walls so crossing the
  // plaza between distant hills doesn't scan either hill's perimeter.
  const bucket = (v: number) => Math.floor(v / 8);
  function indexRects(rects: readonly Rect[]) {
    const index = new Map<number, Rect[]>();
    for (const rect of rects) {
      for (let x = bucket(rect[0]); x <= bucket(rect[2]); x++) for (let z = bucket(rect[1]); z <= bucket(rect[3]); z++) {
        const id = x * 65536 + z;
        const list = index.get(id);
        if (list) list.push(rect);
        else index.set(id, [rect]);
      }
    }
    return index;
  }
  const walls = indexRects(blockers);
  const occupiedLand = indexRects(footprints);
  return {
    instances, groundHoles, fillHoles, cliffWallBoxes, water: spec.water, tierAt, extent,
    /** A rectangular building and its entrance must stand on one continuous dry level. */
    lotHeight(rect: Rect, doorX?: number) {
      const level = tierAt(rect[0], rect[1]);
      for (let x = snap(rect[0]); x < rect[2]; x += 2) for (let z = snap(rect[1]); z < rect[3]; z += 2) {
        if (tierAt(x, z) !== level || occupied.has(key(x, z))) throw new Error("Building lot crosses tiers or water");
      }
      if (ramps.some(({ rect: r }) => rect[0] < r[2] && rect[2] > r[0] && rect[1] < r[3] && rect[3] > r[1])) throw new Error("Building lot overlaps incline");
      if (doorX !== undefined && blockers.some(r => crosses(doorX, rect[3], doorX, rect[3] + 0.9, r, 0.32))) {
        throw new Error("Building entrance blocked by terrain");
      }
      return level * 2;
    },
    reserved(x: number, z: number, pad = 0) {
      if (x + pad < extent[0] || x - pad > extent[2] || z + pad < extent[1] || z - pad > extent[3]) return false;
      for (let c = bucket(x - pad); c <= bucket(x + pad); c++) for (let row = bucket(z - pad); row <= bucket(z + pad); row++) {
        if (occupiedLand.get(c * 65536 + row)?.some(r =>
          x + pad >= r[0] && x - pad <= r[2] && z + pad >= r[1] && z - pad <= r[3])) return true;
      }
      return false;
    },
    waterAt(x: number, z: number) { return occupied.get(key(snap(x), snap(z))); },
    height(x: number, z: number) {
      if (!pointIn(x, z, extent)) return 0;
      for (const { r, rect, dx, dz } of ramps) {
        if (pointIn(x, z, rect)) return 2 * r.tier + 1 - ((x - r.x - 2) * dx + (z - r.z - 2) * dz) / 2;
      }
      return 2 * tierAt(x, z);
    },
    canTravel(ax: number, az: number, bx: number, bz: number, radius: number) {
      if (!crosses(ax, az, bx, bz, extent, radius)) return true;
      const right = bucket(Math.max(ax, bx) + radius), front = bucket(Math.max(az, bz) + radius);
      for (let x = bucket(Math.min(ax, bx) - radius); x <= right; x++) for (let z = bucket(Math.min(az, bz) - radius); z <= front; z++) {
        const nearby = walls.get(x * 65536 + z);
        if (nearby?.some(r => crosses(ax, az, bx, bz, r, radius))) return false;
      }
      return true;
    }
  };
}
export type CompiledTerraces = ReturnType<typeof compileTerraces>;

/** Keep a broad front yard between the south-facing doors and the plaza-side landing. */
export function neighborhoodHill(x: number, z: number, west: boolean): TerraceSpec {
  const depth = west ? 34 : 18;
  const cells: TerrainCell[] = [];
  for (let i = 0; i < 16; i += 2) for (let j = 0; j < depth; j += 2) {
    if ((i < 4 && j < 2) || (i >= 12 && j >= depth - 4)) continue;
    cells.push({ x: x + i, z: z + j, tier: 1 });
  }
  return {
    cells, water: [],
    hillLots: west ? { miloHouse: [x + 3, z + 3], lunaHouse: [x + 5, z + 20] }
      : { interiorShop: [x + 6, z + 3] },
    inclines: [{ x: west ? x + 16 : x - 4, z: z + (west ? 14 : 10), tier: 0,
      facing: west ? "east" : "west", kind: west ? "timber" : "stone" }]
  };
}

/** Anchor the south outlet on the headwater. All offsets are whole kit cells. */
export function headwaterTerraces(x: number, z: number): TerraceSpec {
  const cells: TerrainCell[] = [];
  for (let i = -10; i < 10; i += 2) for (let j = -20; j < 0; j += 2) {
    if (i < -6 && j >= -6) continue;
    const summit = i >= -8 && i < 6 && j >= -16 && j < -8;
    cells.push({ x: x + i, z: z + j, tier: summit ? 2 : 1 });
  }
  return {
    cells,
    inclines: [
      { x: x - 14, z: z - 14, tier: 0, facing: "west", kind: "timber" },
      { x: x - 4, z: z - 8, tier: 1, facing: "south", kind: "stone" }
    ],
    water: [
      { x, z: z - 12, tier: 2, kind: "spring", facing: "south" },
      { x, z: z - 10, tier: 2, kind: "fall", facing: "south" },
      { x, z: z - 8, tier: 1, kind: "pool", facing: "south" },
      { x, z: z - 6, tier: 1, kind: "channel", facing: "south" },
      { x, z: z - 4, tier: 1, kind: "channel", facing: "south" },
      { x, z: z - 2, tier: 1, kind: "fall", facing: "south" },
      { x, z, tier: 0, kind: "pool", facing: "south" },
      { x, z: z + 2, tier: 0, kind: "channel", facing: "south" }
    ]
  };
}
