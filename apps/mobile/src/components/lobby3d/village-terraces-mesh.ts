import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import type { TerrainModule } from "@/lib/lobby3d/village-terraces";
import { terraceWaterPieces, type TerraceWaterPiece } from "@/lib/lobby3d/village-terrace-water";
import { WATER_SURFACE_Y, BED_DEEP_Y, BED_EDGE_Y, LEDGE_Y, basinY, carveAt, waterColumn, waterSurfaceY } from "@/lib/lobby3d/village-water-depth";
import { wetHex, type VillageSurfaceState } from "@/lib/lobby3d/village-surface";
import { occlusionCapsuleA, occlusionCapsuleB, occlusionView, stepOcclusionFade, terraceWallOcclusionGoal, type BoxLike } from "@/lib/lobby3d/occlusion-dither";
import { occlusionFadeUniform, type OcclusionFadeUniform } from "@/lib/lobby3d/occlusion-dither-shader";
import { earthWallPatch } from "./earth-wall-shader";
import { BED_STATIONS, FLOW_SPEED, TURF_LIP_PROFILE, WATER_FRAGMENT, WATER_VERTEX, bedColor } from "./village-water";

// 3단 지형 키트(2026-12-08, terrain-cliff-v1 GLB 8종 + 수로·샘머리 조각 2종)를 마을에 그린다.
// - 배치: compileTerraces().instances(절벽·모서리·채움·폭포·물웅덩이·비탈)와 terraceWaterPieces(수로·샘머리·강 합류)를 칸마다 돌려(y축) 놓고,
//   재질 이름(terrain_*)마다 꼭짓점을 세계 좌표로 구워 한 판으로 합친다(정적 병합: 재질 하나 = 그리기 1번).
// - 불투명: terrain_turf_top(풀밭과 같은 세계 XZ 무늬·계절·젖음·눈), terrain_turf_lip(꼭짓점 그늘 + 같은 무늬·색), terrain_earth·terrain_rim
//   (흙벽 셰이더 full: 꼭짓점 이끼·바위·물 밑 바닥 색은 살리고 흙빛만 흙벽 질감으로), terrain_timber·terrain_stone(꼭짓점 색, 비에 젖은 톤), terrain_foam(물 시계로 출렁임).
// - 반투명(불투명 뒤에 그린다, 깊이 쓰지 않음, 곡률 WORLD_CURVE_DROP 꼭짓점 셰이더에서 한 번): terrain_water_surface는 강·연못과 같은 물 셰이더
//   (꼭짓점 알파를 물가 거리·물기둥으로 바꿔 넣는다: 시간대·날씨·하늘 반사·노을 금빛이 같다), terrain_water_sheet(폭포 커튼)는 V(0 턱 → 1 발치)로 흐르는 결.
// - 1단 수로 끝이 강 줄기와 만나는 칸은 강 합류 조각(river-inlet): 키트 단면(웅덩이 출구와 같은 40점)에서 강 첫 단면(물가 거리 자리)으로 바꿔 잇는다.
// - 가림 디더: 절벽 벽(terrain_earth·terrain_turf_lip)만 건물과 같은 디더(시선 원뿔 안)로 옅어진다. 밟고 선 바닥(turf_top)·물은 옅어지지 않는다.

export type TerrainKitPart = TerrainModule | "water-channel" | "spring-head";

/** 불러오는 차례(terrainKitAssets와 같다). */
export const TERRAIN_KIT_PARTS: readonly TerrainKitPart[] = [
  "cliff-straight",
  "cliff-corner-outer",
  "cliff-corner-inner",
  "cliff-plateau-fill",
  "cliff-waterfall",
  "waterfall-pool-connector",
  "incline-timber",
  "incline-stone",
  "water-channel",
  "spring-head"
];

let kitAssets: string[] | null = null;

/** 지형 키트 모델 파일(늘 같은 배열이라 useLoader의 키가 같다). 처음 부를 때 require한다. */
export function terrainKitAssets(): string[] {
  /* eslint-disable @typescript-eslint/no-require-imports */
  kitAssets ??= [
    require("../../../assets/models/terrain/cliff-straight.glb"),
    require("../../../assets/models/terrain/cliff-corner-outer.glb"),
    require("../../../assets/models/terrain/cliff-corner-inner.glb"),
    require("../../../assets/models/terrain/cliff-plateau-fill.glb"),
    require("../../../assets/models/terrain/cliff-waterfall.glb"),
    require("../../../assets/models/terrain/waterfall-pool-connector.glb"),
    require("../../../assets/models/terrain/incline-timber.glb"),
    require("../../../assets/models/terrain/incline-stone.glb"),
    require("../../../assets/models/terrain/water-channel.glb"),
    require("../../../assets/models/terrain/spring-head.glb")
  ];
  /* eslint-enable @typescript-eslint/no-require-imports */
  return kitAssets;
}

