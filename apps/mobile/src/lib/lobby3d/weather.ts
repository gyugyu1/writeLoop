import type { Ambience, DayPhase, Season } from "./daylight";

// 마을 날씨(그림을 그리지 않는 계산). 서울 실시간 날씨(GET /api/weather)를 받아 하늘·빛·안개·구름·비·눈과 특수 연출을 정한다.
// 그리기는 lobby3d-weather(마을)·lobby3d-outdoor(방 창밖)·lobby3d-daylight(방 빛)가 이 값을 읽어 한다.
// - 날씨는 하루의 때 색감(daylight.ts의 Ambience) 위에 덧씌운다(applyWeatherToAmbience). 맑음(CLEAR)은 색감을 바꾸지 않는다.
// - 날씨가 바뀌면 그때 보이던 값에서 새 값으로 부드럽게 넘어간다(lobby3d-daylight가 WeatherLook을 섞는다).

export const WEATHER_CONDITIONS = ["CLEAR", "PARTLY_CLOUDY", "OVERCAST", "FOG", "RAIN", "THUNDERSTORM", "SNOW"] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

/** GET /api/weather 응답(정규화한 값). 숫자는 모르면 null이다. */
export interface WeatherSnapshot {
  condition: WeatherCondition;
  city: string;
  temperatureC: number | null;
  humidityPercent: number | null;
  precipitationMm: number | null;
  windSpeedMs: number | null;
  /** 최근 비·눈이 그쳤는지(무지개 조건). */
  recentRainEnded: boolean;
  observedAt: string | null;
  fetchedAt: string | null;
  /** 서버가 오래된 캐시 값을 돌려줬는지. */
  stale: boolean;
  source: string;
}

/** 받지 못했을 때 쓰는 맑음. */
export const FALLBACK_WEATHER: WeatherSnapshot = {
  condition: "CLEAR",
  city: "Seoul",
  temperatureC: null,
  humidityPercent: null,
  precipitationMm: null,
  windSpeedMs: null,
  recentRainEnded: false,
  observedAt: null,
  fetchedAt: null,
  stale: true,
  source: "fallback"
};

export function isWeatherCondition(value: unknown): value is WeatherCondition {
  return typeof value === "string" && (WEATHER_CONDITIONS as readonly string[]).includes(value);
}

/** 알 수 없는 값(새 서버의 새 날씨, 빈 값, 옛 응답)은 맑음으로 본다. 대소문자·앞뒤 빈칸은 봐준다. */
export function normalizeWeatherCondition(value: unknown): WeatherCondition {
  if (typeof value !== "string") return "CLEAR";
  const upper = value.trim().toUpperCase();
  return isWeatherCondition(upper) ? upper : "CLEAR";
}

const finiteOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const textOrNull = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

/** 응답을 읽는다. 객체가 아니면 null(부른 쪽이 마지막 값이나 맑음을 쓴다). 필드가 빠지거나 모양이 달라도 기본값으로 채운다. */
export function readWeatherSnapshot(value: unknown): WeatherSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  return {
    condition: normalizeWeatherCondition(r.condition),
    city: textOrNull(r.city) ?? FALLBACK_WEATHER.city,
    temperatureC: finiteOrNull(r.temperatureC),
    humidityPercent: finiteOrNull(r.humidityPercent),
    precipitationMm: finiteOrNull(r.precipitationMm),
    windSpeedMs: finiteOrNull(r.windSpeedMs),
    recentRainEnded: r.recentRainEnded === true,
    observedAt: textOrNull(r.observedAt),
    fetchedAt: textOrNull(r.fetchedAt),
    stale: r.stale === true,
    source: textOrNull(r.source) ?? "unknown"
  };
}

/** 비·눈이 내리는 날씨. */
export function isPrecipitating(condition: WeatherCondition): boolean {
  return condition === "RAIN" || condition === "THUNDERSTORM" || condition === "SNOW";
}

