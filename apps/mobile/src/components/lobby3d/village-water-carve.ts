import * as THREE from "three";
import { CARVE_HOLE_DEPTH, carveHoleField } from "@/lib/lobby3d/village-water-depth";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { groundHoleDistance, groundHoleEdges, type GroundHoleEdges } from "@/lib/lobby3d/village-terrace-water";

// 땅 구멍(2026-12-08 물 깊이감): 강·연못 물가 안쪽은 풀밭·모래·길 판을 그리지 않아(discard) 그 밑의 파인 바닥(village-water)이 보인다.
// 물가 거리장을 작은 지도(0.5칸 한 점, 물 둘레 상자만)로 한 번 구워 두고, 땅 재질 조각 셰이더가 그 지도를 읽는다(깊이 그림 같은 추가 그리기는 없다).
// 물가 거리는 매끈해 선형 보간이 가장자리를 거의 그대로 따른다. 파인 판이 구멍보다 조금 더 넓게 땅 밑으로 뻗어 틈이 보이지 않는다.
// 3단 지형(2026-12-08): 1단 물웅덩이·수로 칸(compileTerraces().groundHoles)도 같은 지도에 칸 변까지의 거리로 굽는다.
// 키트 잔디 테두리 쪽 변은 0.08칸 안으로(테두리가 땅을 덮는다), 절벽 쪽 변은 절벽 발치 밑으로 0.1칸 넓히고, 이어진 구멍 칸끼리는 틈 없이 잇는다.

/** 지도 한 점이 덮는 칸. */
const TEXEL = 0.5;
/** 멀리 있는 점 묶음을 건너뛰는 묶음 크기(점). */
const BLOCK = 4;
/** 지도 상자가 물 둘레 밖으로 더 덮는 칸. */
const PAD = 2;

export interface WaterCarve {
  uniforms: {
    waterCarveMap: THREE.IUniform<THREE.DataTexture>;
    waterCarveMin: THREE.IUniform<THREE.Vector2>;
    waterCarveInvSize: THREE.IUniform<THREE.Vector2>;
  };
  dispose(): void;
}

/** 물 둘레 상자(칸): 강 표본·연못 타원·지형 구멍 칸. 물이 없으면 null. */
function waterBox(terrain: IslandTerrain, holes: readonly GroundHoleEdges[]): [number, number, number, number] | null {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  const grow = (x: number, z: number, r: number) => {
    x0 = Math.min(x0, x - r);
    z0 = Math.min(z0, z - r);
    x1 = Math.max(x1, x + r);
    z1 = Math.max(z1, z + r);
  };
  for (const line of terrain.rivers) for (const s of line.samples) grow(s.x, s.z, s.hw);
  const pond = terrain.spec.pond;
  if (pond) grow(pond.x, pond.z, Math.max(pond.rx, pond.rz));
  for (const { cell } of holes) grow(cell.x + 1, cell.z + 1, 1.5);
  return Number.isFinite(x0) ? [x0 - PAD, z0 - PAD, x1 + PAD, z1 + PAD] : null;
}

