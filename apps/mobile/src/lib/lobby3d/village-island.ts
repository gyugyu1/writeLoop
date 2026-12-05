// 바깥 마을 섬의 모양(그림을 그리지 않는 계산): 마을 경계 원과 같은 가운데에서 풀밭 → 모래사장 → 바다로 이어진다.
// 시드 마을(건물·길·마을 안 나무)은 시드 마을 경계 원(village-layout.json boundary, 반지름 45: 2026-12-05 시청·중앙 광장 자리를 내며 26에서 30으로, 같은 날 새 이웃 셋이 오며 마을을 1.5배로 넓혀 45로) 안에 두고,
// 섬은 풀밭(GRASS_RADIUS까지)과 모래사장(SHORE_RADIUS 해안선까지)으로 이어진다. 해안선 너머는 바다라 걸을 수 없다.
// 가장자리는 사인 몇 개를 섞어 부드럽게 들쭉날쭉하다. 걷기(village.ts 막힌 칸), 땅·모래·바다 그리기(lobby3d-village·village-sea),
// 발소리(footstep-surface)가 모두 이 파일의 같은 식을 쓴다. 셰이더는 islandGlsl()이 같은 상수로 만든 GLSL을 쓴다.

export interface IslandCenter {
  x: number;
  z: number;
}

/** 풀밭 가장자리(모래가 시작하는 곳) 평균 반지름(칸). 2026-12-05 마을 1.5배 확장으로 34에서 51로 넓혔다(시드 마을 경계 45보다 6칸 넓다). */
export const ISLAND_GRASS_RADIUS = 51;
/**
 * 해안선(바닷물이 시작하는 곳) 평균 반지름(칸). 모래사장은 평균 13칸 폭이다(2026-12-05 해변 확장: 예전 6칸의 두 배 남짓).
 * 마을 1.5배 확장(풀밭 34 → 51)에서도 모래사장 폭은 그대로 두고 해안선을 함께 밀었다(47 → 64).
 */
export const ISLAND_SHORE_RADIUS = 64;
/**
 * 바다 판이 섬 가운데에서 덮는 반지름(칸). 거의 평평한 지평선(보는 점에서 65~120칸 앞)을 섬 끝에 서서 보아도, 화면 옆 끝까지 지평선 너머가 바다 판 안이다.
 * 지평선 너머는 지평선 대기(장면 안개)로 하늘 지평선 색이고, 카메라 far(200) 밖은 같은 색의 하늘 바탕이 보인다.
 * 해안선 너머로 225칸을 덮는다(해안선 47일 때 272였고, 마을 1.5배 확장으로 해안선이 17칸 밀려 289).
 */
export const ISLAND_SEA_OUTER = 289;
/** 걸을 수 있는 끝: 해안선에서 이만큼(칸) 안쪽. 물가의 젖은 모래까지 걸어가고 물에는 들어가지 않는다. */
export const ISLAND_WALK_INSET = 1;
/** 모래가 풀로 바래는 폭(풀밭 가장자리 안팎으로, 칸). */
export const ISLAND_SAND_BLEND = 1.4;
/**
 * 카메라 끝 상자가 섬 밖으로 더 덮는 폭(칸). 앞뒤(z)는 해안선을 감싸는 상자에서 잰다(물가에 서도 화면 아래 끝에 물이 보이게 넉넉히).
 * 옆(x)은 걸을 수 있는 가장 바깥 칸 가운데에서 잰다: 낮은 마을 카메라의 화면 아래 끝 줄 반폭(약 2.3칸)보다 1칸 넘게 작아,
 * 마을 왼쪽·오른쪽 끝 두 칸에서는 카메라가 멈춘다(화면 위쪽은 원근으로 옆 바다가 넓게 보인다).
 */
export const ISLAND_SEA_VIEW = { x: 1, z: 3 } as const;

/** [진폭(칸), 둘레 물결 수, 위상] — 해안선. 정수 물결 수라 둘레가 이어진다. */
const SHORE_WAVES: readonly (readonly [number, number, number])[] = [
  [1.2, 3, 0.7],
  [0.7, 5, 2.1],
  [0.3, 11, 4.0]
];
/** 풀밭 가장자리(모래 시작). 해안선과 다른 물결이라 모래사장 폭이 곳마다 조금씩 다르다(약 9~17칸). */
const GRASS_WAVES: readonly (readonly [number, number, number])[] = [
  [0.9, 4, 1.9],
  [0.5, 7, 0.3],
  [0.2, 13, 2.6]
];

const wave = (list: typeof SHORE_WAVES, angle: number) => list.reduce((sum, [amp, k, phase]) => sum + amp * Math.sin(k * angle + phase), 0);
const maxWave = (list: typeof SHORE_WAVES) => list.reduce((sum, [amp]) => sum + amp, 0);

/** 각도 a(가운데에서 atan2(z, x))의 해안선 반지름. */
export function shoreRadiusAt(angle: number): number {
  return ISLAND_SHORE_RADIUS + wave(SHORE_WAVES, angle);
}

/** 각도 a의 풀밭 가장자리 반지름(이 밖은 모래). */
export function grassEdgeRadiusAt(angle: number): number {
  return ISLAND_GRASS_RADIUS + wave(GRASS_WAVES, angle);
}

/** 각도 a에서 걸을 수 있는 끝 반지름. */
export function walkRadiusAt(angle: number): number {
  return shoreRadiusAt(angle) - ISLAND_WALK_INSET;
}

