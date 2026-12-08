import { beachHeight } from "./village-water-depth";
import { seedRockPlacement, type RockPlacement } from "./village-rocks";
import { compileTerraces, headwaterTerraces, neighborhoodHill, type CompiledTerraces, type TerraceSpec } from "./village-terraces";
import {
  angleDiff,
  exactGrass,
  exactShore,
  islandGrassDistance,
  islandZoneAt,
  shoreRadiusAt,
  type IslandBump,
  type IslandPeninsula,
  type IslandShape,
  type IslandShapeSpec,
  type IslandWave
} from "./village-island";

// 동물의 숲식 시드 지형(그림을 그리지 않는 계산, 2026-12-06): 계정 시드로 섬 윤곽(둥근 사각형·반도·만), 강(하구 두 곳), 연못,
// 나무 다리, 남쪽 나무 부두, 해안 바위 군락을 정한다. 백엔드(layoutVersion)는 그대로이고 같은 시드면 늘 같은 지형이다.
// - 지형 값(IslandTerrainSpec)은 JSON으로 적을 수 있는 작은 값(강의 조절점, 다리·부두 사각형, 바위 자리)이고, 배치 파일(village-layout.json terrain)에도 그대로 들어간다.
// - islandTerrain(spec)은 그 값으로 강 가운데 선을 부드럽게 잇고(Catmull-Rom), 물 깊이(물가에서의 거리)·다리·부두·바위를 빠르게 묻는 함수를 만든다(같은 값이면 한 번만 짓는다).
// - 강·연못 물은 걸을 수 없고, 다리와 부두 위는 걷는다. 다리는 가운데가 살짝 솟은 아치라 그 위를 걷는 몸을 올린다(terrainLift).
// 좌표는 마을 칸 단위(x 왼쪽→오른쪽 = 서→동, z 뒤→앞 = 북→남). 섬 가운데에서 본 각도는 atan2(dz, dx)라 동 0, 남 π/2, 서 π, 북 -π/2다.

export type TerrainPattern = "eastSouth" | "westSouth" | "southSouth";
type Point = readonly [number, number];
type Rect = readonly [number, number, number, number];

/** 강 하나: 조절점(첫 점이 물이 시작하는 곳)과 물 폭(칸). mouth면 끝이 바다(하구)라 끝 쪽이 넓어진다. */
export interface TerrainRiverSpec {
  inletHalfWidth?: number;
  points: readonly Point[];
  width: number;
  mouth: boolean;
}

/** 나무 다리: 걷는 판(rect, 칸에 맞춘 사각형)과 건너는 방향(axis: x면 동서로 건넌다). */
export interface TerrainBridgeSpec {
  rect: Rect;
  axis: "x" | "z";
}

export interface IslandTerrainSpec {
  terraces?: TerraceSpec;
  pattern: TerrainPattern;
  shape: IslandShapeSpec;
  /** 첫 강은 줄기(북쪽 샘에서 갈래점까지), 나머지는 갈래점에서 바다(하구)로 가는 두 갈래다. */
  rivers: readonly TerrainRiverSpec[];
  /** 연못(타원: 가운데, 반지름 둘, 돌린 각). */
  pond: { x: number; z: number; rx: number; rz: number; rot: number } | null;
  bridges: readonly TerrainBridgeSpec[];
  /** 남쪽 나무 부두(모래사장에서 바다로 +z 쪽으로 뻗는다). */
  pier: { rect: Rect } | null;
  /** 해안·샘 바위 [x, z, 크기]. */
  rocks: readonly (readonly [number, number, number])[];
}

/** 다리 가운데가 솟는 높이(칸)와 부두 판 높이(칸). */
export const BRIDGE_RISE = 0.28;
export const PIER_DECK = 0.16;
/** 부두가 모래에서 판 높이로 오르는 거리(칸). */
const PIER_RAMP = 1.4;
/** 물가에서 이만큼(칸) 안쪽(물 깊이 > -이 값)인 칸은 걷지 못한다(발이 물에 닿지 않게). */
export const WATER_WALK_CLEAR = 0.45;
/** 하구 쪽에서 강이 넓어지는 거리(칸)와 배율. */
const MOUTH_FLARE_LENGTH = 12;
const MOUTH_FLARE = 1.7;
/** 물 깊이를 묻는 칸 묶음 크기와, 물에서 이만큼 먼 곳은 "멀다"(-QUERY_REACH)로 답한다(가까운 물가만 빠르게 잰다). */
const CELL = 3;
export const QUERY_REACH = 4;

