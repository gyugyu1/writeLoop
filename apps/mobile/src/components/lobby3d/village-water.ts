import * as THREE from "three";
import { islandShoreDistance, islandZoneAt } from "@/lib/lobby3d/village-island";
import { earthWallPatch } from "./earth-wall-shader";
import { bridgeArch, PIER_DECK, type IslandTerrain, type RiverLine, type RiverSample, type TerrainBridgeSpec } from "@/lib/lobby3d/village-terrain";
import {
  BANK_TOP,
  BED_RUN,
  DROP,
  LEDGE,
  CARVE_OUTER,
  WATER_SURFACE_Y,
  basinY,
  carveAt,
  waterColumn,
  waterSurfaceY
} from "@/lib/lobby3d/village-water-depth";
import { facingDirection, riverInletCell } from "@/lib/lobby3d/village-terrace-water";

// 섬 안 물과 나무·바위(코드로 짓는다. 그림 파일·모델을 쓰지 않는다, 2026-12-06 동물의 숲식 시드 지형):
// - 파인 물길(2026-12-08 물 깊이감): 강·연못은 땅보다 낮게 파여 있다(높이 식은 village-water-depth). 풀 둔덕(땅 높이) → 젖은 흙 비탈 → 수면(-0.40)
//   → 물 밑 모래·자갈 바닥(가운데 -1.15)을 한 판(그리기 1번, 불투명)으로 짓고, 땅 판(풀밭·모래·길)은 물가 안쪽을 그리지 않는다(village-water-carve).
//   바닥 재질은 물에 잠긴 곳에 자갈 얼룩과, 해가 날수록 또렷한 물빛 그물(커스틱)을 더한다. 하구에서는 파는 정도가 줄어 바다 높이와 이어진다.
// - 강·연못 물: 강 가운데 선을 따라 짠 띠(양 끝 반원 마개)와 연못 타원 판을 한 판(그리기 1번)으로 합친다. 꼭짓점마다 물가에서의 거리,
//   물기둥 두께(수면 → 바닥), 흐름 방향, 바다로 이어지는 정도(하구), 다리 말뚝까지 거리를 넣어 두고, 셰이더가 물기둥이 얇은 물가는 맑은 민트로 바닥을 비추고
//   두꺼운 가운데는 청록 → 짙은 코발트로 빛을 먹는(비스듬히 볼수록 더 먹는) 반투명 물을 그린다. 흐름을 따라 흘러가는 잔물결(두 박자 흐름 지도),
//   하늘 반사(프레넬)·해·달빛 반짝임·비 동그라미, 물가와 다리 말뚝 둘레의 거품을 더한다. 하구에서는 바다(village-shore) 물빛으로 바래 이어진다.
//   하루의 때·날씨 유니폼은 바다와 같은 객체를 함께 써(바다 update가 매 프레임 바꾼다) 낮·노을·밤·비·눈을 그대로 따른다.
//   물 판은 깊이를 쓴다(겹친 갈래 띠가 두 번 칠해지지 않게). 바닥은 불투명이라 먼저 그려져 물 너머로 비친다.
// - 물가 둘레에 따로 칠한 띠는 없다(2026-12-08): 땅 구멍 밖은 실제 풀밭·모래 판(무늬·계절·날씨·젖음)이 흙벽 윗머리까지 이어진다.
// - 나무 다리(판자·옆 보·기둥·난간·물속 말뚝·물가 받침, 가운데가 살짝 솟은 아치)와 남쪽 나무 부두(판자·말뚝·끝 난간), 해안·샘 바위 군락과 물 밑 조약돌(로우폴리 다면체):
//   상자·다면체를 꼭짓점 색으로 칠해 재질 하나(그리기 1번씩)로 합친다.
// 둥근 지평선: 물은 직접 쓴 셰이더라 꼭짓점 셰이더에서 바다와 같은 식(WORLD_CURVE_DROP)으로 내리고, 나머지는 three 기본 재질이라 곡률 조각을 그대로 받는다.
// 판의 변은 0.5칸 안팎이라 곡률이 고르게 들어간다. 누르기 대상이 아니다.

/** 물 판이 물가 밖으로 더 덮는 거리(칸): 비탈과 만나 수면 끝이 저절로 물가를 따른다. */
const WATER_EDGE_PAD = 0.12;
/** 물 판 가로 단면의 물가 거리 자리(물 밖 - ~ 물 안 +, 가운데는 따로 더한다). */
const WATER_STATIONS = [-WATER_EDGE_PAD, -0.04, 0.04, 0.14, 0.26, 0.42, 0.6, 0.85, 1.25] as const;
/** 파인 바닥 판 가로 단면의 물가 거리 자리: 땅 밑 테두리 → 둔덕 → 비탈(촘촘히) → 물 밑 바닥. */
export const BED_STATIONS = [CARVE_OUTER, -0.32, BANK_TOP, -0.2, -0.17, -0.13, -0.08, -0.03, 0.06, 0.16, LEDGE, 0.36, 0.48, 0.6, DROP, 1.0, 1.3, BED_RUN] as const;
/** 반원 마개를 나누는 수. */
const CAP_STEPS = 10;
/** 연못 판 둘레 나눔 수. */
const POND_SEGMENTS = 56;

export interface WaterUniforms {
  [name: string]: THREE.IUniform;
}

const NOISE_GLSL = `
float waterHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float waterNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), f.x), mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

export const WATER_VERTEX = `
attribute float depth;
attribute vec2 flow;
attribute float seaward;
attribute float column;
attribute float carve;
attribute float pile;
varying vec3 vWorld;
varying float vDepth;
varying vec2 vFlow;
varying float vSeaward;
varying float vColumn;
varying float vCarve;
varying float vPile;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vDepth = depth;
  vFlow = flow;
  vSeaward = seaward;
  vColumn = column;
  vCarve = carve;
  vPile = pile;
  world.y -= WORLD_CURVE_DROP( world );
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/** 흐름 지도 한 박자(초). 바다 주기(120초)를 나누어 떨어지게 해 시간을 되감아도 이어진다. */
const FLOW_BEAT = 4;
/** 바다 주기 한 바퀴의 각속도(라디안/초): 주기에 맞춘 원운동(시간을 되감아도 이어진다). */
const TAU_RATE = ((Math.PI * 2) / 120).toFixed(8);

