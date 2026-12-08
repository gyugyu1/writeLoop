import * as THREE from "three";
import type { Ambience } from "@/lib/lobby3d/daylight";
import type { WeatherLook } from "@/lib/lobby3d/weather";
import { wetHex, type VillageSurfaceState } from "@/lib/lobby3d/village-surface";
import { subdivideForCurve } from "@/lib/lobby3d/curve-subdivide";
import { worldCurveUniform } from "@/lib/lobby3d/world-curve-shader";
import {
  ISLAND_MAX_SHORE,
  ISLAND_SEA_OUTER,
  ISLAND_SAND_BLEND,
  grassEdgeRadiusAt,
  islandExtent,
  islandGlsl,
  islandShapeKey,
  shoreRadiusAt,
  type IslandShape
} from "@/lib/lobby3d/village-island";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { buildVillageWaterworks } from "./village-water";
import { earthWallUniforms } from "./earth-wall-shader";
import { WATER_SURFACE_Y, beachHeight } from "@/lib/lobby3d/village-water-depth";
import { applyWaterCarve, buildWaterCarve, type WaterCarve } from "./village-water-carve";

// 섬 가장자리: 풀밭에서 이어지는 넓은 모래사장(평균 13칸)과 그 너머 바다(코드로 짓는다. 그림 파일·모델을 쓰지 않는다).
// - 모래사장: 풀밭 가장자리에서 해안선까지 고리 판 둘(풀로 바래는 안쪽 띠는 반투명, 나머지는 불투명). 꼭짓점 색으로 마른 모래 → 축축한 → 젖은 모래를 칠하고,
//   셰이더가 모래결(넓은 색 얼룩·바람 물결 자국·모래알)과 들쭉날쭉한 풀밭 경계, 파도가 닿는 띠(늘 촉촉한 띠, 물이 막 빠져 반들거리는 자리,
//   가장 멀리 닿은 자리에 잠깐 남는 거품 자국)를 더한다. 파도 박자는 바다와 같은 식(SHORE_WAVE_GLSL)이다.
//   마을 바닥 상태(설경·초겨울·젖음)를 따라 꼭짓점 색만 다시 칠한다.
// - 바다: 해안선 조금 안쪽에서 멀리(SEA_OUTER)까지 고리 판 하나(ShaderMaterial). 해안선 모양은 village-island와 같은 식(islandGlsl)이다.
//   물가의 맑은 민트 → 연안 청록 → 먼바다의 깊은 색, 얕은 물 바닥의 물빛 그물, 물가로 밀려오는 너울과 부서지는 물결 줄,
//   물가를 밀려왔다 빠지는 물 끝과 여러 겹의 포말(거품 띠·빠지는 물의 거품 그물), 잔물결 법선의 하늘 반사(프레넬)·해·달빛·반짝이, 비 동그라미.
//   하루의 때(밤 정도·하늘빛·햇빛·노을빛)와 날씨(먹구름·폭우·비·눈)를 매 프레임 유니폼으로 따른다. 장면 안개(지평선 대기)도 받는다.
// 둥근 지평선(world-curve): 모래 판은 three 기본 재질이라 곡률 조각을 그대로 받고, 꼭짓점 사이가 처지지 않게 잘게 나눈다.
// 바다는 직접 쓴 셰이더라 꼭짓점 셰이더에서 같은 식(WORLD_CURVE_DROP, 공유 유니폼 worldCurve)으로 높이를 내린다. 그래서 섬·모래·바다가 함께 휜다.
// 바다 판은 가까운 곳은 촘촘하고 멀수록 성긴 고리로 짓는다(지평선 너머는 굽어 내려가 보이지 않는다).
// 2026-12-06 동물의 숲식 시드 섬: 해안선은 둥근 사각형·반도·만·하구 모양(village-island)이고, 셰이더는 같은 값으로 만든 해안 거리장(islandShoreDist:
// 반지름 차이를 해안선 기울기로 나눈 수직 거리)으로 파도·포말·젖은 모래·물빛을 그려 반도 옆·하구 홈에서도 물가가 고르다.
// 모래 판은 그 모양을 각도마다 촘촘히(480칸) 따르고, 섬 안 강·연못·다리·부두·바위(village-water)를 같은 무리에 더한다.
// 그리기는 판 셋(그리기 3번)과 시드 지형의 물·파인 바닥·나무·바위(그리기 4번)다. 누르기 대상이 아니다.

/** 땅·모래·물 높이. 풀밭(-0.02) 위에 모래, 그 위에 물(라룹이 발 높이 0보다 아래). */
const BEACH_Y = -0.012;
const SEA_Y = -0.004;
/** 바다 판 바깥 반지름(칸, village-island의 ISLAND_SEA_OUTER). */
export const SEA_OUTER = ISLAND_SEA_OUTER;
/** 둘레를 나누는 수(모래·바다). */
const SEGMENTS = 192;
/** 둥근 지평선에서 판의 가로 변 최대 길이(칸). 풀밭 판(lobby3d-village GROUND_CURVE_EDGE)과 같다. */
const CURVE_EDGE = 2.5;
/** 바다 판 고리 간격: 해안선 가까이 SEA_RING_NEAR칸에서 멀수록 늘어 SEA_RING_FAR칸까지. */
const SEA_RING_NEAR = 1.5;
const SEA_RING_FAR = 14;
/** 바다 물결 주기(초). 셰이더의 모든 움직임이 이 주기의 정수배라 시간을 이 주기로 되감아도 이어진다(정밀도 유지). */
export const SEA_PERIOD = 120;

