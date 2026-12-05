import * as THREE from "three";
import { worldCurveUniform } from "./world-curve-shader";

// 마을·창밖 비와 마을 눈(GPU 알갱이). 알갱이마다 고정 씨앗(vec4)만 올리고, 자리는 셰이더가 시계·상자 유니폼으로 정한다.
// - 세계 좌표: 알갱이의 집 자리는 세계 원점에 붙은 격자(상자 가로·깊이 크기) 위에 있고, 상자는 그 격자의 어느 칸을 보일지만 고른다.
//   그래서 카메라가 움직여도 알갱이는 마을에 머물고(시차), 상자 가장자리(화면 밖)에서만 반대편으로 넘어간다.
// - 주기 시계: 시계는 0~PRECIPITATION_PERIOD초를 돈다. 알갱이의 낙하·흔들림 빠르기를 그 주기에 정수 번 도는 값으로 맞춰
//   시계가 0으로 돌아가도 자리가 이어진다. 시계 값이 커지지 않아 오래 켜 둬도 GPU 정밀도 때문에 멈춰 보이지 않는다.
// - 빗줄기 빠르기·기울기가 바뀌면 시계가 도는 빠르기와 떨어진 거리만큼의 옆 밀림만 바뀐다(알갱이가 한꺼번에 튀지 않는다).
// - 비가 한 덩어리로 떨어져 보이지 않게: 빗방울마다 크기(작은 것이 많다)에 따라 낙하 빠르기·줄기 길이·굵기·밝기가 다르고,
//   한 번 떨어질 때마다(낙하 회차) 새 자리에서 다시 떨어진다(같은 자리 반복 없음). 기울기는 시간·자리마다 천천히 바뀌는 바람 결을 따른다.
// - 마을 비는 땅(y=상자 바닥)에 닿은 자리에 작은 튐 고리를 그린다(같은 그리기 안의 두 번째 판, 회차마다 일부만·크기·수명이 다르다).
// - ShaderMaterial(유니폼을 재질이 직접 가진다)이라 three 내부 셰이더 조각 치환·프로그램 캐시 키에 기대지 않는다.

/** 알갱이가 도는 상자. 가운데(cx, cz), 바닥 높이 y, 크기 w(가로)·h(높이)·d(깊이). */
export interface FallBox {
  cx: number;
  cz: number;
  y: number;
  w: number;
  h: number;
  d: number;
}

/** 빗줄기 기울기(라디안)·빠르기(칸/초)·길이 배율·굵기 배율. */
export interface FallMotion {
  tilt: number;
  speed: number;
  length: number;
  width: number;
}

export type PrecipitationKind = "snow" | "rain";

/** 시계 주기(초). 낙하·흔들림이 이 주기마다 정확히 제자리로 돌아온다. */
export const PRECIPITATION_PERIOD = 120;
/** 빗줄기 기준 빠르기(칸/초). 셰이더의 알갱이별 빠르기는 이 값 기준이고, 실제 빠르기는 시계가 도는 빠르기로 맞춘다. */
const RAIN_REFERENCE_SPEED = 20;
/** 눈송이 낙하 빠르기(칸/초): 가장 느린 것과 더하는 폭. 내려다보는 카메라에서도 떨어지는 게 보이게 한다. */
const SNOW_SPEED_MIN = 2;
const SNOW_SPEED_RANGE = 1.2;
/** 눈송이 크기(칸). */
const SNOW_SIZE = 0.2;
/** 눈이 바람에 밀리는 기울기(떨어진 높이당 옆 이동). */
const SNOW_WIND = 0.12;
/** 카메라에서 이 거리(칸)보다 가까운 알갱이는 줄여 없앤다(화면 앞에 큰 점이 붙지 않게). */
const NEAR_FADE_START = 1.5;
const NEAR_FADE_END = 5;
const RAIN_SIZE = { width: 0.035, length: 0.9 };
/** 빗방울 낙하 빠르기 배율: 가장 느린 것 + 크기 몫 + 빗방울마다 흔들림. 큰 방울일수록 빠르다. */
const RAIN_SPEED = { min: 0.84, size: 0.3, jitter: 0.1 };
/** 빗방울 낙하 빠르기 배율의 범위(기준 빠르기 대비). */
export const RAIN_SPEED_RANGE = { min: RAIN_SPEED.min, max: RAIN_SPEED.min + RAIN_SPEED.size + RAIN_SPEED.jitter } as const;
/** 빗방울 기본 색. 하늘(지평선) 색·밤·번개에 맞춰 setLight가 바꾼다. */
const RAIN_COLOR = 0xc8d6e8;
/** 땅 튐 고리를 그리는 회차 비율(나머지 회차는 튐 없이 떨어진다). */
export const RAIN_SPLASH_CHANCE = 0.62;