/** 비가 오는 날씨(비·소나기·천둥 번개). 마을 산책 이웃이 우산을 편다. */
export function isRainy(condition: WeatherCondition): boolean {
  return condition === "RAIN" || condition === "THUNDERSTORM";
}

// ---------- 날씨가 그림에 주는 값 ----------

/** 날씨가 장면에 주는 값(0~1). 넘어가는 동안 섞인다. */
export interface WeatherLook {
  /** 안개 짙기. 0이면 안개가 없다(마을), 창밖은 평소 옅은 원경 안개다. */
  fog: number;
  /** 구름 양. */
  cloudCover: number;
  /** 구름 어두움(0 흰 구름 ~ 1 먹구름). */
  cloudShade: number;
  /** 빗줄기 양. */
  rain: number;
  /** 폭우 정도(굵기·속도·기울기). */
  storm: number;
  /** 눈송이 양. */
  snow: number;
  /** 낮에도 가로등·창문·천장 조명이 켜지는 정도. */
  lampBoost: number;
}

interface WeatherProfile extends WeatherLook {
  /** 햇빛(창밖·마을 해, 방 해) 세기 배율 */
  sun: number;
  /** 하늘빛 반사광 배율 */
  hemi: number;
  /** 방 환경광 배율 */
  ambient: number;
  /** 하늘·햇빛을 회색으로 빼는 정도 */
  desat: number;
  /** 하늘 위쪽을 지평선 색으로 납작하게 만드는 정도(안개·흐림) */
  flatten: number;
  /** 하늘 밝기 배율 */
  sky: number;
  /** 별 배율 */
  stars: number;
  /** 바닥 창문 빛 배율 */
  window: number;
  /** 하늘·햇빛을 차분한 회청색으로 누르는 정도(흐림·비가 맑은 날과 한눈에 달라 보이게) */
  cool: number;
}

const NO_WEATHER: WeatherLook = { fog: 0, cloudCover: 0.3, cloudShade: 0, rain: 0, storm: 0, snow: 0, lampBoost: 0 };

const PROFILES: Record<WeatherCondition, WeatherProfile> = {
  CLEAR: { ...NO_WEATHER, sun: 1, hemi: 1, ambient: 1, desat: 0, flatten: 0, sky: 1, stars: 1, window: 1, cool: 0 },
  PARTLY_CLOUDY: { ...NO_WEATHER, cloudCover: 0.6, cloudShade: 0.15, sun: 0.85, hemi: 0.97, ambient: 1, desat: 0.15, flatten: 0.1, sky: 0.98, stars: 0.5, window: 0.75, cool: 0 },
  // 흐림: 해는 확 약하고(맑음의 24%, 그림자가 거의 없다) 하늘빛 반사광은 거의 그대로라 어둡게 죽지 않고 평평·차분하다. 하늘은 회청 잿빛.
  // 안개는 옅게만 둔다(앞을 뿌옇게 덮지 않는다)
  OVERCAST: { ...NO_WEATHER, fog: 0.1, cloudCover: 1, cloudShade: 0.6, lampBoost: 0.35, sun: 0.24, hemi: 0.92, ambient: 0.92, desat: 0.88, flatten: 0.55, sky: 0.68, stars: 0, window: 0.2, cool: 0.55 },
  FOG: { ...NO_WEATHER, fog: 1, cloudCover: 0.6, cloudShade: 0.3, lampBoost: 0.5, sun: 0.35, hemi: 0.95, ambient: 0.97, desat: 0.88, flatten: 0.85, sky: 1, stars: 0, window: 0.15, cool: 0.3 },
  RAIN: { ...NO_WEATHER, fog: 0.35, cloudCover: 1, cloudShade: 0.78, rain: 0.7, lampBoost: 0.5, sun: 0.2, hemi: 0.82, ambient: 0.88, desat: 0.85, flatten: 0.6, sky: 0.6, stars: 0, window: 0.08, cool: 0.6 },
  THUNDERSTORM: { ...NO_WEATHER, fog: 0.5, cloudCover: 1, cloudShade: 1, rain: 1, storm: 1, lampBoost: 0.7, sun: 0.14, hemi: 0.66, ambient: 0.78, desat: 0.88, flatten: 0.7, sky: 0.5, stars: 0, window: 0.03, cool: 0.65 },
  SNOW: { ...NO_WEATHER, fog: 0.4, cloudCover: 1, cloudShade: 0.35, snow: 1, sun: 0.4, hemi: 0.97, ambient: 1, desat: 0.75, flatten: 0.55, sky: 0.95, stars: 0, window: 0.3, cool: 0.35 }
};

