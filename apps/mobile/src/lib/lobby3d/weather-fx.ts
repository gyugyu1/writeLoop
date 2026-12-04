import * as THREE from "three";
import { worldCurveUniform } from "./world-curve-shader";

// 마을·창밖 비와 마을 눈(GPU 알갱이). 알갱이마다 고정 씨앗(vec4)만 올리고, 자리는 셰이더가 시계·상자 유니폼으로 정한다.
// - 세계 좌표: 알갱이의 집 자리는 세계 원점에 붙은 격자(상자 가로·깊이 크기) 위에 있고, 상자는 그 격자의 어느 칸을 보일지만 고른다.
//   그래서 카메라가 움직여도 알갱이는 마을에 머물고(시차), 상자 가장자리(화면 밖)에서만 반대편으로 넘어간다.
// - 주기 시계: 시계는 0~PRECIPITATION_PERIOD초를 돈다. 알갱이의 낙하·흔들림 빠르기를 그 주기에 정수 번 도는 값으로 맞춰
//   시계가 0으로 돌아가도 자리가 이어진다. 시계 값이 커지지 않아 오래 켜 둬도 GPU 정밀도 때문에 멈춰 보이지 않는다.
// - 빗줄기 빠르기·기울기가 바뀌면 시계가 도는 빠르기와 떨어진 거리만큼의 옆 밀림만 바뀐다(알갱이가 한꺼번에 튀지 않는다).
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

export const RAIN_VERTEX_SHADER = `${COMMON_VERTEX}

void main() {
  vUv = uv;
  float w = particleSeed.w;
  float c = cos(rainMotion.x), s = sin(rainMotion.x);
  vec3 center = fallingCenter(periodicRate(${f(RAIN_REFERENCE_SPEED)} * (0.85 + 0.3 * w), boxSize.y), vec2(-s / c, 0.0));
  center.xy += mat2(c, -s, s, c) * (position.xy * rainMotion.wz);
  center.y -= WORLD_CURVE_DROP(center);
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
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

export const RAIN_FRAGMENT_SHADER = `${COMMON_FRAGMENT}

void main() {
  float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float alpha = smoothstep(0.0, 0.6, edge) * (0.45 + 0.55 * (1.0 - vUv.y));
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

/**
 * 셰이더가 정하는 알갱이 가운데의 세계 좌표(판을 펼치기 전). 셰이더 식(fallingCenter와 각 main의 앞부분)과 같은 계산이다.
 * 테스트와 디버그에서 시간에 따라 실제로 움직이는지, 세계에 붙어 있는지 확인하는 데 쓴다.
 */
export function precipitationCenter(kind: PrecipitationKind, seed: readonly [number, number, number, number], u: PrecipitationUniformValues, out = new THREE.Vector3()) {
  const [sx, sy, sz, w] = seed;
  const snow = kind === "snow";
  const span = u.boxSize.y;
  const rate = snow ? periodicRate(SNOW_SPEED_MIN + SNOW_SPEED_RANGE * w, span) : periodicRate(RAIN_REFERENCE_SPEED * (0.85 + 0.3 * w), span);
  const slope = snow ? SNOW_WIND : -Math.tan(u.rainMotion.x);
  const dropped = glMod(sy * span + u.particleClock * rate, span);
  const x = u.boxMin.x + glMod(sx * u.boxSize.x - u.boxMin.x, u.boxSize.x) + slope * dropped;
  const z = u.boxMin.z + glMod(sz * u.boxSize.z - u.boxMin.z, u.boxSize.z);
  out.set(x, u.boxMin.y + span - dropped, z);
  if (snow) {
    const turns = Math.max(1, Math.floor((PRECIPITATION_PERIOD * (0.7 + 0.4 * fract(w * 7.13))) / (Math.PI * 2) + 0.5));
    const sway = (u.particleClock * Math.PI * 2 * turns) / PRECIPITATION_PERIOD + w * Math.PI * 2;
    out.x += Math.sin(sway) * 0.35;
    out.z += Math.cos(sway) * 0.2;
  }
  return out;
}

/**
 * 비·눈 알갱이 묶음(그리기 1번). 고정 씨앗만 인스턴스 속성으로 올리고 매 프레임에는 유니폼 몇 개만 바꾼다.
 * update(time, ...)의 time은 이 묶음을 부르는 쪽의 누적 시각(초)이다. 앞 호출과의 차이만큼 주기 시계를 돌린다(되돌아가면 멈추지 않고 0으로 본다).
 */
export function createVillagePrecipitation(kind: PrecipitationKind, max: number, random: () => number) {
  const snow = kind === "snow";
  const quad = snow ? new THREE.PlaneGeometry(1, 1) : new THREE.PlaneGeometry(RAIN_SIZE.width, RAIN_SIZE.length);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(quad.index);
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("uv", quad.attributes.uv);
  geometry.setAttribute("particleSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: max * 4 }, random), 4));
  geometry.instanceCount = 0;

  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    particleColor: { value: new THREE.Color(snow ? 0xffffff : 0xc8d6e8) },
    opacity: { value: snow ? 0.95 : 0.5 },
    particleClock: { value: 0 },
    boxMin: { value: new THREE.Vector3() },
    boxSize: { value: new THREE.Vector3(1, 1, 1) },
    rainMotion: { value: new THREE.Vector4(0, RAIN_REFERENCE_SPEED, 1, 1) },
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

  return {
    mesh,
    uniforms,
    update(time: number, box: FallBox, amount: number, motion?: FallMotion) {
      const dt = lastTime === null ? 0 : Math.min(Math.max(time - lastTime, 0), 0.1);
      lastTime = time;
      geometry.instanceCount = Math.round(max * THREE.MathUtils.clamp(amount, 0, 1));
      mesh.visible = geometry.instanceCount > 0;
      if (!mesh.visible) return;
      if (motion) uniforms.rainMotion.value.set(motion.tilt, motion.speed, motion.length, motion.width);
      // 비는 지금 빠르기만큼 시계를 돌린다(빠르기가 바뀌어도 알갱이가 튀지 않는다)
      const pace = snow ? 1 : uniforms.rainMotion.value.y / RAIN_REFERENCE_SPEED;
      uniforms.particleClock.value = (uniforms.particleClock.value + dt * pace) % PRECIPITATION_PERIOD;
      uniforms.boxMin.value.set(box.cx - box.w / 2, box.y, box.cz - box.d / 2);
      uniforms.boxSize.value.set(box.w, box.h, box.d);
    },
    dispose() {
      geometry.dispose();
      quad.dispose();
      material.dispose();
    }
  };
}
