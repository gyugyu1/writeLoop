import { shoreRadiusAt, type IslandCenter } from "./village-island";

// 마을 파도소리 세기를 정하는 해안 근접도(그림을 그리지 않는 계산). 좌표는 마을 칸 단위(sim.x·sim.z)이고, 가운데는 섬 가운데(village-layout boundary)다.
// 해안선(바닷물이 시작하는 곳)까지의 거리 d를 0~1로 바꾼다: d가 NEAR 이하(물가·젖은 모래)면 1, FAR 이상(마을 안쪽)이면 0, 그 사이는 smoothstep으로 부드럽게 줄어든다.
// 섬 지형(village-island): 시드 마을 경계 반지름 45(광장·집·상점은 모두 이 안), 풀밭 가장자리 약 51, 해안선 약 64, 모래사장 폭 약 13칸.
// FAR 18이면 해안선에서 18칸 안쪽(가운데에서 약 44칸)부터 조용해 마을 안은 들리지 않고, 풀밭 끝(해안선 9~17칸 앞)에서 들리기 시작해, 모래사장 한가운데에서 대부분 들리고, 물가에서 가득하다.

/** 이 거리(칸) 이내면 근접도 1. 물가의 젖은 모래·마른 모래 바깥쪽. */
export const COAST_NEAR_DISTANCE = 3;
/** 이 거리(칸) 이상이면 근접도 0. 마을 안쪽(가운데에서 약 44칸 안: 광장·집·상점)은 들리지 않고, 시드 마을 경계(45) 가장자리에서도 소리로 들리기 전(볼륨 0.015 미만)이다. */
export const COAST_FAR_DISTANCE = 18;

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * 점 (x, z)에서 해안선까지의 거리(칸). 해안선 반지름이 가운데 방향으로 거의 원이라(기울기 약 0.16) 같은 각도의 반지름 차이로 잰다.
 * 바다 위(해안선 너머)는 0이다.
 */
export function coastDistanceAt(x: number, z: number, center: IslandCenter): number {
  const dx = x - center.x;
  const dz = z - center.z;
  const r = Math.hypot(dx, dz);
  return Math.max(0, shoreRadiusAt(Math.atan2(dz, dx)) - r);
}

/** 거리(칸) → 해안 근접도 0..1(smoothstep 감쇠, 가까울수록 크다). */
export function coastProximityFromDistance(distance: number): number {
  if (!Number.isFinite(distance)) return 0;
  return 1 - smoothstep(COAST_NEAR_DISTANCE, COAST_FAR_DISTANCE, distance);
}

/** 점 (x, z)의 해안 근접도 0..1. 내륙(마을 안쪽)은 0, 해안선·바다는 1. */
export function coastProximityAt(x: number, z: number, center: IslandCenter): number {
  return coastProximityFromDistance(coastDistanceAt(x, z, center));
}