/** 날씨 하나의 장면 값. */
export function weatherLookOf(condition: WeatherCondition): WeatherLook {
  const { fog, cloudCover, cloudShade, rain, storm, snow, lampBoost } = PROFILES[condition];
  return { fog, cloudCover, cloudShade, rain, storm, snow, lampBoost };
}

/** 날씨 안개와 아침 물안개(Ambience.mist)를 합한 짙기(0~1). 둘 중 하나만 있어도 그 값이고, 함께면 조금 더 짙다. */
export function combinedFog(weatherFog: number, mist: number): number {
  const w = Math.max(0, Math.min(1, weatherFog));
  const m = Math.max(0, Math.min(1, mist));
  return 1 - (1 - w) * (1 - m);
}

/** 두 장면 값 사이(a에서 b로 t만큼). */
export function blendWeatherLook(a: WeatherLook, b: WeatherLook, t: number): WeatherLook {
  const k = Math.max(0, Math.min(1, t));
  const out = {} as WeatherLook;
  for (const key of Object.keys(a) as (keyof WeatherLook)[]) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}

const channel = (c: number, s: number) => ((c >> s) & 0xff) / 255;
const pack = (r: number, g: number, b: number) => {
  const q = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return (q(r) << 16) | (q(g) << 8) | q(b);
};
function mixHex(a: number, b: number, t: number) {
  return pack(
    channel(a, 16) + (channel(b, 16) - channel(a, 16)) * t,
    channel(a, 8) + (channel(b, 8) - channel(a, 8)) * t,
    channel(a, 0) + (channel(b, 0) - channel(a, 0)) * t
  );
}
/** 색을 같은 밝기의 회색(살짝 푸른)으로 amount만큼 빼고 밝기를 scale배 한다. */
function greyHex(color: number, amount: number, scale = 1) {
  const r = channel(color, 16);
  const g = channel(color, 8);
  const b = channel(color, 0);
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  const mix = (v: number, grey: number) => (v + (grey - v) * amount) * scale;
  return pack(mix(r, l * 0.97), mix(g, l * 0.99), mix(b, l * 1.04));
}

/** 흐린 날 하늘(위·가운데)·지평선·햇빛이 다가가는 회청색. */
const COOL_SKY = 0x8f9cad;
const COOL_HORIZON = 0xb4bdc8;
const COOL_SUN = 0xc6cfda;
const luminance = (c: number) => Math.max(1e-3, 0.299 * channel(c, 16) + 0.587 * channel(c, 8) + 0.114 * channel(c, 0));
const scaleHex = (c: number, k: number) => pack(channel(c, 16) * k, channel(c, 8) * k, channel(c, 0) * k);

/**
 * 하루의 때 색감에 날씨를 덧씌운다. 맑음은 그대로 돌려준다(같은 객체).
 * 하늘은 회색으로 빠지고(흐림·비), 위아래가 납작해지며(안개), 해·반사광·창문 빛이 약해지고, 구름이 별을 가린다.
 * 방(roomTint·환경광)은 실내라 약하게만 바뀐다(천장 조명이 대신 은은히 켜진다).
 */
