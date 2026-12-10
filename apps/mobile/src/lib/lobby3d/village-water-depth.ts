import { grassEdgeRadiusAt, shoreRadiusAt, type IslandShape } from "./village-island";
import type { IslandTerrain } from "./village-terrain";

// 강·연못을 땅보다 낮게 판다(2026-12-08 물 깊이감): 걷는 땅(발 0, 풀밭 판 -0.02)은 그대로 두고,
// 물가 둘레 풀 둔덕 → 가파른 젖은 흙벽 → 수면(-0.75) → 물가의 얕은 모래 턱 → 가파르게 깊어지는 바닥(-1.45) → 가운데(-1.50)로 내려가는 높이를
// 물가 거리(waterDepth)로 정한다(2026-12-08 사용자 요청으로 더 깊게: 폭포·물웅덩이 조각 높이와 같다).
// 바다로 이어지는 하구에서는 모래사장을 지나며 파는 정도(carve)가 0으로 줄어 바다 높이와 이어진다.
// 그리는 쪽(village-water의 바닥·물 판, village-water-carve의 땅 구멍)이 같은 식을 쓴다. 높이는 평평한 세계 좌표이고 둥근 지평선은 그리는 쪽이 더한다.

/** 다 판 곳의 수면 높이(폭포 받는 물웅덩이 이음 조각의 수면과 같다). */
export const WATER_SURFACE_Y = -0.75;
/** 하구의 투명 수면이 바다와 겹치는 곳의 깊이 버퍼 여유. */
export const MOUTH_WATER_Y = WATER_SURFACE_Y + 0.004;
/** 물 밑 바닥 가장 깊은 곳(물가에서 BED_RUN칸 넘게 들어간 가운데). */
export const BED_DEEP_Y = -1.50;
/** 물가 쪽 깊은 바닥(가파른 물속 비탈 아래). */
export const BED_EDGE_Y = -1.45;
/** 물가 얕은 모래 턱: 물가에서 LEDGE칸까지 LEDGE_Y로 완만히, 그다음 DROP칸까지 BED_EDGE_Y로 가파르게. */
export const LEDGE = 0.25;
export const LEDGE_Y = -0.87;
export const LEDGE_END = 0.36;
export const LEDGE_END_Y = -0.95;
export const DROP = 0.7;
/** 물가에서 바닥이 가장 깊어지기까지의 거리(칸). */
export const BED_RUN = 1.6;
/** 둔덕 위(파인 판이 땅 밑으로 숨는 테두리) 높이: 풀밭(-0.02)·모래(-0.012)보다 0.03칸 넘게 밑이라 겹쳐도 깜빡이지 않는다. */
export const RIM_Y = -0.05;
/** 물가 바깥 이 거리(칸)부터 흙벽이 시작한다(라룹이가 설 수 있는 가장 물가 쪽은 약 -0.27). */
export const BANK_TOP = -0.22;
/**
 * 땅 판에 구멍을 내는 물가 거리(칸): 이보다 물 쪽이면 땅을 그리지 않고 파인 판이 보인다.
 * 흙벽이 시작하는 곳(BANK_TOP)보다 조금 물 쪽이라 풀밭(무늬·계절·젖음 그대로)이 흙벽 윗머리를 살짝 덮는 풀 턱이 되고,
 * 구멍 가장자리가 조금 어긋나도 보이는 것은 늘 풀밭 아니면 그 밑으로 내려간 흙벽이다(평평한 둔덕 띠·틈이 드러나지 않는다).
 */
