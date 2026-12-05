// 마을 하늘의 원거리 천구(계산만 한다. 그리기는 components/lobby3d/sky-dome-fx).
// 별·별똥별·해·달·하늘 구름은 화면에 붙인 판이 아니라 세계 공간의 먼 하늘 껍질(카메라에서 115~175칸) 위에 둔다.
// - 껍질 가운데(anchor)는 카메라를 층마다 정한 비율(follow)만큼만 따라간다. 그래서 라룹이가 걸으면 하늘이 (1-follow)만큼 뒤처져
//   먼 산처럼 천천히 상대 이동(시차)하고, 같은 자리로 돌아오면 하늘도 같은 모습이다. 카메라가 돌거나 거리·시야각이 바뀌면
//   세계에 놓인 물체이므로 투영이 그대로 따라 바뀐다.
// - 층마다 비율이 다르다: 별(가장 먼 원경, 반지름도 별마다 조금씩 달라 깊이감), 구름(조금 더 가깝다), 해·달(마을 어디서나 화면 안에 남게 거의 따라간다).
// - 마을 카메라는 18도로 내려다보고 세로 시야각 38도라 화면 위 끝이 수평선 위 약 1도, 둥근 지평선이 수평선 아래 약 5~9도다.
//   그래서 하늘 물체의 높이(elevation)는 이 좁은 띠(대략 -9 ~ +3도) 안에 둔다. 방위는 남쪽(카메라가 보는 -z)이 180도다.

/** 씨앗 난수(weather-fx.seededRandom과 같은 식). 0~1. */
function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface SkyVec3 {
  x: number;
  y: number;
  z: number;
}

/** 하늘 껍질이 따라가는 기준점: 라룹이가 마을 가운데(경계 원 가운데 29, 26)를 볼 때의 카메라 자리. */
export const SKY_ORIGIN = { x: 29, z: 54 } as const;

/** 층마다 카메라를 따라가는 비율과 껍질 반지름(칸). 카메라 원거리(200)보다 안쪽, 둥근 지평선(약 85~150칸)보다 바깥이다. */
export const SKY_LAYERS = {
  stars: { follow: 0.55, radiusMin: 140, radiusMax: 168 },
  meteors: { follow: 0.55, radius: 150 },
  clouds: { follow: 0.62, radiusMin: 112, radiusMax: 140 },
  bodies: { follow: 0.8, radius: 160 }
} as const;

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const skySmoothstep = (lo: number, hi: number, v: number) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 하늘 껍질 가운데: 기준점에서 카메라 쪽으로 follow만큼(가로·앞뒤). 높이는 카메라 높이다(줌으로 카메라가 오르내려도 하늘 띠가 화면 위쪽에 남는다). */
export function skyAnchor(camera: SkyVec3, follow: number, out: SkyVec3, origin: { x: number; z: number } = SKY_ORIGIN): SkyVec3 {
  out.x = origin.x + follow * (camera.x - origin.x);
  out.y = camera.y;
  out.z = origin.z + follow * (camera.z - origin.z);
  return out;
}

/** 방위(북에서 시계 방향, 도)·높이(도)의 단위 벡터(앱 좌표, daylight.sunDirection과 같은 규칙: 남 -z, 동 -x). */
export function skyDirection(azimuthDeg: number, elevationDeg: number, out: SkyVec3): SkyVec3 {
  const e = elevationDeg * DEG;
  const a = azimuthDeg * DEG;
  out.x = -Math.cos(e) * Math.sin(a);
  out.y = Math.sin(e);
  out.z = Math.cos(e) * Math.cos(a);
  return out;
}

/** 하늘 껍질 위 점(세계 좌표): 카메라에 맞춘 껍질 가운데 + 반지름 × 방향. */
export function skyWorldPoint(camera: SkyVec3, follow: number, azimuthDeg: number, elevationDeg: number, radius: number, out: SkyVec3): SkyVec3 {
  const anchor = skyAnchor(camera, follow, { x: 0, y: 0, z: 0 });
  skyDirection(azimuthDeg, elevationDeg, out);
  out.x = anchor.x + out.x * radius;
  out.y = anchor.y + out.y * radius;
  out.z = anchor.z + out.z * radius;
  return out;
}