export interface RiverSample {
  x: number;
  z: number;
  /** 강 시작에서 잰 길이(칸). */
  s: number;
  /** 물 반폭(칸). */
  hw: number;
}

export interface RiverLine {
  samples: RiverSample[];
  length: number;
  mouth: boolean;
}

export interface IslandTerrain {
  terraces?: CompiledTerraces;
  getTerrainHeight(x: number, z: number): number;
  spec: IslandTerrainSpec;
  shape: IslandShape;
  rivers: readonly RiverLine[];
  /** 강·연못 물 깊이(칸): 물 안이 +(물가에서 잰 거리), 물 밖은 -(물가까지 거리, QUERY_REACH에서 멈춘다). */
  waterDepth(x: number, z: number): number;
  /** 그 자리의 다리(판 위면). */
  bridgeAt(x: number, z: number): TerrainBridgeSpec | null;
  onPier(x: number, z: number): boolean;
  /** 바위 둘레(pad만큼 넓혀) 안인지(시드 마을 생성의 비움 판정: 예전 둥근 반지름 rockRadius 그대로). */
  rockAt(x: number, z: number, pad?: number): boolean;
  /** 시드 지형 바위의 키트 바위(종류·배율·돌림·높이). 발자국 긴 반지름은 rockRadius(크기)와 같다(village-rocks). */
  rocks: readonly RockPlacement[];
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

function catmullRom(points: readonly Point[], step = 0.5): Point[] {
  if (points.length < 2) return points.slice();
  const pts = [points[0], ...points, points[points.length - 1]];
  const out: Point[] = [];
  for (let i = 1; i < pts.length - 2; i += 1) {
    const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]];
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k += 1) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** 강 하나의 가운데 선 표본(0.5칸 간격)과 자리마다의 반폭. */
export function riverLine(spec: TerrainRiverSpec): RiverLine {
  const pts = catmullRom(spec.points);
  const samples: RiverSample[] = [];
  let s = 0;
  pts.forEach(([x, z], i) => {
    if (i > 0) s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    const width = spec.width / 2;
    const inlet = spec.inletHalfWidth ?? width;
    samples.push({ x, z, s, hw: inlet + (width - inlet) * Math.min(1, s / 4) });
  });
  if (spec.mouth) {
    for (const p of samples) {
      const k = Math.min(1, Math.max(0, (p.s - (s - MOUTH_FLARE_LENGTH)) / MOUTH_FLARE_LENGTH));
      p.hw = (spec.width / 2) * (1 + (MOUTH_FLARE - 1) * k * k);
    }
  }
  return { samples, length: s, mouth: spec.mouth };
}

const terrainCache = new WeakMap<IslandTerrainSpec, Map<string, IslandTerrain>>();

/** 지형 값으로 묻기 함수를 짓는다(같은 값·같은 가운데면 한 번만). */
export function islandTerrain(spec: IslandTerrainSpec, center: { x: number; z: number }): IslandTerrain {
  const key = `${center.x},${center.z}`;
  let byCenter = terrainCache.get(spec);
  const cached = byCenter?.get(key);
  if (cached) return cached;
  const built = buildTerrain(spec, center);
  if (!byCenter) terrainCache.set(spec, (byCenter = new Map()));
  byCenter.set(key, built);
  return built;
}

