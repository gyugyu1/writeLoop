// 바깥 마을 섬의 모양(그림을 그리지 않는 계산): 섬 가운데에서 풀밭 → 모래사장 → 바다로 이어진다.
// 2026-12-06 동물의 숲식 섬: 둥근 원 대신 모서리가 둥근 사각형(superellipse) 바탕에 유기적인 해안선 굴곡을 더하고,
// 시드마다 반도(곶)·완만한 만·강 하구(바다가 하구로 파고드는 홈)를 얹는다(모양 값은 village-terrain이 시드로 정한다).
// 모양은 섬 가운데에서 본 각도 a(atan2(dz, dx))마다의 반지름으로 적는다(가운데에서 보이는 별 모양 섬). 그래서 걷기(village.ts 막힌 칸),
// 땅·모래·바다 그리기(lobby3d-village·village-shore), 발소리(footstep-surface), 지도(village-map)가 모두 이 파일의 같은 식을 쓰고,
// 셰이더는 islandGlsl(shape)이 같은 값으로 만든 GLSL을 쓴다. 해안까지의 거리는 반지름 차이를 해안선 기울기로 나눠 수직 거리에 가깝게 잰다.
// 모양 값(spec)이 없는 섬(예전 배치 파일·시드 마을 경계만 아는 계산)은 예전의 둥근 섬(LEGACY_ISLAND_SHAPE)이다.

export interface IslandCenter {
  x: number;
  z: number;
}

/** [진폭(칸), 둘레 물결 수, 위상]. 정수 물결 수라 둘레가 이어진다. */
export type IslandWave = readonly [number, number, number];

/** 만·하구 홈: 각도 angle 가운데에서 length칸 안쪽으로 드는 종 모양. width는 각도(라디안) 반폭. */
export interface IslandBump {
  angle: number;
  width: number;
  length: number;
}

/**
 * 반도(곶): 섬 가운데에서 각도 angle 방향으로 뻗은 캡슐(끝이 둥근 막대) 모양 땅. 끝 둥근 부분의 가운데가 섬 가운데에서 reach칸,
 * 해안선 반폭이 radius칸이다. 풀밭은 반폭이 PENINSULA_SAND만큼 좁아 둘레에 모래 띠가 남는다. 섬 바탕과 부드럽게(둥근 목) 이어 붙인다.
 */
export interface IslandPeninsula {
  angle: number;
  radius: number;
  reach: number;
}

/** 섬 모양 값(시드마다 다르다. 배치 파일·시드 마을 생성기가 정한다). */
export interface IslandShapeSpec {
  /** 해안선 바탕 둥근 사각형의 가로(x)·세로(z) 반폭(칸)과 모서리 둥근 정도(superellipse 지수: 2면 원·타원, 클수록 사각형). */
  ax: number;
  az: number;
  n: number;
  /** 모래사장 평균 폭(칸): 풀밭 가장자리 바탕은 해안선 바탕에서 이만큼 안쪽이다. */
  sand: number;
  shoreWaves: readonly IslandWave[];
  grassWaves: readonly IslandWave[];
  /** 반도(곶): 풀밭이 바다로 돌출한다(둘레는 좁은 모래). */
  peninsula?: IslandPeninsula | null;
  /** 완만한 만: 해안선과 풀밭이 함께 안쪽으로 든다(length가 드는 깊이). */
  bays?: readonly IslandBump[];
  /** 강 하구: 바다가 강 끝으로 파고드는 홈(length가 드는 깊이). 풀밭은 하구 물가에서 조금 물러난다. */
  mouths?: readonly IslandBump[];
}

/** 섬 하나: 가운데와 모양 값. spec이 없으면 예전 둥근 섬이다. */
export interface IslandShape extends IslandCenter {
  spec?: IslandShapeSpec | null;
}

