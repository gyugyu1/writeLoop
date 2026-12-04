import * as THREE from "three";
import type { Ambience } from "@/lib/lobby3d/daylight";
import type { WeatherLook } from "@/lib/lobby3d/weather";
import { wetHex, type VillageSurfaceState } from "@/lib/lobby3d/village-surface";
import { subdivideForCurve } from "@/lib/lobby3d/curve-subdivide";
import { worldCurveUniform } from "@/lib/lobby3d/world-curve-shader";
import {
  ISLAND_MAX_SHORE,
  ISLAND_SEA_OUTER,
  ISLAND_MIN_SHORE,
  ISLAND_SAND_BLEND,
  grassEdgeRadiusAt,
  islandGlsl,
  shoreRadiusAt,
  type IslandCenter
} from "@/lib/lobby3d/village-island";

// 섬 가장자리: 풀밭에서 이어지는 모래사장과 그 너머 바다(코드로 짓는다. 그림 파일·모델을 쓰지 않는다).
// - 모래사장: 풀밭 가장자리에서 해안선까지 고리 판 둘(풀로 바래는 안쪽 띠는 반투명, 나머지는 불투명). 꼭짓점 색으로 마른 모래 → 젖은 모래를 칠하고,
//   셰이더에서 작은 얼룩(잡음)을 더한다. 마을 바닥 상태(설경·초겨울·젖음)를 따라 색만 다시 칠한다.
// - 바다: 해안선 조금 안쪽에서 멀리(SEA_OUTER)까지 고리 판 하나(ShaderMaterial). 해안선 모양은 village-island와 같은 식(islandGlsl)이다.
//   얕은 물 → 깊은 물 색, 잔물결 법선으로 하늘빛 반사와 해·달빛 반짝임, 물가를 오가는 물결과 하얀 포말, 멀수록 하늘빛으로 옅어진다.
//   하루의 때(하늘빛·햇빛·하늘빛 반사광 세기)와 날씨(비·폭우·먹구름)를 매 프레임 유니폼으로 따른다. 장면 안개도 받는다.
// 둥근 지평선(world-curve): 모래 판은 three 기본 재질이라 곡률 조각을 그대로 받고, 꼭짓점 사이가 처지지 않게 잘게 나눈다.
// 바다는 직접 쓴 셰이더라 꼭짓점 셰이더에서 같은 식(WORLD_CURVE_DROP, 공유 유니폼 worldCurve)으로 높이를 내린다. 그래서 섬·모래·바다가 함께 휜다.
// 바다 판은 가까운 곳은 촘촘하고 멀수록 성긴 고리로 짓는다(지평선 너머는 굽어 내려가 보이지 않는다).
// 그리기는 판 셋(그리기 3번)이다. 누르기 대상이 아니다.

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

/** 모래 고리의 반지름 자리(각도마다): 반지름 함수, 젖은 정도(0 마름 ~ 1 젖음), 불투명도. */
interface Station {
  radius: (angle: number) => number;
  wet: number;
  alpha: number;
}

const FADE_STATIONS: Station[] = [
  { radius: (a) => grassEdgeRadiusAt(a) - ISLAND_SAND_BLEND, wet: 0, alpha: 0 },
  { radius: (a) => grassEdgeRadiusAt(a) + ISLAND_SAND_BLEND * 0.6, wet: 0, alpha: 1 }
];
const SAND_STATIONS: Station[] = [
  FADE_STATIONS[1],
  { radius: (a) => (grassEdgeRadiusAt(a) + shoreRadiusAt(a)) / 2, wet: 0.05, alpha: 1 },
  { radius: (a) => shoreRadiusAt(a) - 1.3, wet: 0.35, alpha: 1 },
  { radius: (a) => shoreRadiusAt(a) - 0.25, wet: 0.85, alpha: 1 },
  { radius: (a) => shoreRadiusAt(a) + 1.5, wet: 1, alpha: 1 },
  { radius: (a) => shoreRadiusAt(a) + 7, wet: 1, alpha: 1 }
];