function buildTerrain(spec: IslandTerrainSpec, center: { x: number; z: number }): IslandTerrain {
  const shape: IslandShape = { x: center.x, z: center.z, spec: spec.shape };
  const rivers = spec.rivers.map(riverLine);
  // 강 마디(이웃한 표본 둘)를 칸 묶음에 넣는다(물에서 QUERY_REACH칸 안까지)
  const cells = new Map<number, number[]>();
  const segs: { ax: number; az: number; bx: number; bz: number; ha: number; hb: number }[] = [];
  for (const line of rivers) {
    // 1칸 남짓 마디(표본 둘마다)로 잰다: 완만한 굽이라 0.5칸 표본과의 차이는 0.02칸보다 작다
    const pts = line.samples.filter((_, i) => i % 2 === 0 || i === line.samples.length - 1);
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const id = segs.length;
      segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, ha: a.hw, hb: b.hw });
      const pad = Math.max(a.hw, b.hw) + QUERY_REACH;
      for (let c = Math.floor((Math.min(a.x, b.x) - pad) / CELL); c <= Math.floor((Math.max(a.x, b.x) + pad) / CELL); c += 1) {
        for (let r = Math.floor((Math.min(a.z, b.z) - pad) / CELL); r <= Math.floor((Math.max(a.z, b.z) + pad) / CELL); r += 1) {
          const k = c * 100003 + r;
          const list = cells.get(k);
          if (list) list.push(id);
          else cells.set(k, [id]);
        }
      }
    }
  }
  const pond = spec.pond;
  const pondCos = pond ? Math.cos(pond.rot) : 1;
  const pondSin = pond ? Math.sin(pond.rot) : 0;
  const pondReach = pond ? Math.max(pond.rx, pond.rz) + QUERY_REACH : 0;
  function pondDepth(x: number, z: number): number {
    if (!pond) return -QUERY_REACH;
    const dx = x - pond.x;
    const dz = z - pond.z;
    if (Math.abs(dx) > pondReach || Math.abs(dz) > pondReach) return -QUERY_REACH;
    const lx = dx * pondCos + dz * pondSin;
    const lz = -dx * pondSin + dz * pondCos;
    const q = Math.hypot(lx / pond.rx, lz / pond.rz);
    // 타원 바깥 거리에 가까운 값(가운데 방향 반지름 차이)
    const rAlong = q > 1e-6 ? Math.hypot(lx, lz) / q : Math.min(pond.rx, pond.rz);
    return Math.max(-QUERY_REACH, rAlong * (1 - q));
  }
  function waterDepth(x: number, z: number): number {
    let best = pondDepth(x, z);
    const list = cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
    if (list) {
      for (let i = 0; i < list.length; i += 1) {
        const g = segs[list[i]];
        const vx = g.bx - g.ax;
        const vz = g.bz - g.az;
        const len2 = vx * vx + vz * vz || 1e-9;
        const t = Math.min(1, Math.max(0, ((x - g.ax) * vx + (z - g.az) * vz) / len2));
        const ex = x - (g.ax + vx * t);
        const ez = z - (g.az + vz * t);
        const depth = g.ha + (g.hb - g.ha) * t - Math.sqrt(ex * ex + ez * ez);
        if (depth > best) best = depth;
      }
    }
    return Math.max(best, -QUERY_REACH);
  }
  const inRect = (r: Rect, x: number, z: number) => x >= r[0] && x < r[2] && z >= r[1] && z < r[3];
  const rocks = spec.rocks;
  const terraces = spec.terraces && compileTerraces(spec.terraces);
  const bridgeAt = (x: number, z: number) => spec.bridges.find(b => inRect(b.rect, x, z)) ?? null;
  const onPier = (x: number, z: number) => spec.pier !== null && inRect(spec.pier.rect, x, z);
  let rockPlacements: RockPlacement[] | null = null;
  const built: IslandTerrain = {
    spec,
    shape,
    rivers, terraces,
    getTerrainHeight(x, z) {
      const bridge = bridgeAt(x, z);
      if (bridge) return bridgeArch(bridge, x, z);
      if (spec.pier && onPier(x, z)) return PIER_DECK * Math.min(1, (z - spec.pier.rect[1]) / PIER_RAMP);
      return terraces?.height(x, z) || beachHeight(x, z, shape);
    },
    waterDepth,
    bridgeAt, onPier,
    rockAt(x, z, pad = 0) {
      for (let i = 0; i < rocks.length; i += 1) {
        const rock = rocks[i];
        const reach = rockRadius(rock[2]) + pad;
        const dx = rock[0] - x;
        const dz = rock[1] - z;
        if (dx * dx + dz * dz < reach * reach) return true;
      }
      return false;
    },
    get rocks() {
      rockPlacements ??= rocks.map((rock) => seedRockPlacement(built, rock, rockRadius(rock[2])));
      return rockPlacements;
    }
  };
  return built;
}

/** 바위 하나가 걷기를 막는 반지름(칸). */
export function rockRadius(size: number): number {
  return size * 0.75 + 0.15;
}

/** 칸 (c, r)이 지형 때문에 걸을 수 없는지(강·연못 물, 바위). 다리·부두 판 위는 걷는다(바다는 섬 걷기 끝이 따로 막는다). */
export function terrainBlocksTile(terrain: IslandTerrain, c: number, r: number): boolean {
  const x = c + 0.5;
  const z = r + 0.5;
  if (terrain.bridgeAt(x, z) || terrain.onPier(x, z)) return false;
  if (terrain.terraces?.waterAt(x, z) || terrain.waterDepth(x, z) > -WATER_WALK_CLEAR) return true;
  return terrain.rockAt(x, z);
}