/** 해안선이 가장 멀리 나가는 반지름(걷기 격자·바다 판 크기에 쓴다). */
export const ISLAND_MAX_SHORE = ISLAND_SHORE_RADIUS + maxWave(SHORE_WAVES);
/** 해안선이 가장 안쪽으로 드는 반지름. */
export const ISLAND_MIN_SHORE = ISLAND_SHORE_RADIUS - maxWave(SHORE_WAVES);
/** 풀밭 가장자리가 가장 안쪽으로 드는 반지름. */
export const ISLAND_MIN_GRASS = ISLAND_GRASS_RADIUS - maxWave(GRASS_WAVES);

export type IslandZone = "grass" | "sand" | "sea";

/** 점 (x, z)이 풀밭·모래사장·바다 가운데 어디인지. 모래와 풀이 바래는 띠는 가운데(풀밭 가장자리)에서 가른다. */
export function islandZoneAt(x: number, z: number, center: IslandCenter): IslandZone {
  const dx = x - center.x;
  const dz = z - center.z;
  const r = Math.hypot(dx, dz);
  if (r < ISLAND_MIN_GRASS) return "grass";
  const a = Math.atan2(dz, dx);
  if (r >= shoreRadiusAt(a)) return "sea";
  return r >= grassEdgeRadiusAt(a) ? "sand" : "grass";
}

/** 점 (x, z)이 걸을 수 있는 섬 안(해안선에서 ISLAND_WALK_INSET 안쪽)인지. */
export function insideIslandWalk(x: number, z: number, center: IslandCenter): boolean {
  const dx = x - center.x;
  const dz = z - center.z;
  const r = Math.hypot(dx, dz);
  if (r < ISLAND_MIN_SHORE - ISLAND_WALK_INSET) return true;
  return r <= walkRadiusAt(Math.atan2(dz, dx));
}

/** 해안선을 감싸는 상자(각도를 촘촘히 나눠 잰다). 카메라 끝 상자는 이 상자에서 ISLAND_SEA_VIEW만큼 넓다. */
export function islandShoreBox(center: IslandCenter): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const steps = 1440;
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const r = shoreRadiusAt(a);
    const x = center.x + Math.cos(a) * r;
    const z = center.z + Math.sin(a) * r;
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minZ = Math.min(box.minZ, z);
    box.maxZ = Math.max(box.maxZ, z);
  }
  return box;
}

/** 걸을 수 있는 칸(칸 가운데가 걷기 끝 안) 가운데 가장 왼쪽·오른쪽 칸 가운데 x. */
export function islandWalkSpanX(center: IslandCenter): { minX: number; maxX: number } {
  const grid = islandWalkGrid(center);
  let minX = Infinity;
  let maxX = -Infinity;
  for (let c = grid.originX; c < grid.originX + grid.width; c += 1) {
    for (let r = grid.originZ; r < grid.originZ + grid.depth; r += 1) {
      if (!insideIslandWalk(c + 0.5, r + 0.5, center)) continue;
      minX = Math.min(minX, c + 0.5);
      maxX = Math.max(maxX, c + 0.5);
    }
  }
  return { minX, maxX };
}

/** 섬 걷기 격자: 걸을 수 있는 끝을 모두 덮는 정수 칸 상자(바닥 시작 칸과 크기). */
export function islandWalkGrid(center: IslandCenter): { originX: number; originZ: number; width: number; depth: number } {
  const reach = ISLAND_MAX_SHORE - ISLAND_WALK_INSET + 1;
  const originX = Math.floor(center.x - reach);
  const originZ = Math.floor(center.z - reach);
  return { originX, originZ, width: Math.ceil(center.x + reach) - originX, depth: Math.ceil(center.z + reach) - originZ };
}

const glslFloat = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const glslWave = (list: typeof SHORE_WAVES) => list.map(([amp, k, phase]) => `${glslFloat(amp)} * sin(${glslFloat(k)} * a + ${glslFloat(phase)})`).join(" + ");

/** 셰이더용 해안선·풀밭 가장자리 함수(위 TS 식과 같은 상수). */
export function islandGlsl(): string {
  return `
float islandShoreRadius(float a) { return ${glslFloat(ISLAND_SHORE_RADIUS)} + ${glslWave(SHORE_WAVES)}; }
float islandGrassRadius(float a) { return ${glslFloat(ISLAND_GRASS_RADIUS)} + ${glslWave(GRASS_WAVES)}; }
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
 * 안쪽 반지름(innerRadius) 밖 풀밭에 성기게 심는 나무 자리. 후보 순서는 늘 같고(가운데만 따른다), blocked가 막는 자리(시드 마을의 건물·길·광장 등)는 건너뛰고 다음 후보를 본다.
 * 모래사장 쪽(바깥)은 Pine을 조금 더 많이 둔다.
 */
export function islandGroveTrees(center: IslandCenter, innerRadius: number, blocked: (x: number, z: number) => boolean = () => false): IslandGroveTree[] {
  const rnd = seeded(4049);
  const trees: IslandGroveTree[] = [];
  for (let tries = 0; tries < 6000 && trees.length < GROVE_COUNT; tries += 1) {
    const a = rnd() * Math.PI * 2;
    const t = rnd();
    const lo = innerRadius + GROVE_INNER_CLEAR;
    const hi = grassEdgeRadiusAt(a) - GROVE_EDGE_CLEAR;
    const r = lo + (hi - lo) * t;
    const species = rnd() < 0.35 + 0.4 * t ? "Pine" : "A";
    const x = Math.round((center.x + Math.cos(a) * r) * 10) / 10;
    const z = Math.round((center.z + Math.sin(a) * r) * 10) / 10;
    if (trees.some((o) => Math.hypot(o.x - x, o.z - z) < GROVE_GAP) || blocked(x, z)) continue;
    trees.push({ x, z, species });
  }
  return trees;
}