/** 불러온 모델(TERRAIN_KIT_PARTS 차례)을 조각 이름으로. 못 읽은 것은 빠진다. */
export function terrainKitSources(gltfs: readonly (Pick<GLTF, "scene"> | undefined | null)[]): Map<TerrainKitPart, THREE.Object3D> {
  const sources = new Map<TerrainKitPart, THREE.Object3D>();
  TERRAIN_KIT_PARTS.forEach((part, i) => {
    const scene = gltfs[i]?.scene;
    if (scene) sources.set(part, scene);
  });
  return sources;
}

export const TERRAIN_MATERIALS = [
  "terrain_turf_top",
  "terrain_turf_lip",
  "terrain_earth",
  "terrain_rim",
  "terrain_timber",
  "terrain_stone",
  "terrain_foam",
  "terrain_water_surface",
  "terrain_water_sheet"
] as const;
export type TerrainMaterialName = (typeof TERRAIN_MATERIALS)[number];
const WATER_MATERIALS: readonly string[] = ["terrain_water_surface", "terrain_water_sheet"];

export interface KitPlacement {
  part: TerrainKitPart | "river-inlet";
  position: { x: number; y: number; z: number };
  rotationY: number;
}

// ---------- 키트 물 수면: 꼭짓점 알파 → 물가 거리·물기둥 ----------

/** 키트 수면 꼭짓점 알파: 물가 0.20 → 가운데 0.82(water_rgba: 0.20 + 0.62 · smoothstep(0.03, 0.58, 물가 거리)). */
const WATER_ALPHA_BANK = 0.2;
const WATER_ALPHA_SPAN = 0.62;
/** 키트 단면 반폭(물가 = 0.75). */
const CHANNEL_HALF = 0.75;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** 키트 수면 꼭짓점 알파 → 물 셰이더가 쓰는 물가 거리(물가 0.03 ~ 가운데 0.75). smoothstep을 거꾸로 푼다. */
export function kitWaterDepth(alpha: number): number {
  const s = clamp01((alpha - WATER_ALPHA_BANK) / WATER_ALPHA_SPAN);
  const t = 0.5 - Math.sin(Math.asin(1 - 2 * s) / 3);
  return 0.03 + (CHANNEL_HALF - 0.03) * t;
}

/** 키트 단면의 물 밑(물가 0.75 → 가운데 0)과 흙벽(0.83 → 0.75) 점 (|x|, y - 단 높이). 웅덩이 출구·수로·폭포 수로 뒤끝이 모두 이 단면이다. */
export const KIT_SECTION: readonly (readonly [number, number])[] = [
  [0.83, -0.1],
  [0.815, -0.375],
  [0.785, -0.65],
  [0.75, WATER_SURFACE_Y],
  [0.71, LEDGE_Y],
  [0.62, -0.95],
  [0.56, -1.2],
  [0.5, BED_EDGE_Y],
  [0.26, -1.485],
  [0, BED_DEEP_Y]
];
/** 잔디 처마(턱) 단면과 꼭짓점 밝기: 위 1.0 → 앞 0.93 → 밑면 0.84. */
const KIT_LIP: readonly (readonly [number, number, number])[] = [
  [0.78, 0, 1],
  [0.755, -0.012, 0.98],
  [0.75, -0.04, 0.93],
  [0.75, -0.085, 0.93],
  [0.765, -0.1, 0.86],
  [0.83, -0.1, 0.84]
];

/** 키트 단면 높이(|x|에서, 물 밑 부분). */
function kitSectionY(ax: number): number {
  for (let i = 0; i < KIT_SECTION.length - 1; i += 1) {
    const [x0, y0] = KIT_SECTION[i];
    const [x1, y1] = KIT_SECTION[i + 1];
    if (ax <= x0 && ax >= x1) return x0 === x1 ? y1 : y0 + ((ax - x0) / (x1 - x0)) * (y1 - y0);
  }
  return ax > KIT_SECTION[0][0] ? KIT_SECTION[0][1] : KIT_SECTION[KIT_SECTION.length - 1][1];
}

/** 키트 물기둥(수면 -0.75에서 단면 바닥까지): 물가 거리 depth. */
export function kitWaterColumn(depth: number): number {
  return Math.max(0, WATER_SURFACE_Y - kitSectionY(Math.max(0, CHANNEL_HALF - depth)));
}

const kitWaterAlpha = (depth: number) => WATER_ALPHA_BANK + WATER_ALPHA_SPAN * smooth(0.03, 0.58, depth);
const kitFlowSpeed = (depth: number) => FLOW_SPEED * (0.4 + 0.6 * clamp01(depth / CHANNEL_HALF));

// ---------- 정적 병합 ----------

interface Bucket {
  bankLevel: number[];
  pos: number[];
  nor: number[];
  col: number[];
  uv: number[];
  index: number[];
  depth: number[];
  column: number[];
  flow: number[];
}

