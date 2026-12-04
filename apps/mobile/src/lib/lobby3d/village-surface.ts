import type { Season } from "./daylight";
import type { WeatherCondition } from "./weather";

// 마을 땅·나무·창밖·발소리가 함께 따르는 "지금 마을 바닥 상태"(그림을 그리지 않는 계산).
// 달력 계절만으로 설경을 고정하지 않고, 실제 날씨와 기온으로 정한다.
// - 눈(SNOW)이 내리면 계절·기온과 관계없이 설경이다.
// - 비·폭우(RAIN·THUNDERSTORM)면 겨울이어도 눈이 녹고 젖은 톤이다.
// - 강수가 없으면 실제 기온(서울 실시간 KMA 또는 개발 화면 기온)이 0° 이하이고 추운 때(겨울, 11월·3월)일 때만 설경이다.
//   기온을 모르면(FALLBACK) 영하를 확인하지 못한 것이라 설경이 아니다.
// - 겨울인데 눈이 없으면 여름 초록이 아니라 눈 없는 차분한 초겨울 톤(bareWinter)이다.

/** 땅·나무 색감의 갈래. 봄·여름·가을은 그 계절 색, snow는 설경, bareWinter는 눈 없는 초겨울. */
export type GroundMood = Exclude<Season, "winter"> | "snow" | "bareWinter";

export interface VillageSurfaceState {
  /** 풀밭·나무가 눈으로 덮였는지(눈 발소리·눈가루, 흰 땅). */
  hasSnowCover: boolean;
  /** 비에 젖었는지(땅·나무·길이 조금 깊은 톤). */
  isWet: boolean;
  groundMood: GroundMood;
}

export interface VillageSurfaceInput {
  season: Season;
  /** 1~12. 주면 11월·3월도 추운 때로 본다. */
  month?: number;
  weather: WeatherCondition;
  temperatureC?: number | null;
  /** 기온이 실제 값인지(서버 source KMA 또는 개발 화면 기온). false면 기온을 보지 않는다. */
  hasLiveTemperature: boolean;
}

/** 강수가 없을 때 쌓인 눈이 남는 기온(이하). */
export const SNOW_COVER_MAX_C = 0;

/** 영하면 눈이 남는 추운 때: 겨울(12~2월)과 늦가을 11월·이른 봄 3월. */
export function isColdSeason(season: Season, month?: number): boolean {
  return season === "winter" || month === 11 || month === 3;
}

export function resolveVillageSurfaceState({ season, month, weather, temperatureC, hasLiveTemperature }: VillageSurfaceInput): VillageSurfaceState {
  let hasSnowCover: boolean;
  let isWet = false;
  if (weather === "SNOW") {
    hasSnowCover = true;
  } else if (weather === "RAIN" || weather === "THUNDERSTORM") {
    hasSnowCover = false;
    isWet = true;
  } else {
    const freezing = hasLiveTemperature && typeof temperatureC === "number" && Number.isFinite(temperatureC) && temperatureC <= SNOW_COVER_MAX_C;
    hasSnowCover = freezing && isColdSeason(season, month);
  }
  return { hasSnowCover, isWet, groundMood: groundMoodOf(season, hasSnowCover) };
}

function groundMoodOf(season: Season, hasSnowCover: boolean): GroundMood {
  if (hasSnowCover) return "snow";
  return season === "winter" ? "bareWinter" : season;
}

/**
 * 날씨·기온을 모르는 옛 호출(창밖 setDaylight에 날씨를 주지 않는 등)이 쓰는 값: 예전처럼 겨울이면 설경이다.
 */
export function legacySurfaceOf(season: Season): VillageSurfaceState {
  return season === "winter" ? { hasSnowCover: true, isWet: false, groundMood: "snow" } : { hasSnowCover: false, isWet: false, groundMood: season };
}

/** 같은 그림이면 같은 글자(다시 칠할지 가르는 열쇠). */
export function surfaceKey(surface: VillageSurfaceState): string {
  return `${surface.groundMood}|${surface.isWet ? "wet" : "dry"}`;
}

/** 서버 날씨의 기온이 실제 관측값인지(source가 KMA이고 유한한 값). */
export function isLiveTemperature(source: string | null | undefined, temperatureC: number | null | undefined): boolean {
  return typeof source === "string" && source.trim().toUpperCase() === "KMA" && typeof temperatureC === "number" && Number.isFinite(temperatureC);
}

/** 잎이 지는 나무(A)의 잎이 없는 때: 설경과 눈 없는 초겨울. */
export function leavesFallen(surface: VillageSurfaceState): boolean {
  return surface.groundMood === "snow" || surface.groundMood === "bareWinter";
}

// ---------- 색 ----------

/** 젖은 톤: 밝기를 이만큼 곱하고 살짝 푸르게. */
const WET_SHADE = { r: 0.74, g: 0.76, b: 0.82 };

const channel = (c: number, s: number) => (c >> s) & 0xff;
const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

/** 젖은 땅·잎·길 색(밝기를 낮추고 살짝 푸르게). wet이 아니면 그대로. */
export function wetHex(color: number, wet: boolean): number {
  if (!wet) return color;
  return (clampByte(channel(color, 16) * WET_SHADE.r) << 16) | (clampByte(channel(color, 8) * WET_SHADE.g) << 8) | clampByte(channel(color, 0) * WET_SHADE.b);
}

/** 나무 잎·줄기 재질에 곱하는 색(그림 위에). 초겨울은 차분한 회녹색, 젖으면 깊은 톤. 그 밖은 흰색(그림 그대로). */
export function treeTintHex(surface: VillageSurfaceState, part: "foliage" | "wood"): number {
  const base = surface.groundMood === "bareWinter" ? (part === "foliage" ? BARE_WINTER_FOLIAGE_TINT : BARE_WINTER_WOOD_TINT) : 0xffffff;
  return wetHex(base, surface.isWet);
}

/** 초겨울 늘 푸른 잎(Pine): 여름 그림을 차분한 회녹색으로 누른다. */
const BARE_WINTER_FOLIAGE_TINT = 0xa9b09a;
/** 초겨울 줄기: 조금 마르고 어두운 나무색. */
const BARE_WINTER_WOOD_TINT = 0xc9c0b4;

/** 하루의 때 계산 결과의 바닥 상태. surface가 없는 옛 값(시험에서 손으로 만든 값 등)은 계절로 정한다. */
export function daylightSurface(daylight: { season: Season; surface?: VillageSurfaceState }): VillageSurfaceState {
  return daylight.surface ?? legacySurfaceOf(daylight.season);
}
