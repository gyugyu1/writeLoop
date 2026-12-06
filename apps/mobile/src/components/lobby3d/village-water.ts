import * as THREE from "three";
import { islandShoreDistance, islandZoneAt } from "@/lib/lobby3d/village-island";
import { bridgeArch, PIER_DECK, type IslandTerrain, type RiverLine, type TerrainBridgeSpec } from "@/lib/lobby3d/village-terrain";

// 섬 안 물과 나무·바위(코드로 짓는다. 그림 파일·모델을 쓰지 않는다, 2026-12-06 동물의 숲식 시드 지형):
// - 강·연못 물: 강 가운데 선을 따라 짠 띠와 연못 타원 판을 한 판(그리기 1번)으로 합친다. 꼭짓점마다 물가에서의 거리(village-terrain waterDepth)와
//   흐름 방향, 바다로 이어지는 정도(하구)를 넣어 두고, 셰이더가 물가는 맑은 민트 → 가운데는 청록으로 칠하고, 흐름을 따라 흘러가는 잔물결(두 박자 흐름 지도),
//   하늘 반사(프레넬)·해·달빛 반짝임·비 동그라미를 더한다. 하구에서는 바다(village-shore) 물빛으로 바래 이어진다.
//   하루의 때·날씨 유니폼은 바다와 같은 객체를 함께 써(바다 update가 매 프레임 바꾼다) 낮·노을·밤·비·눈을 그대로 따른다.
// - 둑: 물가 띠(젖은 흙 → 흙 → 풀로 바래는 테두리, 모래사장에서는 젖은 모래)와 연못 둘레 고리. 풀밭 쪽 흙빛은 땅 무늬 지도(village-ground-splat)도 함께 칠한다.
// - 나무 다리(판자·옆 보·기둥·난간·물속 말뚝, 가운데가 살짝 솟은 아치)와 남쪽 나무 부두(판자·말뚝·끝 난간), 해안·샘 바위 군락(로우폴리 다면체):
//   상자·다면체를 꼭짓점 색으로 칠해 재질 하나(그리기 1번씩)로 합친다.
// 둥근 지평선: 물은 직접 쓴 셰이더라 꼭짓점 셰이더에서 바다와 같은 식(WORLD_CURVE_DROP)으로 내리고, 나머지는 three 기본 재질이라 곡률 조각을 그대로 받는다.
// 누르기 대상이 아니다.

/** 높이: 풀밭(-0.02)·흙길(0.008) 위에 둑, 그 위에 물(라룹이 발 0보다 조금 위지만 물은 걷지 못한다). */
const BANK_Y = 0.006;
const WATER_Y = 0.012;
/** 강 띠의 가로 나눔 수와 물가 밖으로 더 덮는 폭(칸, 물가에서 투명해진다). */
const ACROSS = 6;
const EDGE_PAD = 0.12;
/** 둑 띠: 물가 안쪽 BANK_IN칸에서 바깥 BANK_OUT칸까지. */
const BANK_IN = 0.35;
const BANK_OUT = 1.05;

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