/** 예전 둥근 섬(2026-12-05 1.5배 확장): 풀밭 51, 해안선 64(모래사장 13칸). 모양 값이 없는 섬과 시드 마을 경계 계산이 쓴다. */
export const ISLAND_GRASS_RADIUS = 76.5;
export const ISLAND_SHORE_RADIUS = 96;
export const LEGACY_ISLAND_SHAPE: IslandShapeSpec = {
  ax: ISLAND_SHORE_RADIUS,
  az: ISLAND_SHORE_RADIUS,
  n: 2,
  sand: ISLAND_SHORE_RADIUS - ISLAND_GRASS_RADIUS,
  shoreWaves: [[1.2, 3, 0.7], [0.7, 5, 2.1], [0.3, 11, 4.0]],
  grassWaves: [[0.9, 4, 1.9], [0.5, 7, 0.3], [0.2, 13, 2.6]]
};

/**
 * 바다 판이 섬 가운데에서 덮는 반지름(칸). 거의 평평한 지평선(보는 점에서 65~120칸 앞)을 섬 끝에 서서 보아도, 화면 옆 끝까지 지평선 너머가 바다 판 안이다.
 * 지평선 너머는 지평선 대기(장면 안개)로 하늘 지평선 색이고, 카메라 far(200) 밖은 같은 색의 하늘 바탕이 보인다.
 * 반도 끝·둥근 사각형 모서리(가운데에서 약 80칸)에서도 해안선 너머로 200칸 넘게 덮는다.
 */
export const ISLAND_SEA_OUTER = 433.5;
/** 걸을 수 있는 끝: 해안선에서 이만큼(칸) 안쪽. 물가의 젖은 모래까지 걸어가고 물에는 들어가지 않는다. */
export const ISLAND_WALK_INSET = 1;
/** 모래가 풀로 바래는 폭(풀밭 가장자리 안팎으로, 칸). */
export const ISLAND_SAND_BLEND = 1.4;
/** 하구·만에서 풀밭 가장자리가 해안선에서 적어도 이만큼(칸) 물러난다(모래 띠). */
export const ISLAND_MIN_SAND = 2.2;
/**
 * 카메라 끝 상자가 섬 밖으로 더 덮는 폭(칸). 앞뒤(z)는 해안선을 감싸는 상자에서 잰다(물가에 서도 화면 아래 끝에 물이 보이게 넉넉히).
 * 옆(x)은 걸을 수 있는 가장 바깥 칸 가운데에서 잰다: 낮은 마을 카메라의 화면 아래 끝 줄 반폭(약 2.3칸)보다 1칸 넘게 작아,
 * 마을 왼쪽·오른쪽 끝 두 칸에서는 카메라가 멈춘다(화면 위쪽은 원근으로 옆 바다가 넓게 보인다).
 */
export const ISLAND_SEA_VIEW = { x: 1, z: 3 } as const;

const TAU = Math.PI * 2;
const specOf = (shape: IslandShape | IslandShapeSpec | null | undefined): IslandShapeSpec =>
  !shape ? LEGACY_ISLAND_SHAPE : "ax" in shape ? shape : shape.spec ?? LEGACY_ISLAND_SHAPE;

const wave = (list: readonly IslandWave[], angle: number) => list.reduce((sum, [amp, k, phase]) => sum + amp * Math.sin(k * angle + phase), 0);

/** 두 각의 차(-π..π). */
export function angleDiff(a: number, b: number): number {
  const d = (a - b + Math.PI) % TAU;
  return (d < 0 ? d + TAU : d) - Math.PI;
}

/** 만·하구 단면: 가운데가 가장 깊은 종 모양. */
const bell = (t: number) => (Math.abs(t) < 1 ? (1 - t * t) * (1 - t * t) : 0);
/** 반도 둘레 모래 폭(칸): 풀밭 캡슐 반폭은 해안선 캡슐보다 이만큼 좁다. */
export const PENINSULA_SAND = 3;
/** 반도를 섬 바탕에 이어 붙이는 둥근 목의 너비(칸, 부드러운 최댓값의 k). */
const PENINSULA_FILLET = 4.5;
/** 만에서 풀밭이 드는 깊이(해안선이 드는 깊이에 곱한다). */
const BAY_GRASS = 0.85;

/** 둥근 사각형(superellipse) 반지름. */
function superRadius(a: number, ax: number, az: number, n: number): number {
  const c = Math.abs(Math.cos(a)) / ax + 1e-9;
  const s = Math.abs(Math.sin(a)) / az + 1e-9;
  return (c ** n + s ** n) ** (-1 / n);
}