// ---------- 별 ----------

/** 별 수와 흩뿌리는 범위(남쪽 가운데 ± 방위, 높이). 걸어서 하늘이 밀려도 빈 곳이 보이지 않게 화면 시야(가로 ±9~25도)보다 넓다. */
export const SKY_STARS = {
  count: 4800,
  azimuthSpan: 38,
  elevationMin: -10,
  elevationMax: 2.5,
  /** 층: 잔별(배경 별무리)·중간 별·밝은 별의 비율 */
  smallShare: 0.76,
  mediumShare: 0.19
} as const;

export type SkyStarLayer = "small" | "medium" | "bright";

/** 별 하나(씨앗으로 늘 같다). size는 지름(도), bright 0~1, 반짝임 빠르기·위상, 빛깔(색온도 변주). */
export interface SkyStar {
  azimuth: number;
  elevation: number;
  radius: number;
  size: number;
  bright: number;
  speed: number;
  phase: number;
  tint: number;
  layer: SkyStarLayer;
}

const STAR_TINTS = {
  small: [0xffffff, 0xe6ecff, 0xfff4e4],
  medium: [0xffffff, 0xd8e4ff, 0xfff0d6, 0xeaf0ff],
  bright: [0xffffff, 0xcadcff, 0xffe8c4, 0xdfe9ff]
} as const;

/** 밤하늘 별(씨앗으로 늘 같다). 잔별이 대부분이고, 중간 별과 또렷이 반짝이는 밝은 별이 섞인다. 높이·방위는 고르게 흩는다. */
export function skyStars(count: number = SKY_STARS.count, seed = 611): SkyStar[] {
  const rnd = seededRandom(seed);
  const s = SKY_LAYERS.stars;
  return Array.from({ length: count }, () => {
    const pick = rnd();
    const layer: SkyStarLayer = pick < SKY_STARS.smallShare ? "small" : pick < SKY_STARS.smallShare + SKY_STARS.mediumShare ? "medium" : "bright";
    const r = rnd();
    const size = layer === "small" ? 0.09 + 0.06 * r : layer === "medium" ? 0.16 + 0.08 * r : 0.26 + 0.14 * r;
    const bright = layer === "small" ? 0.28 + 0.3 * rnd() : layer === "medium" ? 0.55 + 0.25 * rnd() : 0.85 + 0.15 * rnd();
    const tints = STAR_TINTS[layer];
    return {
      azimuth: 180 + (rnd() * 2 - 1) * SKY_STARS.azimuthSpan,
      elevation: SKY_STARS.elevationMin + rnd() * (SKY_STARS.elevationMax - SKY_STARS.elevationMin),
      radius: s.radiusMin + rnd() * (s.radiusMax - s.radiusMin),
      size,
      bright,
      speed: 0.6 + rnd() * 2.2,
      phase: rnd() * Math.PI * 2,
      tint: tints[Math.floor(rnd() * tints.length)],
      layer
    };
  });
}

/** 반짝임 세기(밝기에서 빠지는 가장 큰 몫). 밝은 별일수록 덜 꺼진다. 셰이더와 같은 식이다. */
export const STAR_TWINKLE = 0.45;
/** 별이 지평선(화면 세로, 반 = 1) 위로 떨어져 보이기 시작하는 틈과 흐려지는 폭. */
export const STAR_HORIZON_GAP = 0.04;
export const STAR_HORIZON_FADE = 0.2;

/** 별 밝기(0~1): 씨앗 밝기 × 반짝임(시간 t초) × 지평선 쪽 흐려짐(화면 높이 y, 지평선 horizon). 셰이더와 같은 식이다. */
export function skyStarBrightness(star: Pick<SkyStar, "bright" | "speed" | "phase">, screenY: number, horizon: number, t: number): number {
  const twinkle = 1 - STAR_TWINKLE * 0.5 * (1 + Math.sin(t * star.speed + star.phase)) * (1 - 0.5 * star.bright);
  return star.bright * twinkle * skySmoothstep(horizon + STAR_HORIZON_GAP, horizon + STAR_HORIZON_FADE, screenY);
}