/** 마른 모래·축축한 모래·젖은 모래 색(바닥 상태별). */
interface SandPalette {
  dry: number;
  damp: number;
  wet: number;
}
const SAND: Record<"normal" | "bareWinter" | "snow", SandPalette> = {
  normal: { dry: 0xf1deb0, damp: 0xdcc394, wet: 0xb89d70 },
  bareWinter: { dry: 0xe2d4b2, damp: 0xcdb993, wet: 0xa99270 },
  // 설경: 마른 모래는 눈에 덮이고, 물가 젖은 모래는 눈이 녹아 모래빛이다
  snow: { dry: 0xf1f5f8, damp: 0xdfe5ea, wet: 0xb3a387 }
};

export function sandPalette(surface: VillageSurfaceState): SandPalette {
  const base = surface.groundMood === "snow" ? SAND.snow : surface.groundMood === "bareWinter" ? SAND.bareWinter : SAND.normal;
  return { dry: wetHex(base.dry, surface.isWet), damp: wetHex(base.damp, surface.isWet), wet: wetHex(base.wet, surface.isWet) };
}

/** 모래 고리의 반지름 자리(각도마다): 반지름 함수, 젖은 정도(0 마름 ~ 1 젖음), 불투명도, 판 높이에서 더 내려가는 깊이(바다 밑 비탈, 없으면 0). */
interface Station {
  radius: (angle: number, shape?: IslandShape) => number;
  wet: number;
  alpha: number;
  sink?: number;
}

/** 풀밭 가장자리와 해안선 사이의 비율 t 자리(0 풀밭 가장자리, 1 해안선). */
const between = (t: number) => (a: number, s?: IslandShape) => grassEdgeRadiusAt(a, s) + (shoreRadiusAt(a, s) - grassEdgeRadiusAt(a, s)) * t;
const fromShore = (d: number) => (a: number, s?: IslandShape) => shoreRadiusAt(a, s) + d;

const FADE_STATIONS: Station[] = [
  { radius: (a, s) => grassEdgeRadiusAt(a, s) - ISLAND_SAND_BLEND, wet: 0, alpha: 0 },
  { radius: (a, s) => grassEdgeRadiusAt(a, s) + ISLAND_SAND_BLEND * 0.6, wet: 0, alpha: 1 }
];
/**
 * 넓은 모래사장(평균 13칸): 풀밭 쪽 마른 모래가 넓게 이어지고, 물가 3~4칸 앞부터 축축해져 해안선 바로 앞은 젖은 모래다.
 * 해안선 너머(물 아래)도 젖은 모래가 이어지며 바다 밑으로 비탈져 내려간다(2026-12-08 물 깊이감: 얕은 물에 잠긴 모래가 비치다 깊은 바다색으로 바랜다).
 * 파도가 닿는 띠의 숨 쉬는 젖음·반들거림은 셰이더가 더한다.
 */
const SAND_STATIONS: Station[] = [
  FADE_STATIONS[1],
  { radius: between(0.3), wet: 0, alpha: 1 },
  { radius: between(0.55), wet: 0.03, alpha: 1 },
  { radius: fromShore(-3.6), wet: 0.12, alpha: 1 },
  { radius: fromShore(-1.8), wet: 0.36, alpha: 1 },
  { radius: fromShore(-0.7), wet: 0.75, alpha: 1 },
  { radius: fromShore(0.3), wet: 0.95, alpha: 1, sink: 0.04 },
  { radius: fromShore(1.8), wet: 1, alpha: 1, sink: 0.36 },
  { radius: fromShore(4), wet: 1, alpha: 1, sink: 0.88 },
  { radius: fromShore(7), wet: 1, alpha: 1, sink: 1.45 }
];

/** 시드 섬(반도·하구가 있는 모양)의 모래 판 둘레 나눔 수: 둘레 약 0.9칸마다. */
const SHAPED_SEGMENTS = 480;

/**
 * 모래 고리 판(위를 본다). 꼭짓점마다 젖은 정도를 따로 두고(wetness), 색은 recolor가 칠한다.
 * 하구 홈·만처럼 모래사장이 좁은 곳에서는 자리끼리 순서가 뒤집히지 않게(판이 접히지 않게) 바깥 자리를 조금씩 민다.
 */