/** 가운데에서 각도 a로 나간 반직선이 반도 캡슐(반폭 rho)을 나가는 반지름. 캡슐이 없는 쪽이면 -1000. */
function capsuleRadius(a: number, p: IslandPeninsula, rho: number): number {
  const d = angleDiff(a, p.angle);
  const cos = Math.cos(d);
  if (cos <= 0) return -1000;
  const sin = Math.abs(Math.sin(d));
  if (sin * p.reach <= rho) return p.reach * cos + Math.sqrt(rho * rho - (p.reach * sin) ** 2);
  return rho / sin;
}

/** 부드러운 최댓값(둘이 k 안으로 가까우면 둥글게 잇는다). */
function smoothMax(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * k) / 4;
}

function bumps(list: readonly IslandBump[] | undefined, a: number, profile: (t: number) => number, widthScale = 1, lengthScale = 1): number {
  if (!list) return 0;
  let sum = 0;
  for (const b of list) sum += b.length * lengthScale * profile(angleDiff(a, b.angle) / (b.width * widthScale));
  return sum;
}

/** 표를 쓰지 않는 정확한 해안선 반지름(시드 지형을 만드는 중 한두 번 묻는 바탕 모양에 쓴다). */
export function exactShore(angle: number, s: IslandShapeSpec): number {
  let r = superRadius(angle, s.ax, s.az, s.n) + wave(s.shoreWaves, angle);
  if (s.peninsula) r = smoothMax(r, capsuleRadius(angle, s.peninsula, s.peninsula.radius), PENINSULA_FILLET);
  r -= bumps(s.bays, angle, bell);
  r -= bumps(s.mouths, angle, bell);
  return r;
}

/** 표를 쓰지 않는 정확한 풀밭 가장자리 반지름. */
export function exactGrass(angle: number, s: IslandShapeSpec, shore?: number): number {
  let r = superRadius(angle, s.ax - s.sand, s.az - s.sand, s.n) + wave(s.grassWaves, angle);
  if (s.peninsula) r = smoothMax(r, capsuleRadius(angle, s.peninsula, s.peninsula.radius - PENINSULA_SAND), PENINSULA_FILLET);
  r -= bumps(s.bays, angle, bell, 1, BAY_GRASS);
  if (!s.mouths?.length && !s.bays?.length && !s.peninsula) return r;
  return Math.min(r, (shore ?? exactShore(angle, s)) - ISLAND_MIN_SAND);
}

/**
 * 시드 섬 모양은 각도 표(LUT_SIZE칸, 약 0.18도 간격)에서 이웃 두 값을 이어 읽는다(마을 걷기 격자·지도·장식을 짓는 계산이 수만 번 묻는다).
 * 정확한 식과의 차이는 0.01칸보다 작다. 예전 둥근 섬은 식 그대로 계산한다.
 */
const LUT_SIZE = 2048;
const lutCache = new WeakMap<IslandShapeSpec, { shore: Float64Array; grass: Float64Array }>();
function lutOf(s: IslandShapeSpec) {
  let table = lutCache.get(s);
  if (!table) {
    const shore = new Float64Array(LUT_SIZE + 1);
    const grass = new Float64Array(LUT_SIZE + 1);
    for (let i = 0; i <= LUT_SIZE; i += 1) {
      const a = (i / LUT_SIZE) * TAU - Math.PI;
      shore[i] = exactShore(a, s);
      grass[i] = exactGrass(a, s, shore[i]);
    }
    table = { shore, grass };
    lutCache.set(s, table);
  }
  return table;
}
function lookup(values: Float64Array, angle: number, shape: IslandShapeSpec, exact: (a: number, s: IslandShapeSpec) => number): number {
  let u = ((angle + Math.PI) / TAU) * LUT_SIZE;
  u = ((u % LUT_SIZE) + LUT_SIZE) % LUT_SIZE;
  const i = Math.floor(u);
  // At the narrow peninsula neck, interpolation can cut across a sharp turn.
  if (Math.abs(values[i + 1] - values[i]) > 0.2) return exact(angle, shape);
  const f = u - i;
  return values[i] + (values[i + 1] - values[i]) * f;
}