const f = (value: number) => value.toFixed(4);

// 셰이더 문자열에는 주석을 두지 않는다(기기 GL 드라이버가 ASCII 밖 문자에서 컴파일에 실패할 수 있다). 설명은 여기에 둔다.
// - periodicRate: 낙하 빠르기를 주기(PERIOD) 안에 정수 번 도는 값으로 맞춘다.
// - fallingCenter: 세계 격자에 붙은 집 자리(씨앗 × 상자 크기)를 상자 안 칸으로 옮기고, 떨어진 높이만큼 아래로·옆(slope)으로 민다.
// - 눈: 중심을 뷰 좌표로 옮긴 뒤 판을 펼쳐 늘 카메라를 본다. 크기는 세계 칸이라 멀수록 작고, 카메라 바로 앞(NEAR_FADE)은 줄여 없앤다.
// - 둥근 지평선: 알갱이 중심을 땅과 같게 곡률만큼 내린다(WORLD_CURVE_DROP은 world-curve-shader가 common 조각에 둔다. 실내는 0).
// - 비: 떨어지는 방향(기울기)대로 세운 세계 판이다. 창밖에서는 창 바로 앞 줄기도 보여야 해 가까워도 줄이지 않는다.
const COMMON_VERTEX = `
attribute vec4 particleSeed;
uniform float particleClock;
uniform vec3 boxMin;
uniform vec3 boxSize;
uniform vec4 rainMotion;
varying vec2 vUv;
#include <common>
#include <fog_pars_vertex>

const float PERIOD = ${f(PRECIPITATION_PERIOD)};

float periodicRate(float speed, float span) {
  return max(1.0, floor(PERIOD * speed / span + 0.5)) * span / PERIOD;
}

vec3 fallingCenter(float rate, vec2 slope) {
  float dropped = mod(particleSeed.y * boxSize.y + particleClock * rate, boxSize.y);
  vec2 home = particleSeed.xz * boxSize.xz;
  vec2 xz = boxMin.xz + mod(home - boxMin.xz, boxSize.xz) + slope * dropped;
  return vec3(xz.x, boxMin.y + boxSize.y - dropped, xz.y);
}`;

