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
// 하늘 구름은 구름 판을 늘어놓지 않고 하늘 껍질 한 장(그리기 1번) 위에서 프래그먼트 셰이더가 그린다(components/lobby3d/sky-dome-fx).
// - 시선을 머리 위 구름 평면에 투영한다(원근): 지평선 쪽으로 갈수록 구름이 작고 납작해지며 촘촘해진다.
// - 구름결은 도메인 워핑한 FBM(값 노이즈)이라 같은 모양이 되풀이되지 않고, 가장자리가 부드럽게 풀린다.
// - 구름 양(coverage)이 문턱을 내려 맑음(드문 뭉게구름) → 구름 조금 → 흐림(하늘을 덮은 연속 구름층, 은은한 명암 굴곡) → 비·눈으로 이어진다.
// - 해 쪽·화면 위쪽으로 짙어지는 정도로 빛·그늘을 준다(해를 향한 가장자리 하이라이트, 부드러운 아랫면 그늘).
// - 지평선 쪽은 하늘 지평선 빛(대기)에 녹아들고, 바람에 흐른다. 이 파일의 식은 셰이더와 같은 식이다(테스트가 쓴다).

/** 구름 껍질과 구름 평면. 각도는 도다. */
export const SKY_CLOUD_LAYER = {
  /** 껍질 반지름(칸): 별(140~168)보다 가깝고 둥근 지평선보다 멀다 */
  radius: 126,
  /** 남쪽 가운데 ± 방위. 가장자리 10도는 부드럽게 사라진다 */
  azimuthSpan: 62,
  azimuthFade: 12,
  /** 껍질 높이 범위(아래 끝은 땅에 가려진다). 위 끝 5도는 부드럽게 사라진다 */
  elevationMin: -12.5,
  elevationMax: 12,
  elevationFade: 5,
  /** 구름 평면의 가상 지평선 높이: 시선 높이에서 이만큼 위를 잰 각으로 평면까지 거리(1/tan)를 정한다 */
  planeHorizon: -14,
  /** 평면까지 잴 때 쓰는 가장 작은 각(지평선 바로 위가 끝없이 멀어지지 않게) */
  minAngle: 2,
  /** 평면 좌표 배율(노이즈 단위): 클수록 구름이 잘다 */
  scale: 1.5,
  /** 구름 문턱: 구름 양 0일 때 값과 구름 양 1까지 내려가는 폭(구름결 평균 약 0.52, 표준편차 약 0.13) */
  thresholdClear: 0.76,
  thresholdDrop: 0.42,
  /** 도메인 워핑 세기(노이즈 단위): 구름결을 비대칭으로 휘게 한다. 너무 크면 대리석 무늬가 된다 */
  warp: 1.25,
  /** 가장자리 부드러움(노이즈 값 폭) */
  soft: 0.085,
  /** 구름 양이 이 값부터 1까지 하늘을 덮는 연속 구름층이 늘어난다 */
  deckFrom: 0.75,
  /** 지평선에서 위로 대기에 녹아드는 폭(화면 세로, 반 = 1) */
  hazeFade: 0.5,
  /** 바람 흐름 빠르기(노이즈 단위/초, 바람 배율 1)와 감싸는 주기 */
  drift: 0.02,
  driftWrap: 400
} as const;

/** 셰이더와 같은 바람 흐름 방향(가로가 주, 앞뒤 조금). */
export const SKY_CLOUD_WIND_DIR = [0.96, 0.28] as const;

const fract = (v: number) => v - Math.floor(v);

/** 2D 해시(Dave Hoskins hash12). 셰이더와 같은 식이다. */
export function skyCloudHash(x: number, y: number): number {
  let p3x = fract(x * 0.1031);
  let p3y = fract(y * 0.1031);
  let p3z = fract(x * 0.1031);
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  p3x += d;
  p3y += d;
  p3z += d;
  return fract((p3x + p3y) * p3z);
}

/** 값 노이즈(0~1, 부드러운 보간). */
export function skyCloudNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = skyCloudHash(ix, iy);
  const b = skyCloudHash(ix + 1, iy);
  const c = skyCloudHash(ix, iy + 1);
  const d = skyCloudHash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** 옥타브마다 돌리고 키우는 행렬(셰이더 mat2(0.8, -0.6, 0.6, 0.8) × 2.03 + 17.1)과 같다. */
function fbm(x: number, y: number, from: number, to: number): number {
  let sum = 0;
  let amp = 0.5;
  let px = x;
  let py = y;
  for (let i = 0; i < to; i += 1) {
    if (i >= from) sum += amp * skyCloudNoise(px, py);
    const nx = (0.8 * px + 0.6 * py) * 2.03 + 17.1;
    const ny = (-0.6 * px + 0.8 * py) * 2.03 + 17.1;
    px = nx;
    py = ny;
    amp *= 0.5;
  }
  return sum;
}

/** 시선 방향(단위 벡터)을 구름 평면 좌표(노이즈 단위, 바람 전)로 옮긴다. 지평선 쪽일수록 멀다(원근). */
export function skyCloudPlane(dir: SkyVec3, out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
  const L = SKY_CLOUD_LAYER;
  const e = Math.asin(clamp(dir.y, -1, 1)) / DEG;
  const th = Math.max(e - L.planeHorizon, L.minAngle) * DEG;
  const len = Math.max(Math.hypot(dir.x, dir.z), 1e-5);
  const dist = L.scale / Math.tan(th);
  out.x = (dir.x / len) * dist;
  out.y = (dir.z / len) * dist;
  return out;
}