/** 다리 판 위 몸 높이: 판 끝에서 0, 가운데에서 BRIDGE_RISE(둥근 아치). 부두는 모래에서 판 높이로 올라 판 위는 PIER_DECK. 그 밖은 0. */
export function terrainLift(terrain: IslandTerrain | null | undefined, x: number, z: number): number {
  return terrain?.getTerrainHeight(x, z) ?? 0;
}

/** 다리 판 위 높이(판 끝 0 → 가운데 BRIDGE_RISE). */
export function bridgeArch(bridge: TerrainBridgeSpec, x: number, z: number): number {
  const [x0, z0, x1, z1] = bridge.rect;
  const u = bridge.axis === "x" ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0);
  const k = Math.min(1, Math.max(0, u));
  return BRIDGE_RISE * Math.sin(Math.PI * k) ** 0.85;
}

// ---------- 시드 지형 만들기 ----------

/** 강이 들어가지 않는 가운데(시청·중앙 광장을 감싸는 상자에 여유 4칸). */
export const RIVER_RESERVED: Rect = [16, 9.5, 42, 36];
/** 배치 파일 소품에 구운 바위(움직이지 않는다). 강·연못이 이 둘레를 피한다. */
const BAKED_ROCK: Rect = [45.1, 11.1, 46.9, 12.9];
const TAU = Math.PI * 2;

function rectDistance(r: Rect, x: number, z: number): number {
  return Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));
}

function pick<T>(list: readonly T[], random: () => number): T {
  return list[Math.floor(random() * list.length)];
}

const jitter = (random: () => number, amount: number) => (random() * 2 - 1) * amount;

function makeWaves(random: () => number, amps: readonly number[], ks: readonly (readonly number[])[]): IslandWave[] {
  return amps.map((amp, i) => [round3(amp * (0.8 + random() * 0.4)), pick(ks[i], random), round3(random() * TAU)] as const);
}

/** 바다 쪽으로 radial 방향(각도 a) 반지름 r의 점. */
const polar = (c: { x: number; z: number }, a: number, r: number): Point => [c.x + Math.cos(a) * r, c.z + Math.sin(a) * r];

/**
 * 시드 지형 하나를 만든다(같은 난수 흐름이면 같은 지형). 강이 가운데를 침범하거나 다리를 놓을 자리가 없으면 null(생성기가 다음 난수로 다시 만든다).
 * 무늬 세 가지: 동-남(줄기가 광장 동쪽으로 내려와 동쪽·남쪽 하구), 서-남(그 거울), 남-남(줄기가 한쪽으로 내려와 광장 남쪽에서 갈라져 남쪽 하구 둘).
 */