// ---------- 해·달 ----------

/**
 * 해·달을 두는 하늘 자리. 하루 동안 진짜 방위(동 → 남 → 서)를 화면 시야 안의 좁은 폭(±azimuthSpan)으로, 진짜 높이(지평선 → 남중)를
 * 지평선 바로 위 띠(elevationLow → elevationHigh)로 줄여 놓는다. 마을 카메라 시야(18도 내려다봄, 세로 38도, 세로 화면 가로 ±9도)에서
 * 줌 가장 가까이(지평선 수평선 아래 약 4.6도)부터 가장 멀리까지 원반이 지평선 위·화면 위 끝 아래에 다 든다.
 */
export const SKY_BODY = {
  azimuthSpan: 4.5,
  elevationLow: -3.5,
  elevationHigh: -1.5,
  /** 원반 반지름(도) */
  sunRadius: 0.85,
  moonRadius: 0.7
} as const;

export interface SkyBodyPlace {
  azimuth: number;
  elevation: number;
}

/** 진짜 해(또는 달) 자리를 하늘 띠 안 자리로 옮긴다. elevation이 0 아래면 띠 아래 끝에 둔다(보일지는 세기로 정한다). */
export function skyBodyPlace(azimuth: number, elevation: number, noonElevation = 53, out: SkyBodyPlace = { azimuth: 0, elevation: 0 }): SkyBodyPlace {
  const rel = clamp((((azimuth - 180 + 540) % 360) - 180) / 90, -1, 1);
  const f = Math.sqrt(clamp(elevation / Math.max(20, noonElevation), 0, 1));
  out.azimuth = 180 + rel * SKY_BODY.azimuthSpan;
  out.elevation = SKY_BODY.elevationLow + (SKY_BODY.elevationHigh - SKY_BODY.elevationLow) * f;
  return out;
}

/** 해 세기(0~1): 해가 지평선 위로 오를 때 나타나 밤(해 높이 -4도 아래)에는 없다. 흐림·비·눈·안개는 clarity로 줄인다. */
export function sunVisibility(sunElevation: number, clarity: number): number {
  return skySmoothstep(-4, 1.5, sunElevation) * clamp(clarity, 0, 1);
}

/** 달 세기(0~1): 밤 정도(날씨와 상관없는 ambience.night)가 클 때만 뜨고, 아침·낮에는 없다. */
export function moonVisibility(night: number, clarity: number): number {
  return skySmoothstep(0.4, 0.85, night) * clamp(clarity, 0, 1);
}

/** 해·달 빛깔: 해 높이가 낮을수록 아침은 연황금, 저녁은 노을 주황, 높으면 밝은 흰 노랑이다. */
export function sunTint(sunElevation: number, afternoon: boolean): { disc: number; glow: number } {
  if (sunElevation < 6) return afternoon ? { disc: 0xffb072, glow: 0xff8c4a } : { disc: 0xffd79a, glow: 0xffb565 };
  if (sunElevation < 20) return afternoon ? { disc: 0xfff0c8, glow: 0xffc27a } : { disc: 0xfff2c4, glow: 0xffd88c };
  return { disc: 0xfffbea, glow: 0xfff0c0 };
}

/**
 * 하늘이 트인 정도(0~1, 해·달·별똥별에 곱한다): 구름 조금까지는 그대로, 하늘을 덮은 흐림·비·눈은 거의 가리고(두꺼운 구름 뒤 희미하게),
 * 안개는 짙을수록 가린다.
 */
export function skyClarity(look: { cloudCover: number; fog: number; rain: number; snow: number }): number {
  const cloud = 1 - 0.94 * skySmoothstep(0.7, 0.95, look.cloudCover);
  const fog = 1 - clamp(look.fog * 1.1, 0, 1);
  const wet = 1 - clamp(Math.max(look.rain, look.snow), 0, 1);
  return cloud * fog * wet;
}