/** 각도 a(가운데에서 atan2(z, x))의 해안선 반지름. */
export function shoreRadiusAt(angle: number, shape?: IslandShape | IslandShapeSpec | null): number {
  const s = specOf(shape);
  return s === LEGACY_ISLAND_SHAPE ? exactShore(angle, s) : lookup(lutOf(s).shore, angle, s, exactShore);
}

/** 각도 a의 풀밭 가장자리 반지름(이 밖은 모래). */
export function grassEdgeRadiusAt(angle: number, shape?: IslandShape | IslandShapeSpec | null): number {
  const s = specOf(shape);
  return s === LEGACY_ISLAND_SHAPE ? exactGrass(angle, s) : lookup(lutOf(s).grass, angle, s, exactGrass);
}

/** 각도 a에서 걸을 수 있는 끝 반지름. */
export function walkRadiusAt(angle: number, shape?: IslandShape | IslandShapeSpec | null): number {
  return shoreRadiusAt(angle, shape) - ISLAND_WALK_INSET;
}

/** 각도를 촘촘히 나눠 잰 해안선 반지름의 가장 큰 값·작은 값과 풀밭 가장자리의 가장 작은 값·큰 값. */
const extentCache = new WeakMap<IslandShapeSpec, { maxShore: number; minShore: number; minGrass: number; maxGrass: number }>();
export function islandExtent(shape?: IslandShape | IslandShapeSpec | null) {
  const s = specOf(shape);
  const cached = extentCache.get(s);
  if (cached) return cached;
  // 예전 둥근 섬은 원 반지름 ± 물결 진폭 합(예전 상수 그대로), 시드 섬은 각도 표로 잰다
  if (s === LEGACY_ISLAND_SHAPE) {
    const amps = (list: readonly IslandWave[]) => list.reduce((sum, [amp]) => sum + amp, 0);
    const legacyOut = {
      maxShore: ISLAND_SHORE_RADIUS + amps(s.shoreWaves),
      minShore: ISLAND_SHORE_RADIUS - amps(s.shoreWaves),
      minGrass: ISLAND_GRASS_RADIUS - amps(s.grassWaves),
      maxGrass: ISLAND_GRASS_RADIUS + amps(s.grassWaves)
    };
    extentCache.set(s, legacyOut);
    return legacyOut;
  }
  const out = { maxShore: -Infinity, minShore: Infinity, minGrass: Infinity, maxGrass: -Infinity };
  const table = lutOf(s);
  const steps = LUT_SIZE;
  for (let i = 0; i < steps; i += 1) {
    const shore = table.shore[i];
    const grass = table.grass[i];
    out.maxShore = Math.max(out.maxShore, shore);
    out.minShore = Math.min(out.minShore, shore);
    out.minGrass = Math.min(out.minGrass, grass);
    out.maxGrass = Math.max(out.maxGrass, grass);
  }
  // 촘촘히 나눈 사이의 봉우리를 놓치지 않게 조금 넉넉히
  out.maxShore += 0.05;
  out.maxGrass += 0.05;
  out.minShore -= 0.05;
  out.minGrass -= 0.05;
  extentCache.set(s, out);
  return out;
}

/** 예전 둥근 섬의 해안선이 가장 멀리 나가는·가장 안쪽으로 드는 반지름과 풀밭 가장자리가 가장 안쪽으로 드는 반지름. */
export const ISLAND_MAX_SHORE = islandExtent(LEGACY_ISLAND_SHAPE).maxShore;
export const ISLAND_MIN_SHORE = islandExtent(LEGACY_ISLAND_SHAPE).minShore;
export const ISLAND_MIN_GRASS = islandExtent(LEGACY_ISLAND_SHAPE).minGrass;

export type IslandZone = "grass" | "sand" | "sea";

/** 점 (x, z)이 풀밭·모래사장·바다 가운데 어디인지. 모래와 풀이 바래는 띠는 가운데(풀밭 가장자리)에서 가른다. */
export function islandZoneAt(x: number, z: number, shape: IslandShape): IslandZone {
  const dx = x - shape.x;
  const dz = z - shape.z;
  const r = Math.hypot(dx, dz);
  if (r < islandExtent(shape).minGrass) return "grass";
  const a = Math.atan2(dz, dx);
  if (r >= shoreRadiusAt(a, shape)) return "sea";
  return r >= grassEdgeRadiusAt(a, shape) ? "sand" : "grass";
}

