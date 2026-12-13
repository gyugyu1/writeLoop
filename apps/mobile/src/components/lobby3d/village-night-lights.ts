import * as THREE from "three";
import type { VillageBuilding } from "@/lib/lobby3d/village";
import { groundPoolFactor, poolFalloff } from "@/lib/lobby3d/village-night-light";
import type { VillageSurfaceState } from "@/lib/lobby3d/village-surface";

// 밤 마을 바닥 빛: 가로등 아래 따뜻한 빛 웅덩이와 가로등 유리창 둘레 헤일로, 불 켜진 건물 문 앞 빛과 건물 둘레 빛 번짐.
// - 실제 광원·그림자는 두지 않는다(휴대폰 expo-gl. 가로등 V5: PointLight·SpotLight 없음). 부드러운 원 그림 하나를 가산 혼합으로 더하는 판이다.
// - 판은 모두 인스턴스 메시 하나·모양 하나(1×1 판)·재질 하나·그림 하나라 그리기 호출이 한 번이다. 판마다 크기·방향은 인스턴스 행렬,
//   밝기와 빛깔은 인스턴스 색이 맡고, 점등 세기는 재질의 opacity 하나로 바꾼다(가산 혼합이라 opacity가 곧 세기다).
// - 둥근 지평선: three 기본 재질이라 곡률 셰이더를 그대로 따라 바닥과 함께 내려간다. 판 몇십 장이라 시야 판정은 끈다.

/** 바닥 빛 판 높이(땅 -0.02, 길 0.008보다 조금 위. 깊이는 쓰지 않아 위에 놓인 것을 가리지 않는다). */
export const NIGHT_POOL_Y = 0.03;
/** 가로등 바닥 빛 웅덩이 지름(칸). 가로등 사이(8칸)에서 가장자리가 살짝 닿는다. */
export const LAMP_POOL_SIZE = 6.4;
/** 가로등 유리창 둘레 헤일로 지름(칸). */
export const LAMP_HALO_SIZE = 1.7;
/** 건물 문 앞 빛(가로·깊이, 칸)과 문에서 앞으로 떨어진 거리. */
export const DOOR_POOL_SIZE: readonly [number, number] = [3.8, 3.2];
export const DOOR_POOL_FORWARD = 1.1;
/** 건물 둘레 빛 번짐: 땅 넓이보다 이만큼(칸) 넓게 깐다(가운데는 건물이 가려 둘레만 보인다). */
export const BUILDING_SPILL_MARGIN = 5;
/** 꾸밈 소품 빛(마을 랜턴·돌 화덕, village-enrichment): 바닥 웅덩이와 세운 헤일로 지름(칸). 가로등보다 작고 낮다. */
export const PROP_LIGHT_SIZE = {
  lantern: { pool: 3.2, halo: 0.9 },
  campfire: { pool: 4.2, halo: 1.3 }
} as const;

/** 빛 종류별 빛깔·밝기(인스턴스 색. 1이 그림 그대로). 가로등은 호박색, 건물 창 불빛은 조금 더 주황. */
export const NIGHT_LIGHT_TONES = {
  lampPool: { color: 0xffb45a, strength: 0.55 },
  lampHalo: { color: 0xffd08a, strength: 0.6 },
  doorPool: { color: 0xffa850, strength: 0.5 },
  buildingSpill: { color: 0xff9c48, strength: 0.22 },
  propLanternPool: { color: 0xffb45a, strength: 0.42 },
  propLanternHalo: { color: 0xffd08a, strength: 0.5 },
  campfirePool: { color: 0xff9440, strength: 0.55 },
  campfireHalo: { color: 0xffb060, strength: 0.6 }
} as const;

export type NightLightKind = keyof typeof NIGHT_LIGHT_TONES;
/** 카메라를 보는 세운 판(바닥 상태에 따라 밝기를 바꾸지 않는다). */
const UPRIGHT_KINDS: ReadonlySet<NightLightKind> = new Set(["lampHalo", "propLanternHalo", "campfireHalo"]);

export interface NightLightSpot {
  kind: NightLightKind;
  x: number;
  y: number;
  z: number;
  /** 가로(x)·깊이(z, 헤일로는 높이) 지름. */
  width: number;
  depth: number;
}

/** 꾸밈 소품 빛 자리(종류, 빛 가운데 세계 좌표). */
export interface PropLightSpot {
  kind: "lantern" | "campfire";
  x: number;
  y: number;
  z: number;
}

/**
 * 가로등 자리·유리창 높이와 건물 배치로 빛 판 자리를 정한다(가로등 모델이 없으면 lampGlassY를 null로 주어 가로등 빛을 뺀다).
 * propLights는 꾸밈 소품 랜턴·화덕 빛 가운데(땅 + 빛 높이): 발밑 웅덩이와 빛 둘레 헤일로를 더한다.
 */
