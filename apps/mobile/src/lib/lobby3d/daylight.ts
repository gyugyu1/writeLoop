import type { WallSide } from "./lobby-layout";
import { applyWeatherToAmbience, lampLevelAt, weatherEffectsFor, weatherLookOf, type DaylightWeather, type WeatherInput } from "./weather";
import { resolveVillageSurfaceState, type VillageSurfaceState } from "./village-surface";
// 라이트루프 방의 햇빛과 하루의 때(그림을 그리지 않는 계산). 그리기는 lobby3d-canvas·lobby3d-outdoor가 한다.
// 위치는 묻지 않고 서울(북위 37.5도)로 보고, 해가 가장 높은 때(남중)를 12시 30분으로 본다. 시각은 폰의 지금 시각(그 폰의 시간대)이다.
// 방 뒷벽 창문은 남쪽을 본다. 앱 좌표로 남쪽은 -z(창 밖), 북쪽은 +z(방 앞), 창을 바라보면 동쪽이 왼쪽(-x)이다.

export type Season = "spring" | "summer" | "autumn" | "winter";

/** 하루의 때 8단계(하루 차례). 깊은 새벽 → 여명 → 아침 → 한낮 → 골든아워 → 석양 → 어스름 → 밤. */
export const DAY_PHASES = ["predawn", "dawn", "morning", "day", "golden_hour", "sunset", "dusk", "night"] as const;
export type DayPhase = (typeof DAY_PHASES)[number];

/** 해가 떠 있는 밝은 때(BGM 낮 곡·무지개). 여명·어스름·깊은 새벽·밤은 어두운 때다. */
export const BRIGHT_PHASES: readonly DayPhase[] = ["morning", "day", "golden_hour", "sunset"];

export function isBrightPhase(phase: DayPhase): boolean {
  return BRIGHT_PHASES.includes(phase);
}

const LATITUDE_DEG = 37.5;
const SOLAR_NOON_HOURS = 12.5;
const DEG = Math.PI / 180;

/** 봄 3~5월, 여름 6~8월, 가을 9~11월, 겨울 12~2월. month는 1~12. */
export function seasonOf(month: number): Season {
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

export interface SunPosition {
  /** 지평선에서 잰 높이(도). 음수면 해가 진 것이다. */
  elevation: number;
  /** 북쪽에서 시계 방향으로 잰 방향(도). 동 90, 남 180, 서 270. */
  azimuth: number;
  /** 그날 남중 때 해 높이(도). 여름 약 76, 겨울 약 29. 모르면(손으로 만든 값) 춘분·추분 값으로 본다. */
  noonElevation?: number;
}

function dayOfYear(date: Date) {
  const start = new Date(date.getFullYear(), 0, 1);
  return Math.floor((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - start.getTime()) / 86400000) + 1;
}

/** 날짜·시각으로 해의 높이와 방향을 구한다(어림 공식). */
export function sunPosition(date: Date): SunPosition {
  const declination = 23.44 * Math.sin((2 * Math.PI * (284 + dayOfYear(date))) / 365) * DEG;
  const hours = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const hourAngle = (hours - SOLAR_NOON_HOURS) * 15 * DEG;
  const lat = LATITUDE_DEG * DEG;
  const sinElevation = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinElevation)));
  const azimuth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat)) + Math.PI;
  return {
    elevation: elevation / DEG,
    azimuth: ((azimuth / DEG) % 360 + 360) % 360,
    noonElevation: 90 - Math.abs(LATITUDE_DEG - declination / DEG)
  };
}

/** 해를 향하는 단위 벡터(앱 좌표). 남쪽 하늘의 해는 z가 음수다. */
export function sunDirection(sun: SunPosition) {
  const e = sun.elevation * DEG;
  const a = sun.azimuth * DEG;
  return { x: -Math.cos(e) * Math.sin(a), y: Math.sin(e), z: Math.cos(e) * Math.cos(a) };
}