export function generateIslandTerrain(random: () => number, center: { x: number; z: number }): IslandTerrainSpec | null {
  const pattern = pick<TerrainPattern>(["eastSouth", "westSouth", "southSouth"], random);
  const base: IslandShapeSpec = {
    ax: round1((63 + random() * 3) * 1.5),
    az: round1((61 + random() * 3) * 1.5),
    n: round1(3 + random() * 0.8),
    sand: 18.75,
    shoreWaves: makeWaves(random, [1.1, 0.7, 0.35], [[3, 4], [5, 6], [9, 11]]),
    grassWaves: makeWaves(random, [0.9, 0.5, 0.2], [[4, 5], [7, 8], [12, 13]])
  };
  // 무늬 방향: east면 줄기가 광장 동쪽(+x)으로 내려온다
  const side = pattern === "eastSouth" ? 1 : pattern === "westSouth" ? -1 : random() < 0.5 ? 1 : -1;
  const mirror = (u: number) => center.x + side * u * 1.5;
  const at = (u: number, v: number): Point => [mirror(u), center.z + v * 1.5];
  const mirrorAngle = (a: number) => (side === 1 ? a : Math.PI - a);
  const north = (base.az - base.sand) / 1.5;
  const head = at(22 + jitter(random, 2), -(north - 7) + jitter(random, 1.5));
  const outletX = 2 * Math.floor(head[0] / 2);
  const outletZ = 2 * Math.round((head[1] + 20) / 2);
  const northHill = headwaterTerraces(outletX, outletZ);
  const trunkU = 24 + jitter(random, 1.5);
  const trunk: Point[] = [[outletX + 1, outletZ + 4], [outletX + 1, outletZ + 6], at(trunkU + jitter(random, 1), -16), at(trunkU + 1 + jitter(random, 1), -2)];
  const mouthPoints = (a: number): Point[] => [polar(center, a, exactGrass(a, base) - 4), polar(center, a, exactShore(a, base) + 4)];
  let branches: { points: Point[]; angle: number }[];
  if (pattern !== "southSouth") {
    const fork = at(trunkU + jitter(random, 1.5), 16 + jitter(random, 2));
    trunk.push(at(trunkU + 1, 8), fork);
    const aE = mirrorAngle(0.32 + random() * 0.18);
    const aS = mirrorAngle(1.2 + random() * 0.18);
    branches = [
      { points: [fork, at(34 + jitter(random, 1.5), 20 + jitter(random, 1.5)), ...mouthPoints(aE)], angle: aE },
      { points: [fork, at(20 + jitter(random, 1.5), 30 + jitter(random, 1.5)), ...mouthPoints(aS)], angle: aS }
    ];
  } else {
    const fork = at(14 + jitter(random, 1.5), 20 + jitter(random, 1.5));
    trunk.push(at(trunkU - 1, 10), fork);
    const aA = mirrorAngle(Math.PI / 2 - (0.3 + random() * 0.12));
    const aB = mirrorAngle(Math.PI / 2 + (0.42 + random() * 0.15));
    branches = [
      { points: [fork, at(17 + jitter(random, 1), 30 + jitter(random, 1)), ...mouthPoints(aA)], angle: aA },
      { points: [fork, at(1 + jitter(random, 1.5), 27 + jitter(random, 1)), at(-12 + jitter(random, 1.5), 33 + jitter(random, 1)), ...mouthPoints(aB)], angle: aB }
    ];
  }
  const roundPoints = (pts: readonly Point[]) => pts.map(([x, z]) => [round1(x), round1(z)] as const);
  const rivers: TerrainRiverSpec[] = [
    { points: roundPoints(trunk), inletHalfWidth: 0.75, width: 3.8, mouth: false },
    ...branches.map((b, i) => ({ points: roundPoints(b.points), width: i === (pattern === "southSouth" ? 1 : 0) ? 4.2 : 3.4, mouth: true }))
  ];
  const mouths: IslandBump[] = branches.map((b) => ({ angle: round3(b.angle), width: 0.1, length: round1(base.sand - 1) }));
  // 반도: 하구가 없는 쪽(동-남이면 서쪽) 해안, 남-남이면 줄기 반대쪽
  const penBase = side === 1 ? Math.PI : 0;
  const penAngle = round3(penBase + (random() - 0.5) * 0.7);
  const penRadius = round1(7 + random() * 1.5);
  const peninsula: IslandPeninsula = { angle: penAngle, radius: penRadius, reach: round1(exactShore(penAngle, base) + 8 + random() * 3 - penRadius) };
  // 완만한 만: 반도 옆(하구에서 먼 쪽)
  const bayCandidates = [penAngle - 0.5, penAngle + 0.5].map((a) => ({ a, far: Math.min(...mouths.map((m) => Math.abs(angleDiff(a, m.angle)))) }));
  bayCandidates.sort((p, q) => q.far - p.far);
  const bay: IslandBump = { angle: round3(angleDiff(bayCandidates[0].a, 0)), width: 0.28, length: round1(4 + random() * 1.5) };
  const shape: IslandShapeSpec = { ...base, peninsula, bays: [bay], mouths };
  const draft: IslandTerrainSpec = { pattern, shape, rivers, pond: null, bridges: [], pier: null, rocks: [] };
  const terrain = buildTerrain(draft, center);
  if (!riversValid(terrain)) return null;
  const pond = placePond(terrain, random, side);
  if (!pond) return null;
  const withPond = buildTerrain({ ...draft, pond }, center);
  const bridges = placeBridges(withPond, random);
  if (!bridges) return null;
  const pier = placePier(withPond, random);
  if (!pier) return null;
  const rocks = placeRocks(withPond, random, head);
  if ([...northHill.cells, ...northHill.inclines].some(p => islandGrassDistance(p.x, p.z, withPond.shape) < 1 || withPond.waterDepth(p.x, p.z) > -1)) return null;
  const neighborhoods: TerraceSpec[] = [];
  for (const west of [true, false]) {
    const x = 2 * Math.round((center.x + (west ? -55 : 55) - 8) / 2);
    const z = 2 * Math.round((center.z - (west ? 17 : 9) + jitter(random, 5)) / 2);
    const site = [0, -10, 10, -20, 20].map(dz => neighborhoodHill(x, z + dz, west)).find(h =>
      [...h.cells, ...h.inclines].every(p => {
        const pad = "kind" in p ? 5 : 2;
        const cx = p.x + pad / 2, cz = p.z + pad / 2;
        return withPond.waterDepth(cx, cz) <= -Math.min(4, pad / 2 + 1.5)
          && islandGrassDistance(cx, cz, withPond.shape) > pad + 1
          && bridges.every(b => rectDistance(b.rect, cx, cz) > pad + 3);
      }));
    if (!site) return null;
    neighborhoods.push(site);
  }
  const hills = [northHill, ...neighborhoods];
  const terraces: TerraceSpec = { cells: hills.flatMap(h => h.cells), inclines: hills.flatMap(h => h.inclines),
    hillLots: Object.assign({}, ...neighborhoods.map(h => h.hillLots)), water: northHill.water };
  const hill = compileTerraces(terraces);
  const dryRocks = rocks.filter(([x, z, size]) => !hill.reserved(x, z, size + 1));
  if (dryRocks.length < 10) return null;
  return { ...draft, pond, bridges, pier, terraces, rocks: dryRocks };
}