export function sandRingGeometry(center: IslandShape, stations: readonly Station[], segments = center.spec ? SHAPED_SEGMENTS : SEGMENTS): THREE.BufferGeometry {
  const rings = stations.length;
  const pos = new Float32Array(segments * rings * 3);
  const normal = new Float32Array(segments * rings * 3);
  const color = new Float32Array(segments * rings * 4);
  const wetness = new Float32Array(segments * rings);
  for (let j = 0; j < segments; j += 1) {
    const a = (j / segments) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    let prev = -Infinity;
    stations.forEach((s, i) => {
      const k = j * rings + i;
      const r = Math.max(s.radius(a, center), prev + 0.05);
      prev = r;
      pos.set([center.x + cos * r, s.sink ? -s.sink : 0, center.z + sin * r], k * 3);
      normal.set([0, 1, 0], k * 3);
      color[k * 4 + 3] = s.alpha;
      wetness[k] = s.wet;
    });
  }
  const index: number[] = [];
  for (let j = 0; j < segments; j += 1) {
    const n = (j + 1) % segments;
    for (let i = 0; i < rings - 1; i += 1) {
      const a0 = j * rings + i;
      const a1 = a0 + 1;
      const b0 = n * rings + i;
      const b1 = b0 + 1;
      // 위(+y)를 보는 면: 각도가 느는 쪽이 +z(sin)라 안쪽 → 다음 각도 → 바깥쪽 순서다
      index.push(a0, b0, a1, a1, b0, b1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 4));
  geometry.setAttribute("wetness", new THREE.BufferAttribute(wetness, 1));
  geometry.setIndex(index);
  // 둥근 지평선에서 판 가운데가 처지지 않게 긴 변을 나눈다(모든 속성: 색·젖은 정도를 함께 나눈다)
  const curved = subdivideForCurve(geometry, CURVE_EDGE);
  if (curved !== geometry) geometry.dispose();
  curved.computeBoundingSphere();
  return curved;
}

/** 바다 고리 판(위를 본다, 섬 가운데 기준): 안쪽은 촘촘하고 멀수록 성긴 고리. */
export function seaRingGeometry(inner: number, outer: number, segments = SEGMENTS * 2): THREE.BufferGeometry {
  const radii = [inner];
  while (radii[radii.length - 1] < outer) {
    const r = radii[radii.length - 1];
    radii.push(Math.min(outer, r + Math.min(SEA_RING_FAR, SEA_RING_NEAR + (r - inner) * 0.08)));
  }
  const rings = radii.length;
  const pos = new Float32Array(segments * rings * 3);
  for (let j = 0; j < segments; j += 1) {
    const a = (j / segments) * Math.PI * 2;
    radii.forEach((r, i) => pos.set([Math.cos(a) * r, 0, Math.sin(a) * r], (j * rings + i) * 3));
  }
  const index: number[] = [];
  for (let j = 0; j < segments; j += 1) {
    const n = (j + 1) % segments;
    for (let i = 0; i < rings - 1; i += 1) {
      const a0 = j * rings + i;
      const b0 = n * rings + i;
      index.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

const dryColor = new THREE.Color();
const dampColor = new THREE.Color();
const wetColor = new THREE.Color();
const mixed = new THREE.Color();

/** 젖은 정도대로 마른 → 축축한(0.35) → 젖은 모래 색을 꼭짓점에 칠한다(불투명도는 그대로). */
function recolor(geometry: THREE.BufferGeometry, palette: SandPalette) {
  dryColor.setHex(palette.dry);
  dampColor.setHex(palette.damp);
  wetColor.setHex(palette.wet);
  const color = geometry.getAttribute("color") as THREE.BufferAttribute;
  const wet = geometry.getAttribute("wetness") as THREE.BufferAttribute;
  for (let k = 0; k < wet.count; k += 1) {
    const w = wet.getX(k);
    if (w <= 0.35) mixed.lerpColors(dryColor, dampColor, w / 0.35);
    else mixed.lerpColors(dampColor, wetColor, (w - 0.35) / 0.65);
    color.setXYZ(k, mixed.r, mixed.g, mixed.b);
  }
  color.needsUpdate = true;
}

const NOISE_GLSL = `
float shoreHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float shoreNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shoreHash(i), shoreHash(i + vec2(1.0, 0.0)), f.x), mix(shoreHash(i + vec2(0.0, 1.0)), shoreHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

/** 물가 물결이 한 주기(SEA_PERIOD)에 밀려오는 수(정수라 시간을 되감아도 이어진다). 8초에 한 번이다. */
export const SHORE_WAVES_PER_PERIOD = 15;
const WAVE_RATE = SHORE_WAVES_PER_PERIOD / SEA_PERIOD;
/** 셰이더의 시간 → 각(주기 한 바퀴 = 2π). 이 각에 곱하는 수는 모두 정수다. */
const TAU_RATE = (Math.PI * 2) / SEA_PERIOD;

/**
 * 물가 물결(모래·바다가 함께 쓴다. uTime·uChop 유니폼과 shoreHash가 먼저 있어야 한다).
 * 빠르게 밀려왔다(앞 28%) 천천히 빠진다. 해안선을 따라 때가 조금씩 달라 물가가 한꺼번에 움직이지 않고, 물결마다 크기가 조금씩 다르다.
 * 모래 셰이더는 같은 식으로 물이 막 빠진 자리를 반들거리게 하고 가장 멀리 닿은 자리에 거품 자국을 남긴다.
 */
export const SHORE_WAVE_GLSL = `
float shoreWaveClock(float a) { return uTime * ${WAVE_RATE} + 0.11 * sin(a * 3.0 + 0.4) + 0.05 * sin(a * 8.0 + 2.2); }
float shoreWavePhase(float a) { return fract(shoreWaveClock(a)); }
float shoreWaveSet(float a) { return 0.78 + 0.22 * shoreHash(vec2(mod(floor(shoreWaveClock(a)), ${SHORE_WAVES_PER_PERIOD}.0), 3.7)); }
float shoreRunupPeak(float a) {
  return (1.0 + 0.28 * sin(a * 5.0 + 1.1) + 0.14 * sin(a * 11.0 + 0.3)) * (0.8 + 0.2 * min(uChop, 2.0));
}
float shoreRunupShape(float ph) {
  float up = ph / 0.28;
  return ph < 0.28 ? 1.0 - (1.0 - up) * (1.0 - up) : 1.0 - smoothstep(0.28, 1.0, ph);
}
float shoreWaterEdge(float a, float ph) { return shoreRunupPeak(a) * shoreWaveSet(a) * shoreRunupShape(ph) - 0.3; }
`;

/** 모래 셰이더 조각(color_fragment 뒤): 모래결·색 얼룩·풀밭 경계·파도가 닿는 젖은 띠. sandSheen(반들거림)을 남긴다. */
export const SAND_FRAGMENT_GLSL = `
  vec2 sandRel = vSandXZ - uCenter;
  float sandR = length(sandRel);
  float sandA = atan(sandRel.y, sandRel.x);
  float inland = islandShoreDist(sandRel, 6.0);
  float fromGrass = sandR - islandGrassRadius(sandA);
  float dryness = 1.0 - smoothstep(0.08, 0.5, vWet);
  float n1 = shoreNoise(vSandXZ * 0.21);
  float n2 = shoreNoise(vSandXZ * 0.9 + 3.1);
  float n3 = shoreNoise(vSandXZ * 4.3);
  // 넓은 색 얼룩(따뜻한 결 ↔ 조금 서늘한 결)과 작은 얼룩
  diffuseColor.rgb *= mix(vec3(1.03, 1.0, 0.94), vec3(0.97, 0.985, 1.02), n1);
  diffuseColor.rgb *= 0.94 + 0.07 * n2 + 0.04 * n3;
  // 마른 모래: 바람이 남긴 잔물결 자국과 밝고 어두운 모래알
  float ripple = sin(dot(vSandXZ, vec2(0.6, 0.8)) * 4.2 + n2 * 5.0);
  float grainCell = shoreHash(floor(vSandXZ * 5.0));
  diffuseColor.rgb *= 1.0 + dryness * (0.03 * ripple * smoothstep(1.0, 3.0, fromGrass) + 0.07 * step(0.94, grainCell) - 0.06 * step(grainCell, 0.05));
  // 풀밭 가장자리: 흙·풀빛이 조금 섞인 모래(경계가 들쭉날쭉하다)
  diffuseColor.rgb *= mix(vec3(0.9, 0.94, 0.8), vec3(1.0), smoothstep(-0.6, 2.2, fromGrass + (n2 - 0.5) * 1.4));
#ifdef BEACH_FADE
  // 풀로 바래는 띠: 잡음으로 경계를 흩어 모래가 풀 사이로 자연스럽게 번진다
  float fadeA = clamp(diffuseColor.a * 1.9 - 0.45 + (shoreNoise(vSandXZ * 0.7) * 0.6 + n3 * 0.4 - 0.5) * 0.9, 0.0, 1.0);
  diffuseColor.a = fadeA * fadeA * (3.0 - 2.0 * fadeA);
#endif
  // 파도가 닿는 띠: 가장 멀리 올라오는 선 안쪽은 늘 촉촉하게 어둡고, 물이 막 빠진 자리는 반들거리며 하늘빛을 비춘다
  float wavePh = shoreWavePhase(sandA);
  float waterEdge = shoreWaterEdge(sandA, wavePh);
  float peak = shoreRunupPeak(sandA);
  float reach = peak * shoreWaveSet(sandA);
  float soaked = 1.0 - smoothstep(peak - 0.3, peak + 0.8 + 0.4 * n2, inland);
  float receding = smoothstep(0.26, 0.36, wavePh) * (1.0 - smoothstep(0.45, 1.0, wavePh));
  float film = smoothstep(waterEdge, waterEdge + 0.2, inland) * (1.0 - smoothstep(reach - 0.25, reach + 0.15, inland)) * receding;
  diffuseColor.rgb *= 1.0 - 0.14 * soaked - 0.1 * film;
  // 물결이 가장 멀리 닿은 자리에 남는 거품 자국(조금 있다 스러진다)
  float laceLine = 1.0 - smoothstep(0.0, 0.14, abs(inland - reach + 0.05 + (n3 - 0.5) * 0.12));
  float sandLace = laceLine * smoothstep(0.45, 0.7, n3 * 0.6 + n2 * 0.4 + 0.1) * smoothstep(0.2, 0.3, wavePh) * (1.0 - smoothstep(0.45, 0.85, wavePh));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.98, 0.96), sandLace * 0.55);
  float sandSheen = film * 0.22;
`;

/** 모래 셰이더가 바다와 함께 쓰는 유니폼(같은 객체라 바다 update가 모래도 움직인다). */
type SharedSandUniforms = Pick<Record<string, THREE.IUniform>, "uTime" | "uCenter" | "uChop" | "uSky" | "uLight">;

/** 모래 재질: 꼭짓점 색(RGBA)에 모래결·얼룩·파도 젖음을 더한다. 풀로 바래는 띠(transparent)는 경계를 잡음으로 흩는다. */
function sandMaterial(transparent: boolean, shared: SharedSandUniforms, shape: IslandShape): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, transparent, depthWrite: !transparent });
  material.name = transparent ? "village-beach-fade" : "village-beach";
  if (transparent) material.defines = { BEACH_FADE: "" };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float wetness;\nvarying float vWet;\nvarying vec2 vSandXZ;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n  vSandXZ = (modelMatrix * vec4(transformed, 1.0)).xz;\n  vWet = wetness;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform float uChop;
uniform vec2 uCenter;
uniform vec3 uSky;
uniform float uLight;
varying float vWet;
varying vec2 vSandXZ;
${NOISE_GLSL}
${islandGlsl(shape)}
${SHORE_WAVE_GLSL}`
      )
      .replace("#include <color_fragment>", `#include <color_fragment>\n${SAND_FRAGMENT_GLSL}`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += uSky * uLight * sandSheen;");
  };
  // 섬 모양이 셰이더 글에 들어가므로 모양마다 다른 프로그램이다
  const shapeKey = islandShapeKey(shape);
  material.customProgramCacheKey = () => `${transparent ? "village-beach-fade-v3" : "village-beach-sand-v3"}-${shapeKey}`;
  return material;
}