const WATER_VERTEX = `
attribute float depth;
attribute vec2 flow;
attribute float seaward;
varying vec3 vWorld;
varying float vDepth;
varying vec2 vFlow;
varying float vSeaward;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vDepth = depth;
  vFlow = flow;
  vSeaward = seaward;
  world.y -= WORLD_CURVE_DROP( world );
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/** 흐름 지도 한 박자(초). 바다 주기(120초)를 나누어 떨어지게 해 시간을 되감아도 이어진다. */
const FLOW_BEAT = 4;

/** 강·연못 물 조각 셰이더(반복문 없음). */
export const WATER_FRAGMENT = `
uniform float uTime;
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
varying float vDepth;
varying vec2 vFlow;
varying float vSeaward;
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
  if (depth < -0.05 || vSeaward < 0.01) discard;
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

  // 물빛: 물가의 맑은 민트 → 가운데 청록(강은 바다보다 얕아 깊은 색은 조금만)
  float deepT = smoothstep(0.1, 1.5, depth);
  vec3 water = mix(uShallow, uMid, deepT);
  water = mix(water, uDeep, smoothstep(1.6, 3.6, depth) * 0.3);
  // 물 밑 모래·돌에 어른거리는 물빛 그물(물가에서 또렷하다)
  float c1 = flowNoise(p * 0.9, drift, 1.0);
  float c2 = flowNoise(p * 1.2 + 4.7, drift * 0.8, 1.0);
  water += vec3(0.85, 1.0, 0.95) * pow(1.0 - abs(c1 - c2), 8.0) * 0.16 * (1.0 - smoothstep(0.3, 1.8, depth));
  // 흐름 줄무늬: 흐름 방향으로 길게 늘어난 밝은 결
  float streak = smoothstep(0.62, 0.9, h * 0.66) * length(vFlow) * 1.6;
  water += uShallow * streak * 0.12;
  water *= uLight;

  // 하늘 반사(프레넬)와 노을빛, 해·달빛과 반짝이
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
  vec3 skyRefl = mix(uSkyHigh, uSky, smoothstep(0.1, 0.6, fresnel));
  water = mix(water, skyRefl, clamp(0.08 + fresnel * 0.65, 0.0, 0.7));
  water += uSunColor * (uWarm * fresnel * 0.25);
  float spec = max(dot(n, normalize(uSunDir + viewDir)), 0.0);
  water += uSunColor * (pow(spec, 70.0) * 0.4 + smoothstep(0.6, 0.85, pow(spec, 240.0)) * 1.0);
  vec2 sc = p * 2.1;
  float sparkSeed = waterHash(floor(sc));
  float blink = fract(uTime * 0.3 + sparkSeed * 7.0);
  float spark = step(0.97, sparkSeed) * (1.0 - smoothstep(0.1, 0.28, length(fract(sc) - 0.5))) * smoothstep(0.0, 0.15, blink) * (1.0 - smoothstep(0.15, 0.5, blink));
  water += spark * (vec3(0.82, 0.88, 1.0) * (uStars * 0.6) + uSunColor * (smoothstep(0.2, 0.7, pow(spec, 10.0)) * 0.7));
  // 비: 수면에 퍼지는 작은 동그라미
  if (uRain > 0.01) {
    vec2 rc = p * 1.6;
    vec2 ci = floor(rc);
    float turns = 40.0 + floor(waterHash(ci) * 36.0);
    float clock = uTime * ${(1 / 120).toFixed(8)} * turns + waterHash(ci + 5.3);
    float rt = fract(clock);
    vec2 cs = ci + mod(floor(clock), turns) * vec2(1.37, 2.91);
    float on = step(waterHash(cs + 0.7), 0.35 + 0.5 * uRain);
    vec2 drop = vec2(waterHash(cs + 3.1), waterHash(cs + 7.7)) * 0.5 + 0.25;
    float ring = 1.0 - smoothstep(0.0, 0.035 + 0.035 * rt, abs(length(rc - ci - drop) - rt * 0.22));
    water += uFoam * (uLight * ring * (1.0 - rt) * (1.0 - rt) * on * uRain * 0.3);
  }
  // 물가: 가늘고 밝은 물결 테두리(물이 흙둑에 찰랑인다)
  float lap = (1.0 - smoothstep(0.0, 0.14, depth - 0.02 * sin(uTime * 1.5707963 + p.x * 1.7 + p.y * 1.3)));
  vec3 col = mix(water, uFoam * uLight, lap * 0.45);

  // 물가는 얕아 둑이 비친다. 하구에서는 바다 쪽으로 바랜다
  float alpha = mix(0.0, 0.94, smoothstep(-0.02, 0.32, depth)) * vSeaward;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

interface WaterBuffers {
  pos: number[];
  depth: number[];
  flow: number[];
  seaward: number[];
  index: number[];
}

/** 바다로 이어지는 정도(하구): 해안선 안은 1, 해안선 너머 2.5칸에서 0. */
function seawardAt(terrain: IslandTerrain, x: number, z: number): number {
  const d = islandShoreDistance(x, z, terrain.shape);
  const t = Math.min(1, Math.max(0, (d + 2.5) / 2.2));
  return t * t * (3 - 2 * t);
}

/** 흐름 빠르기(칸/초). 강 가운데가 빠르고 물가는 느리다. */
const FLOW_SPEED = 0.45;

