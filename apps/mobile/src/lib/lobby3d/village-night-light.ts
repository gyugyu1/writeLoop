import type { VillageSurfaceState } from "./village-surface";

// 밤 마을 바닥 빛(가로등 아래 빛 웅덩이, 불 켜진 건물 문 앞·둘레 빛 번짐)의 세기 계산. 3D 그리기와 떨어져 있어 테스트에서 바로 부른다.
// 실제 광원(PointLight)은 두지 않고 바닥에 붙인 가산 혼합 빛 판으로 그린다(village-night-lights). 여기서는 그 판의 세기만 정한다.

/** 해가 떠 있을 때(밤 정도 0) 남기는 몫. 흐림·안개·비·폭우 낮에 가로등이 은은히 켜지면 바닥 빛도 이만큼만 은은하게 보인다. */
export const DAY_POOL_SHARE = 0.3;

/**
 * 바닥 빛 판 전체 세기(0~1). 점등(daylight.ceiling: 가로등·창문 점등과 같은 값)을 따르고, 밤 정도(ambience.stars)가 낮을수록
 * (낮에 날씨로 은은히 켜졌을 때) 약하다. 점등이 0이면 0이다.
 */
export function nightPoolLevel(ceiling: number, night: number): number {
  const c = clamp01(ceiling);
  if (c <= 0) return 0;
  const n = clamp01(night);
  return c * (DAY_POOL_SHARE + (1 - DAY_POOL_SHARE) * n);
}

/** 바닥 종류별 바닥 빛 배율: 눈 덮인 땅은 이미 밝아 덜 더하고(하얗게 타지 않게), 초겨울 맨땅은 조금 덜, 젖은 바닥은 빛을 되비춰 조금 더. */
export const SNOW_POOL_FACTOR = 0.6;
export const BARE_WINTER_POOL_FACTOR = 0.9;
export const WET_POOL_FACTOR = 1.25;

/** 바닥 상태에 따른 바닥 빛 배율(가로등 머리 헤일로에는 쓰지 않는다). */
export function groundPoolFactor(surface: Pick<VillageSurfaceState, "hasSnowCover" | "groundMood" | "isWet">): number {
  let factor = 1;
  if (surface.hasSnowCover) factor *= SNOW_POOL_FACTOR;
  else if (surface.groundMood === "bareWinter") factor *= BARE_WINTER_POOL_FACTOR;
  if (surface.isWet) factor *= WET_POOL_FACTOR;
  return factor;
}

/** 빛 판 그림의 세기 감쇠(가운데 0 ~ 가장자리 1): 가운데가 가장 밝고 가장자리에서 부드럽게 0이 된다. */
export function poolFalloff(r: number): number {
  if (r >= 1) return 0;
  const k = 1 - Math.max(0, r) * Math.max(0, r);
  return k * k;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}