const newBucket = (): Bucket => ({ bankLevel: [], pos: [], nor: [], col: [], uv: [], index: [], depth: [], column: [], flow: [] });

/** 재질 이름별 합친 판(세계 좌표). 물 수면은 물 셰이더 속성(depth·flow·column·seaward·carve·pile), 폭포 커튼은 sheetColor·sheetUv를 단다. */
export function mergeTerrainKit(sources: ReadonlyMap<string, THREE.Object3D>, placements: readonly KitPlacement[]): Map<TerrainMaterialName, THREE.BufferGeometry> {
  const buckets = new Map<string, Bucket>();
  const placementMatrix = new THREE.Matrix4();
  const matrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const p of placements) {
    const source = sources.get(p.part);
    if (!source) continue;
    placementMatrix.makeRotationY(p.rotationY).setPosition(p.position.x, p.position.y, p.position.z);
    const flowX = Math.sin(p.rotationY);
    const flowZ = Math.cos(p.rotationY);
    source.updateMatrixWorld(true);
    source.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? "";
      if (!(TERRAIN_MATERIALS as readonly string[]).includes(name)) return;
      let b = buckets.get(name);
      if (!b) buckets.set(name, (b = newBucket()));
      matrix.multiplyMatrices(placementMatrix, mesh.matrixWorld);
      normalMatrix.getNormalMatrix(matrix);
      const g = mesh.geometry;
      const position = g.getAttribute("position");
      const normal = g.getAttribute("normal");
      const color = g.getAttribute("color");
      const uv = g.getAttribute("uv");
      const depth = g.getAttribute("depth");
      const column = g.getAttribute("column");
      const flow = g.getAttribute("flow");
      const base = b.pos.length / 3;
      for (let i = 0; i < position.count; i += 1) {
        v.fromBufferAttribute(position, i).applyMatrix4(matrix);
        b.pos.push(v.x, v.y, v.z);
        if (name === "terrain_rim" || name === "terrain_earth") {
          const upperChannel = p.part === "cliff-waterfall" || p.part === "spring-head";
          b.bankLevel.push(p.position.y + (upperChannel ? 2 : 0));
        }
        if (normal) n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
        else n.set(0, 1, 0);
        b.nor.push(n.x, n.y, n.z);
        const r = color ? color.getX(i) : 1;
        const gg = color ? color.getY(i) : 1;
        const bb = color ? color.getZ(i) : 1;
        const a = color && color.itemSize === 4 ? color.getW(i) : 1;
        b.col.push(r, gg, bb, a);
        b.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
        if (name === "terrain_water_surface") {
          const d = depth ? depth.getX(i) : kitWaterDepth(a);
          b.depth.push(d);
          b.column.push(column ? column.getX(i) : kitWaterColumn(d));
          const speed = flow ? flow.getX(i) : kitFlowSpeed(d);
          b.flow.push(flowX * speed, flowZ * speed);
        }
      }
      const index = g.getIndex();
      if (index) for (let i = 0; i < index.count; i += 1) b.index.push(base + index.getX(i));
      else for (let i = 0; i < position.count; i += 1) b.index.push(base + i);
    });
  }
  const out = new Map<TerrainMaterialName, THREE.BufferGeometry>();
  for (const name of TERRAIN_MATERIALS) {
    const b = buckets.get(name);
    if (!b || b.index.length === 0) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
    if (b.bankLevel.length) g.setAttribute("bankLevel", new THREE.Float32BufferAttribute(b.bankLevel, 1));
    const count = b.pos.length / 3;
    if (name === "terrain_water_surface") {
      g.setAttribute("depth", new THREE.Float32BufferAttribute(b.depth, 1));
      g.setAttribute("column", new THREE.Float32BufferAttribute(b.column, 1));
      g.setAttribute("flow", new THREE.Float32BufferAttribute(b.flow, 2));
      g.setAttribute("seaward", new THREE.Float32BufferAttribute(new Float32Array(count).fill(1), 1));
      g.setAttribute("carve", new THREE.Float32BufferAttribute(new Float32Array(count).fill(1), 1));
      g.setAttribute("pile", new THREE.Float32BufferAttribute(new Float32Array(count).fill(1), 1));
    } else if (name === "terrain_water_sheet") {
      g.setAttribute("sheetColor", new THREE.Float32BufferAttribute(b.col, 4));
      g.setAttribute("sheetUv", new THREE.Float32BufferAttribute(b.uv, 2));
    } else {
      g.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3));
      const rgb = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        rgb[i * 3] = b.col[i * 4];
        rgb[i * 3 + 1] = b.col[i * 4 + 1];
        rgb[i * 3 + 2] = b.col[i * 4 + 2];
      }
      g.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
    }
    g.setIndex(b.index);
    g.computeBoundingSphere();
    out.set(name, g);
  }
  return out;
}

// ---------- 강 합류 조각(1단 수로 → 강) ----------

type Pt = readonly [number, number];