function riverRibbon(out: WaterBuffers, terrain: IslandTerrain, line: RiverLine) {
  const { samples } = line;
  const start = out.pos.length / 3;
  for (let i = 0; i < samples.length; i += 1) {
    const p = samples[i];
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // 띠의 가로 방향(흐름에 수직)
    const nx = -tz;
    const nz = tx;
    for (let k = 0; k <= ACROSS; k += 1) {
      const u = (k / ACROSS) * 2 - 1;
      const off = u * (p.hw + EDGE_PAD);
      const x = p.x + nx * off;
      const z = p.z + nz * off;
      out.pos.push(x, 0, z);
      out.depth.push(terrain.waterDepth(x, z));
      const speed = FLOW_SPEED * (1 - 0.6 * u * u);
      out.flow.push(tx * speed, tz * speed);
      out.seaward.push(seawardAt(terrain, x, z));
    }
  }
  const cols = ACROSS + 1;
  for (let i = 0; i < samples.length - 1; i += 1) {
    for (let k = 0; k < ACROSS; k += 1) {
      const a0 = start + i * cols + k;
      const a1 = a0 + 1;
      const b0 = a0 + cols;
      const b1 = b0 + 1;
      out.index.push(a0, b0, a1, a1, b0, b1);
    }
  }
}

/** 연못 타원 판(가운데에서 물가 너머 조금까지 고리 여러 겹). */
function pondDisc(out: WaterBuffers, terrain: IslandTerrain) {
  const pond = terrain.spec.pond;
  if (!pond) return;
  const segments = 56;
  const rings = 7;
  const start = out.pos.length / 3;
  const cos = Math.cos(pond.rot);
  const sin = Math.sin(pond.rot);
  out.pos.push(pond.x, 0, pond.z);
  out.depth.push(terrain.waterDepth(pond.x, pond.z));
  out.flow.push(0, 0);
  out.seaward.push(1);
  for (let ring = 1; ring <= rings; ring += 1) {
    const t = (ring / rings) * 1.08;
    for (let j = 0; j < segments; j += 1) {
      const a = (j / segments) * Math.PI * 2;
      const lx = Math.cos(a) * pond.rx * t;
      const lz = Math.sin(a) * pond.rz * t;
      const x = pond.x + lx * cos - lz * sin;
      const z = pond.z + lx * sin + lz * cos;
      out.pos.push(x, 0, z);
      out.depth.push(terrain.waterDepth(x, z));
      out.flow.push(0, 0);
      out.seaward.push(1);
    }
  }
  for (let j = 0; j < segments; j += 1) {
    const n = (j + 1) % segments;
    out.index.push(start, start + 1 + n, start + 1 + j);
  }
  for (let ring = 1; ring < rings; ring += 1) {
    const base = start + 1 + (ring - 1) * segments;
    for (let j = 0; j < segments; j += 1) {
      const n = (j + 1) % segments;
      const a0 = base + j;
      const a1 = base + n;
      const b0 = a0 + segments;
      const b1 = a1 + segments;
      out.index.push(a0, a1, b0, a1, b1, b0);
    }
  }
}

/** 강·연못 물 판(그리기 1번). */
export function waterGeometry(terrain: IslandTerrain): THREE.BufferGeometry {
  const out: WaterBuffers = { pos: [], depth: [], flow: [], seaward: [], index: [] };
  for (const line of terrain.rivers) riverRibbon(out, terrain, line);
  pondDisc(out, terrain);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(out.pos, 3));
  geometry.setAttribute("depth", new THREE.Float32BufferAttribute(out.depth, 1));
  geometry.setAttribute("flow", new THREE.Float32BufferAttribute(out.flow, 2));
  geometry.setAttribute("seaward", new THREE.Float32BufferAttribute(out.seaward, 1));
  geometry.setIndex(out.index);
  geometry.computeBoundingSphere();
  return geometry;
}

const BANK_WET = new THREE.Color(0x6d5a43);
const BANK_EARTH = new THREE.Color(0x9a7d58);
const BANK_GRASS = new THREE.Color(0x7fae5e);
const BANK_SAND = new THREE.Color(0xc7ab7d);