/** 강·연못 물 조각 셰이더(반복문 없음). */
export const WATER_FRAGMENT = `
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uRiverDeep;
uniform vec3 uRiverAbyss;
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
varying float vDepth;
varying vec2 vFlow;
varying float vSeaward;
varying float vColumn;
varying float vCarve;
varying float vPile;
#include <common>
#include <fog_pars_fragment>
${NOISE_GLSL}

// 흐름 지도: 두 박자로 어긋난 잡음을 흐름 방향으로 밀며 섞는다(박자가 넘어갈 때 튀지 않는다)
float flowNoise(vec2 p, vec2 flow, float scale) {
  float beat = uTime / ${FLOW_BEAT.toFixed(1)};
  float ph0 = fract(beat);
  float ph1 = fract(beat + 0.5);
  float n0 = waterNoise(p * scale - flow * ph0 * ${FLOW_BEAT.toFixed(1)} * scale);
  float n1 = waterNoise(p * scale - flow * ph1 * ${FLOW_BEAT.toFixed(1)} * scale + 17.3);
  float w = abs(1.0 - 2.0 * ph0);
  return mix(n0, n1, w);
}

void main() {
  float depth = vDepth;
  if (depth < -0.1 || vSeaward < 0.01) discard;
  vec2 p = vWorld.xz;
  // 잔물결: 흐름을 따라 흘러가는 두 크기 잡음의 기울기로 수면 법선을 흔든다(연못은 흐름이 거의 없어 잔잔히 일렁인다)
  vec2 drift = vFlow + vec2(0.05, 0.03);
  float e = 0.35;
  float h = flowNoise(p, drift, 1.1) + 0.5 * flowNoise(p, drift * 1.3, 2.3);
  float hx = flowNoise(p + vec2(e, 0.0), drift, 1.1) + 0.5 * flowNoise(p + vec2(e, 0.0), drift * 1.3, 2.3);
  float hz = flowNoise(p + vec2(0.0, e), drift, 1.1) + 0.5 * flowNoise(p + vec2(0.0, e), drift * 1.3, 2.3);
  vec2 g = vec2(hx - h, hz - h) / e;
  float chop = 0.16 * uChop;
  vec3 n = normalize(vec3(-g.x * chop, 1.0, -g.y * chop));
  vec3 viewDir = normalize(cameraPosition - vWorld);

  // 물기둥(수면 → 파인 바닥 두께, 가운데 약 0.75): 얇은 물가는 맑은 민트, 두꺼운 가운데는 짙은 청록 → 남빛.
  // 하구(파지 않은 곳)는 예전처럼 물가 거리로 칠한다
  float column = max(vColumn, 0.0);
  float mouth = 1.0 - vCarve;
  float deepK = max(smoothstep(0.02, 0.72, column), mouth * smoothstep(0.1, 1.5, depth) * 0.5);
  vec3 water = mix(uShallow, uMid, smoothstep(0.0, 0.3, deepK));
  water = mix(water, uRiverDeep, smoothstep(0.2, 0.65, deepK));
  water = mix(water, uRiverAbyss, smoothstep(0.6, 1.0, deepK) * vCarve);
  // 빛 먹음(Beer-Lambert): 물속을 지나는 길(물기둥 ÷ 내려다보는 기울기)이 길수록 바닥이 덜 비친다
  float path = column / max(viewDir.y, 0.28);
  float absorb = 1.0 - exp(-path * 1.2);
  absorb = max(absorb, mouth * smoothstep(-0.02, 0.32, depth) * 0.94);
  // 하구의 얕은 물에는 바닥 대신 물빛 그물을 물 위에 옅게 그린다(파인 곳은 바닥 재질이 그린다)
  float c1 = flowNoise(p * 0.9, drift, 1.0);
  float c2 = flowNoise(p * 1.2 + 4.7, drift * 0.8, 1.0);
  water += vec3(0.85, 1.0, 0.95) * pow(1.0 - abs(c1 - c2), 8.0) * 0.16 * mouth * (1.0 - smoothstep(0.3, 1.8, depth));
  // 흐름 줄무늬: 흐름 방향으로 길게 늘어난 밝은 결
  float streak = smoothstep(0.62, 0.9, h * 0.66) * length(vFlow) * 1.6;
  water += uShallow * streak * 0.12;
  water *= uLight;

  // 하늘 반사(프레넬)와 노을빛, 해·달빛과 반짝이
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
  vec3 skyRefl = mix(uSkyHigh, uSky, smoothstep(0.1, 0.6, fresnel));
  float reflectK = clamp(0.06 + fresnel * 0.6, 0.0, 0.62);
  water = mix(water, skyRefl, reflectK);
  // 노을: 비스듬한 수면과 흐름 결에 금빛이 번진다
  water += uSunColor * (uWarm * (fresnel * 0.45 + streak * 0.5 + 0.05));
  float spec = max(dot(n, normalize(uSunDir + viewDir)), 0.0);
  float glint = pow(spec, 70.0) * 0.4 + smoothstep(0.6, 0.85, pow(spec, 240.0)) * 1.0;
  water += uSunColor * glint;
  vec2 sc = p * 2.1;
  float sparkSeed = waterHash(floor(sc));
  float blink = fract(uTime * 0.3 + sparkSeed * 7.0);
  float spark = step(0.97, sparkSeed) * (1.0 - smoothstep(0.1, 0.28, length(fract(sc) - 0.5))) * smoothstep(0.0, 0.15, blink) * (1.0 - smoothstep(0.15, 0.5, blink));
  water += spark * (vec3(0.82, 0.88, 1.0) * (uStars * 0.6) + uSunColor * (smoothstep(0.2, 0.7, pow(spec, 10.0)) * 0.7));
  // 비: 수면에 퍼지는 작은 동그라미
  float ring = 0.0;
  if (uRain > 0.01) {
    vec2 rc = p * 1.6;
    vec2 ci = floor(rc);
    float turns = 40.0 + floor(waterHash(ci) * 36.0);
    float clock = uTime * ${(1 / 120).toFixed(8)} * turns + waterHash(ci + 5.3);
    float rt = fract(clock);
    vec2 cs = ci + mod(floor(clock), turns) * vec2(1.37, 2.91);
    float on = step(waterHash(cs + 0.7), 0.35 + 0.5 * uRain);
    vec2 drop = vec2(waterHash(cs + 3.1), waterHash(cs + 7.7)) * 0.5 + 0.25;
    ring = (1.0 - smoothstep(0.0, 0.035 + 0.035 * rt, abs(length(rc - ci - drop) - rt * 0.22))) * (1.0 - rt) * (1.0 - rt) * on * uRain;
    water += uFoam * (uLight * ring * 0.3);
  }
  // 거품: 비탈에 찰랑이는 물가 테두리와 다리 말뚝 둘레(흐름을 따라 부서진다)
  float lace = flowNoise(p * 1.3, drift, 2.0);
  float lap = 1.0 - smoothstep(0.0, 0.16, depth + 0.06 - 0.025 * sin(uTime * 1.5707963 + p.x * 1.7 + p.y * 1.3));
  float shoreFoam = lap * (0.5 + 0.5 * smoothstep(0.35, 0.7, lace));
  float pileFoam = (1.0 - smoothstep(0.08, 0.42, vPile)) * smoothstep(0.25, 0.65, lace + 0.1);
  float foam = clamp(max(shoreFoam * 0.55, pileFoam * 0.65), 0.0, 1.0);
  vec3 col = mix(water, uFoam * uLight, foam);

  // 불투명도: 물가는 얕아 바닥이 비치고 가운데로 갈수록 짙다. 비스듬한 반사·반짝임·거품 자리는 더 불투명하다
  float alpha = mix(0.18, 0.86, absorb);
  alpha = max(alpha, max(reflectK * 0.9, min(glint, 1.0) * 0.8));
  alpha = max(alpha, max(foam * 0.85, ring * 0.5));
  // 판 끝(물가 밖)은 부드럽게 사라진다(다 판 곳에서는 그 전에 비탈이 수면을 가린다)
  alpha *= vSeaward * smoothstep(-0.1, -0.03, depth);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// ---------- 강·연못을 덮는 판 짜기(물 판과 파인 바닥 판이 함께 쓴다) ----------

interface SheetVertex {
  x: number;
  z: number;
  /** 흐름 방향(단위). 연못은 0. */
  tx: number;
  tz: number;
  /** 가운데 선에서 물가 쪽으로의 비율(-1 ~ 1, 흐름 빠르기에 쓴다). */
  across: number;
  /** 물 가운데 쪽(물가 거리가 느는 쪽) 단위 방향. 가운데는 0. 바닥 법선에 쓴다. */
  ix: number;
  iz: number;
  /** 물가를 따라 잰 길이(칸): 흙벽 흙결 좌표. */
  arc: number;
}
type Emit = (v: SheetVertex) => number;

const tangentAt = (s: readonly RiverSample[], i: number): [number, number] => {
  const a = s[Math.max(0, i - 1)];
  const b = s[Math.min(s.length - 1, i + 1)];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [(b.x - a.x) / len, (b.z - a.z) / len];
};

/** 반원 마개: 강 끝 표본에서 바깥(outward: 흐름 방향 +1, 거꾸로 -1)으로 물가 거리 자리마다 반원 고리를 두르고 가운데로 모은다. */
function riverCap(p: RiverSample, tx: number, tz: number, outward: number, stations: readonly number[], emit: Emit, index: number[]) {
  const nx = -tz;
  const nz = tx;
  const rings: number[] = [];
  for (const d of stations) {
    const r = Math.max(0, p.hw - d);
    rings.push(-1);
    const at = rings.length - 1;
    for (let j = 0; j <= CAP_STEPS; j += 1) {
      const phi = (j / CAP_STEPS) * Math.PI;
      const dx = -nx * Math.cos(phi) + outward * tx * Math.sin(phi);
      const dz = -nz * Math.cos(phi) + outward * tz * Math.sin(phi);
      const id = emit({ x: p.x + dx * r, z: p.z + dz * r, tx, tz, across: -Math.cos(phi) * Math.min(1, r / (p.hw || 1)), ix: -dx, iz: -dz, arc: p.s + outward * phi * p.hw });
      if (j === 0) rings[at] = id;
    }
  }
  const center = emit({ x: p.x, z: p.z, tx, tz, across: 0, ix: 0, iz: 0, arc: p.s });
  for (let k = 0; k < rings.length - 1; k += 1) {
    for (let j = 0; j < CAP_STEPS; j += 1) {
      const a0 = rings[k] + j;
      const b0 = rings[k + 1] + j;
      index.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
    }
  }
  const inner = rings[rings.length - 1];
  for (let j = 0; j < CAP_STEPS; j += 1) index.push(inner + j, inner + j + 1, center);
}

/**
 * 3단 지형 수로에서 시작하는 강(첫 표본이 1단 수로 칸의 아래쪽 끝 가운데)인지. 그 강은 시작 반원 마개(물·바닥·잔디 처마)를 그리지 않고,
 * 강 합류 조각(village-terraces-mesh의 river-inlet)이 키트 단면에서 강 단면으로 바꿔 잇는다.
 */
export function riverOpensAtTerrace(terrain: IslandTerrain, line: RiverLine): boolean {
  return riverInletTangent(terrain, line) !== null;
}

/** 3단 지형 수로에서 시작하는 강의 첫 단면 흐름 방향(수로 방향, 단위). 첫 단면이 칸 경계와 나란해 합류 조각 끝과 꼭 맞는다. 아니면 null. */
export function riverInletTangent(terrain: IslandTerrain, line: RiverLine): readonly [number, number] | null {
  const cell = riverInletCell(terrain.terraces, line.samples[0]);
  return cell ? facingDirection(cell.facing) : null;
}

/** 강 하나를 덮는 판: 가운데 선 표본마다 가로 단면(물가 거리 자리 → 가운데 → 반대쪽 물가), 양 끝은 반원 마개(openStart면 시작 마개 없음). */
function riverSheet(line: RiverLine, stations: readonly number[], emit: Emit, index: number[], inlet: readonly [number, number] | null = null) {
  // 1칸 남짓 간격(표본 둘마다): 완만한 굽이라 0.5칸 표본과 거의 같고, 둥근 지평선 처짐도 0.001칸보다 작다(꼭짓점 수·짓는 시간을 줄인다)
  const all = line.samples;
  const s = all.filter((_, i) => i % 2 === 0 || i === all.length - 1);
  if (s.length < 2) return;
  const n = stations.length;
  const cols = n * 2 + 1;
  const rowStart: number[] = [];
  for (let i = 0; i < s.length; i += 1) {
    const p = s[i];
    const [tx, tz] = i === 0 && inlet ? inlet : tangentAt(s, i);
    const nx = -tz;
    const nz = tx;
    for (let k = 0; k < cols; k += 1) {
      const side = k < n ? -1 : k > n ? 1 : 0;
      const r = side === 0 ? 0 : Math.max(0, p.hw - stations[k < n ? k : n * 2 - k]);
      const id = emit({ x: p.x + nx * r * side, z: p.z + nz * r * side, tx, tz, across: (side * r) / (p.hw || 1), ix: -nx * side, iz: -nz * side, arc: p.s });
      if (k === 0) rowStart.push(id);
    }
  }
  for (let i = 0; i < s.length - 1; i += 1) {
    for (let k = 0; k < cols - 1; k += 1) {
      const a0 = rowStart[i] + k;
      const b0 = rowStart[i + 1] + k;
      index.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
    }
  }
  const [hx, hz] = tangentAt(s, 0);
  if (!inlet) riverCap(s[0], hx, hz, -1, stations, emit, index);
  const last = s.length - 1;
  const [ex, ez] = tangentAt(s, last);
  riverCap(s[last], ex, ez, 1, stations, emit, index);
}

/** 연못 판: 가운데에서 물가 거리 자리마다 타원 고리(가장 안쪽 자리 안은 두 겹 더). */
function pondSheet(terrain: IslandTerrain, stations: readonly number[], emit: Emit, index: number[]) {
  const pond = terrain.spec.pond;
  if (!pond) return;
  const cos = Math.cos(pond.rot);
  const sin = Math.sin(pond.rot);
  const pondArcRadius = (pond.rx + pond.rz) / 2;
  const center = emit({ x: pond.x, z: pond.z, tx: 0, tz: 0, across: 0, ix: 0, iz: 0, arc: 0 });
  // 안쪽 고리부터: 가장 깊은 자리 안 두 겹(비율), 그다음 물가 거리 자리를 깊은 쪽에서 바깥쪽으로
  const inward = [...stations].sort((a, b) => b - a);
  const ringCount = inward.length + 2;
  const ringStart: number[] = [];
  for (let k = 0; k < ringCount; k += 1) {
    for (let j = 0; j < POND_SEGMENTS; j += 1) {
      const a = (j / POND_SEGMENTS) * Math.PI * 2;
      const rAlong = Math.hypot(Math.cos(a) * pond.rx, Math.sin(a) * pond.rz);
      const tFirst = Math.max(0, 1 - inward[0] / rAlong);
      const t = k < 2 ? tFirst * ((k + 1) / 3) : Math.max(0, 1 - inward[k - 2] / rAlong);
      const lx = Math.cos(a) * pond.rx * t;
      const lz = Math.sin(a) * pond.rz * t;
      // 가운데 쪽 방향: 타원 둘레의 바깥 법선을 거꾸로
      const ox = (Math.cos(a) / pond.rx) * cos - (Math.sin(a) / pond.rz) * sin;
      const oz = (Math.cos(a) / pond.rx) * sin + (Math.sin(a) / pond.rz) * cos;
      const olen = Math.hypot(ox, oz) || 1;
      // 둘레 길이: 마지막 칸에서 0으로 돌아가는 이음매는 흙결이 한 번 어긋난다(띠가 좁아 눈에 띄지 않는다)
      const id = emit({ x: pond.x + lx * cos - lz * sin, z: pond.z + lx * sin + lz * cos, tx: 0, tz: 0, across: t, ix: -ox / olen, iz: -oz / olen, arc: a * pondArcRadius });
      if (j === 0) ringStart.push(id);
    }
  }
  for (let j = 0; j < POND_SEGMENTS; j += 1) index.push(center, ringStart[0] + ((j + 1) % POND_SEGMENTS), ringStart[0] + j);
  for (let k = 0; k < ringCount - 1; k += 1) {
    for (let j = 0; j < POND_SEGMENTS; j += 1) {
      const n = (j + 1) % POND_SEGMENTS;
      const a0 = ringStart[k] + j;
      const a1 = ringStart[k] + n;
      const b0 = ringStart[k + 1] + j;
      const b1 = ringStart[k + 1] + n;
      index.push(a0, a1, b0, a1, b1, b0);
    }
  }
}

/** 삼각형이 모두 위(+y)를 보게 돌림 방향을 맞춘다(바닥 판은 앞면만 그린다). */
function faceUp(pos: readonly number[], index: number[]) {
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3;
    const b = index[i + 1] * 3;
    const c = index[i + 2] * 3;
    const e1x = pos[b] - pos[a];
    const e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a];
    const e2z = pos[c + 2] - pos[a + 2];
    if (e1z * e2x - e1x * e2z < 0) {
      const t = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = t;
    }
  }
}

// ---------- 물 판 ----------

/** 바다로 이어지는 정도(하구): 해안선 안은 1, 해안선 너머 2.5칸에서 0. */
function seawardAt(terrain: IslandTerrain, x: number, z: number): number {
  const d = islandShoreDistance(x, z, terrain.shape);
  const t = Math.min(1, Math.max(0, (d + 2.5) / 2.2));
  return t * t * (3 - 2 * t);
}

/** 흐름 빠르기(칸/초). 강 가운데가 빠르고 물가는 느리다. */
export const FLOW_SPEED = 0.45;
/** 말뚝 거품이 닿는 가장 먼 거리(칸). 그 밖은 이 값으로 둔다. */
const PILE_REACH = 1;

/** 물 판(그리기 1번): 강 띠·마개와 연못 판. 수면 높이는 파는 정도를 따른다(섬 안 -0.40, 하구에서 바다 높이로). */
export function waterGeometry(terrain: IslandTerrain): THREE.BufferGeometry {
  const pos: number[] = [];
  const depth: number[] = [];
  const flow: number[] = [];
  const seaward: number[] = [];
  const column: number[] = [];
  const carve: number[] = [];
  const pile: number[] = [];
  const index: number[] = [];
  const piles = terrain.spec.bridges.flatMap((b) => bridgePileSpots(b, terrain).map(([x, z]) => [x, z] as const));
  const emit: Emit = (v) => {
    const d = terrain.waterDepth(v.x, v.z);
    const k = carveAt(terrain, v.x, v.z);
    pos.push(v.x, waterSurfaceY(k), v.z);
    depth.push(d);
    const speed = FLOW_SPEED * (1 - 0.6 * Math.min(1, v.across * v.across));
    flow.push(v.tx * speed, v.tz * speed);
    seaward.push(seawardAt(terrain, v.x, v.z));
    column.push(waterColumn(d, k));
    carve.push(k);
    let near = PILE_REACH;
    for (const [px, pz] of piles) near = Math.min(near, Math.hypot(v.x - px, v.z - pz) - 0.08);
    pile.push(Math.max(0, near));
    return pos.length / 3 - 1;
  };
  for (const line of terrain.rivers) riverSheet(line, WATER_STATIONS, emit, index, riverInletTangent(terrain, line));
  pondSheet(terrain, WATER_STATIONS, emit, index);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("depth", new THREE.Float32BufferAttribute(depth, 1));
  geometry.setAttribute("flow", new THREE.Float32BufferAttribute(flow, 2));
  geometry.setAttribute("seaward", new THREE.Float32BufferAttribute(seaward, 1));
  geometry.setAttribute("column", new THREE.Float32BufferAttribute(column, 1));
  geometry.setAttribute("carve", new THREE.Float32BufferAttribute(carve, 1));
  geometry.setAttribute("pile", new THREE.Float32BufferAttribute(pile, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

// ---------- 파인 바닥 판 ----------

const BANK_WET = new THREE.Color(0x6d5a43);
/** 흙벽 윗머리(풀 턱 바로 밑)의 흙: 물가로 내려갈수록 젖어 짙어진다. */
const BANK_EARTH = new THREE.Color(0x86694a);
const BANK_SAND = new THREE.Color(0xc7ab7d);
/** 물가 비탈 아래쪽의 흠뻑 젖은 흙, 물 밑 따뜻한 모래·자갈 바닥(얕은 곳 → 깊은 곳). */
const BED_SOAKED = new THREE.Color(0x46382b);
const BED_SHALLOW = new THREE.Color(0xa58b60);
/** 깊은 바닥: 차갑게 젖은 청회색 → 가운데 짙은 남청. */
const BED_SLATE = new THREE.Color(0x163d52);
const BED_ABYSS = new THREE.Color(0x0f2a3d);
/** 모래사장을 지나는 하구 쪽: 젖은 모래 둔덕 → 흠뻑 젖은 모래 → 물 밑 모래. */
const SAND_LIP = new THREE.Color().copy(BANK_SAND).lerp(BANK_WET, 0.3);
const SAND_SOAKED = new THREE.Color(0x9c8461);
const SAND_BED = new THREE.Color(0xb39b70);

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 파인 바닥 한 점의 색: 흙벽 윗머리 흙 → 물가 쪽으로 젖어 짙은 흙 → 물 밑 모래·자갈 턱 → 깊은 바닥. */
export function bedColor(depth: number, sandy: boolean, target: THREE.Color): THREE.Color {
  const lip = sandy ? SAND_LIP : BANK_EARTH;
  const soaked = sandy ? SAND_SOAKED : BED_SOAKED;
  const shallow = sandy ? SAND_BED : BED_SHALLOW;
  if (depth <= BANK_TOP) return target.copy(lip);
  if (depth <= 0) return target.copy(lip).lerp(soaked, smooth(BANK_TOP, 0, depth));
  // 물가 얕은 턱은 따뜻한 젖은 모래·자갈, 가파른 물속 비탈을 지나면 차가운 청회색, 가운데는 짙은 남청
  if (depth <= LEDGE) return target.copy(soaked).lerp(shallow, smooth(0, LEDGE * 0.7, depth));
  if (depth <= DROP) return target.copy(shallow).lerp(BED_SLATE, smooth(LEDGE, DROP, depth) * (sandy ? 0.4 : 1));
  if (sandy) return target.copy(shallow).lerp(BED_SLATE, 0.4);
  return target.copy(BED_SLATE).lerp(BED_ABYSS, smooth(DROP, BED_RUN, depth));
}

/** 파인 바닥 판(그리기 1번): 땅 밑 테두리 → 둔덕 → 젖은 흙 비탈 → 물 밑 바닥. 높이는 섬 전체 물가 거리로 재 갈래끼리 겹쳐도 같은 면이다. */
export function bedGeometry(terrain: IslandTerrain): THREE.BufferGeometry {
  const pos: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const submerge: number[] = [];
  const earthUv: number[] = [];
  const earthWall: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const e = 0.04;
  const emit: Emit = (v) => {
    const k = carveAt(terrain, v.x, v.z);
    const d = terrain.waterDepth(v.x, v.z);
    const y = basinY(d, k);
    // 법선: 단면 기울기(물가 거리에 대한 높이 변화) × 물 가운데 쪽 방향(물가 거리장을 다시 재지 않는다)
    const slope = (basinY(d + e, k) - basinY(d - e, k)) / (2 * e);
    const gx = slope * v.ix;
    const gz = slope * v.iz;
    const len = Math.hypot(gx, 1, gz);
    pos.push(v.x, y, v.z);
    normal.push(-gx / len, 1 / len, -gz / len);
    const sandy = islandZoneAt(v.x, v.z, terrain.shape) !== "grass";
    bedColor(d, sandy, c);
    color.push(c.r, c.g, c.b);
    submerge.push(Math.min(1, Math.max(0, (waterSurfaceY(k) - y) / 0.05)) * smooth(0.1, 0.5, k));
    // 흙벽 질감 몫: 풀밭 쪽 다 판 둑의 흙벽(풀 턱 밑 → 수면 조금 아래)
    earthUv.push(v.arc, y);
    earthWall.push(sandy ? 0 : smooth(BANK_TOP - 0.02, BANK_TOP + 0.03, d) * (1 - smooth(0.02, LEDGE * 0.6, d)) * smooth(0.6, 1, k));
    return pos.length / 3 - 1;
  };
  for (const line of terrain.rivers) riverSheet(line, BED_STATIONS, emit, index, riverInletTangent(terrain, line));
  pondSheet(terrain, BED_STATIONS, emit, index);
  faceUp(pos, index);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute("submerge", new THREE.Float32BufferAttribute(submerge, 1));
  geometry.setAttribute("earthUv", new THREE.Float32BufferAttribute(earthUv, 2));
  geometry.setAttribute("earthWall", new THREE.Float32BufferAttribute(earthWall, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** 파인 바닥 재질: 꼭짓점 색 Lambert에 물 밑 자갈 얼룩과 물빛 그물(커스틱, 해가 날수록 또렷하다)을 더한다. 시간·햇빛은 바다 유니폼을 함께 쓴다. */
export function bedMaterial(uniforms: WaterUniforms): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.name = "village-water-bed";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uCaustic = uniforms.uCaustic;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float submerge;\nvarying float vSubmerge;\nvarying vec2 vBedXZ;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n  vSubmerge = submerge;\n  vBedXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform vec3 uSunColor;
uniform float uCaustic;
varying float vSubmerge;
varying vec2 vBedXZ;
${NOISE_GLSL}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
  // 물 밑 바닥: 굵은 모래 얼룩과 작은 자갈 점
  float bedGrain = waterNoise(vBedXZ * 2.1 + 11.0) - 0.5;
  float pebble = smoothstep(0.66, 0.74, waterNoise(vBedXZ * 4.3)) * 0.6 + smoothstep(0.7, 0.78, waterNoise(vBedXZ * 9.1 + 3.7)) * 0.4;
  diffuseColor.rgb *= 1.0 + vSubmerge * (bedGrain * 0.14 + pebble * 0.18 - 0.05);`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
  // 물빛 그물(커스틱): 두 크기 잡음 능선이 바다 주기에 맞춰 일렁인다
  float causticTau = uTime * ${TAU_RATE};
  vec2 cp = vBedXZ * 1.25;
  float cn1 = waterNoise(cp + 1.3 * vec2(sin(causticTau * 9.0), cos(causticTau * 7.0)));
  float cn2 = waterNoise(cp * 1.4 + 1.3 * vec2(cos(causticTau * 8.0), sin(causticTau * 10.0)) + 4.7);
  float cn3 = waterNoise(cp * 2.3 + 0.9 * vec2(sin(causticTau * 11.0), cos(causticTau * 13.0)) + 9.1);
  float cn4 = waterNoise(cp * 2.9 + 0.9 * vec2(cos(causticTau * 12.0), sin(causticTau * 9.0)) + 2.3);
  float caustic = pow(1.0 - abs(cn1 - cn2), 9.0) + 0.6 * pow(1.0 - abs(cn3 - cn4), 10.0);
  totalEmissiveRadiance += uSunColor * (caustic * 0.45 * uCaustic * vSubmerge);`
      );
    // 풀밭 쪽 둑 흙벽: 세로 흙결·지층·흙알갱이·수면 위 젖은 띠(earth-wall-shader, 절벽 조각과 같은 질감)
    earthWallPatch(shader, {
      uEarthWet: (uniforms.uEarthWet as THREE.IUniform<number> | undefined) ?? { value: 0 },
      uEarthWaterY: (uniforms.uEarthWaterY as THREE.IUniform<number> | undefined) ?? { value: WATER_SURFACE_Y }
    });
  };
  material.customProgramCacheKey = () => "village-water-bed-v2";
  return material;
}

// ---------- 잔디 처마(둑 윗머리) ----------

/**
 * 잔디 처마 단면(물가 거리 d, 세계 높이 y, 밝기): 풀밭 높이(-0.02)의 평평한 머리(땅 판 밑에 겹쳐 이음매가 없다)에서
 * 물 쪽으로 둥글게 말려 약 0.1칸 내려온 뒤 흙벽 쪽으로 감겨 들어가 흙벽 속에 묻힌다. 밑면은 처마 그늘로 어둡다.
 */
export const TURF_LIP_PROFILE: readonly (readonly [number, number, number])[] = [
  [-0.34, -0.02, 1],
  [-0.17, -0.02, 1],
  [-0.125, -0.03, 1],
  [-0.092, -0.055, 0.92],
  [-0.078, -0.09, 0.78],
  [-0.088, -0.118, 0.55],
  [-0.115, -0.138, 0.4],
  [-0.15, -0.158, 0.33],
  [-0.18, -0.178, 0.3]
];
/** 처마 재질의 구멍 기준(물가 거리): 이보다 물 쪽(다른 갈래의 물 위)이면 그리지 않는다. 처마 끝(-0.078)보다 조금 물 쪽. */
export const TURF_LIP_HOLE_DEPTH = -0.05;

/** 물가 둘레 한 점: 물가(물가 거리 0) 자리와 물 쪽 단위 방향. */
interface EdgePoint {
  x: number;
  z: number;
  ix: number;
  iz: number;
}

/**
 * 강·연못 둑 윗머리의 둥글게 말린 잔디 처마 판(그리기 1번, 꼭짓점 색 = 처마 그늘 밝기).
 * 풀밭 쪽 다 판 둑만 두르고, 하구(모래사장)·다리 판 밑·다른 갈래의 물 안은 비운다. 재질은 풀밭 판과 같은 무늬·계절 색을 쓴다(lobby3d-village).
 */
export function turfLipGeometry(terrain: IslandTerrain): THREE.BufferGeometry {
  const pos: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const rows = TURF_LIP_PROFILE.length;
  const near = (x: number, z: number) =>
    terrain.spec.bridges.some(({ rect: [x0, z0, x1, z1] }) => x > x0 - 0.4 && x < x1 + 0.4 && z > z0 - 0.4 && z < z1 + 0.4);
  const keep = (e: EdgePoint) => {
    if (carveAt(terrain, e.x, e.z) < 0.95 || islandZoneAt(e.x, e.z, terrain.shape) !== "grass" || near(e.x, e.z)) return false;
    // 처마 머리가 다른 물(갈래가 만나는 곳) 안이면 두르지 않는다
    return terrain.waterDepth(e.x - e.ix * 0.2, e.z - e.iz * 0.2) < -0.12;
  };
  const path = (points: readonly EdgePoint[], closed: boolean) => {
    const start = pos.length / 3;
    const kept = points.map(keep);
    for (const e of points) {
      for (let k = 0; k < rows; k += 1) {
        const [d, y, shade] = TURF_LIP_PROFILE[k];
        const [pd, py] = TURF_LIP_PROFILE[Math.max(0, k - 1)];
        const [nd, ny] = TURF_LIP_PROFILE[Math.min(rows - 1, k + 1)];
        // 단면 접선(물 쪽 거리, 높이)을 돌린 바깥 법선: 머리는 위, 말린 앞은 물 쪽, 밑면은 아래
        const td = nd - pd;
        const ty = ny - py;
        const len = Math.hypot(td, ty) || 1;
        const nh = -ty / len;
        const nv = td / len;
        pos.push(e.x + e.ix * d, y, e.z + e.iz * d);
        normal.push(e.ix * nh, nv, e.iz * nh);
        color.push(shade, shade, shade);
      }
    }
    const count = points.length;
    const last = closed ? count : count - 1;
    for (let i = 0; i < last; i += 1) {
      const n = (i + 1) % count;
      if (!kept[i] || !kept[n]) continue;
      for (let k = 0; k < rows - 1; k += 1) {
        const a0 = start + i * rows + k;
        const b0 = start + n * rows + k;
        index.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
      }
    }
  };
  for (const line of terrain.rivers) {
    const all = line.samples;
    const s = all.filter((_, i) => i % 2 === 0 || i === all.length - 1);
    if (s.length < 2) continue;
    const inlet = riverInletTangent(terrain, line);
    const frame = s.map((p, i) => ({ p, t: i === 0 && inlet ? inlet : tangentAt(s, i) }));
    for (const side of [-1, 1]) {
      path(
        frame.map(({ p, t: [tx, tz] }) => {
          const nx = -tz * side;
          const nz = tx * side;
          return { x: p.x + nx * p.hw, z: p.z + nz * p.hw, ix: -nx, iz: -nz };
        }),
        false
      );
    }
    // 양 끝 반원(물 판·바닥 판의 마개와 같은 자리). 3단 지형 수로에서 시작하는 강은 시작 마개가 없다
    const caps = inlet ? ([[frame[frame.length - 1], 1]] as const) : ([[frame[0], -1], [frame[frame.length - 1], 1]] as const);
    for (const [{ p, t: [tx, tz] }, outward] of caps) {
      const pts: EdgePoint[] = [];
      for (let j = 0; j <= CAP_STEPS; j += 1) {
        const phi = (j / CAP_STEPS) * Math.PI;
        const dx = tz * Math.cos(phi) + outward * tx * Math.sin(phi);
        const dz = -tx * Math.cos(phi) + outward * tz * Math.sin(phi);
        pts.push({ x: p.x + dx * p.hw, z: p.z + dz * p.hw, ix: -dx, iz: -dz });
      }
      path(pts, false);
    }
  }
  const pond = terrain.spec.pond;
  if (pond) {
    const cos = Math.cos(pond.rot);
    const sin = Math.sin(pond.rot);
    const pts: EdgePoint[] = [];
    for (let j = 0; j < POND_SEGMENTS; j += 1) {
      const a = (j / POND_SEGMENTS) * Math.PI * 2;
      const lx = Math.cos(a) * pond.rx;
      const lz = Math.sin(a) * pond.rz;
      const ox = (Math.cos(a) / pond.rx) * cos - (Math.sin(a) / pond.rz) * sin;
      const oz = (Math.cos(a) / pond.rx) * sin + (Math.sin(a) / pond.rz) * cos;
      const olen = Math.hypot(ox, oz) || 1;
      pts.push({ x: pond.x + lx * cos - lz * sin, z: pond.z + lx * sin + lz * cos, ix: -ox / olen, iz: -oz / olen });
    }
    path(pts, true);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** 색칠한 낱낱의(인덱스 없는) 판들을 하나로 잇는다(위치·법선·색). */
function mergeColored(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  let count = 0;
  for (const p of parts) count += p.getAttribute("position").count;
  const names = ["position", "normal", "color"] as const;
  const arrays = names.map(() => new Float32Array(count * 3));
  let offset = 0;
  for (const p of parts) {
    names.forEach((name, k) => {
      const attr = p.getAttribute(name) as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i += 1) arrays[k].set([attr.getX(i), attr.getY(i), attr.getZ(i)], (offset + i) * 3);
    });
    offset += p.getAttribute("position").count;
  }
  const merged = new THREE.BufferGeometry();
  names.forEach((name, k) => merged.setAttribute(name, new THREE.BufferAttribute(arrays[k], 3)));
  return merged;
}

// ---------- 나무 다리·부두 ----------

const WOOD_PLANK = [0xc39462, 0xb88752, 0xcc9f6c] as const;
const WOOD_BEAM = 0x8c5f3a;
const WOOD_POST = 0x7a5132;
const WOOD_RAIL = 0x9a6a40;
const WOOD_PILE = 0x5e4129;

/** 상자 하나(가운데·크기·돌림)를 꼭짓점 색과 함께 만든다. */
function box(parts: THREE.BufferGeometry[], [x, y, z]: readonly [number, number, number], [w, h, d]: readonly [number, number, number], color: number, rotX = 0, rotZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rotX, 0, rotZ)));
  g.translate(x, y, z);
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.getAttribute("position").count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute("uv");
  parts.push(g);
}

/** 판 높이(다리 아치): 건너는 방향 자리 s(판 시작에서 칸). */
const deckAt = (bridge: TerrainBridgeSpec, s: number) => {
  const [x0, z0] = bridge.rect;
  return bridge.axis === "x" ? bridgeArch(bridge, x0 + s, z0 + 0.5) : bridgeArch(bridge, x0 + 0.5, z0 + s);
};

/** 다리 판의 틀: 건너는 방향, 길이, 판 폭과 세계 좌표(건너는 자리 s, 가로 자리 c, 높이 y). */
function bridgeFrame(bridge: TerrainBridgeSpec) {
  const [x0, z0, x1, z1] = bridge.rect;
  const alongX = bridge.axis === "x";
  const length = alongX ? x1 - x0 : z1 - z0;
  const width = alongX ? z1 - z0 : x1 - x0;
  const midAcross = alongX ? (z0 + z1) / 2 : (x0 + x1) / 2;
  const start = alongX ? x0 : z0;
  const at = (s: number, c: number, y: number): [number, number, number] => (alongX ? [start + s, y, midAcross + c] : [midAcross + c, y, start + s]);
  return { alongX, length, deckWidth: width + 0.5, at };
}

/** 물속 말뚝 자리(건너는 길이의 비율). */
const PILE_FRACTIONS = [0.32, 0.68] as const;
/** 물속 말뚝 밑동 높이: 파인 바닥(가운데 -1.15)에 박힌다. */
const PILE_FOOT_Y = -1.25;

/** 다리 하나의 물속 말뚝 자리(세계 x, z): 물 판이 말뚝 둘레에 거품을 그린다. */
export function bridgePileSpots(bridge: TerrainBridgeSpec, terrain?: IslandTerrain): [number, number][] {
  const { length, deckWidth, at } = bridgeFrame(bridge);
  const spots: [number, number][] = [];
  for (const f of PILE_FRACTIONS) {
    for (const side of [-1, 1]) {
      const across = side * (deckWidth / 2 - 0.12);
      const direction = f < 0.5 ? 1 : -1;
      // A diagonal bank can reach under one corner of a long deck. Move that pile into the channel.
      for (let s = f * length; s >= 0 && s <= length; s += direction * 0.1) {
        const [x, , z] = at(s, across, 0);
        if (terrain && terrain.waterDepth(x, z) < 0.12) continue;
        spots.push([x, z]);
        break;
      }
    }
  }
  return spots;
}

/** 다리 판 밑 물가 받침 자리(건너는 자리 s): 다리 가운데 줄에서 물가 비탈이 시작하는 곳 둘. 물이 없으면 빈 목록. */
export function bridgeAbutments(bridge: TerrainBridgeSpec, terrain: IslandTerrain): number[] {
  const { length, at } = bridgeFrame(bridge);
  let first = -1;
  let last = -1;
  for (let s = 0; s <= length; s += 0.05) {
    const [x, , z] = at(s, 0, 0);
    if (terrain.waterDepth(x, z) > BANK_TOP) {
      if (first < 0) first = s;
      last = s;
    }
  }
  return first < 0 ? [] : [first, last];
}

const ABUTMENT_STONE = 0x7d756a;
const ABUTMENT_STONE_DARK = 0x635c53;

/** 동물의 숲풍 아치형 나무 다리 하나: 판자, 옆 보, 양 끝·가운데 기둥, 아치를 따르는 난간, 물속 말뚝, 파인 물가 비탈에 박힌 돌 받침. */
function bridgeParts(parts: THREE.BufferGeometry[], bridge: TerrainBridgeSpec, terrain: IslandTerrain) {
  const { alongX, length, deckWidth, at } = bridgeFrame(bridge);
  const plank = 0.4;
  const count = Math.round(length / plank);
  for (let i = 0; i < count; i += 1) {
    const s = (i + 0.5) * (length / count);
    const y = deckAt(bridge, s);
    const slope = (deckAt(bridge, Math.min(length, s + 0.05)) - deckAt(bridge, Math.max(0, s - 0.05))) / 0.1;
    const tilt = Math.atan(slope);
    const size: [number, number, number] = alongX ? [length / count - 0.04, 0.09, deckWidth] : [deckWidth, 0.09, length / count - 0.04];
    box(parts, at(s, 0, y - 0.045), size, WOOD_PLANK[i % WOOD_PLANK.length], alongX ? 0 : -tilt, alongX ? tilt : 0);
  }
  // 옆 보·난간: 아치를 따라 짧은 마디로
  const seg = 8;
  for (let k = 0; k < seg; k += 1) {
    const s0 = (k / seg) * length;
    const s1 = ((k + 1) / seg) * length;
    const sm = (s0 + s1) / 2;
    const y0 = deckAt(bridge, s0);
    const y1 = deckAt(bridge, s1);
    const tilt = Math.atan((y1 - y0) / (s1 - s0));
    const run = Math.hypot(s1 - s0, y1 - y0) + 0.02;
    for (const side of [-1, 1]) {
      const c = side * (deckWidth / 2 - 0.02);
      const beam: [number, number, number] = alongX ? [run, 0.16, 0.12] : [0.12, 0.16, run];
      box(parts, at(sm, c, (y0 + y1) / 2 - 0.13), beam, WOOD_BEAM, alongX ? 0 : -tilt, alongX ? tilt : 0);
      const rail: [number, number, number] = alongX ? [run, 0.09, 0.1] : [0.1, 0.09, run];
      box(parts, at(sm, c, (y0 + y1) / 2 + 0.66), rail, WOOD_RAIL, alongX ? 0 : -tilt, alongX ? tilt : 0);
      const midRail: [number, number, number] = alongX ? [run, 0.06, 0.07] : [0.07, 0.06, run];
      box(parts, at(sm, c, (y0 + y1) / 2 + 0.34), midRail, WOOD_RAIL, alongX ? 0 : -tilt, alongX ? tilt : 0);
    }
  }
  // 기둥: 양 끝(조금 굵고 높다)과 사이사이
  const posts = Math.max(3, Math.round(length / 1.6) + 1);
  for (let i = 0; i < posts; i += 1) {
    const s = Math.min(length - 0.08, Math.max(0.08, (i / (posts - 1)) * length));
    const end = i === 0 || i === posts - 1;
    const y = deckAt(bridge, s);
    const h = end ? 0.92 : 0.78;
    for (const side of [-1, 1]) {
      box(parts, at(s, side * (deckWidth / 2 - 0.02), y + h / 2 - 0.05), [end ? 0.17 : 0.13, h, end ? 0.17 : 0.13], WOOD_POST);
      if (end) box(parts, at(s, side * (deckWidth / 2 - 0.02), y + h - 0.02), [0.22, 0.06, 0.22], WOOD_BEAM);
    }
  }
  // 물속 말뚝(3분의 1, 3분의 2 자리): 판 밑에서 파인 바닥까지
  for (const [x, z] of bridgePileSpots(bridge, terrain)) {
    const top = bridgeArch(bridge, x, z) - 0.18;
    box(parts, [x, (top + PILE_FOOT_Y) / 2, z], [0.16, top - PILE_FOOT_Y, 0.16], WOOD_PILE);
  }
  // 물가 받침: 비탈이 시작하는 자리에서 조금 물 쪽으로, 판 밑에서 물 밑까지 쌓은 돌(판 끝이 땅에 걸쳐 떠 보이지 않게)
  const [a, b] = bridgeAbutments(bridge, terrain);
  if (a === undefined) return;
  for (const [s, inward] of [[a, 1], [b, -1]] as const) {
    const at0 = Math.min(length - 0.25, Math.max(0.25, s + inward * 0.18));
    const top = deckAt(bridge, at0) - 0.1;
    const foot = -0.95;
    const size: [number, number, number] = alongX ? [0.46, top - foot, deckWidth - 0.16] : [deckWidth - 0.16, top - foot, 0.46];
    box(parts, at(at0, 0, (top + foot) / 2), size, ABUTMENT_STONE);
    // 받침 위 덧돌(조금 넓고 어두운 줄)
    const capSize: [number, number, number] = alongX ? [0.54, 0.08, deckWidth - 0.08] : [deckWidth - 0.08, 0.08, 0.54];
    box(parts, at(at0, 0, top - 0.06), capSize, ABUTMENT_STONE_DARK);
  }
}

/** 부두 말뚝 밑동 높이: 비탈진 바다 밑 모래에 박힌다. */
const PIER_PILE_FOOT_Y = -1.75;

/** 남쪽 나무 부두: 모래에서 오르는 판자, 바다 위 판(말뚝 줄), 끝 난간과 매듭 기둥. */
function pierParts(parts: THREE.BufferGeometry[], rect: readonly [number, number, number, number]) {
  const [x0, z0, x1, z1] = rect;
  const width = x1 - x0 + 0.3;
  const cx = (x0 + x1) / 2;
  const plank = 0.42;
  const count = Math.round((z1 - z0) / plank);
  const deck = (z: number) => PIER_DECK * Math.min(1, Math.max(0, (z - z0) / 1.4));
  for (let i = 0; i < count; i += 1) {
    const z = z0 + (i + 0.5) * ((z1 - z0) / count);
    const tilt = z - z0 < 1.4 ? -Math.atan(PIER_DECK / 1.4) : 0;
    box(parts, [cx, deck(z) - 0.045, z], [width + ((i % 3) - 1) * 0.06, 0.09, (z1 - z0) / count - 0.04], WOOD_PLANK[i % WOOD_PLANK.length], tilt);
  }
  // 판 밑 보 둘과 말뚝 줄(2칸마다, 판 양옆)
  for (const side of [-1, 1]) {
    box(parts, [cx + side * (width / 2 - 0.25), PIER_DECK - 0.15, (z0 + 1.4 + z1) / 2], [0.16, 0.14, z1 - z0 - 1.4], WOOD_BEAM);
    for (let z = z0 + 2; z <= z1 - 0.2; z += 2) box(parts, [cx + side * (width / 2 - 0.08), (PIER_DECK + 0.3 + PIER_PILE_FOOT_Y) / 2, z], [0.2, PIER_DECK + 0.3 - PIER_PILE_FOOT_Y, 0.2], WOOD_PILE);
    box(parts, [cx + side * (width / 2 - 0.08), (PIER_DECK + 0.3 + PIER_PILE_FOOT_Y) / 2, z1 - 0.12], [0.2, PIER_DECK + 0.3 - PIER_PILE_FOOT_Y, 0.2], WOOD_PILE);
  }
  // 끝 난간(낮은 가로대)과 바다 쪽 매듭 기둥 둘
  box(parts, [cx, PIER_DECK + 0.5, z1 - 0.1], [width - 0.1, 0.08, 0.08], WOOD_RAIL);
  box(parts, [cx, PIER_DECK + 0.26, z1 - 0.1], [width - 0.1, 0.06, 0.06], WOOD_RAIL);
  for (let z = z0 + 3; z <= z1 - 0.5; z += 3) for (const side of [-1, 1]) box(parts, [cx + side * (width / 2 - 0.1), PIER_DECK + 0.2, z], [0.12, 0.4, 0.12], WOOD_POST);
}

/** 다리·부두 나무 판(그리기 1번). */
export function woodworkGeometry(terrain: IslandTerrain): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const bridge of terrain.spec.bridges) bridgeParts(parts, bridge, terrain);
  if (terrain.spec.pier) pierParts(parts, terrain.spec.pier.rect);
  if (!parts.length) return null;
  const merged = mergeColored(parts);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

// ---------- 바위 ----------

/** 같은 바위는 늘 같은 모양(자리로 정하는 난수). */
function rockRandom(x: number, z: number) {
  let s = (Math.floor(x * 73.1) * 92821 + Math.floor(z * 31.7) * 68917) >>> 0 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const ROCK_DARK = new THREE.Color(0x5b5853);
const ROCK_LIGHT = new THREE.Color(0x7a766f);
const ROCK_MOSS = new THREE.Color(0x6a7a52);

/** 울퉁불퉁한 다면체 바위 하나(밑동 baseY에서 조금 묻힌다). 꼭짓점 색: 위를 보는 면은 이끼·밝은 빛, 옆·아래는 어둡다. */
function lumpyRock(parts: THREE.BufferGeometry[], x: number, baseY: number, z: number, size: number, look: { tall: (rnd: () => number) => number; shade: (rnd: () => number) => THREE.Color; moss: number }, rnd: () => number) {
  const g = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  // 꼭짓점을 조금씩 밀어 울퉁불퉁하게(같은 자리 꼭짓점은 같이 민다)
  const pushOf = new Map<string, number>();
  for (let i = 0; i < pos.count; i += 1) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let push = pushOf.get(k);
    if (push === undefined) pushOf.set(k, (push = 0.78 + rnd() * 0.4));
    pos.setXYZ(i, pos.getX(i) * push, pos.getY(i) * push, pos.getZ(i) * push);
  }
  // 난수 순서(꼭짓점 밀기 → 높이 → 크기 → 돌림 → 색)는 예전 해안 바위와 같다(같은 자리 바위는 같은 모양)
  const tall = look.tall(rnd);
  g.scale(size * (0.9 + rnd() * 0.25), size * tall, size * (0.85 + rnd() * 0.25));
  g.rotateY(rnd() * Math.PI * 2);
  g.translate(x, baseY + size * tall * 0.45, z);
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  const shade = look.shade(rnd);
  const top = new THREE.Color().copy(shade).lerp(ROCK_MOSS, look.moss);
  const colors = new Float32Array(pos.count * 3);
  const normals = g.getAttribute("normal") as THREE.BufferAttribute;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    c.copy(shade).lerp(top, Math.max(0, normals.getY(i)));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  parts.push(g);
}

const PEBBLE_DARK = new THREE.Color(0x6f6a62);
const PEBBLE_LIGHT = new THREE.Color(0x9a9286);
const PEBBLE_LOOK = {
  tall: (rnd: () => number) => 0.45 + rnd() * 0.15,
  shade: (rnd: () => number) => new THREE.Color().copy(PEBBLE_DARK).lerp(PEBBLE_LIGHT, rnd()),
  moss: 0.25
};

/**
 * 물 밑 조약돌 자리 [x, 밑동 y, z, 크기]: 강은 3칸마다 물가 가까운 얕은 바닥에 하나(양쪽 번갈아, 가끔 둘), 연못은 둘레 안쪽에 여덟.
 * 하구(덜 판 곳)와 다리 말뚝 둘레는 비운다.
 */
export function pebbleSpots(terrain: IslandTerrain): [number, number, number, number][] {
  const spots: [number, number, number, number][] = [];
  const piles = terrain.spec.bridges.flatMap((b) => bridgePileSpots(b, terrain));
  const place = (x: number, z: number, size: number) => {
    const depth = terrain.waterDepth(x, z);
    const carve = carveAt(terrain, x, z);
    if (carve < 0.6 || depth < 0.15) return;
    if (piles.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.5)) return;
    spots.push([x, basinY(depth, carve), z, size]);
  };
  for (const line of terrain.rivers) {
    const s = line.samples;
    for (let i = 3; i < s.length - 3; i += 6) {
      const p = s[i];
      const [tx, tz] = tangentAt(s, i);
      const rnd = rockRandom(p.x + 0.37, p.z - 0.61);
      const side = (i / 6) % 2 < 1 ? 1 : -1;
      const off = Math.max(0, p.hw - (0.3 + rnd() * 0.7));
      place(p.x - tz * side * off, p.z + tx * side * off, 0.1 + rnd() * 0.12);
      if (rnd() < 0.4) {
        const off2 = Math.max(0, off - 0.25 - rnd() * 0.2);
        place(p.x - tz * side * off2 + tx * 0.3, p.z + tx * side * off2 + tz * 0.3, 0.08 + rnd() * 0.08);
      }
    }
  }
  const pond = terrain.spec.pond;
  if (pond) {
    const cos = Math.cos(pond.rot);
    const sin = Math.sin(pond.rot);
    const rnd = rockRandom(pond.x, pond.z);
    for (let j = 0; j < 8; j += 1) {
      const a = ((j + rnd() * 0.6) / 8) * Math.PI * 2;
      const t = 0.68 + rnd() * 0.17;
      const lx = Math.cos(a) * pond.rx * t;
      const lz = Math.sin(a) * pond.rz * t;
      place(pond.x + lx * cos - lz * sin, pond.z + lx * sin + lz * cos, 0.1 + rnd() * 0.13);
    }
  }
  return spots;
}

/** 해안·샘 바위 군락과 물 밑 조약돌(로우폴리 다면체, 그리기 1번). 아랫부분은 땅·물·바닥에 묻는다. */
export function rockGeometry(terrain: IslandTerrain): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z, size] of terrain.spec.rocks) {
    const look = {
      tall: (rnd: () => number) => 0.55 + rnd() * 0.35,
      shade: (rnd: () => number) => new THREE.Color().copy(ROCK_DARK).lerp(ROCK_LIGHT, rnd() * 0.7),
      moss: islandZoneAt(x, z, terrain.shape) === "grass" ? 0.45 : 0.12
    };
    lumpyRock(parts, x, -0.12, z, size, look, rockRandom(x, z));
  }
  for (const [x, y, z, size] of pebbleSpots(terrain)) {
    lumpyRock(parts, x, y - size * 0.2, z, size, PEBBLE_LOOK, rockRandom(x * 1.7, z * 1.3));
  }
  if (!parts.length) return null;
  const merged = mergeColored(parts);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export interface VillageWaterworks {
  group: THREE.Group;
  dispose(): void;
}

/**
 * 강·연못 물, 파인 바닥, 다리·부두, 바위를 짓는다. uniforms는 바다 유니폼(같은 객체를 함께 써 바다 update가 물·바닥 물빛 그물도 움직인다).
 * 땅 구멍(village-water-carve)은 바닷가가 짓고 풀밭·모래·길 재질에 단다.
 */
export function buildVillageWaterworks(terrain: IslandTerrain, uniforms: WaterUniforms): VillageWaterworks {
  const group = new THREE.Group();
  group.name = "village-waterworks";
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const add = (mesh: THREE.Mesh, name: string) => {
    mesh.name = name;
    mesh.raycast = () => {};
    geometries.push(mesh.geometry);
    materials.push(mesh.material as THREE.Material);
    group.add(mesh);
  };
  if (terrain.rivers.length || terrain.spec.pond) {
    // 파인 바닥(불투명, 앞면만): 땅 구멍 너머로 보이고 물 판 밑에 비친다
    add(new THREE.Mesh(bedGeometry(terrain), bedMaterial(uniforms)), "village-water-bed");
    const water = new THREE.Mesh(
      waterGeometry(terrain),
      new THREE.ShaderMaterial({
        name: "village-water",
        uniforms,
        vertexShader: WATER_VERTEX,
        fragmentShader: WATER_FRAGMENT,
        transparent: true,
        // 깊이를 쓴다: 갈래가 만나 겹친 띠가 두 번 칠해지지 않는다(바닥·다리는 불투명이라 먼저 그려져 비친다)
        depthWrite: true,
        side: THREE.DoubleSide,
        fog: true
      })
    );
    water.renderOrder = 0;
    add(water, "village-water");
  }
  const wood = woodworkGeometry(terrain);
  if (wood) add(new THREE.Mesh(wood, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), "village-woodwork");
  const rocks = rockGeometry(terrain);
  if (rocks) add(new THREE.Mesh(rocks, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), "village-rocks");
  return {
    group,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    }
  };
}