// ---------- 하루의 때(해 높이 + 오전·오후 + 그날 남중 높이) ----------
// 경계(해 높이, 도). 오전: 밤 | -14 | 깊은 새벽 | -6 | 여명 | 3 | 아침 | 한낮 경계 | 한낮.
//                 오후: 한낮 | 한낮 경계 | 골든아워 | 6 | 석양 | -1 | 어스름 | -10 | 밤.
// 한낮 경계는 그날 남중 높이의 절반(12~25도)이다. 겨울(남중 약 29도)에 고정 20도를 쓰면 한낮이 4시간대로 줄어,
// 남중 높이에 맞춰 내려 겨울에도 한낮이 6시간쯤 남고(09:20~15:40), 여름은 아침이 07:30에 끝나고 골든아워가 17:30에 시작한다.

/** 깊은 새벽이 시작하는 해 높이(항해 박명 한가운데쯤). */
const PREDAWN_START = -14;
/** 여명이 시작하는 해 높이(시민 박명). */
const DAWN_START = -6;
/** 여명이 끝나고 아침이 되는 해 높이(해 뜨고 15~20분 뒤). */
const DAWN_END = 3;
/** 골든아워가 끝나고 석양이 되는 해 높이(해 지기 30분쯤 전). */
const SUNSET_START = 6;
/** 석양이 끝나고 어스름(매직아워)이 되는 해 높이(해 지고 몇 분 뒤). */
const DUSK_START = -1;
/** 어스름이 끝나고 밤이 되는 해 높이. */
const NIGHT_START = -10;
/** 해 높이 경계(아침↔한낮, 한낮↔골든아워)의 범위. */
const DAY_EDGE_MIN = 12;
const DAY_EDGE_MAX = 25;
/** 남중 높이를 모를 때(춘분·추분). */
const EQUINOX_NOON = 90 - LATITUDE_DEG;

const isMorning = (sun: SunPosition) => sun.azimuth < 180;

/** 아침→한낮, 한낮→골든아워 경계 해 높이(도). 그날 남중 높이의 절반을 12~25도로 자른다. */
export function dayEdgeElevation(sun: SunPosition): number {
  const noon = sun.noonElevation ?? EQUINOX_NOON;
  return Math.max(DAY_EDGE_MIN, Math.min(DAY_EDGE_MAX, noon * 0.5));
}

/** 오전·오후의 때 차례(어두운 쪽부터)와 그 사이 경계. phases.length = edges.length + 1. */
function phaseLadder(sun: SunPosition): { phases: DayPhase[]; edges: number[] } {
  const dayEdge = dayEdgeElevation(sun);
  if (isMorning(sun)) return { phases: ["night", "predawn", "dawn", "morning", "day"], edges: [PREDAWN_START, DAWN_START, DAWN_END, dayEdge] };
  return { phases: ["night", "dusk", "sunset", "golden_hour", "day"], edges: [NIGHT_START, DUSK_START, SUNSET_START, dayEdge] };
}

/**
 * 하루의 때. 해 높이로 나누고, 해가 동쪽(오전)인지 서쪽(오후)인지로 새벽 쪽과 저녁 쪽을 가른다.
 * 오전: 밤(-14도 아래) → 깊은 새벽(-14~-6) → 여명(-6~3) → 아침(3~한낮 경계) → 한낮.
 * 오후: 한낮 → 골든아워(한낮 경계~6) → 석양(6~-1) → 어스름(-1~-10) → 밤.
 */
export function dayPhaseOf(sun: SunPosition): DayPhase {
  const { phases, edges } = phaseLadder(sun);
  let index = 0;
  while (index < edges.length && sun.elevation >= edges[index]) index += 1;
  return phases[index];
}

/** 경계에서 두 때가 섞이는 폭(해 높이 ±도). 경계 사이는 늘 3도(2 × BLEND)보다 넓어 세 때가 겹치지 않는다. */
const BLEND = 1.5;