const SEA_VERTEX = `
varying vec3 vWorld;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  // 물 무늬·해안선은 평평한 세계 좌표로 계산하고, 그리는 자리는 땅과 같은 곡률만큼 내린다(둥근 지평선)
  vWorld = world.xyz;
  world.y -= WORLD_CURVE_DROP( world );
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/** 바다 조각 셰이더(반복문 없음, 시간에 곱하는 수는 모두 주기의 정수배). */
export const SEA_FRAGMENT = `
uniform float uTime;
uniform vec2 uCenter;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform vec3 uSky;
uniform vec3 uSkyHigh;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uLight;
uniform float uChop;
uniform float uWarm;
uniform float uStars;
uniform float uRain;
varying vec3 vWorld;
#include <common>
#include <fog_pars_fragment>
ISLAND_GLSL
${NOISE_GLSL}
${SHORE_WAVE_GLSL}

// 빗방울 고리 한 겹: 칸(scale)마다 주기에 정수 번 도는 제 박자로 떨어지고, 회차마다 자리·크기·밝기를 새로 뽑으며 일부 회차는 건너뛴다
float seaRainRing(vec2 p, float scale, float salt) {
  vec2 rc = p * scale;
  vec2 ci = floor(rc);
  float turns = 40.0 + floor(shoreHash(ci + salt) * 36.0);
  float clock = uTime * ${1 / SEA_PERIOD} * turns + shoreHash(ci + salt + 5.3);
  float cycle = floor(clock);
  float rt = clock - cycle;
  vec2 cs = ci + salt + mod(cycle, turns) * vec2(1.37, 2.91);
  float on = step(shoreHash(cs + 0.7), 0.35 + 0.5 * uRain);
  float size = 0.14 + 0.14 * shoreHash(cs + 4.1);
  vec2 drop = vec2(shoreHash(cs + 3.1), shoreHash(cs + 7.7)) * (0.9 - 2.0 * size) + size + 0.05;
  float ring = 1.0 - smoothstep(0.0, 0.035 + 0.035 * rt, abs(length(rc - ci - drop) - rt * size));
  float fade = 1.0 - rt;
  return ring * fade * fade * on * (0.6 + 0.4 * shoreHash(cs + 9.2));
}