export const SNOW_VERTEX_SHADER = `${COMMON_VERTEX}

void main() {
  vUv = uv;
  float w = particleSeed.w;
  vec3 center = fallingCenter(periodicRate(${f(SNOW_SPEED_MIN)} + ${f(SNOW_SPEED_RANGE)} * w, boxSize.y), vec2(${f(SNOW_WIND)}, 0.0));
  float turns = max(1.0, floor(PERIOD * (0.7 + 0.4 * fract(w * 7.13)) / 6.2831853 + 0.5));
  float sway = particleClock * 6.2831853 * turns / PERIOD + w * 6.2831853;
  center.x += sin(sway) * 0.35;
  center.z += cos(sway) * 0.2;
  center.y -= WORLD_CURVE_DROP(center);
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  float nearFade = smoothstep(${f(NEAR_FADE_START)}, ${f(NEAR_FADE_END)}, -mvPosition.z);
  mvPosition.xy += position.xy * (${f(SNOW_SIZE)} * (0.7 + 0.6 * w) * nearFade);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

// 비(셰이더 설명, 셰이더 안에는 주석을 두지 않는다):
// - rainHash: 사인 없는 해시(저사양 GPU에서 큰 인자의 sin 정밀도에 기대지 않는다). JS의 rainHash와 같은 식이다.
// - 크기 size = w^1.5(작은 방울이 많다). 빠르기 배율·줄기 길이·굵기·밝기가 크기를 따르고, 해시로 방울마다 조금씩 더 흩는다.
// - 회차 cycle: 떨어진 높이 합(total)을 상자 높이로 나눈 몫. 회차마다 해시로 새 자리(fract(씨앗 + 해시))를 골라 같은 자리에서 되풀이되지 않는다.
//   해시에는 회차를 그 방울의 주기 회전 수(turns)로 나눈 나머지를 넣어, 시계가 0으로 돌아가도 같은 자리가 이어진다.
// - 바람 결 rainSlope: 기본 기울기에 시간(주기에 3·7번 도는 사인)과 자리에 따라 천천히 바뀌는 돌풍을 곱하고, 방울마다 조금 흩는다.
//   줄기는 그 기울기 방향으로 세운다(up = 떨어지는 방향의 반대).
// - 튐(rainPart = 1인 판): 바로 앞 회차가 떨어진 자리(땅)에 납작한 고리. 새 회차가 시작된 뒤 life초 동안 커지며 옅어진다.
//   회차마다 RAIN_SPLASH_CHANCE만큼만 튀고 크기·수명이 다르다. 튐이 없는 판은 크기 0으로 접어 그리지 않는다.
// - 층위: 멀수록(25~80칸) 옅고, 카메라 바로 앞(0.6~3칸)은 조금 옅다. 맨 위에서 다시 나타날 때는 1.5칸 동안 서서히 나타난다.
export const RAIN_VERTEX_SHADER = `${COMMON_VERTEX}
attribute float rainPart;
uniform float rainSplash;
varying float vAlpha;
varying float vPart;