/** 강이 가운데(시청·광장)·구운 바위에 닿지 않고, 샘은 풀밭 안, 두 갈래는 갈래점 밖에서 서로 떨어져 있는지. */
function riversValid(t: IslandTerrain): boolean {
  for (const line of t.rivers) {
    for (const p of line.samples) {
      if (rectDistance(RIVER_RESERVED, p.x, p.z) < p.hw + 0.5) return false;
      if (rectDistance(BAKED_ROCK, p.x, p.z) < p.hw + 2.5) return false;
    }
  }
  const head = t.rivers[0].samples[0];
  if (islandGrassDistance(head.x, head.z, t.shape) < 3) return false;
  const [, a, b] = t.rivers;
  const fork = a.samples[0];
  const coarse = (line: RiverLine) => line.samples.filter((_, i) => i % 3 === 0);
  const bCoarse = coarse(b);
  for (const p of coarse(a)) {
    if (Math.hypot(p.x - fork.x, p.z - fork.z) < 8) continue;
    for (const q of bCoarse) {
      if (Math.hypot(q.x - fork.x, q.z - fork.z) < 8) continue;
      if (Math.hypot(p.x - q.x, p.z - q.z) < p.hw + q.hw + 6) return false;
    }
  }
  return true;
}

/** 점에서 가장 가까운 강 물가까지의 거리(칸, 표본 세 개마다 잰다. 연못 자리를 고를 때 멀리까지 잰다). */
function riverGap(t: IslandTerrain, x: number, z: number): number {
  let best = Infinity;
  for (const line of t.rivers) {
    for (let i = 0; i < line.samples.length; i += 3) {
      const p = line.samples[i];
      best = Math.min(best, Math.hypot(p.x - x, p.z - z) - p.hw);
    }
  }
  return best;
}

function placePond(t: IslandTerrain, random: () => number, side: number): IslandTerrainSpec["pond"] {
  const c = t.shape;
  for (let tries = 0; tries < 400; tries += 1) {
    // 줄기 반대쪽 풀밭을 먼저 본다
    const a = (side === 1 ? Math.PI : 0) + (random() - 0.5) * Math.PI * (tries < 200 ? 1.2 : 2);
    const r = 18 + random() * 26;
    const [x, z] = polar(c, a, r);
    const rx = round1(3.2 + random() * 1);
    const rz = round1(2.6 + random() * 0.8);
    const reach = Math.max(rx, rz);
    if (rectDistance(RIVER_RESERVED, x, z) < reach + 4) continue;
    if (rectDistance(BAKED_ROCK, x, z) < reach + 6) continue;
    if (islandGrassDistance(x, z, c) < reach + 7) continue;
    if (riverGap(t, x, z) < reach + 5) continue;
    return { x: round1(x), z: round1(z), rx, rz, rot: round3(random() * Math.PI) };
  }
  return null;
}

/** 칸 가운데가 물(걷지 못하는 물가 포함)인지. */
const wetTile = (t: IslandTerrain, c: number, r: number) => t.waterDepth(c + 0.5, r + 0.5) > -WATER_WALK_CLEAR;
/** 칸 가운데가 걸을 수 있는 풀밭(물·바다·모래가 아니다)인지. */
const dryGrassTile = (t: IslandTerrain, c: number, r: number) =>
  !wetTile(t, c, r) && islandZoneAt(c + 0.5, r + 0.5, t.shape) === "grass";