export function villageNightLightSpots(lanterns: readonly (readonly [number, number])[], lampGlassY: number | null, buildings: readonly VillageBuilding[],
  heightAt: (x: number, z: number) => number = () => 0, propLights: readonly PropLightSpot[] = []): NightLightSpot[] {
  const spots: NightLightSpot[] = [];
  if (lampGlassY !== null) {
    for (const [x, z] of lanterns) {
      spots.push({ kind: "lampPool", x, y: heightAt(x, z) + NIGHT_POOL_Y, z, width: LAMP_POOL_SIZE, depth: LAMP_POOL_SIZE });
      // 헤일로는 카메라 쪽(+z, 마을 카메라는 옆으로 돌지 않는다)을 보는 세운 판. 기둥 앞으로 조금 내어 기둥에 묻히지 않게 한다
      spots.push({ kind: "lampHalo", x, y: heightAt(x, z) + lampGlassY, z: z + 0.35, width: LAMP_HALO_SIZE, depth: LAMP_HALO_SIZE });
    }
  }
  for (const b of buildings) {
    const [x0, z0, x1, z1] = b.rect;
    // 둘레 빛 번짐을 먼저(어둡고 넓다), 문 앞 빛을 나중에 둔다. 가산 혼합이라 순서와 상관없이 더해진다
    spots.push({
      kind: "buildingSpill", x: (x0 + x1) / 2, y: (b.baseY ?? 0) + NIGHT_POOL_Y, z: (z0 + z1) / 2 + 0.6,
      width: x1 - x0 + BUILDING_SPILL_MARGIN, depth: z1 - z0 + BUILDING_SPILL_MARGIN
    });
    spots.push({ kind: "doorPool", x: b.doorX, y: (b.baseY ?? 0) + NIGHT_POOL_Y, z: z1 + DOOR_POOL_FORWARD, width: DOOR_POOL_SIZE[0], depth: DOOR_POOL_SIZE[1] });
  }
  for (const light of propLights) {
    const size = PROP_LIGHT_SIZE[light.kind];
    const fire = light.kind === "campfire";
    spots.push({ kind: fire ? "campfirePool" : "propLanternPool", x: light.x, y: heightAt(light.x, light.z) + NIGHT_POOL_Y, z: light.z, width: size.pool, depth: size.pool });
    spots.push({ kind: fire ? "campfireHalo" : "propLanternHalo", x: light.x, y: light.y, z: light.z + 0.25, width: size.halo, depth: size.halo });
  }
  return spots;
}

/** 빛 판 그림 한 변(화소). 부드러운 원 하나라 작아도 늘려서 매끈하다. */
const POOL_TEXTURE_SIZE = 64;

/** 가운데가 밝고 가장자리가 0인 원 그림(흰색, 세기는 알파). 모든 빛 판이 함께 쓴다. */
export function createPoolTexture(size = POOL_TEXTURE_SIZE): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const half = size / 2;
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const r = Math.hypot(i + 0.5 - half, j + 0.5 - half) / half;
      const at = (j * size + i) * 4;
      data[at] = 255;
      data[at + 1] = 255;
      data[at + 2] = 255;
      data[at + 3] = Math.round(poolFalloff(r) * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export interface VillageNightLights {
  /** 장면에 넣을 빛 판 전부(인스턴스 메시 하나). */
  mesh: THREE.InstancedMesh;
  material: THREE.MeshBasicMaterial;
  texture: THREE.DataTexture;
  spots: readonly NightLightSpot[];
  /** 점등 세기(0~1, nightPoolLevel). 0이면 숨겨 그리지 않는다. */
  setLevel(level: number): void;
  /** 바닥 상태(눈·초겨울·젖음)에 맞춰 바닥 빛 밝기를 바꾼다. 가로등 헤일로는 그대로다. */
  setSurface(surface: VillageSurfaceState): void;
  dispose(): void;
}

const LEVEL_EPSILON = 0.005;

export function buildVillageNightLights(spots: readonly NightLightSpot[]): VillageNightLights {
  const texture = createPoolTexture();
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    // 가산 빛에 안개 색을 섞으면 먼 판이 안개 색으로 더해져 떠 보인다
    fog: false,
    side: THREE.DoubleSide
  });
  material.name = "village-night-lights";
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length));
  mesh.count = spots.length;
  mesh.name = "village-night-lights";
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // 길·유리 같은 반투명 다음에 더해 길 위에서도 빛이 눌리지 않게 한다
  mesh.renderOrder = 2;
  mesh.visible = false;
  mesh.raycast = () => {};

  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const upright = new THREE.Quaternion();
  spots.forEach((s, i) => {
    const halo = UPRIGHT_KINDS.has(s.kind);
    mesh.setMatrixAt(i, matrix.compose(at.set(s.x, s.y, s.z), halo ? upright : flat, size.set(s.width, s.depth, 1)));
  });
  mesh.instanceMatrix.needsUpdate = true;

  const color = new THREE.Color();
  const paint = (groundFactor: number) => {
    spots.forEach((s, i) => {
      const tone = NIGHT_LIGHT_TONES[s.kind];
      const factor = UPRIGHT_KINDS.has(s.kind) ? 1 : groundFactor;
      mesh.setColorAt(i, color.setHex(tone.color).multiplyScalar(tone.strength * factor));
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  paint(1);
  let shownFactor = 1;

  return {
    mesh,
    material,
    texture,
    spots,
    setLevel(level) {
      const v = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
      material.opacity = v;
      mesh.visible = spots.length > 0 && v > LEVEL_EPSILON;
    },
    setSurface(surface) {
      const factor = groundPoolFactor(surface);
      if (factor === shownFactor) return;
      shownFactor = factor;
      paint(factor);
    },
    dispose() {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    }
  };
}