/** 점 (x, z)이 걸을 수 있는 섬 안(해안선에서 ISLAND_WALK_INSET 안쪽)인지. */
export function insideIslandWalk(x: number, z: number, shape: IslandShape): boolean {
  const dx = x - shape.x;
  const dz = z - shape.z;
  const r = Math.hypot(dx, dz);
  if (r < islandExtent(shape).minShore - ISLAND_WALK_INSET) return true;
  return r <= walkRadiusAt(Math.atan2(dz, dx), shape);
}

/** 반지름 함수 f에서 점까지의 거리(칸, 안쪽이 +): 반지름 차이를 해안선 기울기로 나눠 수직 거리에 가깝게 잰다. */
function edgeDistance(x: number, z: number, shape: IslandShape, f: (a: number, s: IslandShapeSpec) => number): number {
  const s = specOf(shape);
  const dx = x - shape.x;
  const dz = z - shape.z;
  const r = Math.hypot(dx, dz);
  const a = Math.atan2(dz, dx);
  const edge = f(a, s);
  // 가장자리에서 먼 곳(섬 가운데 등)은 반지름 차이 그대로(셰이더 islandShoreDist와 같은 규칙)
  if (Math.abs(edge - r) > EDGE_NEAR) return edge - r;
  const h = 0.004;
  const slope = (f(a + h, s) - f(a - h, s)) / (2 * h) / Math.max(r, 1e-6);
  return (edge - r) / Math.sqrt(1 + slope * slope);
}

/** 해안 거리에서 기울기로 나눠 재는 범위(칸). 셰이더도 같은 값(바다 10칸, 모래 6칸 안)을 쓴다. */
const EDGE_NEAR = 10;

/**
 * 각도 a의 해안선 점과 바다 쪽(바깥) 단위 법선. 반도 옆·하구 홈처럼 해안선이 가운데 방향과 비스듬한 곳에서도 물가에 수직이다.
 * 해변 낚시·조깅 자리가 이 법선을 따라 물가에서 안쪽으로 든다.
 */
export function shoreFrameAt(angle: number, shape: IslandShape): { x: number; z: number; nx: number; nz: number } {
  const h = 0.004;
  const r = shoreRadiusAt(angle, shape);
  const dr = (shoreRadiusAt(angle + h, shape) - shoreRadiusAt(angle - h, shape)) / (2 * h);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = dr * cos - r * sin;
  const tz = dr * sin + r * cos;
  const len = Math.hypot(tx, tz) || 1;
  return { x: shape.x + cos * r, z: shape.z + sin * r, nx: tz / len, nz: -tx / len };
}

/** 점 (x, z)에서 해안선까지의 거리(칸). 섬 안이 +, 바다가 -. */
export function islandShoreDistance(x: number, z: number, shape: IslandShape): number {
  return edgeDistance(x, z, shape, shoreRadiusAt);
}

/** 점 (x, z)에서 풀밭 가장자리까지의 거리(칸). 풀밭 안이 +. */
export function islandGrassDistance(x: number, z: number, shape: IslandShape): number {
  return edgeDistance(x, z, shape, grassEdgeRadiusAt);
}

/** 해안선을 감싸는 상자(각도를 촘촘히 나눠 잰다). 카메라 끝 상자는 이 상자에서 ISLAND_SEA_VIEW만큼 넓다. */
export function islandShoreBox(shape: IslandShape): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const steps = 1440;
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * TAU;
    const r = shoreRadiusAt(a, shape);
    const x = shape.x + Math.cos(a) * r;
    const z = shape.z + Math.sin(a) * r;
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minZ = Math.min(box.minZ, z);
    box.maxZ = Math.max(box.maxZ, z);
  }
  return box;
}