/** 둑 띠 한 점의 색·불투명도: 물가 쪽 젖은 흙 → 흙 → 풀로 바랜다(모래사장에서는 젖은 모래). */
function bankColor(terrain: IslandTerrain, x: number, z: number, t: number, target: THREE.Color): number {
  const sandy = islandZoneAt(x, z, terrain.shape) !== "grass";
  if (sandy) target.copy(BANK_SAND).lerp(BANK_WET, Math.max(0, 0.5 - t) * 0.6);
  else if (t < 0.35) target.copy(BANK_WET).lerp(BANK_EARTH, t / 0.35);
  else target.copy(BANK_EARTH).lerp(BANK_GRASS, (t - 0.35) / 0.65);
  const fade = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
  return fade * seawardAt(terrain, x, z) * (sandy ? 0.55 : 0.9);
}

/** 강·연못 둑(물가 테두리) 판. 꼭짓점 색(RGBA)으로 칠한다. */
export function bankGeometry(terrain: IslandTerrain): THREE.BufferGeometry {
  const pos: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const steps = [0, 0.35, 0.75, 1];
  const push = (x: number, z: number, t: number) => {
    const alpha = bankColor(terrain, x, z, t, c);
    pos.push(x, 0, z);
    color.push(c.r, c.g, c.b, alpha);
  };
  const strip = (count: number, at: (i: number, t: number) => [number, number], closed: boolean) => {
    const start = pos.length / 3;
    for (let i = 0; i < count; i += 1) for (const t of steps) push(...at(i, t), t);
    const cols = steps.length;
    const last = closed ? count : count - 1;
    for (let i = 0; i < last; i += 1) {
      const n = (i + 1) % count;
      for (let k = 0; k < cols - 1; k += 1) {
        const a0 = start + i * cols + k;
        const b0 = start + n * cols + k;
        index.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
      }
    }
  };
  for (const line of terrain.rivers) {
    const s = line.samples;
    for (const side of [-1, 1]) {
      strip(s.length, (i, t) => {
        const a = s[Math.max(0, i - 1)];
        const b = s[Math.min(s.length - 1, i + 1)];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const nx = (-(b.z - a.z) / len) * side;
        const nz = ((b.x - a.x) / len) * side;
        const off = s[i].hw - BANK_IN + (BANK_IN + BANK_OUT) * t;
        return [s[i].x + nx * off, s[i].z + nz * off];
      }, false);
    }
    // 샘(강이 시작하는 곳): 둥근 끝 둑
    const head = s[0];
    const next = s[Math.min(4, s.length - 1)];
    const back = Math.atan2(head.z - next.z, head.x - next.x);
    strip(13, (i, t) => {
      const a = back - Math.PI / 2 + (i / 12) * Math.PI;
      const r = head.hw - BANK_IN + (BANK_IN + BANK_OUT) * t;
      return [head.x + Math.cos(a) * r, head.z + Math.sin(a) * r];
    }, false);
  }
  const pond = terrain.spec.pond;
  if (pond) {
    const cos = Math.cos(pond.rot);
    const sin = Math.sin(pond.rot);
    strip(64, (i, t) => {
      const a = (i / 64) * Math.PI * 2;
      const ex = Math.cos(a) * pond.rx;
      const ez = Math.sin(a) * pond.rz;
      const len = Math.hypot(ex, ez) || 1;
      const k = (len - BANK_IN + (BANK_IN + BANK_OUT) * t) / len;
      return [pond.x + (ex * cos - ez * sin) * k, pond.z + (ex * sin + ez * cos) * k];
    }, true);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 4));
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