const smoothstep = (lo: number, hi: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

const ramp = (edge: number, e: number) => smoothstep(edge - BLEND, edge + BLEND, e);

/** 여덟 때의 섞는 비율(합 1). 경계(dayPhaseOf의 해 높이)에서 ±1.5도 사이로 부드럽게 넘어간다. */
export function dayPhaseWeights(sun: SunPosition): Record<DayPhase, number> {
  const weights = Object.fromEntries(DAY_PHASES.map((phase) => [phase, 0])) as Record<DayPhase, number>;
  const { phases, edges } = phaseLadder(sun);
  const ramps = edges.map((edge) => ramp(edge, sun.elevation));
  phases.forEach((phase, i) => {
    const below = i === 0 ? 1 : ramps[i - 1];
    const above = i < ramps.length ? ramps[i] : 0;
    weights[phase] += below - above;
  });
  return weights;
}

/** 천장 조명은 해가 지면(어스름부터) 켜지고 여명이 끝나면 꺼진다. 깊은 새벽·여명·어스름·밤에 켜져 있다. */
export function ceilingLightOn(phase: DayPhase): boolean {
  return phase === "predawn" || phase === "dawn" || phase === "dusk" || phase === "night";
}

/**
 * 가로등·창문·천장 조명의 점등 곡선(0~1, 맑은 날). 여명에는 해 높이 -4도부터 3도(여명 끝)까지 서서히 꺼지고,
 * 석양에는 5도부터 켜지기 시작해 -2도(어스름 초입)에 다 켜진다. 깊은 새벽·어스름·밤은 1, 아침·한낮·골든아워는 0이다.
 */
export function lampCurve(sun: SunPosition): number {
  const e = sun.elevation;
  if (isMorning(sun)) return 1 - smoothstep(-4, DAWN_END, e);
  return 1 - smoothstep(-2, SUNSET_START - 1, e);
}

// ---------- 방·마을·창밖 색감(때마다 정한 값을 해 높이로 섞는다) ----------

export interface Ambience {
  /** 구운 방(바닥·벽)에 곱하는 색. */
  roomTint: number;
  ambientColor: number;
  ambientIntensity: number;
  /** 방의 해(가구·라이트루프 명암) */
  sunColor: number;
  sunIntensity: number;
  /** 바닥 창문 빛 */
  windowColor: number;
  windowStrength: number;
  /** 창밖 하늘(위, 가운데, 지평선)과 해·반사광. 마을 상단 하늘 띠도 위·가운데 색을 쓴다 */
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  outdoorSunColor: number;
  outdoorSunIntensity: number;
  outdoorHemiIntensity: number;
  /** 별이 보이는 정도(0~1, 날씨를 덧씌우면 흐림·비·눈·안개에 줄거나 0). 창밖 구름의 밤빛, 마을 하늘 띠와 마을 밤하늘 별이 쓴다 */
  stars: number;
  /**
   * 밤 정도(0~1, 날씨와 상관없다: 날씨를 덧씌워도 그대로다). 마을 하늘 구름이 밤에 걷히고 하늘에 녹는 정도에 쓴다.
   * 없으면(옛 값) stars를 쓴다.
   */
  night?: number;
  /** 구름 빛깔(창밖 구름에 곱한다). 골든아워 황금, 석양 주황·분홍, 어스름 보라 */
  cloudColor: number;
  /** 아침 물안개(0~1). 날씨 안개와 함께 합성한다(1 - (1-날씨)(1-물안개)) */
  mist: number;
  /** 마을 상단 하늘 띠 세기(0~1, 해가 낮을 때의 은은한 그라데이션). 밤 띠는 stars가 따로 맡는다 */
  bandGlow: number;
}

interface Key extends Ambience {
  /** 해 높이(도) */
  elevation: number;
}

const DAY: Ambience = {
  roomTint: 0xffffff,
  ambientColor: 0xffffff,
  ambientIntensity: 1.35,
  sunColor: 0xffffff,
  sunIntensity: 1.6,
  windowColor: 0xfff1d0,
  windowStrength: 0.5,
  skyTop: 0x5ea9e8,
  skyMid: 0x8ec6ee,
  skyHorizon: 0xd2ecf8,
  outdoorSunColor: 0xfff2e0,
  outdoorSunIntensity: 1.75,
  outdoorHemiIntensity: 1.5,
  stars: 0,
  night: 0,
  cloudColor: 0xffffff,
  mist: 0,
  bandGlow: 0
};

// 밤: 천장 조명이 방 전체를 따뜻하게 밝힌다(방 가장자리는 lobby3d-daylight가 따로 어둡게 한다). 창밖만 어둡다.
const NIGHT: Ambience = {
  roomTint: 0xe8d2b2,
  ambientColor: 0xffe2bc,
  ambientIntensity: 1.1,
  sunColor: 0xffdcb0,
  sunIntensity: 0.7,
  windowColor: 0xfff1d0,
  windowStrength: 0,
  // 동물의 숲처럼 깊고 깔끔한 밤하늘: 위는 짙은 남색, 지평선 쪽은 조금 밝은 밤색(숲 실루엣이 읽히게)
  skyTop: 0x070c28,
  skyMid: 0x121c4a,
  skyHorizon: 0x24346a,
  outdoorSunColor: 0x9fb2e8,
  outdoorSunIntensity: 0.15,
  outdoorHemiIntensity: 0.35,
  stars: 1,
  night: 1,
  cloudColor: 0x8a94bc,
  mist: 0,
  bandGlow: 0
};

/** 해가 머리 위에 있을 때. 낮 동안은 해가 높을수록 창문 빛이 조금씩 진해진다(해가 낮을수록 옅다). */
const HIGH_NOON: Key = { ...DAY, elevation: 90, windowStrength: 0.62, outdoorSunIntensity: 1.8 };

// ----- 오전(해가 올라가는 차례) -----

/** 깊은 새벽: 동트기 직전의 짙은 남청에 보라 기운. 별·가로등은 그대로다. */
const PREDAWN: Ambience = {
  ...NIGHT,
  roomTint: 0xdccbc0,
  ambientColor: 0xf2dcc8,
  ambientIntensity: 1.05,
  sunColor: 0xe8d0c4,
  sunIntensity: 0.62,
  skyTop: 0x121a48,
  skyMid: 0x272a66,
  skyHorizon: 0x4a3e7e,
  outdoorSunColor: 0x8c90d4,
  outdoorSunIntensity: 0.2,
  outdoorHemiIntensity: 0.45,
  stars: 0.8,
  night: 0.8,
  cloudColor: 0x8e88c0,
  mist: 0.1,
  bandGlow: 0.2
};

/** 여명 초입(시민 박명): 보랏빛 하늘 아래 지평선이 분홍으로 물든다. */
const DAWN_EARLY: Ambience = {
  ...NIGHT,
  roomTint: 0xdcc8c4,
  ambientColor: 0xf2d8d8,
  ambientIntensity: 1.0,
  sunColor: 0xf0c8c4,
  sunIntensity: 0.6,
  skyTop: 0x3a4688,
  skyMid: 0x8a78b2,
  skyHorizon: 0xe8a8b4,
  outdoorSunColor: 0xd4a8d0,
  outdoorSunIntensity: 0.45,
  outdoorHemiIntensity: 0.7,
  stars: 0.25,
  night: 0.25,
  cloudColor: 0xe2a8c4,
  mist: 0.3,
  bandGlow: 0.5
};

/** 해 뜨는 때: 연분홍·살구 여명과 옅은 새벽 물안개. */
const SUNRISE: Ambience = {
  ...DAY,
  roomTint: 0xf2c8c0,
  ambientColor: 0xf6d4d4,
  ambientIntensity: 1.05,
  sunColor: 0xffb8a0,
  sunIntensity: 0.75,
  windowColor: 0xffc4a8,
  windowStrength: 0,
  skyTop: 0x7a8cd2,
  skyMid: 0xd8a8c8,
  skyHorizon: 0xffc2a2,
  outdoorSunColor: 0xffb090,
  outdoorSunIntensity: 0.9,
  outdoorHemiIntensity: 1.0,
  cloudColor: 0xffc0b0,
  mist: 0.38,
  bandGlow: 0.6
};

/** 이른 아침: 살구빛 낮은 햇살, 물안개가 아직 남았다. */
const MORNING_EARLY: Ambience = {
  ...DAY,
  roomTint: 0xfff0e2,
  ambientColor: 0xfff2e8,
  ambientIntensity: 1.25,
  sunColor: 0xffd6b0,
  sunIntensity: 1.3,
  windowColor: 0xffd8b0,
  windowStrength: 0.4,
  skyTop: 0x84b8ea,
  skyMid: 0xc2dcf0,
  skyHorizon: 0xffe2cc,
  outdoorSunColor: 0xffd0a8,
  outdoorSunIntensity: 1.4,
  outdoorHemiIntensity: 1.3,
  cloudColor: 0xfff0e4,
  mist: 0.3,
  bandGlow: 0.45
};

/** 밝은 아침: 청량한 연하늘과 부드러운 살구빛 사선 햇살, 아주 옅은 아침 공기감. */
const MORNING: Ambience = {
  ...DAY,
  roomTint: 0xfffaf2,
  ambientColor: 0xf4f8ff,
  ambientIntensity: 1.32,
  sunColor: 0xffeedd,
  sunIntensity: 1.5,
  windowColor: 0xffecd4,
  windowStrength: 0.48,
  skyTop: 0x6cbaf2,
  skyMid: 0xaad8f4,
  skyHorizon: 0xe6f6fc,
  outdoorSunColor: 0xffe6cc,
  outdoorSunIntensity: 1.6,
  outdoorHemiIntensity: 1.45,
  mist: 0.12,
  bandGlow: 0.3
};

// ----- 오후·저녁(해가 내려가는 차례) -----

/** 골든아워: 따뜻하고 노르스름한 황금빛 낮은 사선광. */
const GOLDEN: Ambience = {
  ...DAY,
  roomTint: 0xfff0d6,
  ambientColor: 0xfff0d8,
  ambientIntensity: 1.3,
  sunColor: 0xffd890,
  sunIntensity: 1.55,
  windowColor: 0xffcc70,
  windowStrength: 0.5,
  skyTop: 0x6aa0dc,
  skyMid: 0xb6c8d6,
  skyHorizon: 0xffe0a0,
  outdoorSunColor: 0xffd480,
  outdoorSunIntensity: 1.65,
  outdoorHemiIntensity: 1.4,
  cloudColor: 0xffe6aa,
  bandGlow: 0.4
};

/** 골든아워 끝(석양 직전): 해가 더 붉어진다. */
const GOLDEN_LATE: Ambience = {
  ...DAY,
  roomTint: 0xffdcb4,
  ambientColor: 0xffe4c8,
  ambientIntensity: 1.22,
  sunColor: 0xffb870,
  sunIntensity: 1.35,
  windowColor: 0xffaa50,
  windowStrength: 0.46,
  skyTop: 0x6a8cc8,
  skyMid: 0xd2b4ae,
  skyHorizon: 0xffc890,
  outdoorSunColor: 0xffb468,
  outdoorSunIntensity: 1.45,
  outdoorHemiIntensity: 1.25,
  cloudColor: 0xffcc96,
  bandGlow: 0.55
};

/** 석양: 진한 주황·코랄·분홍 노을. 가로등·창문 불빛이 켜지기 시작한다(lampCurve). */
const SUNSET: Ambience = {
  ...DAY,
  roomTint: 0xf6b898,
  ambientColor: 0xf8ccbc,
  ambientIntensity: 1.08,
  sunColor: 0xff9058,
  sunIntensity: 0.95,
  windowColor: 0xff8a48,
  windowStrength: 0.3,
  skyTop: 0x5a64a8,
  skyMid: 0xe08aa0,
  skyHorizon: 0xff9a68,
  outdoorSunColor: 0xff8a50,
  outdoorSunIntensity: 1.1,
  outdoorHemiIntensity: 1.05,
  cloudColor: 0xff9a80,
  bandGlow: 0.75
};

/** 석양 끝: 해가 막 져 분홍·코랄이 보라로 넘어간다. */
const SUNSET_END: Ambience = {
  ...DAY,
  roomTint: 0xe8b4a4,
  ambientColor: 0xecc4c4,
  ambientIntensity: 1.02,
  sunColor: 0xf08870,
  sunIntensity: 0.7,
  windowColor: 0xff8a48,
  windowStrength: 0,
  skyTop: 0x46508e,
  skyMid: 0xb07aa8,
  skyHorizon: 0xf08a78,
  outdoorSunColor: 0xe88a78,
  outdoorSunIntensity: 0.75,
  outdoorHemiIntensity: 0.85,
  stars: 0.05,
  night: 0.05,
  cloudColor: 0xf090a0,
  bandGlow: 0.75
};

/** 어스름(매직아워): 깊은 보라·남색 하늘과 따뜻한 실내·가로등 불빛의 대비. */
const DUSK: Ambience = {
  ...NIGHT,
  roomTint: 0xe4ccb8,
  ambientColor: 0xffdcc0,
  ambientIntensity: 1.05,
  sunColor: 0xf0c8b0,
  sunIntensity: 0.62,
  skyTop: 0x262a6a,
  skyMid: 0x5a4690,
  skyHorizon: 0x9a6aa8,
  outdoorSunColor: 0x9a88d8,
  outdoorSunIntensity: 0.35,
  outdoorHemiIntensity: 0.6,
  stars: 0.35,
  night: 0.35,
  cloudColor: 0xa088c8,
  bandGlow: 0.6
};

/** 어스름 끝: 보라가 남색 밤으로 잦아든다. */
const DUSK_LATE: Ambience = {
  ...NIGHT,
  skyTop: 0x141c4c,
  skyMid: 0x2a2a62,
  skyHorizon: 0x4a3a78,
  outdoorSunColor: 0x9aa4e0,
  outdoorSunIntensity: 0.18,
  outdoorHemiIntensity: 0.42,
  stars: 0.75,
  night: 0.75,
  cloudColor: 0x9088bc,
  bandGlow: 0.3
};

/** 이른 아침 색감을 두는 해 높이. */
const MORNING_EARLY_AT = 5;

const key = (elevation: number, ambience: Ambience): Key => ({ ...ambience, elevation });

/** 해 높이가 높은 쪽부터 적은 색감 열쇠. 한낮 경계(아침·골든아워 자리)는 그날 남중 높이를 따른다. */
function ambienceKeys(sun: SunPosition): Key[] {
  const dayEdge = dayEdgeElevation(sun);
  if (isMorning(sun)) {
    return [
      HIGH_NOON,
      key(dayEdge, DAY),
      key((MORNING_EARLY_AT + dayEdge) / 2, MORNING),
      key(MORNING_EARLY_AT, MORNING_EARLY),
      key(0, SUNRISE),
      key(-4, DAWN_EARLY),
      key(-10, PREDAWN),
      key(-16, NIGHT)
    ];
  }
  return [
    HIGH_NOON,
    key(dayEdge, DAY),
    key((SUNSET_START + dayEdge) / 2, GOLDEN),
    key(SUNSET_START, GOLDEN_LATE),
    key(2, SUNSET),
    key(DUSK_START, SUNSET_END),
    key(-5, DUSK),
    key(-9, DUSK_LATE),
    key(-13, NIGHT)
  ];
}


function mixColor(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

/** 색 값인 열쇠(색 섞기로 섞는다). */
export const isColorKey = (key: string) => key.endsWith("Color") || key === "roomTint" || key.startsWith("sky");

function mixAmbience(a: Ambience, b: Ambience, t: number): Ambience {
  const out = {} as Ambience;
  for (const k of Object.keys(a) as (keyof Ambience)[]) {
    // 없을 수 있는 값은 밤 정도(night)뿐이고, 없으면 stars를 쓴다
    const av = a[k] ?? a.stars;
    const bv = b[k] ?? b.stars;
    out[k] = isColorKey(k) ? mixColor(av, bv, t) : av + (bv - av) * t;
  }
  return out;
}

/** 해 자리로 색감을 정한다. 이웃한 두 열쇠의 값을 해 높이로 섞어 갑자기 튀지 않는다. */
export function ambienceAt(sun: SunPosition): Ambience {
  const keys = ambienceKeys(sun);
  const e = sun.elevation;
  if (e >= keys[0].elevation) return strip(keys[0]);
  for (let i = 1; i < keys.length; i += 1) {
    const hi = keys[i - 1];
    const lo = keys[i];
    if (e >= lo.elevation) return mixAmbience(strip(lo), strip(hi), (e - lo.elevation) / (hi.elevation - lo.elevation));
  }
  return strip(keys[keys.length - 1]);
}

function strip(k: Key): Ambience {
  const { elevation: _elevation, ...rest } = k;
  return rest;
}

/** 두 색감 사이(앞 색감에서 뒤 색감으로 t만큼). 시각이 바뀔 때 부드럽게 넘어가는 데 쓴다. */
export function blendAmbience(from: Ambience, to: Ambience, t: number): Ambience {
  return mixAmbience(from, to, Math.max(0, Math.min(1, t)));
}

// ---------- 개발 화면: 때마다 대표 시각 ----------

/**
 * 그달 15일에 그 때가 가장 길게 이어지는 구간의 한가운데 시각(0~24시, 15분 단위). 개발 화면의 8단계 원터치 버튼이 쓴다.
 * 밤은 가로등이 켜진 저녁 쪽(자정 전) 구간을 고른다. 그날 그 때가 없으면(어림 공식으로는 서울에 없다) 낮 12시 30분이다.
 */
export function phasePresetHours(phase: DayPhase, month: number, year = 2026): number {
  const STEP = 15;
  let best = { start: -1, length: 0 };
  let runStart = -1;
  for (let minute = 0; minute <= 24 * 60; minute += STEP) {
    const inside = minute < 24 * 60 && dayPhaseOf(sunPosition(new Date(year, month - 1, 15, Math.floor(minute / 60), minute % 60))) === phase;
    if (inside && runStart < 0) runStart = minute;
    if (!inside && runStart >= 0) {
      if (minute - runStart > best.length || (phase === "night" && runStart > 0)) best = { start: runStart, length: minute - runStart };
      runStart = -1;
    }
  }
  if (best.start < 0) return 12.5;
  const middle = best.start + Math.floor(best.length / 2 / STEP) * STEP;
  return middle / 60;
}

// ---------- 바닥의 창문 빛 ----------

/** 창 안쪽(햇빛이 지나는 곳). 가운데 세로 창살과 가운데 가로 창살로 네 칸이 된다. 좌표는 앱 좌표(칸). */
export interface WindowOpening {
  /** 창 안쪽 가운데. x는 벽을 따라간 자리(뒷벽은 x, 옆벽은 z)다. */
  x: number;
  y: number;
  /** 햇빛이 지나는 면이 벽에서 방 안쪽으로 나온 거리(벽 바로 앞) */
  z: number;
  width: number;
  height: number;
  /** 창살 굵기 */
  bar: number;
}

export interface FloorPoint2 {
  x: number;
  z: number;
}

/** 바닥에 비친 창 한 칸. points는 방 바닥 안으로 자른 다각형이고, origin·u·v는 자르기 전 평행사변형(그림 좌표를 매길 때 쓴다). */
export interface WindowLightPane {
  points: FloorPoint2[];
  origin: FloorPoint2;
  u: FloorPoint2;
  v: FloorPoint2;
}

/** 창이 걸린 벽 기준 좌표(x: 벽을 따라, z: 방 안쪽)를 방 좌표로 옮기는 틀. 뒷벽은 남쪽, 왼벽은 동쪽, 오른벽은 서쪽을 본다. */
function wallFrame(wall: WallSide, floorWidth: number) {
  // 방 좌표 = 원점 + (x·cos + z·sin, −x·sin + z·cos). along은 벽을 따라간 자리를 기준 좌표 x로 바꾼다
  if (wall === "left") return { ox: 0, oz: 0, cos: 0, sin: 1, along: (v: number) => -v };
  if (wall === "right") return { ox: floorWidth, oz: 0, cos: 0, sin: -1, along: (v: number) => v };
  return { ox: 0, oz: 0, cos: 1, sin: 0, along: (v: number) => v };
}

/**
 * 해 자리와 창 크기로 바닥에 비치는 창문 빛(네 칸)을 구한다. 방 바닥(0~floorWidth, 0~floorDepth) 밖은 자른다.
 * wall은 창이 걸린 벽이다. 해가 졌거나(높이 0 이하) 창이 보는 쪽 하늘에 해가 없으면(뒷벽 창은 북쪽 하늘, 왼벽 창은 서쪽, 오른벽 창은 동쪽) 빈 목록이다.
 */
export function windowLightPanes(
  sun: SunPosition,
  opening: WindowOpening,
  floorWidth: number,
  floorDepth: number,
  wall: WallSide = "back"
): WindowLightPane[] {
  const world = sunDirection(sun);
  // 벽 기준 좌표로 계산한다(뒷벽 창이면 방 좌표 그대로다)
  const f = wallFrame(wall, floorWidth);
  const s = { x: world.x * f.cos - world.z * f.sin, y: world.y, z: world.x * f.sin + world.z * f.cos };
  if (s.y <= 0.001 || s.z >= -0.001) return [];
  const toRoom = (p: FloorPoint2): FloorPoint2 => ({ x: f.ox + p.x * f.cos + p.z * f.sin, z: f.oz - p.x * f.sin + p.z * f.cos });
  // 창 면의 점 (px, py, z)을 햇빛 방향(-s)으로 바닥(y = 0)까지 옮긴다
  const toFloor = (px: number, py: number): FloorPoint2 => toRoom({ x: px - (py * s.x) / s.y, z: opening.z - (py * s.z) / s.y });
  const paneW = (opening.width - opening.bar) / 2;
  const paneH = (opening.height - opening.bar) / 2;
  const left = f.along(opening.x) - opening.width / 2;
  const bottom = opening.y - opening.height / 2;
  const panes: WindowLightPane[] = [];
  for (const col of [0, 1]) {
    for (const row of [0, 1]) {
      const x0 = left + col * (paneW + opening.bar);
      const y0 = bottom + row * (paneH + opening.bar);
      const a = toFloor(x0, y0);
      const b = toFloor(x0 + paneW, y0);
      const d = toFloor(x0, y0 + paneH);
      const u = { x: b.x - a.x, z: b.z - a.z };
      const v = { x: d.x - a.x, z: d.z - a.z };
      const quad = [a, b, { x: b.x + v.x, z: b.z + v.z }, d];
      const points = clipToRect(quad, floorWidth, floorDepth);
      if (points.length >= 3) panes.push({ points, origin: a, u, v });
    }
  }
  return panes;
}

/** 볼록 다각형을 사각형 0~w, 0~d 안으로 자른다(Sutherland–Hodgman). */
function clipToRect(poly: FloorPoint2[], w: number, d: number): FloorPoint2[] {
  const edges: [(p: FloorPoint2) => number][] = [[(p) => p.x], [(p) => w - p.x], [(p) => p.z], [(p) => d - p.z]];
  let out = poly;
  for (const [inside] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i += 1) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      const ci = inside(cur);
      const pi = inside(prev);
      if (ci >= 0) {
        if (pi < 0) out.push(lerpPoint(prev, cur, pi / (pi - ci)));
        out.push(cur);
      } else if (pi >= 0) {
        out.push(lerpPoint(prev, cur, pi / (pi - ci)));
      }
    }
    if (out.length === 0) break;
  }
  return out;
}