float rainHash(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

vec2 rainColumn(float cycle, float key) {
  vec2 home = fract(particleSeed.xz + vec2(rainHash(cycle * 1.618 + key + 11.0), rainHash(cycle * 2.414 + key + 29.0))) * boxSize.xz;
  return boxMin.xz + mod(home - boxMin.xz, boxSize.xz);
}

vec2 rainSlope(vec2 xz, float jitter) {
  float g = particleClock * 6.2831853 / PERIOD;
  float gust = 0.6 * sin(g * 3.0 + xz.x * 0.045 + xz.y * 0.02) + 0.4 * sin(g * 7.0 - xz.x * 0.03 + xz.y * 0.055 + 1.7);
  float base = -tan(rainMotion.x);
  return vec2(base * (1.0 + 0.55 * gust) - 0.03 * gust + jitter, 0.03 * gust);
}

void main() {
  vUv = uv;
  float w = particleSeed.w;
  float size = w * sqrt(w);
  float key = particleSeed.x * 613.0 + particleSeed.z * 277.0 + w * 97.0;
  float speedFactor = ${f(RAIN_SPEED.min)} + ${f(RAIN_SPEED.size)} * size + ${f(RAIN_SPEED.jitter)} * rainHash(key + 3.0);
  float span = boxSize.y;
  float turns = max(1.0, floor(PERIOD * ${f(RAIN_REFERENCE_SPEED)} * speedFactor / span + 0.5));
  float rate = turns * span / PERIOD;
  float total = particleSeed.y * span + particleClock * rate;
  float cycle = floor(total / span);
  float dropped = total - cycle * span;
  float splash = step(0.5, rainPart);
  float landing = mod(cycle - splash, turns);
  vec2 col = rainColumn(landing, key);
  vec2 slope = rainSlope(col, (rainHash(key + 5.0) - 0.5) * 0.06);
  float fall = mix(dropped, span, splash);
  vec3 center = vec3(col.x + slope.x * fall, boxMin.y + span - fall, col.y + slope.y * fall);
  float pick = rainHash(landing * 3.7 + key + 41.0);
  float alpha;
  if (splash > 0.5) {
    float prog = (dropped / rate) / (0.22 + 0.16 * rainHash(landing * 5.1 + key + 53.0));
    float on = step(prog, 1.0) * step(pick, ${f(RAIN_SPLASH_CHANCE)}) * rainSplash;
    float radius = (0.1 + 0.16 * size) * (0.3 + 0.7 * sqrt(clamp(prog, 0.0, 1.0))) * on;
    center.y += 0.03;
    center.y -= WORLD_CURVE_DROP(center);
    center += vec3(position.x, 0.0, -position.y) * (radius * 2.0);
    float left = clamp(1.0 - prog, 0.0, 1.0);
    alpha = on * left * left * (0.45 + 0.4 * size);
  } else {
    float lengthFactor = 0.55 + 0.7 * size + 0.25 * rainHash(landing * 1.3 + key + 17.0);
    float widthFactor = 0.7 + 0.45 * size + 0.2 * rainHash(key + 23.0);
    vec2 up = normalize(vec2(-slope.x, 1.0));
    vec2 offset = position.xy * rainMotion.wz * vec2(widthFactor, lengthFactor);
    center.xy += vec2(up.y, -up.x) * offset.x + up * offset.y;
    center.y -= WORLD_CURVE_DROP(center);
    alpha = (0.5 + 0.3 * size + 0.2 * pick) * smoothstep(0.0, 1.5, dropped);
  }
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  float dist = -mvPosition.z;
  vAlpha = alpha * (1.0 - 0.45 * smoothstep(25.0, 80.0, dist)) * (0.55 + 0.45 * smoothstep(0.6, 3.0, dist));
  vPart = splash;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const COMMON_FRAGMENT = `
uniform vec3 particleColor;
uniform float opacity;
varying vec2 vUv;
#include <common>
#include <fog_pars_fragment>`;

const FRAGMENT_TAIL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export const SNOW_FRAGMENT_SHADER = `${COMMON_FRAGMENT}

void main() {
  float r = length(vUv - 0.5) * 2.0;
  float alpha = 1.0 - smoothstep(0.25, 1.0, r);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(particleColor, opacity * alpha);${FRAGMENT_TAIL}`;

// 비 조각: 줄기는 머리(아래 끝)가 둥글게 시작해 꼬리(위)로 갈수록 옅고 가늘어진다. 튐 판은 가는 고리와 옅은 가운데다.
export const RAIN_FRAGMENT_SHADER = `${COMMON_FRAGMENT}
varying float vAlpha;
varying float vPart;

void main() {
  float alpha;
  if (vPart > 0.5) {
    float r = length(vUv - 0.5) * 2.0;
    float ring = 1.0 - smoothstep(0.0, 0.2, abs(r - 0.75));
    alpha = (ring + 0.25 * (1.0 - smoothstep(0.0, 0.4, r))) * (1.0 - step(1.0, r));
  } else {
    float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
    float v = vUv.y;
    alpha = smoothstep(0.5 * v, 0.5 * v + 0.55, across) * smoothstep(0.0, 0.06, v) * (0.2 + 0.8 * pow(max(1.0 - v, 0.0), 1.5));
  }
  alpha *= vAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(particleColor, opacity * alpha);${FRAGMENT_TAIL}`;

/** 알갱이 하나의 유니폼 값(셰이더와 같은 이름). */
export interface PrecipitationUniformValues {
  particleClock: number;
  boxMin: THREE.Vector3;
  boxSize: THREE.Vector3;
  rainMotion: THREE.Vector4;
}

const fract = (x: number) => x - Math.floor(x);
const glMod = (x: number, y: number) => x - y * Math.floor(x / y);
const periodicRate = (speed: number, span: number) => (Math.max(1, Math.floor((PRECIPITATION_PERIOD * speed) / span + 0.5)) * span) / PRECIPITATION_PERIOD;

/** 셰이더 rainHash와 같은 식(사인 없는 해시, 0~1). */
export function rainHash(p: number): number {
  let x = fract(p * 0.1031);
  x *= x + 33.33;
  x *= x + x;
  return fract(x);
}

type Seed = readonly [number, number, number, number];

/** 빗방울의 고정 성질(셰이더 main 앞부분과 같은 식): 크기 0~1, 해시 열쇠, 낙하 빠르기 배율, 굵기 배율. */
export function rainDropTraits(seed: Seed) {
  const [sx, , sz, w] = seed;
  const size = w * Math.sqrt(w);
  const key = sx * 613 + sz * 277 + w * 97;
  const speedFactor = RAIN_SPEED.min + RAIN_SPEED.size * size + RAIN_SPEED.jitter * rainHash(key + 3);
  const widthFactor = 0.7 + 0.45 * size + 0.2 * rainHash(key + 23);
  return { size, key, speedFactor, widthFactor };
}

/** 바람 결: 자리(xz)와 시계에 따라 천천히 바뀌는 기울기(떨어진 높이당 옆 이동 x·z). 셰이더 rainSlope와 같은 식이다. */
export function rainSlope(x: number, z: number, u: Pick<PrecipitationUniformValues, "particleClock" | "rainMotion">, jitter = 0) {
  const g = (u.particleClock * Math.PI * 2) / PRECIPITATION_PERIOD;
  const gust = 0.6 * Math.sin(g * 3 + x * 0.045 + z * 0.02) + 0.4 * Math.sin(g * 7 - x * 0.03 + z * 0.055 + 1.7);
  const base = -Math.tan(u.rainMotion.x);
  return { x: base * (1 + 0.55 * gust) - 0.03 * gust + jitter, z: 0.03 * gust };
}

/**
 * 빗방울의 지금 상태(셰이더 RAIN_VERTEX_SHADER와 같은 식). part 0은 떨어지는 줄기, 1은 바로 앞 회차가 땅에 닿은 튐이다.
 * 줄기 가운데·회차·떨어진 높이·줄기 길이 배율, 튐이면 보이는지·반지름까지 돌려준다(둥근 지평선 내림 전).
 */
export function rainDropState(seed: Seed, u: PrecipitationUniformValues, part: 0 | 1 = 0) {
  const traits = rainDropTraits(seed);
  const { size, key } = traits;
  const span = u.boxSize.y;
  const turns = Math.max(1, Math.floor((PRECIPITATION_PERIOD * RAIN_REFERENCE_SPEED * traits.speedFactor) / span + 0.5));
  const rate = (turns * span) / PRECIPITATION_PERIOD;
  const total = seed[1] * span + u.particleClock * rate;
  const cycle = Math.floor(total / span);
  const dropped = total - cycle * span;
  const landing = glMod(cycle - part, turns);
  const homeX = fract(seed[0] + rainHash(landing * 1.618 + key + 11)) * u.boxSize.x;
  const homeZ = fract(seed[2] + rainHash(landing * 2.414 + key + 29)) * u.boxSize.z;
  const colX = u.boxMin.x + glMod(homeX - u.boxMin.x, u.boxSize.x);
  const colZ = u.boxMin.z + glMod(homeZ - u.boxMin.z, u.boxSize.z);
  const slope = rainSlope(colX, colZ, u, (rainHash(key + 5) - 0.5) * 0.06);
  const fall = part ? span : dropped;
  const center = new THREE.Vector3(colX + slope.x * fall, u.boxMin.y + span - fall, colZ + slope.z * fall);
  const pick = rainHash(landing * 3.7 + key + 41);
  const lengthFactor = 0.55 + 0.7 * size + 0.25 * rainHash(landing * 1.3 + key + 17);
  const life = 0.22 + 0.16 * rainHash(landing * 5.1 + key + 53);
  const progress = dropped / rate / life;
  const splashing = part === 1 && progress <= 1 && pick <= RAIN_SPLASH_CHANCE;
  const splashRadius = splashing ? (0.1 + 0.16 * size) * (0.3 + 0.7 * Math.sqrt(Math.min(Math.max(progress, 0), 1))) : 0;
  return { ...traits, turns, rate, cycle, landing, dropped, slope, center, lengthFactor, pick, life, splashing, splashRadius };
}

/**
 * 셰이더가 정하는 알갱이 가운데의 세계 좌표(판을 펼치기 전). 셰이더 식(fallingCenter·비 main의 앞부분)과 같은 계산이다.
 * 테스트와 디버그에서 시간에 따라 실제로 움직이는지, 세계에 붙어 있는지 확인하는 데 쓴다.
 */
export function precipitationCenter(kind: PrecipitationKind, seed: Seed, u: PrecipitationUniformValues, out = new THREE.Vector3()) {
  if (kind === "rain") return out.copy(rainDropState(seed, u).center);
  const [sx, sy, sz, w] = seed;
  const span = u.boxSize.y;
  const rate = periodicRate(SNOW_SPEED_MIN + SNOW_SPEED_RANGE * w, span);
  const dropped = glMod(sy * span + u.particleClock * rate, span);
  const x = u.boxMin.x + glMod(sx * u.boxSize.x - u.boxMin.x, u.boxSize.x) + SNOW_WIND * dropped;
  const z = u.boxMin.z + glMod(sz * u.boxSize.z - u.boxMin.z, u.boxSize.z);
  out.set(x, u.boxMin.y + span - dropped, z);
  const turns = Math.max(1, Math.floor((PRECIPITATION_PERIOD * (0.7 + 0.4 * fract(w * 7.13))) / (Math.PI * 2) + 0.5));
  const sway = (u.particleClock * Math.PI * 2 * turns) / PRECIPITATION_PERIOD + w * Math.PI * 2;
  out.x += Math.sin(sway) * 0.35;
  out.z += Math.cos(sway) * 0.2;
  return out;
}

/** 줄기 판(XY, 가로 RAIN_SIZE)과 튐 판(1×1, rainPart = 1)을 이은 빗방울 하나의 도형. splash가 거짓이면 줄기 판만 둔다. */
function rainDropGeometry(splash: boolean) {
  const streak = new THREE.PlaneGeometry(RAIN_SIZE.width, RAIN_SIZE.length);
  const parts = splash ? [streak, new THREE.PlaneGeometry(1, 1)] : [streak];
  const position: number[] = [];
  const uv: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  parts.forEach((plane, p) => {
    const base = position.length / 3;
    position.push(...(plane.attributes.position.array as Float32Array));
    uv.push(...(plane.attributes.uv.array as Float32Array));
    for (let i = 0; i < plane.attributes.position.count; i += 1) part.push(p);
    for (const i of plane.index!.array) index.push(base + i);
    plane.dispose();
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("rainPart", new THREE.Float32BufferAttribute(part, 1));
  return geometry;
}

/** 비 묶음 만들기 선택. splash: 땅(상자 바닥)에 닿은 자리의 튐 고리를 그린다(마을처럼 상자 바닥이 땅일 때만). */
export interface PrecipitationOptions {
  splash?: boolean;
}

/**
 * 비·눈 알갱이 묶음(그리기 1번). 고정 씨앗만 인스턴스 속성으로 올리고 매 프레임에는 유니폼 몇 개만 바꾼다.
 * update(time, ...)의 time은 이 묶음을 부르는 쪽의 누적 시각(초)이다. 앞 호출과의 차이만큼 주기 시계를 돌린다(되돌아가면 멈추지 않고 0으로 본다).
 */
export function createVillagePrecipitation(kind: PrecipitationKind, max: number, random: () => number, options: PrecipitationOptions = {}) {
  const snow = kind === "snow";
  const splash = !snow && options.splash === true;
  const quad = snow ? new THREE.PlaneGeometry(1, 1) : rainDropGeometry(splash);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(quad.index);
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("uv", quad.attributes.uv);
  if (!snow) geometry.setAttribute("rainPart", quad.attributes.rainPart);
  geometry.setAttribute("particleSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: max * 4 }, random), 4));
  geometry.instanceCount = 0;

  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    particleColor: { value: new THREE.Color(snow ? 0xffffff : RAIN_COLOR) },
    // 비는 빗방울마다 밝기(vAlpha)와 줄기 꼬리 옅어짐이 곱해져 평균이 낮아지므로 바탕 불투명도를 조금 높게 둔다
    opacity: { value: snow ? 0.95 : 0.66 },
    particleClock: { value: 0 },
    boxMin: { value: new THREE.Vector3() },
    boxSize: { value: new THREE.Vector3(1, 1, 1) },
    rainMotion: { value: new THREE.Vector4(0, RAIN_REFERENCE_SPEED, 1, 1) },
    rainSplash: { value: 0 },
    worldCurve: worldCurveUniform()
  };
  // 깊이 검사로 건물·나무 뒤의 알갱이는 가리고, 깊이는 쓰지 않아 겹친 알갱이끼리 서로 지우지 않는다.
  const material = new THREE.ShaderMaterial({
    name: `village-precipitation-${kind}`,
    uniforms,
    vertexShader: snow ? SNOW_VERTEX_SHADER : RAIN_VERTEX_SHADER,
    fragmentShader: snow ? SNOW_FRAGMENT_SHADER : RAIN_FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: true,
    side: THREE.FrontSide
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `weather-${kind}`;
  mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};

  let lastTime: number | null = null;
  const sky = new THREE.Color();
  const flashWhite = new THREE.Color(0xffffff);

  return {
    mesh,
    uniforms,
    update(time: number, box: FallBox, amount: number, motion?: FallMotion) {
      const dt = lastTime === null ? 0 : Math.min(Math.max(time - lastTime, 0), 0.1);
      lastTime = time;
      const level = THREE.MathUtils.clamp(amount, 0, 1);
      geometry.instanceCount = Math.round(max * level);
      mesh.visible = geometry.instanceCount > 0;
      if (!mesh.visible) return;
      if (motion) uniforms.rainMotion.value.set(motion.tilt, motion.speed, motion.length, motion.width);
      // 튐은 비가 셀수록 또렷하다
      uniforms.rainSplash.value = splash ? 0.6 + 0.4 * level : 0;
      // 비는 지금 빠르기만큼 시계를 돌린다(빠르기가 바뀌어도 알갱이가 튀지 않는다)
      const pace = snow ? 1 : uniforms.rainMotion.value.y / RAIN_REFERENCE_SPEED;
      uniforms.particleClock.value = (uniforms.particleClock.value + dt * pace) % PRECIPITATION_PERIOD;
      uniforms.boxMin.value.set(box.cx - box.w / 2, box.y, box.cz - box.d / 2);
      uniforms.boxSize.value.set(box.w, box.h, box.d);
    },
    /**
     * 빗줄기 색을 지금 빛에 맞춘다(비만, 매 프레임 불러도 새 객체를 만들지 않는다). 하늘(지평선) 색을 조금 섞고,
     * 밤(0~1)일수록 어둡게, 번개 섬광(0~1) 동안은 희게 번쩍인다.
     */
    setLight(skyColor: THREE.ColorRepresentation, night: number, flash = 0) {
      if (snow) return;
      const color = uniforms.particleColor.value;
      color.setHex(RAIN_COLOR).lerp(sky.set(skyColor), 0.3).multiplyScalar(1 - 0.4 * THREE.MathUtils.clamp(night, 0, 1));
      if (flash > 0.001) color.lerp(flashWhite, Math.min(flash, 1) * 0.5);
    },
    dispose() {
      geometry.dispose();
      quad.dispose();
      material.dispose();
    }
  };
}