// ---------- 구름 ----------

/** 하늘 구름 수(가장 흐린 날), 구름 하나를 이루는 둥근 봉우리(가운데에서 x·y 자리, 지름 배율). 아래 줄 셋 위 줄 셋으로 뭉게구름 모양이다. */
export const SKY_CLOUDS = 40;
export const CLOUD_PUFFS: readonly (readonly [number, number, number])[] = [
  [-0.62, 0.0, 0.78],
  [0.0, -0.02, 0.92],
  [0.64, 0.0, 0.74],
  [-0.3, 0.34, 0.74],
  [0.28, 0.4, 0.82],
  [0.02, 0.62, 0.56]
];

export interface SkyCloud {
  azimuth: number;
  /** 구름 바닥(평평한 아랫면) 높이(도) */
  elevation: number;
  radius: number;
  /** 구름 폭(도). 봉우리 지름 = size × 배율 */
  size: number;
  /** 흐린 날 층운처럼 옆으로 늘이는 정도(0~1에 cover를 곱한다) */
  stretch: number;
  /** 바람에 흐르는 빠르기(도/초) */
  speed: number;
  /** 흐림 정도가 이 순위(0~1)를 넘으면 나타난다(맑은 날에는 몇 개만) */
  rank: number;
}

/** 하늘 구름 씨앗: 멀리 있는 것부터(그리는 순서). 방위 ±44도, 바닥 높이는 지평선 위 띠. */
export function skyClouds(count = SKY_CLOUDS, seed = 521): SkyCloud[] {
  const rnd = seededRandom(seed);
  const c = SKY_LAYERS.clouds;
  const clouds = Array.from({ length: count }, (_, i) => ({
    azimuth: 180 + (rnd() * 2 - 1) * 44,
    elevation: -5.2 + rnd() * 4.4,
    radius: c.radiusMin + rnd() * (c.radiusMax - c.radiusMin),
    size: 3.2 + rnd() * 2.6,
    stretch: rnd(),
    speed: 0.05 + rnd() * 0.06,
    rank: (i + rnd() * 0.5) / count
  }));
  // 순위는 방위와 섞어(앞쪽 몇 개만 보이는 일이 없게) 다시 매긴다
  const order = clouds.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((index, k) => {
    clouds[index].rank = k / count;
  });
  return clouds.sort((a, b) => b.radius - a.radius);
}

/**
 * 구름 양(0~1, 날씨 cloudCover)과 비·눈으로 보이는 구름 비율(0~1). 맑은 날도 몇 조각(0.1), 구름 조금 약 절반, 흐림·비·눈은 전부다.
 * 뿌연 막 대신 구름 개수와 크기로 흐림을 나타낸다.
 */
export function skyCloudDensity(cloudCover: number, precipitation: number): number {
  const cover = clamp(cloudCover, 0, 1);
  return clamp(0.1 + 0.9 * Math.pow(cover, 1.3) + 0.3 * clamp(precipitation, 0, 1), 0, 1);
}

/** 구름 크기 배율: 흐릴수록 크고 두툼하다. */
export function skyCloudScale(cloudCover: number): number {
  return 1 + 0.75 * clamp(cloudCover, 0, 1);
}

/** 구름 하나가 보이는 정도(0~1): 순위가 밀도보다 낮으면 보이고, 경계에서 부드럽게 나타난다. */
export function skyCloudPresence(rank: number, density: number): number {
  return clamp((density - rank) * SKY_CLOUDS * 0.5, 0, 1);
}

/** 바람에 흐르는 방위(도): 남쪽 가운데 ±44도 안을 돌아 감싼다. */
export function skyCloudAzimuth(base: number, speed: number, t: number): number {
  const span = 88;
  const shifted = base - 136 + speed * t;
  return 136 + (((shifted % span) + span) % span);
}