/** 구멍 지도(빨강 = (물가 거리 + 1) / 2, 파지 않는 곳 0)와 셰이더 값. 물이 없으면 null. */
export function buildWaterCarve(terrain: IslandTerrain | null | undefined): WaterCarve | null {
  if (!terrain) return null;
  const holes = groundHoleEdges(terrain.terraces);
  const box = waterBox(terrain, holes);
  if (!box) return null;
  const width = Math.ceil((box[2] - box[0]) / TEXEL);
  const height = Math.ceil((box[3] - box[1]) / TEXEL);
  const data = new Uint8Array(width * height * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  // 물가 거리는 1칸 움직일 때 1칸보다 많이 변하지 않는다: BLOCK×BLOCK 점 묶음 가운데가 물에서 충분히 멀면 묶음 전체가 구멍 밖(0)이라 재지 않는다
  for (let bj = 0; bj < height; bj += BLOCK) {
    for (let bi = 0; bi < width; bi += BLOCK) {
      const cx = box[0] + (bi + BLOCK / 2) * TEXEL;
      const cz = box[1] + (bj + BLOCK / 2) * TEXEL;
      if (terrain.waterDepth(cx, cz) < CARVE_HOLE_DEPTH - 0.5 - BLOCK * TEXEL * Math.SQRT1_2) continue;
      for (let j = bj; j < Math.min(height, bj + BLOCK); j += 1) {
        const z = box[1] + (j + 0.5) * TEXEL;
        for (let i = bi; i < Math.min(width, bi + BLOCK); i += 1) {
          const x = box[0] + (i + 0.5) * TEXEL;
          data[(j * width + i) * 4] = Math.round(((carveHoleField(terrain, x, z) + 1) / 2) * 255);
        }
      }
    }
  }
  // 지형 구멍 칸: 칸 변까지의 안쪽 거리를 강 물가 거리와 같은 눈금(구멍 기준 CARVE_HOLE_DEPTH)으로 굽고 더 큰 쪽을 쓴다
  for (const hole of holes) {
    const i0 = Math.max(0, Math.floor((hole.cell.x - 1.5 - box[0]) / TEXEL));
    const i1 = Math.min(width - 1, Math.ceil((hole.cell.x + 3.5 - box[0]) / TEXEL));
    const j0 = Math.max(0, Math.floor((hole.cell.z - 1.5 - box[1]) / TEXEL));
    const j1 = Math.min(height - 1, Math.ceil((hole.cell.z + 3.5 - box[1]) / TEXEL));
    for (let j = j0; j <= j1; j += 1) {
      const z = box[1] + (j + 0.5) * TEXEL;
      for (let i = i0; i <= i1; i += 1) {
        const x = box[0] + (i + 0.5) * TEXEL;
        const field = Math.max(-1, Math.min(1, CARVE_HOLE_DEPTH + groundHoleDistance(hole, x, z)));
        const k = (j * width + i) * 4;
        data[k] = Math.max(data[k], Math.round(((field + 1) / 2) * 255));
      }
    }
  }
  const texture = new THREE.DataTexture(data, width, height);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return {
    uniforms: {
      waterCarveMap: { value: texture },
      waterCarveMin: { value: new THREE.Vector2(box[0], box[1]) },
      waterCarveInvSize: { value: new THREE.Vector2(1 / (width * TEXEL), 1 / (height * TEXEL)) }
    },
    dispose() {
      texture.dispose();
    }
  };
}

type Compile = THREE.Material["onBeforeCompile"];
type CompileShader = Parameters<Compile>[0];

/** 구멍 셰이더 조각: 모든 땅 재질(풀밭·모래·길·흩뿌림)에 같다. */
export function carveShader(shader: Pick<CompileShader, "uniforms" | "vertexShader" | "fragmentShader">, carve: WaterCarve, holeDepth = CARVE_HOLE_DEPTH): void {
  Object.assign(shader.uniforms, carve.uniforms);
  shader.vertexShader = `varying vec2 vWaterCarveXZ;\n${shader.vertexShader}`.replace(
    "#include <project_vertex>",
    `#include <project_vertex>
  {
    vec4 carveWorld = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
    carveWorld = instanceMatrix * carveWorld;
    #endif
    vWaterCarveXZ = (modelMatrix * carveWorld).xz;
  }`
  );
  const threshold = ((holeDepth + 1) / 2).toFixed(4);
  shader.fragmentShader = `varying vec2 vWaterCarveXZ;\nuniform sampler2D waterCarveMap;\nuniform vec2 waterCarveMin;\nuniform vec2 waterCarveInvSize;\n${shader.fragmentShader}`.replace(
    "void main() {",
    `void main() {
  if (texture2D(waterCarveMap, (vWaterCarveXZ - waterCarveMin) * waterCarveInvSize).r > ${threshold}) discard;`
  );
}

/** 재질 셰이더 고침(compile)에 구멍을 더한다. 구멍이 없으면 원래 고침 그대로다. holeDepth: 이 물가 거리보다 물 쪽을 그리지 않는다(땅 판은 기본값). */
export function withWaterCarve(carve: WaterCarve | null | undefined, compile?: Compile, holeDepth = CARVE_HOLE_DEPTH): Compile {
  const base = compile ?? THREE.Material.prototype.onBeforeCompile;
  if (!carve) return base;
  return function waterCarveCompile(this: THREE.Material, shader, renderer) {
    base.call(this, shader, renderer);
    carveShader(shader, carve, holeDepth);
  };
}

/** 셰이더 캐시 열쇠에 구멍 표시를 붙인다(구멍 있는 프로그램과 없는 프로그램이 섞이지 않게). */
export function carveCacheKey(carve: WaterCarve | null | undefined, key: string, holeDepth = CARVE_HOLE_DEPTH): string {
  if (!carve) return key;
  return holeDepth === CARVE_HOLE_DEPTH ? `${key}-water-carve` : `${key}-water-carve${holeDepth}`;
}

/** 재질에 구멍을 단다(지금 고침 뒤에 더한다). key는 이 재질 셰이더의 캐시 열쇠(같은 열쇠는 같은 셰이더여야 한다). */
export function applyWaterCarve(material: THREE.Material, carve: WaterCarve | null | undefined, key: string, holeDepth = CARVE_HOLE_DEPTH): void {
  if (!carve) return;
  material.onBeforeCompile = withWaterCarve(carve, material.onBeforeCompile, holeDepth);
  material.customProgramCacheKey = () => carveCacheKey(carve, key, holeDepth);
  material.needsUpdate = true;
}