/** 걸을 수 있는 칸(칸 가운데가 걷기 끝 안) 가운데 가장 왼쪽·오른쪽 칸 가운데 x. */
export function islandWalkSpanX(shape: IslandShape): { minX: number; maxX: number } {
  const grid = islandWalkGrid(shape);
  const column = (c: number) => {
    for (let r = grid.originZ; r < grid.originZ + grid.depth; r += 1) if (insideIslandWalk(c + 0.5, r + 0.5, shape)) return true;
    return false;
  };
  let minX = Infinity;
  let maxX = -Infinity;
  // 왼쪽·오른쪽 끝에서 안쪽으로 처음 걸을 수 있는 칸이 있는 줄을 찾는다
  for (let c = grid.originX; c < grid.originX + grid.width; c += 1) {
    if (column(c)) {
      minX = c + 0.5;
      break;
    }
  }
  for (let c = grid.originX + grid.width - 1; c >= grid.originX; c -= 1) {
    if (column(c)) {
      maxX = c + 0.5;
      break;
    }
  }
  return { minX, maxX };
}

/** 섬 걷기 격자: 걸을 수 있는 끝을 모두 덮는 정수 칸 상자(바닥 시작 칸과 크기). extra는 더 덮을 칸(바다로 나간 부두). */
export function islandWalkGrid(shape: IslandShape, extra = 0): { originX: number; originZ: number; width: number; depth: number } {
  const reach = islandExtent(shape).maxShore - ISLAND_WALK_INSET + 1 + extra;
  const originX = Math.floor(shape.x - reach);
  const originZ = Math.floor(shape.z - reach);
  return { originX, originZ, width: Math.ceil(shape.x + reach) - originX, depth: Math.ceil(shape.z + reach) - originZ };
}

const glslFloat = (n: number) => {
  const v = Math.round(n * 1e6) / 1e6;
  return Number.isInteger(v) ? `${v}.0` : `${v}`;
};
const glslWave = (list: readonly IslandWave[]) =>
  list.length ? list.map(([amp, k, phase]) => `${glslFloat(amp)} * sin(${glslFloat(k)} * a + ${glslFloat(phase)})`).join(" + ") : "0.0";
const glslBumps = (list: readonly IslandBump[] | undefined, fn: string, widthScale: number, lengthScale: number) =>
  (list ?? []).map((b) => ` - ${glslFloat(b.length * lengthScale)} * ${fn}(islandAngleDiff(a, ${glslFloat(b.angle)}) / ${glslFloat(b.width * widthScale)})`).join("");