/** 평면 좌표의 구름결(0~1): 두 옥타브 FBM 둘로 워핑한 다섯 옥타브 FBM. low는 앞 세 옥타브(빛 계산용)다. */
export function skyCloudField(x: number, y: number, out: { n: number; low: number } = { n: 0, low: 0 }): { n: number; low: number } {
  const qx = fbm(x * 0.9 + 3.1, y * 0.9 + 1.7, 0, 2) / 0.75;
  const qy = fbm(x * 0.9 + 8.3, y * 0.9 + 2.8, 0, 2) / 0.75;
  const wx = x + SKY_CLOUD_LAYER.warp * (qx - 0.5);
  const wy = y + SKY_CLOUD_LAYER.warp * (qy - 0.5);
  const low = fbm(wx, wy, 0, 3);
  const high = fbm(wx, wy, 3, 5);
  out.low = low / 0.875;
  out.n = (low + high) / 0.96875;
  return out;
}

/** 구름 양(0~1): 날씨 cloudCover(맑음 0.3, 구름 조금 0.6, 흐림·비·눈 1)와 비·눈. */
export function skyCloudCoverage(cloudCover: number, precipitation: number): number {
  return clamp(clamp(cloudCover, 0, 1) + 0.3 * clamp(precipitation, 0, 1), 0, 1);
}

/** 구름결이 이 값을 넘으면 구름이다. 구름 양이 클수록 낮다(맑음 드문 뭉게구름 → 흐림 거의 전부). */
export function skyCloudThreshold(coverage: number): number {
  const c = clamp(coverage, 0, 1);
  return SKY_CLOUD_LAYER.thresholdClear - SKY_CLOUD_LAYER.thresholdDrop * c;
}

/** 흐린 하늘을 덮는 연속 구름층의 몫(0~1): 구름 양 deckFrom(0.75)부터 1까지 늘어난다. */
export function skyCloudDeck(coverage: number): number {
  return skySmoothstep(SKY_CLOUD_LAYER.deckFrom, 1, coverage);
}

/** 구름 불투명도(0~1, 지평선·가장자리 전): 부드러운 가장자리 + 흐린 날 연속 구름층. */
export function skyCloudAlpha(n: number, coverage: number): number {
  const thr = skyCloudThreshold(coverage);
  const soft = SKY_CLOUD_LAYER.soft;
  const a = skySmoothstep(thr - soft, thr + soft, n);
  const deck = skyCloudDeck(coverage);
  return Math.max(a, deck * (0.84 + 0.16 * skySmoothstep(0.25, 0.65, n)));
}

/** 지평선 쪽 대기 원근(0 지평선 ~ 1 하늘 위): 구름이 지평선 빛에 녹고 옅어지는 정도. 화면 세로 y, 지평선 horizon(반 = 1). */
export function skyCloudHorizonFade(screenY: number, horizon: number): number {
  return skySmoothstep(horizon, horizon + SKY_CLOUD_LAYER.hazeFade, screenY);
}

/** 해·화면 위쪽으로 짙어지는 정도를 볼 때 쓰는 앞 세 옥타브 표본 거리(노이즈 단위)와 빛 대비. */
export const SKY_CLOUD_LIGHT = { probe: 0.28, contrast: 3.2, sunWeight: 0.6 } as const;

/**
 * 구름 빛 정도(0 그늘 ~ 1 빛): 지금 자리(low)보다 빛 쪽(화면 위·해 쪽) 표본(toward)이 옅으면 빛을 받는 가장자리, 짙으면 아랫면·해 반대편 그늘이다.
 */
export function skyCloudLight(low: number, toward: number): number {
  return clamp(0.5 + (low - toward) * SKY_CLOUD_LIGHT.contrast, 0, 1);
}

/** 지평선 쪽 대기: 구름 빛이 지평선 빛(haze)에 섞이는 몫(지평선 0.75 ~ 위 0)과 불투명도 배율(지평선 아래 0, 맑을수록 지평선 쪽이 옅다). */
export function skyCloudAtmosphere(screenY: number, horizon: number, coverage: number, out: { haze: number; alpha: number } = { haze: 0, alpha: 0 }): { haze: number; alpha: number } {
  const above = skyCloudHorizonFade(screenY, horizon);
  const deck = skyCloudDeck(coverage);
  out.haze = 0.75 * (1 - above);
  out.alpha = (0.35 + 0.6 * deck + (1 - 0.35 - 0.6 * deck) * above) * skySmoothstep(horizon - 0.01, horizon + 0.05, screenY);
  return out;
}

/** 껍질 가장자리(방위 ±span, 위 끝)에서 부드럽게 사라지는 배율. rel은 남쪽에서 잰 방위(도), elevation은 높이(도). */
export function skyCloudEdgeFade(rel: number, elevation: number): number {
  const L = SKY_CLOUD_LAYER;
  return (1 - skySmoothstep(L.azimuthSpan - L.azimuthFade, L.azimuthSpan, Math.abs(rel))) * (1 - skySmoothstep(L.elevationMax - L.elevationFade, L.elevationMax, elevation));
}

/** 바람에 흐른 평면 좌표 이동(노이즈 단위, 주기마다 감싼다). */
export function skyCloudWindOffset(t: number, wind: number, out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
  const L = SKY_CLOUD_LAYER;
  const d = (((t * L.drift * wind) % L.driftWrap) + L.driftWrap) % L.driftWrap;
  out.x = SKY_CLOUD_WIND_DIR[0] * d;
  out.y = SKY_CLOUD_WIND_DIR[1] * d;
  return out;
}

/** 구름결의 크기 배율: 흐릴수록 구름결이 굵고 넓다(층운). */
export function skyCloudScale(coverage: number): number {
  return 1 - 0.3 * clamp(coverage, 0, 1);
}