function lerpPoint(a: FloorPoint2, b: FloorPoint2, t: number): FloorPoint2 {
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

// ---------- 한 번에 ----------

export interface Daylight {
  sun: SunPosition;
  phase: DayPhase;
  season: Season;
  /** 천장 조명이 켜졌는지(하루의 때만 본다) */
  ceilingLight: boolean;
  /** 천장 조명·가로등·창문 불빛 켜짐 정도(0~1). 점등 곡선(lampCurve: 여명에 서서히 꺼지고 석양에 켜지기 시작)과 날씨(흐림·안개·비·폭우) 중 큰 값이다. */
  ceilingLevel: number;
  /** 날씨를 덧씌운 색감 */
  ambience: Ambience;
  /** 날씨와 그 장면 값·특수 연출(weather.ts) */
  weather: DaylightWeather;
  /** 날씨·기온으로 정한 마을 바닥 상태(설경·초겨울·젖음, village-surface.ts). 땅·나무·창밖·발소리가 함께 따른다. */
  surface: VillageSurfaceState;
}

/** 날짜·시각과 날씨로 방·마을의 햇빛 상태를 모두 구한다. 날씨를 주지 않으면 맑음이다. */
export function daylightAt(date: Date, weatherInput: WeatherInput = { condition: "CLEAR" }): Daylight {
  const sun = sunPosition(date);
  const phase = dayPhaseOf(sun);
  const month = date.getMonth() + 1;
  const season = seasonOf(month);
  const condition = weatherInput.condition;
  const recentRainEnded = Boolean(weatherInput.recentRainEnded);
  const ceilingLight = ceilingLightOn(phase);
  const surface = resolveVillageSurfaceState({
    season,
    month,
    weather: condition,
    temperatureC: weatherInput.temperatureC,
    hasLiveTemperature: Boolean(weatherInput.hasLiveTemperature)
  });
  const weather: DaylightWeather = {
    condition,
    recentRainEnded,
    look: weatherLookOf(condition),
    effects: weatherEffectsFor({ condition, season, phase, recentRainEnded, force: weatherInput.force, snowCover: surface.hasSnowCover })
  };
  return {
    sun,
    phase,
    season,
    ceilingLight,
    ceilingLevel: lampLevelAt(lampCurve(sun), condition),
    ambience: applyWeatherToAmbience(ambienceAt(sun), condition),
    weather,
    surface
  };
}