/** 꺾은선 둘을 같은 점 수로: 두 꺾은선 꼭짓점의 길이 비율을 모두 넣어 양 끝 모양이 그대로 남는다. */
export function alignPolylines(a: readonly Pt[], b: readonly Pt[]): { a: Pt[]; b: Pt[]; params: number[] } {
  const cumulative = (pts: readonly Pt[]) => {
    const out = [0];
    for (let i = 1; i < pts.length; i += 1) out.push(out[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = out[out.length - 1] || 1;
    return out.map((v) => v / total);
  };
  const ca = cumulative(a);
  const cb = cumulative(b);
  const params = [...ca, ...cb].sort((x, y) => x - y).filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-4);
  const at = (pts: readonly Pt[], c: number[], t: number): Pt => {
    for (let i = 0; i < c.length - 1; i += 1) {
      if (t <= c[i + 1] + 1e-9) {
        const k = c[i + 1] - c[i] > 1e-9 ? (t - c[i]) / (c[i + 1] - c[i]) : 0;
        return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
      }
    }
    return pts[pts.length - 1];
  };
  return { a: params.map((t) => at(a, ca, t)), b: params.map((t) => at(b, cb, t)), params };
}

/** 키트 단면 흙벽·물 밑 바닥 색(꼭짓점 색, 선형): 마른 흙 → 젖은 띠 → 물가 모래 턱 → 청회색 → 가운데 짙은 남청. */
function kitBedColor(y: number, out: THREE.Color): THREE.Color {
  const dry = new THREE.Color(0x9a7d58);
  const wet = new THREE.Color(0x5a4734);
  const sand = new THREE.Color(0x8f7b58);
  const slate = new THREE.Color(0x163d52);
  const abyss = new THREE.Color(0x0f2a3d);
  if (y >= -0.65) return out.copy(dry);
  if (y >= WATER_SURFACE_Y) return out.copy(wet);
  if (y >= -0.95) return out.copy(wet).lerp(sand, smooth(WATER_SURFACE_Y, LEDGE_Y, y));
  if (y >= BED_EDGE_Y) return out.copy(sand).lerp(slate, smooth(-0.95, BED_EDGE_Y, y));
  return out.copy(slate).lerp(abyss, smooth(BED_EDGE_Y, BED_DEEP_Y, y));
}

const INLET_ROWS = 9;
/** 합류 조각 수면 꼭짓점 열(웅덩이 출구 SHEET_X와 같은 0.125칸 간격 13열). */
const INLET_WATER_COLUMNS = 13;
/** 강 물 판이 물가 밖으로 더 덮는 거리(village-water WATER_EDGE_PAD). */
const RIVER_WATER_PAD = 0.12;

/**
 * 강 합류 조각(조각 자리 좌표: 흐름 +z, z -1 웅덩이 출구 → +1 강 첫 단면, 단 높이 0). 위 끝은 키트 단면 그대로, 아래 끝은 강의 첫 단면
 * (잔디 처마 TURF_LIP_PROFILE, 파인 바닥 BED_STATIONS, 물가 거리 hw)과 같은 점이고 그 사이는 부드럽게 바뀐다. 재질 이름별 메시를 담은 묶음.
 */
export function riverInletModel(hw: number, carve = 1): THREE.Group {
  const group = new THREE.Group();
  group.name = "river-inlet";
  const bedRiver: Pt[] = [];
  const bedRiverColor: THREE.Color[] = [];
  for (const d of BED_STATIONS) {
    if (d >= hw) break;
    bedRiver.push([hw - d, basinY(d, carve)]);
    bedRiverColor.push(bedColor(d, false, new THREE.Color()));
  }
  bedRiver.push([0, basinY(hw, carve)]);
  bedRiverColor.push(bedColor(hw, false, new THREE.Color()));
  const lipRiver = TURF_LIP_PROFILE.slice(1).map(([d, y, shade]) => [hw - d, y, shade] as const);
  const rows = Array.from({ length: INLET_ROWS }, (_, i) => -1 + (2 * i) / (INLET_ROWS - 1));
  const blend = (z: number) => smooth(0, 1, (z + 1) / 2);
  const colorAt = (pts: readonly Pt[], colors: readonly THREE.Color[], t: number, out: THREE.Color) => {
    const c = [0];
    for (let i = 1; i < pts.length; i += 1) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = c[c.length - 1] || 1;
    for (let i = 0; i < c.length - 1; i += 1) {
      if (t * total <= c[i + 1] + 1e-9) return out.copy(colors[i]).lerp(colors[i + 1], c[i + 1] > c[i] ? (t * total - c[i]) / (c[i + 1] - c[i]) : 0);
    }
    return out.copy(colors[colors.length - 1]);
  };
  // 한쪽(오른쪽, +x) 단면 띠를 양쪽에 짓는다. 단면 점은 바깥 → 안쪽 차례(위가 앞면이 되게 감는다)
  const strip = (name: string, a: readonly Pt[], b: readonly Pt[], colorA: (t: number, out: THREE.Color) => THREE.Color, colorB: (t: number, out: THREE.Color) => THREE.Color) => {
    const { a: pa, b: pb, params } = alignPolylines(a, b);
    const pos: number[] = [];
    const col: number[] = [];
    const index: number[] = [];
    const ca = new THREE.Color();
    const cb = new THREE.Color();
    const cols = pa.length;
    for (const side of [1, -1]) {
      const start = pos.length / 3;
      for (const z of rows) {
        const k = blend(z);
        for (let i = 0; i < cols; i += 1) {
          pos.push(side * (pa[i][0] + (pb[i][0] - pa[i][0]) * k), pa[i][1] + (pb[i][1] - pa[i][1]) * k, z);
          colorA(params[i], ca);
          colorB(params[i], cb);
          ca.lerp(cb, k);
          col.push(ca.r, ca.g, ca.b);
        }
      }
      for (let r = 0; r < rows.length - 1; r += 1) {
        for (let i = 0; i < cols - 1; i += 1) {
          const v00 = start + r * cols + i;
          const v01 = v00 + 1;
          const v10 = v00 + cols;
          const v11 = v10 + 1;
          if (side > 0) index.push(v00, v01, v10, v01, v11, v10);
          else index.push(v00, v10, v01, v01, v10, v11);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name }));
    mesh.name = name;
    group.add(mesh);
  };
  const white = (_: number, out: THREE.Color) => out.setRGB(1, 1, 1);
  // 잔디 윗면: 키트 테두리(0 높이, 1.00 → 0.78)에서 풀밭 높이(-0.02, 1.00 → 처마 머리 hw + 0.17)로
  strip("terrain_turf_top", [[1, 0], [0.78, 0]], [[1, -0.02], [lipRiver[0][0], -0.02]], white, white);
  const lipShade = (pts: readonly (readonly [number, number, number])[]) => (t: number, out: THREE.Color) =>
    colorAt(pts.map(([x, y]) => [x, y] as const), pts.map(([, , s]) => new THREE.Color(s, s, s)), t, out);
  strip("terrain_turf_lip", KIT_LIP.map(([x, y]) => [x, y] as const), lipRiver.map(([x, y]) => [x, y] as const), lipShade(KIT_LIP), lipShade(lipRiver));
  const kitColors = KIT_SECTION.map(([, y]) => kitBedColor(y, new THREE.Color()));
  strip("terrain_rim", KIT_SECTION, bedRiver, (t, out) => colorAt(KIT_SECTION, kitColors, t, out), (t, out) => colorAt(bedRiver, bedRiverColor, t, out));
  // 칸 옆 테두리(풀밭 판 -0.02와의 턱을 숨기는 치마)
  strip("terrain_turf_lip", [[1, -0.06], [1, 0]], [[1, -0.06], [1, -0.02]], (_, out) => out.setScalar(0.85), (_, out) => out.setScalar(0.85));
  // 수면: 웅덩이 출구 13열(키트 물가 거리·물기둥)에서 강 첫 단면(물 판이 물가 밖으로 0.12 더 덮는다)으로
  const pos: number[] = [];
  const depth: number[] = [];
  const column: number[] = [];
  const flow: number[] = [];
  const index: number[] = [];
  const riverY = waterSurfaceY(carve);
  for (const z of rows) {
    const k = blend(z);
    const half = CHANNEL_HALF + (hw + RIVER_WATER_PAD - CHANNEL_HALF) * k;
    for (let i = 0; i < INLET_WATER_COLUMNS; i += 1) {
      const u = -1 + (2 * i) / (INLET_WATER_COLUMNS - 1);
      const kitDepth = kitWaterDepth(kitWaterAlpha(CHANNEL_HALF * (1 - Math.abs(u))));
      const riverDepth = hw - Math.abs(u) * half;
      const d = kitDepth + (riverDepth - kitDepth) * k;
      pos.push(u * half, WATER_SURFACE_Y + (riverY - WATER_SURFACE_Y) * k, z);
      depth.push(d);
      column.push(kitWaterColumn(kitDepth) + (waterColumn(riverDepth, carve) - kitWaterColumn(kitDepth)) * k);
      const across = (u * half) / (hw || 1);
      flow.push(kitFlowSpeed(kitDepth) + (FLOW_SPEED * (1 - 0.6 * Math.min(1, across * across)) - kitFlowSpeed(kitDepth)) * k);
    }
  }
  for (let r = 0; r < rows.length - 1; r += 1) {
    for (let i = 0; i < INLET_WATER_COLUMNS - 1; i += 1) {
      const v00 = r * INLET_WATER_COLUMNS + i;
      index.push(v00, v00 + INLET_WATER_COLUMNS, v00 + 1, v00 + 1, v00 + INLET_WATER_COLUMNS, v00 + INLET_WATER_COLUMNS + 1);
    }
  }
  const water = new THREE.BufferGeometry();
  water.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  water.setAttribute("depth", new THREE.Float32BufferAttribute(depth, 1));
  water.setAttribute("column", new THREE.Float32BufferAttribute(column, 1));
  water.setAttribute("flow", new THREE.Float32BufferAttribute(flow, 1));
  water.setIndex(index);
  const surface = new THREE.Mesh(water, new THREE.MeshBasicMaterial({ name: "terrain_water_surface" }));
  surface.name = "terrain_water_surface";
  group.add(surface);
  return group;
}

/** compileTerraces 배치와 물길 마감 조각을 합친 배치 목록. */
export function terraceKitPlacements(terrain: IslandTerrain): { placements: KitPlacement[]; pieces: TerraceWaterPiece[] } {
  const terraces = terrain.terraces;
  if (!terraces) return { placements: [], pieces: [] };
  const pieces = terraceWaterPieces(terraces, terrain.rivers.map((line) => line.samples[0]).filter(Boolean));
  const placements: KitPlacement[] = [
    ...terraces.instances.map((i) => ({ part: i.module, position: i.position, rotationY: i.rotationY })),
    ...pieces.map((p) => ({ part: p.kind, position: p.position, rotationY: p.rotationY }))
  ];
  return { placements, pieces };
}

// ---------- 재질 ----------

type Compile = THREE.Material["onBeforeCompile"];
type CompileShader = Parameters<Compile>[0];

/** 절벽 벽 가림 디더: 건물 디더와 같은 셰이더 조각(occlusion-dither-shader)·같은 시선 원뿔, 남길 비율은 절벽 벽 전체가 함께 쓴다. */
function wallDither(shader: CompileShader, fade: OcclusionFadeUniform) {
  shader.uniforms.occlusionFade = fade;
  shader.uniforms.occlusionWholeFade = fade.whole;
  shader.uniforms.occlusionCapsuleA = { value: occlusionCapsuleA };
  shader.uniforms.occlusionCapsuleB = { value: occlusionCapsuleB };
}

/**
 * 풀밭 무늬를 받을 지형 잔디 재질(윗면 turf_top·처마 turf_lip). 풀밭 땅 꾸밈(VillageGround)이 userData.groundPatch(셰이더 고침)와
 * userData.groundKey(맨땅/눈 프로그램 열쇠)를 넣고 needsUpdate한다. fade를 주면 절벽 벽 디더도 단다. 땅 구멍은 달지 않는다(키트 테두리가 구멍 위에 있다).
 */
export function terraceTurfMaterial(name: "terrain_turf_top" | "terrain_turf_lip", fade?: OcclusionFadeUniform): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color: 0x8cc76a, vertexColors: name === "terrain_turf_lip" });
  material.name = name;
  if (fade) (material as THREE.MeshLambertMaterial & { defines: Record<string, string> }).defines = { OCCLUSION_DITHER: "" };
  material.onBeforeCompile = function terraceTurfCompile(this: THREE.Material, shader) {
    (this.userData.groundPatch as ((s: CompileShader) => void) | undefined)?.(shader);
    if (fade) wallDither(shader, fade);
  };
  material.customProgramCacheKey = function terraceTurfKey(this: THREE.Material) {
    const ground = (this.userData.groundKey as (() => string) | undefined)?.() ?? "plain";
    return `village-${name}-${ground}${fade ? "|occlusion-dither" : ""}`;
  };
  return material;
}