/**
 * 강마다 다리 하나(줄기·두 갈래, 모두 셋): 강이 축(x 또는 z)과 거의 나란하고 곧은 완만한 구간에서, 강을 가로지르는 3칸 폭 판을 칸에 맞춰 놓는다.
 * 판 양 끝 한 칸은 마른 땅이고, 그 너머 두 칸도 풀밭이어야 한다(흙길이 이어진다). 하구·샘·갈래점 가까이는 피한다.
 */
function placeBridges(t: IslandTerrain, random: () => number): TerrainBridgeSpec[] | null {
  const bridges: TerrainBridgeSpec[] = [];
  for (const [index, line] of t.rivers.entries()) {
    const { samples, length } = line;
    const target = 0.3 + random() * 0.4;
    const candidates: { b: TerrainBridgeSpec; score: number }[] = [];
    for (let i = 0; i < samples.length; i += 3) {
      const p = samples[i];
      if (p.s < 7 || p.s > length - (line.mouth ? 16 : 7)) continue;
      if (index === 0 && p.s < 10) continue;
      const back = samples[Math.max(0, i - 8)];
      const ahead = samples[Math.min(samples.length - 1, i + 8)];
      const dx = ahead.x - back.x;
      const dz = ahead.z - back.z;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      if (Math.max(Math.abs(ux), Math.abs(uz)) < 0.91) continue;
      // 곧은지: 앞뒤 4칸 방향이 전체 방향과 거의 같다
      const mid1 = samples[Math.max(0, i - 4)];
      const mid2 = samples[Math.min(samples.length - 1, i + 4)];
      const l1 = Math.hypot(p.x - mid1.x, p.z - mid1.z) || 1;
      const l2 = Math.hypot(mid2.x - p.x, mid2.z - p.z) || 1;
      if (((p.x - mid1.x) * ux + (p.z - mid1.z) * uz) / l1 < 0.96 || ((mid2.x - p.x) * ux + (mid2.z - p.z) * uz) / l2 < 0.96) continue;
      const axis: "x" | "z" = Math.abs(uz) >= Math.abs(ux) ? "x" : "z";
      const b = bridgeAcross(t, axis, p.x, p.z);
      if (!b) continue;
      if (rectDistance(RIVER_RESERVED, (b.rect[0] + b.rect[2]) / 2, (b.rect[1] + b.rect[3]) / 2) < 3) continue;
      if (bridges.some((o) => rectDistance(o.rect, (b.rect[0] + b.rect[2]) / 2, (b.rect[1] + b.rect[3]) / 2) < 12)) continue;
      candidates.push({ b, score: Math.abs(p.s / length - target) });
    }
    if (!candidates.length) return null;
    candidates.sort((p, q) => p.score - q.score);
    bridges.push(candidates[0].b);
  }
  return bridges;
}

/** (x, z)에서 강을 axis 방향으로 건너는 다리 판(칸에 맞춘 3칸 폭). 판 끝이 마른 풀밭이 아니면 null. */
function bridgeAcross(t: IslandTerrain, axis: "x" | "z", x: number, z: number): TerrainBridgeSpec | null {
  // 건너는 방향 a(판 길이), 가로 방향 b(판 폭 3칸)
  const along = axis === "x" ? Math.floor(x) : Math.floor(z);
  const across0 = (axis === "x" ? Math.floor(z) : Math.floor(x)) - 1;
  const tile = (a: number, b: number): [number, number] => (axis === "x" ? [a, b] : [b, a]);
  const wetAt = (a: number) => [0, 1, 2].some((k) => wetTile(t, ...tile(a, across0 + k)));
  if (!wetAt(along)) return null;
  let lo = along;
  let hi = along;
  while (wetAt(lo - 1) && along - lo < 12) lo -= 1;
  while (wetAt(hi + 1) && hi - along < 12) hi += 1;
  if (hi - lo + 3 > 7) return null;
  // 판: 물 양쪽으로 마른 땅 한 칸씩 더(lo-1 ~ hi+1), 그 너머 두 칸은 풀밭
  for (const a of [lo - 1, lo - 2, lo - 3, hi + 1, hi + 2, hi + 3]) {
    for (let k = 0; k < 3; k += 1) if (!dryGrassTile(t, ...tile(a, across0 + k))) return null;
  }
  const a0 = lo - 1;
  const a1 = hi + 2;
  const rect: Rect = axis === "x" ? [a0, across0, a1, across0 + 3] : [across0, a0, across0 + 3, a1];
  return { rect, axis };
}