export function applyWeatherToAmbience(a: Ambience, condition: WeatherCondition): Ambience {
  if (condition === "CLEAR") return a;
  const p = PROFILES[condition];
  // 회청 잿빛: 낮은 차분한 회청, 밤은 밝기에 맞춰 같은 빛깔로 어둡게 누른다(cool)
  const coolOf = (color: number, target: number) => mixHex(color, scaleHex(target, Math.min(1, luminance(color) / luminance(target))), p.cool);
  const horizon = coolOf(greyHex(a.skyHorizon, p.desat, p.sky), COOL_HORIZON);
  const top = mixHex(coolOf(greyHex(a.skyTop, p.desat, p.sky), COOL_SKY), horizon, p.flatten);
  const mid = mixHex(coolOf(greyHex(a.skyMid, p.desat, p.sky), COOL_SKY), horizon, p.flatten);
  const roomSun = 1 - (1 - p.sun) * 0.6;
  return {
    ...a,
    roomTint: greyHex(a.roomTint, p.desat * 0.25, 1 - (1 - p.ambient) * 0.5),
    ambientIntensity: a.ambientIntensity * p.ambient,
    sunColor: greyHex(a.sunColor, p.desat * 0.4),
    sunIntensity: a.sunIntensity * roomSun,
    windowStrength: a.windowStrength * p.window,
    skyTop: top,
    skyMid: mid,
    skyHorizon: horizon,
    outdoorSunColor: mixHex(greyHex(a.outdoorSunColor, p.desat * 0.8), COOL_SUN, p.cool),
    outdoorSunIntensity: a.outdoorSunIntensity * p.sun,
    outdoorHemiIntensity: a.outdoorHemiIntensity * p.hemi,
    stars: a.stars * p.stars,
    // 구름 빛깔(노을·황금)도 회색으로 빠지고, 하늘 띠 그라데이션은 구름이 낄수록 옅다
    cloudColor: greyHex(a.cloudColor, p.desat),
    bandGlow: a.bandGlow * (1 - p.flatten)
  };
}

/** 가로등·창문·천장 조명 켜짐 정도(0~1): 해가 지면 1, 낮에는 날씨(흐림·안개·비·폭우)만큼 은은히 켜진다. */
export function lampLevel(ceilingLight: boolean, condition: WeatherCondition): number {
  return ceilingLight ? 1 : PROFILES[condition].lampBoost;
}

/** 점등 곡선(daylight.lampCurve, 0~1)과 날씨 중 큰 값. 여명에 서서히 꺼지고 석양에 켜지기 시작하며, 흐린 낮에는 날씨만큼 켜진다. */
export function lampLevelAt(curve: number, condition: WeatherCondition): number {
  return Math.max(Math.max(0, Math.min(1, curve)), PROFILES[condition].lampBoost);
}

// ---------- 특수 연출 ----------

/** 개발 화면에서 강제로 켜는 연출. */
export interface WeatherForce {
  rainbow?: boolean;
  meteors?: boolean;
}

export interface WeatherEffects {
  /** 봄 벚꽃잎 날림 */
  petals: boolean;
  /** 가을 낙엽 흩날림 */
  leaves: boolean;
  /** 비 온 뒤 무지개 */
  rainbow: boolean;
  /** 맑은(구름 조금 포함) 밤 별똥별 */
  meteors: boolean;
  /** 폭우의 번개 */
  lightning: boolean;
}

/** 무지개가 뜰 수 있는 때(해가 떠 있는 밝은 때, daylight.BRIGHT_PHASES와 같다. 서로 부르는 값 import를 피하려 따로 둔다). */
const RAINBOW_PHASES: readonly DayPhase[] = ["morning", "day", "golden_hour", "sunset"];