/** 흙벽(full) 재질: 꼭짓점 색 Lambert + 흙벽 질감(비 젖음은 바다 유니폼 uEarthWet). fade를 주면 절벽 벽 디더. */
function earthMaterial(name: string, sea: Record<string, THREE.IUniform>, fade?: OcclusionFadeUniform): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.name = name;
  if (fade) (material as THREE.MeshLambertMaterial & { defines: Record<string, string> }).defines = { OCCLUSION_DITHER: "" };
  material.onBeforeCompile = (shader) => {
    earthWallPatch(shader, { uEarthWet: sea.uEarthWet as THREE.IUniform<number>, uEarthWaterY: sea.uEarthWaterY as THREE.IUniform<number> }, { full: true });
    if (fade) wallDither(shader, fade);
  };
  material.customProgramCacheKey = () => `village-${name}-earth-full${fade ? "|occlusion-dither" : ""}`;
  return material;
}

/** 물 시계(바다 주기 120초)에 맞춘 각속도: 주기에 정수 바퀴라 시간을 되감아도 이어진다. */
const FOAM_RATE = ((Math.PI * 2 * 40) / 120).toFixed(8);

/** 입체 포말: 꼭짓점 색 Lambert, 물 시계로 살짝 오르내리며 부푼다(조각마다 자리 따라 어긋난다). */
function foamMaterial(sea: Record<string, THREE.IUniform>): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.name = "terrain_foam";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sea.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
  {
    float foamPhase = uTime * ${FOAM_RATE} + position.x * 3.1 + position.z * 2.3;
    transformed.y += 0.012 * sin(foamPhase);
    transformed.xz += normal.xz * 0.008 * sin(foamPhase * 0.5 + 1.3);
  }`
      );
  };
  material.customProgramCacheKey = () => "village-terrain-foam";
  return material;
}

/** 폭포 커튼 꼭짓점 셰이더: 꼭짓점 색(RGBA)·uv를 넘기고 곡률을 한 번 내린다. */
export const WATERFALL_VERTEX = `
attribute vec4 sheetColor;
attribute vec2 sheetUv;
varying vec4 vSheetColor;
varying vec2 vSheetUv;
#include <common>
#include <fog_pars_vertex>
void main() {
  vSheetColor = sheetColor;
  vSheetUv = sheetUv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  world.y -= WORLD_CURVE_DROP( world );
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/** 흐름 박자(초): 바다 주기 120초를 나누어 떨어져 시간을 되감아도 이어진다. */
const FALL_BEAT = 2;

/**
 * 폭포 커튼 조각 셰이더: V(0 턱 → 1 발치)로 흘러내리는 흰 결·물빛 줄무늬(두 박자 흐름 지도), 턱과 발치는 더 하얗고 짙다.
 * 뒤 젖은 바위는 꼭짓점 알파 줄 사이로 비친다. 하루의 때·날씨(uLight·uSky·uWarm 노을 금빛·uSunColor)는 강 물과 같은 바다 유니폼을 쓴다.
 */
export const WATERFALL_FRAGMENT = `
uniform float uTime;
uniform vec3 uFoam;
uniform vec3 uSky;
uniform vec3 uSunColor;
uniform float uLight;
uniform float uWarm;
uniform float uRain;
varying vec4 vSheetColor;
varying vec2 vSheetUv;
#include <common>
#include <fog_pars_fragment>
float fallHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fallNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fallHash(i), fallHash(i + vec2(1.0, 0.0)), f.x), mix(fallHash(i + vec2(0.0, 1.0)), fallHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// 흐름 지도: 두 박자로 어긋난 잡음을 V 쪽으로 밀며 섞는다(박자가 넘어갈 때 튀지 않는다)
float fallFlow(vec2 p, float speed) {
  float beat = uTime / ${FALL_BEAT.toFixed(1)};
  float ph0 = fract(beat);
  float ph1 = fract(beat + 0.5);
  float n0 = fallNoise(p - vec2(0.0, ph0 * ${FALL_BEAT.toFixed(1)} * speed));
  float n1 = fallNoise(p - vec2(0.0, ph1 * ${FALL_BEAT.toFixed(1)} * speed) + 17.3);
  return mix(n0, n1, abs(1.0 - 2.0 * ph0));
}
void main() {
  float u = vSheetUv.x;
  float v = vSheetUv.y;
  vec2 p = vec2(u * 14.0, v * 4.0);
  float fast = fallFlow(p, 3.2);
  float fine = fallFlow(vec2(u * 37.0 + 3.7, v * 9.0), 6.5);
  float streak = smoothstep(0.52, 0.86, fast * 0.65 + fine * 0.35);
  float sheen = smoothstep(0.72, 0.95, fallFlow(vec2(u * 7.0 + 1.3, v * 1.8), 1.6));
  float lip = 1.0 - smoothstep(0.0, 0.12, v);
  float toe = smoothstep(0.8, 1.0, v);
  vec3 col = mix(vSheetColor.rgb, uFoam, clamp(streak * 0.55 + sheen * 0.2 + lip * 0.25 + toe * 0.45, 0.0, 1.0));
  col *= uLight;
  col = mix(col, uSky * uLight, 0.12);
  col += uSunColor * uWarm * (0.1 + 0.3 * streak);
  col *= 1.0 - 0.12 * uRain;
  float alpha = clamp(vSheetColor.a * (0.78 + 0.4 * streak + 0.15 * sheen) + toe * 0.12 + lip * 0.08, 0.0, 0.96);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// ---------- 짓기 ----------

export interface VillageTerracesInput {
  terrain: IslandTerrain;
  sources: ReadonlyMap<string, THREE.Object3D>;
  /** 바다·강 유니폼(물 시계·하루의 때·날씨·곡률·흙벽 젖음). */
  seaUniforms: Record<string, THREE.IUniform>;
  /** 풀밭 무늬를 받는 지형 잔디 재질(terraceTurfMaterial). 처마는 절벽 벽 디더를 단 것이어야 한다. */
  turfTop: THREE.MeshLambertMaterial;
  turfLip: THREE.MeshLambertMaterial;
  /** turfLip에 단 절벽 벽 디더 값(흙벽도 같은 값을 쓴다). */
  wallFade: OcclusionFadeUniform;
}

export interface VillageTerraces {
  group: THREE.Group;
  /** 재질 이름별 메시(테스트·확인용). */
  meshes: ReadonlyMap<TerrainMaterialName, THREE.Mesh>;
  wallFade: OcclusionFadeUniform;
  wallBoxes: readonly BoxLike[];
  setSurface(surface: VillageSurfaceState): void;
  /** 매 프레임: 절벽 벽 가림 디더를 목표로 옮긴다. */
  update(delta: number): void;
  dispose(): void;
}

/** 지형 키트 메시(재질마다 하나)를 짓는다. 지형이 없거나 조각이 하나도 없으면 빈 묶음이다. */
export function buildVillageTerraces({ terrain, sources, seaUniforms, turfTop, turfLip, wallFade }: VillageTerracesInput): VillageTerraces {
  const group = new THREE.Group();
  group.name = "village-terraces";
  const { placements, pieces } = terraceKitPlacements(terrain);
  const allSources = new Map<string, THREE.Object3D>(sources);
  const inlet = pieces.find((p) => p.kind === "river-inlet");
  if (inlet) {
    const edge = { x: inlet.position.x + Math.sin(inlet.rotationY), z: inlet.position.z + Math.cos(inlet.rotationY) };
    const start = terrain.rivers.find((line) => line.samples[0] && Math.hypot(line.samples[0].x - edge.x, line.samples[0].z - edge.z) < 0.35)?.samples[0];
    allSources.set("river-inlet", riverInletModel(start?.hw ?? CHANNEL_HALF, carveAt(terrain, edge.x, edge.z)));
  }
  const geometries = mergeTerrainKit(allSources, placements);
  const owned: THREE.Material[] = [];
  const own = <T extends THREE.Material>(m: T) => {
    owned.push(m);
    return m;
  };
  const timber = own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  timber.name = "terrain_timber";
  const stone = own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  stone.name = "terrain_stone";
  const materials: Record<TerrainMaterialName, THREE.Material> = {
    terrain_turf_top: turfTop,
    terrain_turf_lip: turfLip,
    terrain_earth: own(earthMaterial("terrain_earth", seaUniforms, wallFade)),
    terrain_rim: own(earthMaterial("terrain_rim", seaUniforms)),
    terrain_timber: timber,
    terrain_stone: stone,
    terrain_foam: own(foamMaterial(seaUniforms)),
    terrain_water_surface: own(
      new THREE.ShaderMaterial({
        name: "terrain_water_surface",
        uniforms: seaUniforms,
        vertexShader: WATER_VERTEX,
        fragmentShader: WATER_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true
      })
    ),
    terrain_water_sheet: own(
      new THREE.ShaderMaterial({
        name: "terrain_water_sheet",
        uniforms: seaUniforms,
        vertexShader: WATERFALL_VERTEX,
        fragmentShader: WATERFALL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true
      })
    )
  };
  const meshes = new Map<TerrainMaterialName, THREE.Mesh>();
  for (const [name, geometry] of geometries) {
    const mesh = new THREE.Mesh(geometry, materials[name]);
    mesh.name = `village-terraces-${name}`;
    mesh.raycast = () => {};
    // 물은 불투명 지형 뒤에(수면 → 폭포 커튼 차례로) 그린다
    if (WATER_MATERIALS.includes(name)) mesh.renderOrder = name === "terrain_water_sheet" ? 2 : 1;
    meshes.set(name, mesh);
    group.add(mesh);
  }
  const wallBoxes = terrain.terraces?.cliffWallBoxes.map(({ min, max }) => ({ min, max })) ?? [];
  let shownWet: boolean | null = null;
  return {
    group,
    meshes,
    wallFade,
    wallBoxes,
    setSurface(surface) {
      if (shownWet === surface.isWet) return;
      shownWet = surface.isWet;
      const tint = wetHex(0xffffff, surface.isWet);
      timber.color.setHex(tint);
      stone.color.setHex(tint);
    },
    update(delta) {
      if (wallBoxes.length === 0) return;
      const goal = terraceWallOcclusionGoal(occlusionView, wallBoxes, wallFade.value < 0.99);
      wallFade.value = stepOcclusionFade(wallFade.value, goal, delta);
    },
    dispose() {
      for (const g of geometries.values()) g.dispose();
      for (const m of owned) m.dispose();
      for (const source of allSources.values()) {
        if (source.name !== "river-inlet") continue;
        source.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        });
      }
    }
  };
}

/** 지형 잔디 재질 둘과 절벽 벽 디더 값(풀밭 판과 함께 짓는다). */
export function createTerraceTurf(): { turfTop: THREE.MeshLambertMaterial; turfLip: THREE.MeshLambertMaterial; wallFade: OcclusionFadeUniform } {
  const wallFade = occlusionFadeUniform();
  return { turfTop: terraceTurfMaterial("terrain_turf_top"), turfLip: terraceTurfMaterial("terrain_turf_lip", wallFade), wallFade };
}