// 잔물결 하나: 방향 d, 공간 주파수 w, 시간 배수 k(주기의 정수배), 진폭 amp. 기울기(높이의 x·z 미분)를 더한다
void addWave(inout vec2 g, vec2 p, vec2 d, float w, float k, float amp, float tau) {
  g += d * (amp * w * cos(dot(d, p) * w + k * tau));
}

void main() {
  vec2 rel = vWorld.xz - uCenter;
  float r = length(rel);
  float a = atan(rel.y, rel.x);
  // 해안선까지의 바깥 거리(바다 쪽 +): 물가 가까이는 해안선 기울기로 나눈 수직 거리(반도 옆·하구 홈에서도 물가 띠가 고르다)
  float seaOut = -islandShoreDist(rel, 10.0);
  float tau = uTime * ${TAU_RATE};
  vec2 p = vWorld.xz;
  float wavePh = shoreWavePhase(a);
  // 물가 끝: 해안선 윤곽을 따라 밀려왔다 빠지고, 작은 잡음으로 끝이 구불구불하다
  float wobble = shoreNoise(p * 1.4 + 1.8 * vec2(sin(tau * 2.0), cos(tau * 3.0))) - 0.5;
  float edge = seaOut + shoreWaterEdge(a, wavePh) + wobble * 0.3;
  if (edge < 0.0) discard;
  float depth = max(seaOut, 0.0);

  // 잔물결 법선(물가는 조금 잔잔하다)
  vec2 g = vec2(0.0);
  addWave(g, p, vec2(0.83, 0.56), 0.9, 30.0, 0.05, tau);
  addWave(g, p, vec2(-0.45, 0.89), 1.35, 41.0, 0.035, tau);
  addWave(g, p, vec2(0.21, -0.98), 2.3, 57.0, 0.02, tau);
  addWave(g, p, vec2(-0.92, -0.39), 3.7, 77.0, 0.012, tau);
  float chop = uChop * (0.55 + 0.45 * smoothstep(0.0, 3.0, depth));
  vec3 n = normalize(vec3(-g.x * chop, 1.0, -g.y * chop));
  vec3 viewDir = normalize(cameraPosition - vWorld);

  // 물빛: 물가의 맑은 민트·에메랄드 → 연안 청록 → 먼바다의 차분하고 깊은 색
  float shallowT = smoothstep(0.0, 3.2, depth);
  float deepT = smoothstep(5.0, 34.0, depth);
  vec3 water = mix(mix(uShallow, uMid, shallowT), uDeep, deepT);
  // 연안의 넓은 물빛 얼룩(바닥 모래 둔덕 그림자처럼)
  water *= 1.0 + (shoreNoise(p * 0.08 + 7.0) - 0.5) * 0.14 * (1.0 - deepT);
  // 물가로 밀려오는 너울(밝은 띠): 물가 물결과 같은 박자라 해안선에 닿으면 다음 물결이 밀려온다
  float swell = pow(0.5 + 0.5 * sin(6.2831853 * (seaOut / 3.4 + wavePh + 0.25)), 6.0);
  water += uShallow * swell * 0.16 * smoothstep(0.4, 2.5, depth) * (1.0 - smoothstep(4.0, 16.0, depth));
  // 얕은 물 바닥에 어른거리는 물빛 그물(모래가 비친다)
  if (depth < 5.0) {
    vec2 cp = p * 0.85;
    float c1 = shoreNoise(cp + 1.6 * vec2(sin(tau * 4.0), cos(tau * 3.0)));
    float c2 = shoreNoise(cp * 1.3 + 1.6 * vec2(cos(tau * 5.0), sin(tau * 4.0)) + 4.7);
    water += vec3(0.85, 1.0, 0.95) * pow(1.0 - abs(c1 - c2), 8.0) * 0.2 * (1.0 - smoothstep(0.6, 5.0, depth));
  }
  water *= uLight;

  // 하늘 반사: 비스듬히 볼수록(프레넬) 지평선 하늘빛, 가까이 내려다보면 위쪽 하늘빛이 옅게 비친다
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
  vec3 skyRefl = mix(uSkyHigh, uSky, smoothstep(0.1, 0.6, fresnel));
  water = mix(water, skyRefl, clamp(0.06 + fresnel * 0.72, 0.0, 0.72) * mix(0.45, 1.0, shallowT));
  // 노을: 비스듬한 물에 해빛이 금빛·산홋빛으로 번진다
  water += uSunColor * (uWarm * fresnel * 0.3);
  // 해·달빛: 은은하게 넓은 빛과 또렷한 반짝임
  float spec = max(dot(n, normalize(uSunDir + viewDir)), 0.0);
  water += uSunColor * (pow(spec, 60.0) * 0.45 + smoothstep(0.6, 0.8, pow(spec, 260.0)) * 1.1);
  // 물결 끝 반짝이: 해 쪽 물결에서 반짝이고, 밤에는 별빛처럼 깜빡인다
  vec2 sc = p * 1.7;
  float sparkSeed = shoreHash(floor(sc));
  float blink = fract(uTime * 0.25 + sparkSeed * 7.0);
  float spark = step(0.975, sparkSeed) * (1.0 - smoothstep(0.12, 0.3, length(fract(sc) - 0.5))) * smoothstep(0.0, 0.15, blink) * (1.0 - smoothstep(0.15, 0.5, blink));
  water += spark * (vec3(0.82, 0.88, 1.0) * (uStars * 0.7) + uSunColor * (smoothstep(0.2, 0.7, pow(spec, 12.0)) * 0.8));
  // 비: 수면에 퍼지는 작은 동그라미(크기가 다른 두 겹, 칸마다 박자·자리·크기가 다르다)
  if (uRain > 0.01) {
    float ring = seaRainRing(p, 1.1, 11.0) + 0.7 * seaRainRing(p + 0.5, 1.9, 37.0);
    water += uFoam * (uLight * ring * uRain * 0.3);
  }

  // 포말: 물가 끝 하얀 줄과 거품 띠(밀려올 때 두껍고, 빠질 때 얇게 부서진다), 빠지는 물 위에 남는 거품 그물, 물가 앞에서 부서지는 물결 줄
  float lace = shoreNoise(p * 1.9 + 2.5 * vec2(sin(tau * 3.0), cos(tau * 2.0))) * 0.6 + shoreNoise(p * 4.6 - 1.5 * vec2(cos(tau * 4.0), sin(tau * 5.0))) * 0.4;
  float veins = 1.0 - abs(lace * 2.0 - 1.0);
  float rushing = 1.0 - smoothstep(0.18, 0.4, wavePh);
  float edgeLine = 1.0 - smoothstep(0.0, 0.1 + 0.08 * rushing, edge);
  float edgeBand = (1.0 - smoothstep(0.0, mix(0.35, 0.9, rushing), edge)) * smoothstep(0.5 - 0.25 * rushing, 0.72 - 0.15 * rushing, lace);
  float backwash = (1.0 - smoothstep(0.3, 1.8, edge)) * (1.0 - rushing) * (1.0 - smoothstep(0.55, 0.95, wavePh)) * smoothstep(0.78 + 0.12 * wavePh, 0.92 + 0.06 * wavePh, veins);
  float crestAt = 3.4 * (1.0 - wavePh);
  float breaker = (1.0 - smoothstep(0.0, 0.14 + 0.22 * wavePh, abs(seaOut - crestAt + wobble * 0.5))) * smoothstep(0.45, 0.8, wavePh) * smoothstep(0.62 - 0.35 * wavePh, 0.8 - 0.25 * wavePh, lace + 0.15);
  float foam = clamp(max(edgeLine * 0.9, edgeBand) + backwash * 0.6 + breaker * 0.8, 0.0, 1.0);
  vec3 col = mix(water, uFoam * uLight, foam);

  // 섬에서 멀어질수록 조금 하늘빛을 띤다. 지평선 쪽은 장면 안개(지평선 대기, lobby3d-weather)가 하늘 지평선 색으로 녹인다
  col = mix(col, uSky, smoothstep(22.0, 110.0, depth) * 0.4);

  // 물가는 얕아 바다 밑으로 비탈진 모래가 비치고, 나갈수록 깊은 바다색으로 불투명해진다
  float alpha = mix(0.24, 1.0, smoothstep(0.0, 5.5, depth));
  alpha = max(alpha, foam * 0.95) * smoothstep(0.0, 0.08, edge);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** 바다 색 낮(청량한 에메랄드·청록·코발트)과 밤(깊은 남색). 하루의 때는 밤 정도·uLight·하늘빛이, 날씨는 먹구름·눈 섞기가 바꾼다. */
const SEA_DAY = { shallow: 0x7fe3cf, mid: 0x2fb8c4, deep: 0x1f6aa8 } as const;
const SEA_NIGHT = { shallow: 0x3a8fa0, mid: 0x2a6496, deep: 0x1d3f7a } as const;
/** 깊게 판 강·연못 가운데 물빛(낮: 짙은 청록 → 남빛, 밤: 더 짙은 남빛). */
const RIVER_DAY = { deep: 0x1c6e8c, abyss: 0x103a5c } as const;
const RIVER_NIGHT = { deep: 0x163e62, abyss: 0x0b2140 } as const;
const SEA_FOAM = 0xf4fbff;
/** 먹구름·폭우 때 물 색을 섞는 회청색. */
const SEA_STORM = 0x4a5e6a;
/** 눈 오는 날 물 색을 섞는 차가운 잿빛 청색. */
const SEA_SNOW = 0x8aa3b0;

export interface IslandShore {
  group: THREE.Group;
  /** 섬 바닥 상태(설경·초겨울·젖음)에 맞춰 모래 색을 칠한다. 같은 상태면 아무것도 하지 않는다. */
  setSurface(surface: VillageSurfaceState, key: string): void;
  /** 매 프레임: 지난 시간(초)과 하루의 때·날씨로 바다를 움직이고 칠한다. */
  update(delta: number, ambience: Ambience, weather?: WeatherLook): void;
  /** 바다 유니폼(테스트·확인용). 모래 재질도 시간·물결·하늘빛 유니폼을 함께 쓴다. */
  readonly seaUniforms: Record<string, THREE.IUniform>;
  /** 강·연못 땅 구멍(풀밭·길·흩뿌림 재질도 같은 구멍을 단다). 물이 없으면 null. */
  readonly carve: WaterCarve | null;
  dispose(): void;
}

/** 해·달빛 방향(마을 해 빛과 같은 방향: lobby3d-village의 sun 자리 → 과녁). */
const SUN_DIR = new THREE.Vector3(-10, 18, 12).normalize();

const paletteColors = (p: { shallow: number; mid: number; deep: number }) => ({
  shallow: new THREE.Color(p.shallow),
  mid: new THREE.Color(p.mid),
  deep: new THREE.Color(p.deep)
});

/** 바다 조각 셰이더(섬 모양 값을 넣은 글). */
export function seaFragment(shape?: IslandShape | null): string {
  return SEA_FRAGMENT.replace("ISLAND_GLSL", islandGlsl(shape));
}

/**
 * 섬 가장자리(모래사장·바다)와, 시드 지형이 있으면 섬 안 강·연못(파인 바닥)·다리·부두·바위. center는 섬 모양(VillageData.shape: 가운데와 모양 값).
 */
export function buildIslandShore(center: IslandShape, terrain: IslandTerrain | null = null): IslandShore {
  const group = new THREE.Group();
  group.name = "village-shore";

  const seaGeometry = seaRingGeometry(islandExtent(center).minShore - 2, SEA_OUTER);
  const seaUniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector2(center.x, center.z) },
    uShallow: { value: new THREE.Color(SEA_DAY.shallow) },
    uMid: { value: new THREE.Color(SEA_DAY.mid) },
    uDeep: { value: new THREE.Color(SEA_DAY.deep) },
    uRiverDeep: { value: new THREE.Color(RIVER_DAY.deep) },
    uRiverAbyss: { value: new THREE.Color(RIVER_DAY.abyss) },
    uFoam: { value: new THREE.Color(SEA_FOAM) },
    uSky: { value: new THREE.Color(0xd2ecf8) },
    uSkyHigh: { value: new THREE.Color(0x8ec6ee) },
    uSunDir: { value: SUN_DIR.clone() },
    uSunColor: { value: new THREE.Color(0xffffff) },
    uLight: { value: 1 },
    uChop: { value: 1 },
    uWarm: { value: 0 },
    uStars: { value: 0 },
    uRain: { value: 0 },
    // 강·연못 바닥 물빛 그물(커스틱) 세기: 맑은 낮 1, 흐림·노을·밤에 옅다
    uCaustic: { value: 1 },
    // 강·연못 둑 흙벽 질감(earth-wall-shader): 비에 젖은 정도와 젖은 띠 기준 수면 높이
    ...earthWallUniforms(WATER_SURFACE_Y),
    worldCurve: worldCurveUniform()
  };
  const shared: SharedSandUniforms = {
    uTime: seaUniforms.uTime,
    uCenter: seaUniforms.uCenter,
    uChop: seaUniforms.uChop,
    uSky: seaUniforms.uSky,
    uLight: seaUniforms.uLight
  };

  const fadeGeometry = sandRingGeometry(center, FADE_STATIONS);
  const sandGeometry = sandRingGeometry(center, SAND_STATIONS);
  if (terrain) {
    for (const geometry of [fadeGeometry, sandGeometry]) {
      const pos = geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, pos.getY(i) + beachHeight(pos.getX(i), pos.getZ(i), center));
      }
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
  }
  const fadeMaterial = sandMaterial(true, shared, center);
  const sandMat = sandMaterial(false, shared, center);
  // 하구가 모래사장을 지나는 곳은 강처럼 파여 있다: 모래 판도 물가 안쪽을 그리지 않는다
  const carve = terrain ? buildWaterCarve(terrain) : null;
  applyWaterCarve(fadeMaterial, carve, fadeMaterial.customProgramCacheKey());
  applyWaterCarve(sandMat, carve, sandMat.customProgramCacheKey());
  const fade = new THREE.Mesh(fadeGeometry, fadeMaterial);
  const sand = new THREE.Mesh(sandGeometry, sandMat);
  fade.name = "village-beach-fade";
  sand.name = "village-beach";
  fade.position.y = BEACH_Y;
  sand.position.y = BEACH_Y;
  // 투명한 것 가운데 먼저 그린다(바다 → 반투명 건물·날씨 순서)
  fade.renderOrder = -2;

  const seaMaterial = new THREE.ShaderMaterial({
    name: "village-sea",
    uniforms: seaUniforms,
    vertexShader: SEA_VERTEX,
    fragmentShader: seaFragment(center),
    transparent: true,
    // 깊이를 쓴다: 굽은 바다에서 지평선 너머 고리가 가까운 물 위에 덧그려지지 않게(가까운 물 아래 모래는 먼저 그려져 그대로 비친다)
    depthWrite: true,
    fog: true
  });
  const sea = new THREE.Mesh(seaGeometry, seaMaterial);
  sea.name = "village-sea";
  // 링 판은 가운데 기준이라 섬 가운데로 옮긴다
  sea.position.set(center.x, terrain ? WATER_SURFACE_Y : SEA_Y, center.z);
  seaGeometry.computeBoundingSphere();
  sea.renderOrder = -1;
  for (const m of [fade, sand, sea]) {
    m.raycast = () => {};
    group.add(m);
  }
  // 섬 안 강·연못 물(바다 유니폼을 함께 써 하루의 때·날씨를 같이 따른다)·파인 바닥·나무 다리·부두·바위
  const waterworks = terrain ? buildVillageWaterworks(terrain, seaUniforms) : null;
  if (waterworks) group.add(waterworks.group);

  let shownKey: string | null = null;
  const day = paletteColors(SEA_DAY);
  const night = paletteColors(SEA_NIGHT);
  const riverDay = { deep: new THREE.Color(RIVER_DAY.deep), abyss: new THREE.Color(RIVER_DAY.abyss) };
  const riverNight = { deep: new THREE.Color(RIVER_NIGHT.deep), abyss: new THREE.Color(RIVER_NIGHT.abyss) };
  const storm = new THREE.Color(SEA_STORM);
  const cold = new THREE.Color(SEA_SNOW);
  const sun = new THREE.Color();
  return {
    group,
    seaUniforms,
    carve,
    setSurface(surface, key) {
      if (key === shownKey) return;
      shownKey = key;
      seaUniforms.uEarthWet.value = surface.isWet ? 1 : 0;
      const palette = sandPalette(surface);
      recolor(fadeGeometry, palette);
      recolor(sandGeometry, palette);
    },
    update(delta, ambience, weather) {
      const u = seaUniforms;
      u.uTime.value = (u.uTime.value + Math.min(Math.max(delta, 0), 0.25)) % SEA_PERIOD;
      const nightness = THREE.MathUtils.clamp(ambience.night ?? ambience.stars, 0, 1);
      // 밝기: 하늘빛 반사광과 햇빛 세기(맑은 낮 약 1, 밤 약 0.4)
      u.uLight.value = THREE.MathUtils.clamp(0.22 + 0.5 * (ambience.outdoorHemiIntensity / 1.5) + 0.3 * (ambience.outdoorSunIntensity / 1.75), 0.2, 1.1);
      u.uSky.value.setHex(ambience.skyHorizon);
      u.uSkyHigh.value.setHex(ambience.skyMid);
      // 해·달빛: 낮에는 햇빛 세기를 따르고, 밤에는 달빛이 은은하게 남는다
      const sunVisible = Math.min(1, ambience.outdoorSunIntensity / 1.75);
      sun.setHex(ambience.outdoorSunColor);
      u.uSunColor.value.copy(sun).multiplyScalar(Math.max(sunVisible, nightness * 0.55));
      const gloom = weather ? THREE.MathUtils.clamp(weather.cloudCover * weather.cloudShade * 0.6 + weather.storm * 0.5, 0, 0.75) : 0;
      const snow = weather ? THREE.MathUtils.clamp(weather.snow, 0, 1) : 0;
      // 노을빛: 햇빛이 따뜻할수록(붉을수록) 비스듬한 물이 금빛·산홋빛을 띤다. 밤·먹구름에는 없다
      u.uWarm.value = THREE.MathUtils.clamp((sun.r - sun.b) * 1.6, 0, 1) * (1 - nightness) * (1 - gloom);
      const tint = (target: THREE.Color, from: THREE.Color, to: THREE.Color, gloomScale: number) =>
        target.copy(from).lerp(to, nightness).lerp(storm, gloom * gloomScale).lerp(cold, snow * 0.3);
      tint(u.uShallow.value, day.shallow, night.shallow, 1);
      tint(u.uMid.value, day.mid, night.mid, 0.9);
      tint(u.uDeep.value, day.deep, night.deep, 0.8);
      tint(u.uRiverDeep.value, riverDay.deep, riverNight.deep, 0.7);
      tint(u.uRiverAbyss.value, riverDay.abyss, riverNight.abyss, 0.6);
      u.uStars.value = THREE.MathUtils.clamp(ambience.stars, 0, 1);
      // 바닥 물빛 그물: 해가 또렷할수록 짙고, 먹구름·눈·밤에는 옅다(밤에는 달빛 몫만 조금)
      u.uCaustic.value = THREE.MathUtils.clamp(sunVisible * (1 - gloom * 1.15) * (1 - 0.4 * snow) + nightness * 0.12, 0, 1);
      u.uRain.value = weather ? THREE.MathUtils.clamp(weather.rain + weather.storm * 0.5, 0, 1) : 0;
      // 비·폭우에는 물결이 거칠고, 눈 오는 날은 조금 잔잔하다
      u.uChop.value = (1 + (weather ? weather.rain * 0.6 + weather.storm * 1.2 : 0)) * (1 - 0.25 * snow);
    },
    dispose() {
      fadeGeometry.dispose();
      sandGeometry.dispose();
      seaGeometry.dispose();
      fadeMaterial.dispose();
      sandMat.dispose();
      seaMaterial.dispose();
      waterworks?.dispose();
      carve?.dispose();
    }
  };
}