/** 모양 값을 줄인 글(셰이더 프로그램 캐시 열쇠에 쓴다). */
export function islandShapeKey(shape?: IslandShape | IslandShapeSpec | null): string {
  const s = specOf(shape);
  let h = 2166136261;
  const text = JSON.stringify(s);
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/**
 * 셰이더용 해안선·풀밭 가장자리 함수(위 TS 식과 같은 값). islandShoreRadius(a)·islandGrassRadius(a)와,
 * 기울기로 나눈 해안선 거리 islandShoreDist(rel)(섬 안이 +)를 만든다. 반지름 차이가 near칸보다 크면 기울기를 재지 않는다(먼바다는 반지름 차이로 충분하다).
 */
export function islandGlsl(shape?: IslandShape | IslandShapeSpec | null): string {
  const s = specOf(shape);
  const p = s.peninsula;
  const capsule = (rho: number) => (p ? `islandCapsule(a, ${glslFloat(p.angle)}, ${glslFloat(p.reach)}, ${glslFloat(rho)})` : "");
  const penShore = p ? `r = islandSmoothMax(r, ${capsule(p.radius)}, ${glslFloat(PENINSULA_FILLET)});` : "";
  const penGrass = p ? `r = islandSmoothMax(r, ${capsule(p.radius - PENINSULA_SAND)}, ${glslFloat(PENINSULA_FILLET)});` : "";
  const clampGrass = s.mouths?.length || s.bays?.length || p;
  return `
float islandAngleDiff(float a, float b) { return mod(a - b + 3.14159265, 6.2831853) - 3.14159265; }
float islandCapsule(float a, float angle, float reach, float rho) {
  float d = islandAngleDiff(a, angle);
  float c = cos(d);
  float s = abs(sin(d));
  if (c <= 0.0) return -1000.0;
  if (s * reach <= rho) return reach * c + sqrt(max(rho * rho - reach * reach * s * s, 0.0));
  return rho / s;
}
float islandSmoothMax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}
float islandBell(float t) { float q = max(1.0 - t * t, 0.0); return q * q; }
float islandSuper(float a, float ax, float az) {
  float c = abs(cos(a)) / ax + 1e-9;
  float s = abs(sin(a)) / az + 1e-9;
  return pow(pow(c, ${glslFloat(s.n)}) + pow(s, ${glslFloat(s.n)}), ${glslFloat(-1 / s.n)});
}
float islandShoreRadius(float a) {
  float r = islandSuper(a, ${glslFloat(s.ax)}, ${glslFloat(s.az)}) + ${glslWave(s.shoreWaves)};
  ${penShore}
  return r${glslBumps(s.bays, "islandBell", 1, 1)}${glslBumps(s.mouths, "islandBell", 1, 1)};
}
float islandGrassRadius(float a) {
  float r = islandSuper(a, ${glslFloat(s.ax - s.sand)}, ${glslFloat(s.az - s.sand)}) + ${glslWave(s.grassWaves)};
  ${penGrass}
  r = r${glslBumps(s.bays, "islandBell", 1, BAY_GRASS)};
  ${clampGrass ? `return min(r, islandShoreRadius(a) - ${glslFloat(ISLAND_MIN_SAND)});` : "return r;"}
}
float islandShoreDist(vec2 rel, float near) {
  float r = max(length(rel), 1e-4);
  float a = atan(rel.y, rel.x);
  float d = islandShoreRadius(a) - r;
  if (abs(d) > near) return d;
  float slope = (islandShoreRadius(a + 0.004) - islandShoreRadius(a - 0.004)) / (0.008 * r);
  return d * inversesqrt(1.0 + slope * slope);
}
`;
}

// ---------- 섬 바깥 풀밭 나무 ----------

/** 섬 바깥 풀밭(예전 경계 원과 모래사장 사이)에 심는 나무 한 그루. 걷기를 막고(0.8칸), 마을 안 나무와 같은 모델로 그린다. */
export interface IslandGroveTree {
  x: number;
  z: number;
  species: "A" | "Pine";
}

/** 바깥 풀밭 나무 수와 서로 띄울 거리(칸), 안쪽 반지름과 풀밭 가장자리에서 띄울 거리(칸). 마을 1.5배 확장으로 고리가 넓어져 30에서 60그루로 늘렸다. */
const GROVE_COUNT = 60;
const GROVE_GAP = 4.2;
const GROVE_INNER_CLEAR = 1.6;
const GROVE_EDGE_CLEAR = 2.2;

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * 안쪽 반지름(innerRadius) 밖 풀밭에 성기게 심는 나무 자리. 후보 순서는 늘 같고(가운데만 따른다), blocked가 막는 자리(시드 마을의 건물·길·광장·물가 등)는 건너뛰고 다음 후보를 본다.
 * 모래사장 쪽(바깥)은 Pine을 조금 더 많이 둔다.
 */
export function islandGroveTrees(shape: IslandShape, innerRadius: number, blocked: (x: number, z: number) => boolean = () => false): IslandGroveTree[] {
  const rnd = seeded(4049);
  const trees: IslandGroveTree[] = [];
  for (let tries = 0; tries < 6000 && trees.length < GROVE_COUNT; tries += 1) {
    const a = rnd() * Math.PI * 2;
    const t = rnd();
    const lo = innerRadius + GROVE_INNER_CLEAR;
    const hi = grassEdgeRadiusAt(a, shape) - GROVE_EDGE_CLEAR;
    const r = lo + (hi - lo) * t;
    const species = rnd() < 0.35 + 0.4 * t ? "Pine" : "A";
    const x = Math.round((shape.x + Math.cos(a) * r) * 10) / 10;
    const z = Math.round((shape.z + Math.sin(a) * r) * 10) / 10;
    if (hi <= lo || trees.some((o) => Math.hypot(o.x - x, o.z - z) < GROVE_GAP) || blocked(x, z)) continue;
    trees.push({ x, z, species });
  }
  return trees;
}