export interface WeatherEffectInput {
  condition: WeatherCondition;
  season: Season;
  phase: DayPhase;
  recentRainEnded: boolean;
  force?: WeatherForce;
  /** 마을이 눈에 덮였는지(village-surface). 덮였으면 벚꽃잎·낙엽을 날리지 않는다. 주지 않으면 덮이지 않은 것으로 본다. */
  snowCover?: boolean;
}

/**
 * 특수 연출이 켜지는 조건.
 * - 벚꽃잎: 봄 + 강수 없음(맑음·구름 많음·흐림·안개) + 눈 덮이지 않음. 낙엽: 가을 + 강수 없음 + 눈 덮이지 않음(3월·11월 영하 설경에는 날리지 않는다).
 * - 무지개: 최근 비가 그침 + 강수 없음(안개 포함) + 해가 떠 있는 때(아침·한낮·골든아워·석양, 개발 화면 강제면 언제나).
 * - 별똥별: 맑음·구름 조금 + 밤(어스름·깊은 새벽 제외, 개발 화면 강제면 언제나). 20~45초에 한 번쯤 정말 가끔 떨어진다(weather-fx).
 * - 번개: 폭우·천둥.
 */
export function weatherEffectsFor({ condition, season, phase, recentRainEnded, force, snowCover = false }: WeatherEffectInput): WeatherEffects {
  const dry = !isPrecipitating(condition);
  return {
    petals: season === "spring" && dry && !snowCover,
    leaves: season === "autumn" && dry && !snowCover,
    rainbow: Boolean(force?.rainbow) || (recentRainEnded && dry && RAINBOW_PHASES.includes(phase)),
    meteors: Boolean(force?.meteors) || ((condition === "CLEAR" || condition === "PARTLY_CLOUDY") && phase === "night"),
    lightning: condition === "THUNDERSTORM"
  };
}

/** 날씨 입력(서버 날씨 또는 개발 화면에서 고른 날씨). */
export interface WeatherInput {
  condition: WeatherCondition;
  recentRainEnded?: boolean;
  force?: WeatherForce;
  /** 기온(°C). hasLiveTemperature가 true일 때만 마을 바닥 상태(설경)에 쓴다. */
  temperatureC?: number | null;
  /** 기온이 실제 값인지(서버 source KMA 또는 개발 화면 기온). FALLBACK이면 false라 영하를 확인하지 못한 것으로 본다. */
  hasLiveTemperature?: boolean;
}

/** 하루의 때 계산(daylightAt)이 함께 돌려주는 날씨 상태. */
export interface DaylightWeather {
  condition: WeatherCondition;
  recentRainEnded: boolean;
  look: WeatherLook;
  effects: WeatherEffects;
}

// ---------- 번개 ----------

/** 섬광이 이어지는 시간(초). */
export const LIGHTNING_SECONDS = 0.9;

/** 섬광 밝기(0~1): 번쩍(0.07초) → 잦아듦 → 두 번째 번쩍 → 천천히 꺼진다. */
export function lightningEnvelope(age: number): number {
  if (age < 0 || age >= LIGHTNING_SECONDS) return 0;
  if (age < 0.07) return age / 0.07;
  if (age < 0.18) return 1 - ((age - 0.07) / 0.11) * 0.75;
  if (age < 0.24) return 0.25 + ((age - 0.18) / 0.06) * 0.55;
  return 0.8 * Math.pow(1 - (age - 0.24) / (LIGHTNING_SECONDS - 0.24), 2);
}

/** 다음 번개까지 기다리는 시간(초). random은 0~1. 7~20초 사이다. */
export function nextLightningDelay(random: number): number {
  return 7 + Math.max(0, Math.min(1, random)) * 13;
}

/** 번개 한 번의 소식(오디오가 천둥을 붙인다). */
export interface LightningFlash {
  /** 섬광 세기(0~1). 천둥 볼륨·지연에 쓸 수 있다. */
  strength: number;
  /** 개발 화면에서 바로 친 번개인지. */
  forced: boolean;
}