/** 모래 고리 판(위를 본다). 꼭짓점마다 젖은 정도를 따로 두고(wetness), 색은 recolor가 칠한다. */
export function sandRingGeometry(center: IslandCenter, stations: readonly Station[], segments = SEGMENTS): THREE.BufferGeometry {
  const rings = stations.length;
  const pos = new Float32Array(segments * rings * 3);
  const normal = new Float32Array(segments * rings * 3);
  const color = new Float32Array(segments * rings * 4);
  const wetness = new Float32Array(segments * rings);
  for (let j = 0; j < segments; j += 1) {
    const a = (j / segments) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    stations.forEach((s, i) => {
      const k = j * rings + i;
      const r = s.radius(a);
      pos.set([center.x + cos * r, 0, center.z + sin * r], k * 3);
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

/** 모래 재질: 꼭짓점 색(RGBA)에 작은 얼룩을 곱한다. */
function sandMaterial(transparent: boolean): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, transparent, depthWrite: !transparent });
  material.name = transparent ? "village-beach-fade" : "village-beach";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSandXZ;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n  vSandXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vSandXZ;${NOISE_GLSL}`)
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\n  diffuseColor.rgb *= 0.93 + 0.09 * shoreNoise(vSandXZ * 0.9) + 0.05 * shoreNoise(vSandXZ * 4.3);"
      );
  };
  material.customProgramCacheKey = () => "village-beach-sand";
  return material;
}

/** 카메라에서 바다가 지평선 하늘빛으로 녹기 시작하는 거리와 거의 다 녹는 거리(칸). */
const SEA_HAZE_NEAR = "22.0";
const SEA_HAZE_FAR = "70.0";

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

const SEA_FRAGMENT = `
uniform float uTime;
uniform vec2 uCenter;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uLight;
uniform float uChop;
varying vec3 vWorld;
#include <common>
#include <fog_pars_fragment>
${islandGlsl()}
${NOISE_GLSL}

// 잔물결 하나: 방향 d, 공간 주파수 w, 시간 배수 k(주기의 정수배), 진폭 amp. 기울기(높이의 x·z 미분)를 더한다
void addWave(inout vec2 g, vec2 p, vec2 d, float w, float k, float amp, float tau) {
  g += d * (amp * w * cos(dot(d, p) * w + k * tau));
}

void main() {
  vec2 rel = vWorld.xz - uCenter;
  float r = length(rel);
  float a = atan(rel.y, rel.x);
  float shore = islandShoreRadius(a);
  float tau = uTime * ${(Math.PI * 2) / SEA_PERIOD};
  // 물가를 오가는 물결(해안선을 따라 조금씩 다른 때)
  float swash = (0.32 * sin(14.0 * tau + a * 6.0) + 0.18 * sin(23.0 * tau + a * 13.0 + 1.7)) * (0.7 + 0.5 * uChop);
  float edge = r - shore - swash;
  if (edge < -0.05) discard;
  float depth = max(r - shore, 0.0);

  vec2 p = vWorld.xz;
  vec2 g = vec2(0.0);
  addWave(g, p, vec2(0.83, 0.56), 0.9, 30.0, 0.05, tau);
  addWave(g, p, vec2(-0.45, 0.89), 1.35, 41.0, 0.035, tau);
  addWave(g, p, vec2(0.21, -0.98), 2.3, 57.0, 0.02, tau);
  addWave(g, p, vec2(-0.92, -0.39), 3.7, 77.0, 0.012, tau);
  vec3 n = normalize(vec3(-g.x * uChop, 1.0, -g.y * uChop));
  vec3 viewDir = normalize(cameraPosition - vWorld);

  // 얕은 물(모래가 비친다) → 깊은 물. 해·하늘빛 세기를 곱한다
  vec3 water = mix(uShallow, uDeep, smoothstep(0.0, 11.0, depth)) * uLight;
  // 하늘빛 반사: 비스듬히 볼수록(프레넬) 하늘빛이 비친다
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 4.0);
  water = mix(water, uSky, clamp(0.12 + fresnel * 0.75, 0.0, 0.7));
  // 해·달빛 반짝임
  vec3 h = normalize(uSunDir + viewDir);
  water += uSunColor * pow(max(dot(n, h), 0.0), 120.0) * 1.4;

  // 포말: 물가 띠와, 바깥에서 물가로 밀려오는 물결 줄(해안선을 따라 때가 조금씩 다르다)
  // 포말 얼룩은 작은 원을 그리며 흐른다(주기가 같아 되감아도 이어진다)
  float grain = shoreNoise(p * 1.6 + 2.5 * vec2(sin(tau * 3.0), cos(tau * 2.0)));
  float edgeFoam = 1.0 - smoothstep(0.0, 0.5, edge);
  float phase = fract(uTime * ${10 / SEA_PERIOD} + 0.15 * sin(a * 5.0));
  float lineAt = (1.0 - phase) * 2.8;
  float line = (1.0 - smoothstep(0.0, 0.22, abs(edge - lineAt))) * smoothstep(0.0, 0.25, phase) * (1.0 - phase);
  float foam = clamp(edgeFoam * (0.7 + 0.3 * grain) + line * (0.35 + 0.65 * grain) * 0.8, 0.0, 1.0);
  vec3 col = mix(water, uFoam * uLight, foam);

  // 멀수록 하늘빛으로 옅어진다: 섬에서 멀어질수록 조금, 카메라에서 지평선(약 40~60칸) 쪽으로 갈수록 더 짙게 지평선 하늘색에 녹는다
  float camDist = length(cameraPosition.xz - vWorld.xz);
  col = mix(col, uSky, max(smoothstep(18.0, 95.0, depth) * 0.6, smoothstep(${SEA_HAZE_NEAR}, ${SEA_HAZE_FAR}, camDist) * 0.85));

  // 물가는 얕아 모래가 비친다. 조금만 나가도 불투명하다
  float alpha = mix(0.5, 1.0, smoothstep(0.0, 3.5, depth));
  alpha = max(alpha, foam * 0.95) * smoothstep(-0.05, 0.1, edge);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** 바다 색(맑은 낮 기준). 하루의 때는 uLight·하늘빛이, 날씨는 아래 먹구름 섞기가 바꾼다. */
const SEA_SHALLOW = 0x5fd0c6;
const SEA_DEEP = 0x1f6f9a;
const SEA_FOAM = 0xf4fbff;
/** 먹구름·폭우 때 물 색을 섞는 회청색. */
const SEA_STORM = 0x4a5e6a;

export interface IslandShore {
  group: THREE.Group;
  /** 섬 바닥 상태(설경·초겨울·젖음)에 맞춰 모래 색을 칠한다. 같은 상태면 아무것도 하지 않는다. */
  setSurface(surface: VillageSurfaceState, key: string): void;
  /** 매 프레임: 지난 시간(초)과 하루의 때·날씨로 바다를 움직이고 칠한다. */
  update(delta: number, ambience: Ambience, weather?: WeatherLook): void;
  /** 바다 유니폼(테스트·확인용). */
  readonly seaUniforms: Record<string, THREE.IUniform>;
  dispose(): void;
}

/** 해·달빛 방향(마을 해 빛과 같은 방향: lobby3d-village의 sun 자리 → 과녁). */
const SUN_DIR = new THREE.Vector3(-10, 18, 12).normalize();

export function buildIslandShore(center: IslandCenter): IslandShore {
  const group = new THREE.Group();
  group.name = "village-shore";
  const fadeGeometry = sandRingGeometry(center, FADE_STATIONS);
  const sandGeometry = sandRingGeometry(center, SAND_STATIONS);
  const fadeMaterial = sandMaterial(true);
  const sandMat = sandMaterial(false);
  const fade = new THREE.Mesh(fadeGeometry, fadeMaterial);
  const sand = new THREE.Mesh(sandGeometry, sandMat);
  fade.name = "village-beach-fade";
  sand.name = "village-beach";
  fade.position.y = BEACH_Y;
  sand.position.y = BEACH_Y;
  // 투명한 것 가운데 먼저 그린다(바다 → 반투명 건물·날씨 순서)
  fade.renderOrder = -2;

  const seaGeometry = seaRingGeometry(ISLAND_MIN_SHORE - 1, SEA_OUTER);
  const seaUniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector2(center.x, center.z) },
    uShallow: { value: new THREE.Color(SEA_SHALLOW) },
    uDeep: { value: new THREE.Color(SEA_DEEP) },
    uFoam: { value: new THREE.Color(SEA_FOAM) },
    uSky: { value: new THREE.Color(0xd2ecf8) },
    uSunDir: { value: SUN_DIR.clone() },
    uSunColor: { value: new THREE.Color(0xffffff) },
    uLight: { value: 1 },
    uChop: { value: 1 },
    worldCurve: worldCurveUniform()
  };
  const seaMaterial = new THREE.ShaderMaterial({
    name: "village-sea",
    uniforms: seaUniforms,
    vertexShader: SEA_VERTEX,
    fragmentShader: SEA_FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true
  });
  const sea = new THREE.Mesh(seaGeometry, seaMaterial);
  sea.name = "village-sea";
  // 링 판은 가운데 기준이라 섬 가운데로 옮긴다
  sea.position.set(center.x, SEA_Y, center.z);
  seaGeometry.computeBoundingSphere();
  sea.renderOrder = -1;
  for (const m of [fade, sand, sea]) {
    m.raycast = () => {};
    group.add(m);
  }

  let shownKey: string | null = null;
  const shallow = new THREE.Color(SEA_SHALLOW);
  const deep = new THREE.Color(SEA_DEEP);
  const storm = new THREE.Color(SEA_STORM);
  return {
    group,
    seaUniforms,
    setSurface(surface, key) {
      if (key === shownKey) return;
      shownKey = key;
      const palette = sandPalette(surface);
      recolor(fadeGeometry, palette);
      recolor(sandGeometry, palette);
    },
    update(delta, ambience, weather) {
      const u = seaUniforms;
      u.uTime.value = (u.uTime.value + Math.min(Math.max(delta, 0), 0.25)) % SEA_PERIOD;
      // 밝기: 하늘빛 반사광과 햇빛 세기(맑은 낮 약 1, 밤 약 0.4)
      u.uLight.value = THREE.MathUtils.clamp(0.22 + 0.5 * (ambience.outdoorHemiIntensity / 1.5) + 0.3 * (ambience.outdoorSunIntensity / 1.75), 0.2, 1.1);
      u.uSky.value.setHex(ambience.skyHorizon);
      u.uSunColor.value.setHex(ambience.outdoorSunColor).multiplyScalar(Math.min(1, ambience.outdoorSunIntensity / 1.75));
      const gloom = weather ? THREE.MathUtils.clamp(weather.cloudCover * weather.cloudShade * 0.6 + weather.storm * 0.5, 0, 0.75) : 0;
      u.uShallow.value.copy(shallow).lerp(storm, gloom);
      u.uDeep.value.copy(deep).lerp(storm, gloom * 0.8);
      // 비·폭우에는 물결이 거칠다
      u.uChop.value = 1 + (weather ? weather.rain * 0.6 + weather.storm * 1.2 : 0);
    },
    dispose() {
      fadeGeometry.dispose();
      sandGeometry.dispose();
      seaGeometry.dispose();
      fadeMaterial.dispose();
      sandMat.dispose();
      seaMaterial.dispose();
    }
  };
}

/** 섬 땅(풀밭) 원판 반지름: 모래가 풀로 바래는 띠 바깥까지 덮는다. 그 밖은 불투명한 모래가 덮는다. */
export const ISLAND_GROUND_RADIUS = ISLAND_MAX_SHORE;