/** 남쪽 해안의 곧은 자리에 3칸 폭 부두(모래 4칸 + 바다로 9칸). 하구·반도·만에서 떨어진 자리를 고른다. */
function placePier(t: IslandTerrain, random: () => number): IslandTerrainSpec["pier"] {
  const c = t.shape;
  const s = c.spec!;
  const avoid = [...(s.mouths ?? []).map((m) => [m.angle, 0.32] as const), ...(s.bays ?? []).map((b) => [b.angle, 0.4] as const),
    ...(s.peninsula ? [[s.peninsula.angle, 0.6] as const] : [])];
  const offsets: number[] = [];
  for (let k = -12; k <= 12; k += 1) offsets.push(k * 0.05);
  const start = (random() - 0.5) * 0.4;
  offsets.sort((p, q) => Math.abs(p - start) - Math.abs(q - start));
  for (const off of offsets) {
    const a = Math.PI / 2 + off;
    if (avoid.some(([angle, gap]) => Math.abs(angleDiff(a, angle)) < gap)) continue;
    const x0 = Math.round(c.x + Math.cos(a) * shoreRadiusAt(a, c)) - 1;
    // 세 칸 줄마다 해안선 z(섬 안에서 바다로 처음 바뀌는 곳)
    const shoreZ: number[] = [];
    for (let k = 0; k < 3; k += 1) {
      const x = x0 + k + 0.5;
      let z = c.z + 20;
      while (z < c.z + 120 && islandZoneAt(x, z, c) !== "sea") z += 1;
      while (z > c.z + 20 && islandZoneAt(x, z - 0.25, c) === "sea") z -= 0.25;
      shoreZ.push(z);
    }
    if (Math.max(...shoreZ) - Math.min(...shoreZ) > 1.2) continue;
    const z0 = Math.floor(Math.min(...shoreZ)) - 4;
    const z1 = Math.ceil(Math.max(...shoreZ)) + 9;
    // 부두 뿌리 둘레는 모래·풀이고 물(강)이 아니다
    let ok = true;
    for (let k = -1; k <= 3 && ok; k += 1) {
      for (let r = z0 - 2; r < z0 + 3 && ok; r += 1) {
        if (wetTile(t, x0 + k, r) || islandZoneAt(x0 + k + 0.5, r + 0.5, c) === "sea") ok = false;
      }
    }
    if (!ok) continue;
    return { rect: [x0, z0, x0 + 3, z1] };
  }
  return null;
}

/** 해안 바위 군락(북쪽과 북쪽 두 모서리, 반도·하구·만은 피한다)과 강 샘 둘레 바위. */
function placeRocks(t: IslandTerrain, random: () => number, head: Point): (readonly [number, number, number])[] {
  const c = t.shape;
  const s = c.spec!;
  const avoid = [...(s.mouths ?? []).map((m) => m.angle), ...(s.bays ?? []).map((b) => b.angle), ...(s.peninsula ? [s.peninsula.angle] : [])];
  const rocks: [number, number, number][] = [];
  const clusters = [-Math.PI / 2 + jitter(random, 0.15), -Math.PI / 4 + jitter(random, 0.08), (-3 * Math.PI) / 4 + jitter(random, 0.08)];
  for (const center of clusters) {
    if (avoid.some((a) => Math.abs(angleDiff(center, a)) < 0.35)) continue;
    const count = 7 + Math.floor(random() * 4);
    for (let k = 0; k < count; k += 1) {
      const a = center + jitter(random, 0.075);
      const r = shoreRadiusAt(a, c) - 2.3 - random() * 2;
      const [x, z] = polar(c, a, r);
      const size = round1(0.8 + random() * 1.1);
      if (rocks.some(([rx, rz, rs]) => Math.hypot(rx - x, rz - z) < (rs + size) * 0.55)) continue;
      if (t.waterDepth(x, z) > -3) continue;
      rocks.push([round1(x), round1(z), size]);
    }
  }
  // 샘: 강이 시작하는 곳 뒤(북쪽)에 바위 몇 개
  for (let k = 0; k < 4; k += 1) {
    const a = -Math.PI / 2 + (k - 1.5) * 0.65 + jitter(random, 0.12);
    const r = 2.9 + random() * 0.8;
    const x = head[0] + Math.cos(a) * r;
    const z = head[1] + Math.sin(a) * r;
    rocks.push([round1(x), round1(z), round1(0.8 + random() * 0.6)]);
  }
  return rocks;
}