/** 동물의 숲풍 아치형 나무 다리 하나: 판자, 옆 보, 양 끝·가운데 기둥, 아치를 따르는 난간, 물속 말뚝. */
function bridgeParts(parts: THREE.BufferGeometry[], bridge: TerrainBridgeSpec) {
  const [x0, z0, x1, z1] = bridge.rect;
  const alongX = bridge.axis === "x";
  const length = alongX ? x1 - x0 : z1 - z0;
  const width = alongX ? z1 - z0 : x1 - x0;
  const midAcross = alongX ? (z0 + z1) / 2 : (x0 + x1) / 2;
  const start = alongX ? x0 : z0;
  // 세계 좌표: 건너는 자리 s, 가로 자리 c
  const at = (s: number, c: number, y: number): [number, number, number] => (alongX ? [start + s, y, midAcross + c] : [midAcross + c, y, start + s]);
  const deckWidth = width + 0.5;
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
  // 물속 말뚝(3분의 1, 3분의 2 자리)
  for (const f of [0.32, 0.68]) {
    const s = f * length;
    const y = deckAt(bridge, s);
    for (const side of [-1, 1]) box(parts, at(s, side * (deckWidth / 2 - 0.12), (y - 0.18 - 0.7) / 2), [0.16, y + 0.52, 0.16], WOOD_PILE);
  }
}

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
    for (let z = z0 + 2; z <= z1 - 0.2; z += 2) box(parts, [cx + side * (width / 2 - 0.08), (PIER_DECK + 0.3 - 0.9) / 2, z], [0.2, PIER_DECK + 0.3 + 0.9, 0.2], WOOD_PILE);
    box(parts, [cx + side * (width / 2 - 0.08), (PIER_DECK + 0.3 - 0.9) / 2, z1 - 0.12], [0.2, PIER_DECK + 0.3 + 0.9, 0.2], WOOD_PILE);
  }
  // 끝 난간(낮은 가로대)과 바다 쪽 매듭 기둥 둘
  box(parts, [cx, PIER_DECK + 0.5, z1 - 0.1], [width - 0.1, 0.08, 0.08], WOOD_RAIL);
  box(parts, [cx, PIER_DECK + 0.26, z1 - 0.1], [width - 0.1, 0.06, 0.06], WOOD_RAIL);
  for (let z = z0 + 3; z <= z1 - 0.5; z += 3) for (const side of [-1, 1]) box(parts, [cx + side * (width / 2 - 0.1), PIER_DECK + 0.2, z], [0.12, 0.4, 0.12], WOOD_POST);
}

/** 다리·부두 나무 판(그리기 1번). */
export function woodworkGeometry(terrain: IslandTerrain): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const bridge of terrain.spec.bridges) bridgeParts(parts, bridge);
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

/** 해안·샘 바위 군락(로우폴리 다면체, 그리기 1번). 아랫부분은 땅·물에 묻는다. */
export function rockGeometry(terrain: IslandTerrain): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z, size] of terrain.spec.rocks) {
    const rnd = rockRandom(x, z);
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
    const tall = 0.55 + rnd() * 0.35;
    g.scale(size * (0.9 + rnd() * 0.25), size * tall, size * (0.85 + rnd() * 0.25));
    g.rotateY(rnd() * Math.PI * 2);
    g.translate(x, size * tall * 0.45 - 0.12, z);
    g.deleteAttribute("uv");
    g.computeVertexNormals();
    const shade = new THREE.Color().copy(ROCK_DARK).lerp(ROCK_LIGHT, rnd() * 0.7);
    const top = new THREE.Color().copy(shade).lerp(ROCK_MOSS, islandZoneAt(x, z, terrain.shape) === "grass" ? 0.45 : 0.12);
    const colors = new Float32Array(pos.count * 3);
    const normals = g.getAttribute("normal") as THREE.BufferAttribute;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      // 위를 보는 면은 이끼·밝은 빛, 옆·아래는 어둡게
      c.copy(shade).lerp(top, Math.max(0, normals.getY(i)));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(g);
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

/** 강·연못 물, 둑, 다리·부두, 바위를 짓는다. uniforms는 바다 유니폼(같은 객체를 함께 써 바다 update가 물도 움직인다). */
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
    const bank = new THREE.Mesh(
      bankGeometry(terrain),
      new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    );
    bank.position.y = BANK_Y;
    bank.renderOrder = -1.5;
    add(bank, "village-water-bank");
    const water = new THREE.Mesh(
      waterGeometry(terrain),
      new THREE.ShaderMaterial({
        name: "village-water",
        uniforms,
        vertexShader: WATER_VERTEX,
        fragmentShader: WATER_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true
      })
    );
    water.position.y = WATER_Y;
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