export const CARVE_HOLE_DEPTH = -0.17;
/** 파인 판이 땅 밑으로 더 뻗는 물가 거리(칸): 구멍 가장자리가 조금 어긋나도 틈이 보이지 않게. */
export const CARVE_OUTER = -0.45;
/** 하구 쪽에서 파는 정도가 0(해안선 안쪽 이 거리)에서 1(이 거리)로 는다(칸). */
const CARVE_FROM_SHORE = 0;
const CARVE_FULL_SHORE = 3.6;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 해안선에서 안쪽으로 3.6칸 동안 해변 경사와 하구 단면을 함께 전환한다. */
function shoreCarve(x: number, z: number, shape: IslandShape): number {
  const dx = x - shape.x, dz = z - shape.z;
  const angle = Math.atan2(dz, dx);
  const shore = shoreRadiusAt(angle, shape);
  const distance = shore - Math.hypot(dx, dz);
  if (distance >= CARVE_FULL_SHORE) return 1;
  if (distance <= 0) return 0;
  const width = Math.min(CARVE_FULL_SHORE, (shore - grassEdgeRadiusAt(angle, shape)) * 0.45);
  return smooth(CARVE_FROM_SHORE, width, distance);
}

export function beachHeight(x: number, z: number, shape: IslandShape): number {
  const carve = shoreCarve(x, z, shape);
  return carve === 1 ? 0 : WATER_SURFACE_Y * (1 - carve);
}

export function carveAt(terrain: IslandTerrain, x: number, z: number): number {
  return shoreCarve(x, z, terrain.shape);
}

/** 그 자리 수면 높이(파는 정도 carve). */
export function waterSurfaceY(carve: number): number {
  return MOUTH_WATER_Y + (WATER_SURFACE_Y - MOUTH_WATER_Y) * carve;
}

/** 다 판 곳의 바닥 높이(물가 거리 depth: 물 안 +, 밖 -). */
function fullBasinY(depth: number): number {
  if (depth <= BANK_TOP) return RIM_Y;
  // 풀 둔덕 끝에서 또렷하게 꺾여 수면까지 가파르게 떨어지는 젖은 흙벽(위가 가장 가파르다)
  if (depth <= 0) {
    const t = (depth - BANK_TOP) / -BANK_TOP;
    return RIM_Y + (WATER_SURFACE_Y - RIM_Y) * (1 - (1 - t) ** 1.7);
  }
  // 물 밑: 물가의 얕은 모래 턱 → 가파른 물속 비탈 → 가운데로 조금 더 깊어지는 바닥
  if (depth <= LEDGE) return WATER_SURFACE_Y + (LEDGE_Y - WATER_SURFACE_Y) * (depth / LEDGE);
  if (depth <= LEDGE_END) return LEDGE_Y + (LEDGE_END_Y - LEDGE_Y) * smooth(LEDGE, LEDGE_END, depth);
  if (depth <= DROP) return LEDGE_END_Y + (BED_EDGE_Y - LEDGE_END_Y) * smooth(LEDGE_END, DROP, depth);
  return BED_EDGE_Y + (BED_DEEP_Y - BED_EDGE_Y) * smooth(DROP, BED_RUN, depth);
}

/** 해안에서는 바닷물 아래의 모래 턱으로 이어진다. */
export function basinY(depth: number, carve: number): number {
  const mouthBed = WATER_SURFACE_Y + RIM_Y;
  return mouthBed * (1 - carve) + fullBasinY(depth) * carve;
}

/** 물기둥 두께(수면에서 바닥까지, 0 이상): 물빛 흡수와 불투명도가 쓴다. */
export function waterColumn(depth: number, carve: number): number {
  return Math.max(0, waterSurfaceY(carve) - basinY(depth, carve));
}

/** 땅 판에 구멍을 낼지 재는 값(물가 거리, 파지 않는 곳은 -1): CARVE_HOLE_DEPTH보다 크면 구멍. */
export function carveHoleField(terrain: IslandTerrain, x: number, z: number): number {
  const depth = terrain.waterDepth(x, z);
  if (depth <= CARVE_OUTER - 0.3) return -1;
  return carveAt(terrain, x, z) > 0.02 ? Math.max(-1, Math.min(1, depth)) : -1;
}