/** 섬 땅(풀밭) 원판 반지름: 모래가 풀로 바래는 띠 바깥까지 덮는다. 그 밖은 불투명한 모래가 덮는다. */
export const ISLAND_GROUND_RADIUS = ISLAND_MAX_SHORE;
/** 시드 섬 풀밭 판이 풀밭 가장자리 밖으로 더 덮는 폭(칸): 풀로 바래는 띠를 지나 불투명한 모래 밑까지. */
const SHAPED_GROUND_PAD = 2.2;

/**
 * 섬 땅(풀밭) 판: 예전 둥근 섬은 반지름 ISLAND_GROUND_RADIUS 원판, 시드 섬은 각도마다 풀밭 가장자리 + SHAPED_GROUND_PAD까지 늘인 원판이다
 * (둥근 사각형·반도를 따르고 바다 밑으로 나가지 않는다). XY 평면의 판이라 그리는 쪽이 x축으로 -90도 눕힌다(판 y → 세계 -z).
 */
export function islandGroundGeometry(shape: IslandShape, curveEdge: number): THREE.BufferGeometry {
  if (!shape.spec) return new THREE.RingGeometry(0, ISLAND_GROUND_RADIUS, 160, Math.ceil(ISLAND_GROUND_RADIUS / curveEdge));
  const reach = islandExtent(shape).maxGrass + SHAPED_GROUND_PAD;
  const geometry = new THREE.RingGeometry(0, 1, 480, Math.ceil(reach / curveEdge));
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const t = Math.hypot(lx, ly);
    if (t < 1e-9) continue;
    // 세계 각도: 판 y는 세계 -z
    const a = Math.atan2(-ly, lx);
    const grass = grassEdgeRadiusAt(a, shape);
    const r = Math.min(grass + SHAPED_GROUND_PAD, (grass + shoreRadiusAt(a, shape)) / 2);
    pos.setXY(i, lx * r, ly * r);
  }
  pos.needsUpdate = true;
  geometry.computeBoundingSphere();
  return geometry;
}
