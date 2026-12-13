import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { bridgeKitPlacement } from "@/lib/lobby3d/village-bridge";
import { ENRICHMENT_PARTS, ENRICHMENT_SHAPES, type EnrichmentPart, type VillagePropSpot } from "@/lib/lobby3d/village-enrichment";
import type { VillageOutdoorPreview } from "./canvas/types";
import { FOLIAGE_PARTS, type FoliagePart, type FoliageSpot } from "@/lib/lobby3d/village-foliage";
import { ROCK_MODEL, rockHash, type RockPlacement } from "@/lib/lobby3d/village-rocks";
import { wetHex, type GroundMood, type VillageSurfaceState } from "@/lib/lobby3d/village-surface";
import { createFoliageMotion } from "./village-foliage-motion";

// 출렁다리·바위 키트(2026-12-08, village-bridge-rocks-v1 GLB 6종)를 마을에 그린다.
// - 다리: 다리 판(rect) 가운데에 놓고(z축으로 건너면 90도), 건너는 방향만 길이 / 6배로 늘린다(높이·폭·기둥 깊이 그대로).
// - 바위: 마을 바위 자리(시드 지형 바위 + 내륙 바위, village-rocks)마다 종류 모델을 균일 배율·y축 돌림으로 놓는다.
// - 모두 재질 이름마다 꼭짓점을 세계 좌표로 구워 한 판으로 합친다(다리 4 + 바위 2 = 그리기 6번). 재질은 꼭짓점 색 Lambert(곡률·안개는 three 기본 재질 그대로),
//   비 오는 날은 땅과 같은 젖은 톤, 이끼(rock_moss)만 계절 색을 곱한다.
// - 마을 꾸밈 소품(2026-12-13, Pack 1·3 GLB 19종, village-enrichment)도 같은 판에 굽는다. 디딤돌·울타리의 이끼·풀(rock_moss·foliage_clover)은
//   바위·들꽃 판과 함께 그리고, 소품 재질 8개(prop_*)를 더한다. 랜턴 유리·화덕 불꽃(prop_glow_warm·prop_flame)은 해 질 녘부터 꼭짓점 색으로 빛나고 불꽃만 살짝 일렁인다.
// - Pack 2 자연 소품(2026-12-13, 그루터기·버섯 3종·야자수·연잎·데이지 화단 GLB 7종)도 같은 판에 굽는다. 야자 잎·연잎(foliage_palm·foliage_lilypad)은
//   계절 색을 곱하고, 데이지 화단은 들꽃처럼 바람·발걸음에 휜다(꽃빛은 흰 데이지 그대로, 구역 꽃빛을 입히지 않는다).
// - Pack 4 명소·해변(2026-12-13, 돌샘 온천·석등·수반·곡선 벤치·파라솔·라운지 체어·유목·밧줄 목책·부두 등불 GLB 9종)도 같은 판에 굽는다.
//   온천·수반의 물(prop_water)은 불투명 꼭짓점 색 Lambert로 비 오는 날 젖은 톤을 입고, 석등·부두 등불 유리는 prop_glow_warm으로 밤에 빛난다.

export type PropsKitPart = "bridge-suspension" | (typeof ROCK_MODEL)[keyof typeof ROCK_MODEL] | FoliagePart | EnrichmentPart;

/** 지형 키트(다리·바위·수풀) 불러오는 차례(villagePropsKitAssets 앞부분과 같다). 꾸밈 소품(ENRICHMENT_PARTS)은 그 뒤에 잇는다. */
export const PROPS_KIT_PARTS: readonly PropsKitPart[] = [
  "bridge-suspension",
  "rock-garden-single",
  "rock-garden-twin",
  "rock-garden-low",
  "rock-moss-cluster",
  "rock-coastal-outcrop",
  ...FOLIAGE_PARTS
];

export const PROPS_KIT_MATERIALS = ["bridge_planks", "bridge_posts", "bridge_beams", "bridge_rope", "rock_limestone", "rock_moss"] as const;
export const FOLIAGE_MATERIALS = ["foliage_bush_leaf", "foliage_stem", "foliage_blossom", "foliage_reeds", "foliage_clover"] as const;
/** 꾸밈 소품 재질(이끼·풀은 바위·들꽃 재질을 함께 쓴다). */
export const ENRICHMENT_MATERIALS = ["prop_wood", "prop_stone", "prop_rope", "prop_metal", "prop_fabric", "prop_accent", "prop_glow_warm", "prop_flame", "prop_water"] as const;
/** Pack 2 자연 소품 잎 재질(야자 잎·연잎). 계절 색을 곱한다. */
export const NATURE_MATERIALS = ["foliage_palm", "foliage_lilypad"] as const;
const GLOW_MATERIALS: readonly string[] = ["prop_glow_warm", "prop_flame"];
const materialsInKit = [...PROPS_KIT_MATERIALS, ...FOLIAGE_MATERIALS, ...ENRICHMENT_MATERIALS, ...NATURE_MATERIALS] as const;
export type PropsKitMaterial = (typeof materialsInKit)[number];
const foliageColors: Record<GroundMood, readonly [number, number, number, number, number]> = {
  spring: [0x5e9447, 0xffffff, 0xfffdf5, 0x99ae65, 0x689f4e],
  summer: [0x3f873d, 0xffffff, 0xfffdf5, 0x84ab52, 0x4e9440],
  autumn: [0xb98a35, 0xffffff, 0xfffdf5, 0xddbb6c, 0xa99c48],
  bareWinter: [0x6f8563, 0xffffff, 0xfffdf5, 0xc6b285, 0x8a9468],
  snow: [0xe6eef1, 0xffffff, 0xffffff, 0xeceadd, 0xebf1f3]
};
/** 야자 잎·연잎 계절 색(NATURE_MATERIALS 차례). 남쪽 섬 잎이라 겨울에도 푸른 톤을 남긴다. */
export const NATURE_COLORS: Record<GroundMood, readonly [number, number]> = {
  spring: [0x58a446, 0x569c46],
  summer: [0x449839, 0x389559],
  autumn: [0x7fa543, 0x9ba548],
  bareWinter: [0x649673, 0x69937b],
  snow: [0xadcdb8, 0x9ac4ba]
};
/** 들꽃처럼 휘는 꾸밈 소품(밑동·끝 높이를 기준으로 휜다). */
const SWAYING_PROPS: readonly string[] = ["daisy-flowerbed"];

let propsAssets: string[] | null = null;

/** 다리·바위·수풀 키트와 꾸밈 소품 모델 파일(PROPS_KIT_PARTS, ENRICHMENT_PARTS 차례. 늘 같은 배열이라 useLoader의 키가 같다). 처음 부를 때 require한다. */
export function villagePropsKitAssets(): string[] {
  /* eslint-disable @typescript-eslint/no-require-imports */
  propsAssets ??= [
    require("../../../assets/models/terrain/bridge-suspension.glb"),
    require("../../../assets/models/terrain/rock-garden-single.glb"),
    require("../../../assets/models/terrain/rock-garden-twin.glb"),
    require("../../../assets/models/terrain/rock-garden-low.glb"),
    require("../../../assets/models/terrain/rock-moss-cluster.glb"),
    require("../../../assets/models/terrain/rock-coastal-outcrop.glb"),
    require("../../../assets/models/terrain/bush-round.glb"),
    require("../../../assets/models/terrain/bush-flowering.glb"),
    require("../../../assets/models/terrain/bush-low-spread.glb"),
    require("../../../assets/models/terrain/reeds-clump.glb"),
    require("../../../assets/models/terrain/wildflower-tuft.glb"),
    require("../../../assets/models/village-props/stepping-stones.glb"),
    require("../../../assets/models/village-props/plank-walkway.glb"),
    require("../../../assets/models/village-props/cobble-pad.glb"),
    require("../../../assets/models/village-props/log-stakes.glb"),
    require("../../../assets/models/village-props/fence-wood-rail.glb"),
    require("../../../assets/models/village-props/border-stone-curb.glb"),
    require("../../../assets/models/village-props/signpost-arrow.glb"),
    require("../../../assets/models/village-props/picnic-table-set.glb"),
    require("../../../assets/models/village-props/log-stool.glb"),
    require("../../../assets/models/village-props/diary-journal-set.glb"),
    require("../../../assets/models/village-props/mail-parcel-stack.glb"),
    require("../../../assets/models/village-props/potting-bench.glb"),
    require("../../../assets/models/village-props/apple-barrel-crates.glb"),
    require("../../../assets/models/village-props/shop-easel-sign.glb"),
    require("../../../assets/models/village-props/vintage-bicycle.glb"),
    require("../../../assets/models/village-props/wooden-duck.glb"),
    require("../../../assets/models/village-props/camp-chair.glb"),
    require("../../../assets/models/village-props/outdoor-lantern.glb"),
    require("../../../assets/models/village-props/stone-campfire.glb"),
    require("../../../assets/models/village-props/tree-stump.glb"),
    require("../../../assets/models/village-props/mushroom-red-cluster.glb"),
    require("../../../assets/models/village-props/mushroom-beige-cluster.glb"),
    require("../../../assets/models/village-props/mushroom-giant-cream.glb"),
    require("../../../assets/models/village-props/palm-coconut.glb"),
    require("../../../assets/models/village-props/pond-lilypads.glb"),
    require("../../../assets/models/village-props/daisy-flowerbed.glb"),
    require("../../../assets/models/village-props/rock-spring-pool.glb"),
    require("../../../assets/models/village-props/stone-garden-lantern.glb"),
    require("../../../assets/models/village-props/stone-birdbath.glb"),
    require("../../../assets/models/village-props/stone-curved-bench.glb"),
    require("../../../assets/models/village-props/beach-parasol.glb"),
    require("../../../assets/models/village-props/beach-lounge-chair.glb"),
    require("../../../assets/models/village-props/beach-driftwood-shells.glb"),
    require("../../../assets/models/village-props/beach-rope-fence.glb"),
    require("../../../assets/models/village-props/pier-bollard-lantern.glb")
  ];
  /* eslint-enable @typescript-eslint/no-require-imports */
  return propsAssets;
}

/** 불러온 모델(PROPS_KIT_PARTS 다음 ENRICHMENT_PARTS 차례)을 조각 이름으로. 못 읽은 것은 빠진다. */
export function propsKitSources(gltfs: readonly (Pick<GLTF, "scene"> | undefined | null)[]): Map<PropsKitPart, THREE.Object3D> {
  const sources = new Map<PropsKitPart, THREE.Object3D>();
  [...PROPS_KIT_PARTS, ...ENRICHMENT_PARTS].forEach((part, i) => {
    const scene = gltfs[i]?.scene;
    if (scene) sources.set(part, scene);
  });
  return sources;
}

export interface PropsKitPlacement {
  part: PropsKitPart;
  position: { x: number; y: number; z: number };
  rotationY: number;
  scale: { x: number; y: number; z: number };
}

/** 다리·바위·수풀·꾸밈 소품 배치 목록. 다리 높이는 그 단의 걷는 높이(다리 가운데 아래 땅, 아치 높이를 빼고). */
export function propsKitPlacements(terrain: IslandTerrain | null | undefined, rocks: readonly RockPlacement[], foliage: readonly FoliageSpot[] = [],
  enrichment: readonly VillagePropSpot[] = []): PropsKitPlacement[] {
  const out: PropsKitPlacement[] = [];
  for (const bridge of terrain?.spec.bridges ?? []) {
    const [x0, z0, x1, z1] = bridge.rect;
    const p = bridgeKitPlacement(bridge, terrain?.terraces?.height((x0 + x1) / 2, (z0 + z1) / 2) ?? 0);
    out.push({ part: "bridge-suspension", position: p.position, rotationY: p.rotationY, scale: { x: p.scaleX, y: 1, z: 1 } });
  }
  for (const rock of rocks) {
    out.push({ part: ROCK_MODEL[rock.kind] as PropsKitPart, position: { x: rock.x, y: rock.y, z: rock.z }, rotationY: rock.rotationY, scale: { x: rock.scale, y: rock.scale, z: rock.scale } });
  }
  for (const { part, x, y, z, rotationY, scale } of foliage) {
    out.push({ part, position: { x, y, z }, rotationY, scale: { x: scale, y: scale, z: scale } });
  }
  for (const { part, x, y, z, rotationY } of enrichment) {
    out.push({ part, position: { x, y, z }, rotationY, scale: { x: 1, y: 1, z: 1 } });
  }
  return out;
}

// 꽃빛은 구역마다 꼭짓점 색에 구워 한 재질로 그린다. 계절·비 색은 그 위에 곱한다.
const blossomTints = [0xffffff, 0xf7b3c6, 0xa9bef4, 0xfbe08a].map(hex => new THREE.Color(hex));
/** 재질 이름별 합친 판(세계 좌표, 위치·법선·꼭짓점 색 RGB). */
export function mergePropsKit(sources: ReadonlyMap<string, THREE.Object3D>, placements: readonly PropsKitPlacement[]): Map<PropsKitMaterial, THREE.BufferGeometry> {
  // swaying: 휘는 포기(수풀·들꽃)가 들어 있는 판. foliage_clover는 들꽃과 꾸밈 소품(디딤돌·울타리 풀)이 함께 써서,
  // 휘지 않는 꼭짓점도 aBendInfo를 (0, 0, 순번)으로 채워 길이를 꼭짓점 수와 맞춘다.
  const buckets = new Map<string, { pos: number[]; nor: number[]; col: number[]; bend: number[]; index: number[]; swaying: boolean }>();
  const modelBounds = new Map<THREE.Object3D, THREE.Box3>();
  const placement = new THREE.Matrix4();
  const matrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const [slot, p] of placements.entries()) {
    const source = sources.get(p.part);
    if (!source) continue;
    placement.compose(v.set(p.position.x, p.position.y, p.position.z), q.setFromAxisAngle(up, p.rotationY), n.set(p.scale.x, p.scale.y, p.scale.z));
    source.updateMatrixWorld(true);
    // 꽃과 줄기는 재질이 달라도 같은 포기의 밑동과 끝을 기준으로 휜다.
    let bounds = modelBounds.get(source);
    if (!bounds && ((FOLIAGE_PARTS as readonly string[]).includes(p.part) || SWAYING_PROPS.includes(p.part))) {
      bounds = new THREE.Box3().setFromObject(source, true);
      modelBounds.set(source, bounds);
    }
    const height = bounds ? bounds.max.y - bounds.min.y : 0;
    const bend = p.part === "reeds-clump" ? Math.min(0.18, p.scale.y * 0.15)
      : p.part === "wildflower-tuft" || p.part === "daisy-flowerbed" ? Math.min(0.07, p.scale.y * 0.055) : 0;
    source.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? "";
      if (!(materialsInKit as readonly string[]).includes(name)) return;
      let b = buckets.get(name);
      if (!b) buckets.set(name, (b = { pos: [], nor: [], col: [], bend: [], index: [], swaying: false }));
      if (bounds) b.swaying = true;
      matrix.multiplyMatrices(placement, mesh.matrixWorld);
      normalMatrix.getNormalMatrix(matrix);
      const g = mesh.geometry;
      const position = g.getAttribute("position");
      const normal = g.getAttribute("normal");
      const color = g.getAttribute("color");
      const tint = name === "foliage_blossom" && p.part !== "daisy-flowerbed" ? blossomTints[Math.floor(
        rockHash(Math.floor(p.position.x / 8), Math.floor(p.position.z / 8), 23)() * blossomTints.length)] : undefined;
      const base = b.pos.length / 3;
      for (let i = 0; i < position.count; i += 1) {
        v.fromBufferAttribute(position, i);
        if (bounds) {
          v.applyMatrix4(mesh.matrixWorld);
          b.bend.push(height > 0 ? (v.y - bounds.min.y) / height : 0, bend, slot);
          v.applyMatrix4(placement);
        } else {
          v.applyMatrix4(matrix);
          b.bend.push(0, 0, slot);
        }
        b.pos.push(v.x, v.y, v.z);
        if (normal) n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
        else n.set(0, 1, 0);
        b.nor.push(n.x, n.y, n.z);
        b.col.push((color?.getX(i) ?? 1) * (tint?.r ?? 1), (color?.getY(i) ?? 1) * (tint?.g ?? 1), (color?.getZ(i) ?? 1) * (tint?.b ?? 1));
      }
      const index = g.getIndex();
      if (index) for (let i = 0; i < index.count; i += 1) b.index.push(base + index.getX(i));
      else for (let i = 0; i < position.count; i += 1) b.index.push(base + i);
    });
  }
  const out = new Map<PropsKitMaterial, THREE.BufferGeometry>();
  for (const name of materialsInKit) {
    const b = buckets.get(name);
    if (!b || b.index.length === 0) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3));
    if (b.swaying) g.setAttribute("aBendInfo", new THREE.Float32BufferAttribute(b.bend, 3));
    g.setIndex(b.index);
    g.computeBoundingSphere();
    out.set(name, g);
  }
  return out;
}

/** 이끼 계절 색(꼭짓점 색에 곱한다): 봄·여름 그대로, 가을 누런 톤, 초겨울 마른 톤, 눈 오면 희끗하다. */
export const MOSS_TINT: Record<GroundMood, number> = {
  spring: 0xffffff,
  summer: 0xf2f7ea,
  autumn: 0xdcc890,
  bareWinter: 0xb9b296,
  snow: 0xe8edf0
};

export interface VillagePropsKit {
  group: THREE.Group;
  meshes: ReadonlyMap<PropsKitMaterial, THREE.Mesh>;
  setSurface(surface: VillageSurfaceState): void;
  updateFoliage: ReturnType<typeof createFoliageMotion>["update"];
  /** 해 질 녘·밤 밝기(0~1, nightPoolLevel): 랜턴 유리·화덕 불꽃이 그만큼 빛난다. */
  setNightLevel(level: number): void;
  /** 화덕 불꽃 일렁임 시간(초)을 나아간다. */
  updateGlow(delta: number): void;
  dispose(): void;
}

/** 밤 발광 세기(꼭짓점 색 배수). 불꽃은 랜턴보다 조금 더 밝다. */
const GLOW_STRENGTH = { prop_glow_warm: 1.05, prop_flame: 1.35 } as const;

/** 랜턴 유리·화덕 불꽃 발광: 낮에는 꼭짓점 색 그대로, 밤에는 그 색에 세기를 곱해 emissive에 더한다(층별 색 유지). 불꽃만 자리마다 다른 위상으로 일렁인다. */
function glowCompile(flame: boolean, uniforms: { uPropGlow: { value: number }; uPropTime: { value: number } }) {
  return (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uPropGlow = uniforms.uPropGlow;
    shader.uniforms.uPropTime = uniforms.uPropTime;
    if (flame) {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vPropFlick;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPropFlick = position.x * 1.7 + position.z * 2.3 + position.y * 3.1;");
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uPropGlow;\nuniform float uPropTime;${flame ? "\nvarying float vPropFlick;" : ""}`)
      .replace("#include <emissivemap_fragment>", flame
        ? "#include <emissivemap_fragment>\nfloat propFlick = 0.84 + 0.1 * sin(uPropTime * 8.3 + vPropFlick) + 0.06 * sin(uPropTime * 13.7 + vPropFlick * 1.9);\ntotalEmissiveRadiance += vColor.rgb * uPropGlow * propFlick;"
        : "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * uPropGlow;");
  };
}

/** 다리·바위·수풀·꾸밈 소품 메시(재질마다 하나)를 짓는다. */
export function buildVillagePropsKit(terrain: IslandTerrain | null | undefined, rocks: readonly RockPlacement[], sources: ReadonlyMap<string, THREE.Object3D>,
  foliage: readonly FoliageSpot[] = [], enrichment: readonly VillagePropSpot[] = []): VillagePropsKit {
  const group = new THREE.Group();
  group.name = "village-props-kit";
  const placements = propsKitPlacements(terrain, rocks, foliage, enrichment);
  const geometries = mergePropsKit(sources, placements);
  const materials = new Map<PropsKitMaterial, THREE.MeshLambertMaterial>();
  const meshes = new Map<PropsKitMaterial, THREE.Mesh>();
  const motion = createFoliageMotion(placements);
  const glow = { warm: { uPropGlow: { value: 0 }, uPropTime: { value: 0 } }, flame: { uPropGlow: { value: 0 }, uPropTime: { value: 0 } } };
  for (const [name, geometry] of geometries) {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.name = name;
    if (geometry.hasAttribute("aBendInfo")) material.onBeforeCompile = motion.compile;
    else if (GLOW_MATERIALS.includes(name)) {
      const flame = name === "prop_flame";
      material.onBeforeCompile = glowCompile(flame, flame ? glow.flame : glow.warm);
      material.customProgramCacheKey = () => `village-prop-glow-${flame ? "flame" : "warm"}`;
    }
    materials.set(name, material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `village-props-${name}`;
    mesh.raycast = () => {};
    meshes.set(name, mesh);
    group.add(mesh);
  }
  let shown: string | null = null;
  return {
    group,
    meshes,
    updateFoliage: motion.update,
    setNightLevel(level) {
      const l = Math.max(0, Math.min(1, level));
      glow.warm.uPropGlow.value = l * GLOW_STRENGTH.prop_glow_warm;
      glow.flame.uPropGlow.value = l * GLOW_STRENGTH.prop_flame;
    },
    updateGlow(delta) {
      if (delta > 0) glow.flame.uPropTime.value = (glow.flame.uPropTime.value + delta) % 1000;
    },
    setSurface(surface) {
      const key = `${surface.groundMood}-${surface.isWet}`;
      if (key === shown) return;
      shown = key;
      for (const [name, material] of materials) {
        const slot = (FOLIAGE_MATERIALS as readonly string[]).indexOf(name);
        // 빛나는 유리·불꽃은 비에 젖은 톤을 입히지 않는다
        if (GLOW_MATERIALS.includes(name)) continue;
        const nature = (NATURE_MATERIALS as readonly string[]).indexOf(name);
        const color = slot >= 0 ? foliageColors[surface.groundMood][slot]
          : nature >= 0 ? NATURE_COLORS[surface.groundMood][nature]
          : name === "rock_moss" ? MOSS_TINT[surface.groundMood] : 0xffffff;
        material.color.setHex(wetHex(color, surface.isWet));
      }
    },
    dispose() {
      motion.dispose();
      for (const g of geometries.values()) g.dispose();
      for (const m of materials.values()) m.dispose();
    }
  };
}

/** 야외 꾸미기에서 고른 소품을 띄워 보이는 높이(m). */
export const OUTDOOR_PREVIEW_LIFT = 0.12;
const OUTDOOR_PREVIEW_VALID_COLOR = 0x2ecc71;
const OUTDOOR_PREVIEW_INVALID_COLOR = 0xe74c3c;
const OUTDOOR_PREVIEW_RING_Y = 0.04;
const OUTDOOR_PREVIEW_BORDER = 0.07;

export interface OutdoorPropPreview {
  group: THREE.Group;
  setPreview(preview: VillageOutdoorPreview | null): void;
  setSurface(surface: VillageSurfaceState): void;
  dispose(): void;
}

/**
 * 마을 야외 꾸미기에서 지금 고른 소품 1개의 실시간 3D 미리보기(y + 0.12 띄움)와
 * 바닥의 초록(가능)/빨강(불가) 발자국 테두리·링을 관리한다.
 */
export function buildOutdoorPropPreview(sources: ReadonlyMap<string, THREE.Object3D>): OutdoorPropPreview {
  const group = new THREE.Group();
  group.name = "village-outdoor-preview";
  group.visible = false;

  const propHost = new THREE.Group();
  propHost.name = "village-outdoor-preview-prop";
  group.add(propHost);

  const ringHost = new THREE.Group();
  ringHost.name = "village-outdoor-preview-ring";
  group.add(ringHost);

  const fillMat = new THREE.MeshBasicMaterial({
    color: OUTDOOR_PREVIEW_VALID_COLOR,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const borderMat = new THREE.MeshBasicMaterial({
    color: OUTDOOR_PREVIEW_VALID_COLOR,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const cachedProps = new Map<EnrichmentPart, { group: THREE.Group; geometries: THREE.BufferGeometry[]; materials: Map<PropsKitMaterial, THREE.MeshLambertMaterial> }>();
  const cachedRings = new Map<EnrichmentPart, { group: THREE.Group; geometries: THREE.BufferGeometry[] }>();

  let lastSurface: VillageSurfaceState | null = null;
  let activePart: EnrichmentPart | null = null;
  let activeValid: boolean | null = null;

  const paintSurface = (materials: Map<PropsKitMaterial, THREE.MeshLambertMaterial>, surface: VillageSurfaceState) => {
    for (const [name, material] of materials) {
      if (GLOW_MATERIALS.includes(name)) continue;
      const slot = (FOLIAGE_MATERIALS as readonly string[]).indexOf(name);
      const nature = (NATURE_MATERIALS as readonly string[]).indexOf(name);
      const color = slot >= 0 ? foliageColors[surface.groundMood][slot]
        : nature >= 0 ? NATURE_COLORS[surface.groundMood][nature]
        : name === "rock_moss" ? MOSS_TINT[surface.groundMood] : 0xffffff;
      material.color.setHex(wetHex(color, surface.isWet));
    }
  };

  const ensureProp = (part: EnrichmentPart) => {
    let entry = cachedProps.get(part);
    if (entry) return entry;
    const merged = mergePropsKit(sources, [{ part, position: { x: 0, y: 0, z: 0 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } }]);
    const sub = new THREE.Group();
    sub.name = `outdoor-preview-${part}`;
    const geometries: THREE.BufferGeometry[] = [];
    const materials = new Map<PropsKitMaterial, THREE.MeshLambertMaterial>();
    for (const [name, geometry] of merged) {
      const material = new THREE.MeshLambertMaterial({ vertexColors: true });
      material.name = name;
      materials.set(name, material);
      geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.raycast = () => {};
      sub.add(mesh);
    }
    if (lastSurface) paintSurface(materials, lastSurface);
    sub.visible = false;
    propHost.add(sub);
    entry = { group: sub, geometries, materials };
    cachedProps.set(part, entry);
    return entry;
  };

  const ensureRing = (part: EnrichmentPart) => {
    let entry = cachedRings.get(part);
    if (entry) return entry;
    const shape = ENRICHMENT_SHAPES[part];
    const sub = new THREE.Group();
    sub.name = `outdoor-ring-${part}`;
    const geometries: THREE.BufferGeometry[] = [];
    if (shape.block?.kind === "circle") {
      const r = part === "palm-coconut" ? 0.55 : Math.max(shape.hx, shape.hz, shape.block.r);
      const inner = Math.max(0.05, r - OUTDOOR_PREVIEW_BORDER);
      const discGeo = new THREE.CircleGeometry(inner, 28);
      discGeo.rotateX(-Math.PI / 2);
      const ringGeo = new THREE.RingGeometry(inner, r, 28);
      ringGeo.rotateX(-Math.PI / 2);
      geometries.push(discGeo, ringGeo);
      const disc = new THREE.Mesh(discGeo, fillMat);
      const ring = new THREE.Mesh(ringGeo, borderMat);
      disc.renderOrder = 3;
      ring.renderOrder = 4;
      disc.raycast = () => {};
      ring.raycast = () => {};
      sub.add(disc, ring);
    } else {
      const w = Math.max(0.24, shape.hx * 2);
      const d = Math.max(0.24, shape.hz * 2);
      const t = Math.min(OUTDOOR_PREVIEW_BORDER, w * 0.25, d * 0.25);
      const fillGeo = new THREE.PlaneGeometry(Math.max(0.05, w - t * 2), Math.max(0.05, d - t * 2));
      fillGeo.rotateX(-Math.PI / 2);
      geometries.push(fillGeo);
      const fill = new THREE.Mesh(fillGeo, fillMat);
      fill.renderOrder = 3;
      fill.raycast = () => {};
      sub.add(fill);
      const edges: [number, number, number, number][] = [
        [w, t, 0, -d / 2 + t / 2],
        [w, t, 0, d / 2 - t / 2],
        [t, Math.max(0.02, d - t * 2), -w / 2 + t / 2, 0],
        [t, Math.max(0.02, d - t * 2), w / 2 - t / 2, 0]
      ];
      for (const [ew, ed, ex, ez] of edges) {
        const edgeGeo = new THREE.PlaneGeometry(ew, ed);
        edgeGeo.rotateX(-Math.PI / 2);
        geometries.push(edgeGeo);
        const edge = new THREE.Mesh(edgeGeo, borderMat);
        edge.position.set(ex, 0.002, ez);
        edge.renderOrder = 4;
        edge.raycast = () => {};
        sub.add(edge);
      }
    }
    sub.visible = false;
    ringHost.add(sub);
    entry = { group: sub, geometries };
    cachedRings.set(part, entry);
    return entry;
  };

  return {
    group,
    setPreview(preview) {
      if (!preview) {
        group.visible = false;
        return;
      }
      group.visible = true;
      if (activePart !== preview.part) {
        if (activePart) {
          const prevProp = cachedProps.get(activePart);
          if (prevProp) prevProp.group.visible = false;
          const prevRing = cachedRings.get(activePart);
          if (prevRing) prevRing.group.visible = false;
        }
        ensureProp(preview.part).group.visible = true;
        ensureRing(preview.part).group.visible = true;
        activePart = preview.part;
      }
      if (activeValid !== preview.valid) {
        const hex = preview.valid ? OUTDOOR_PREVIEW_VALID_COLOR : OUTDOOR_PREVIEW_INVALID_COLOR;
        fillMat.color.setHex(hex);
        borderMat.color.setHex(hex);
        activeValid = preview.valid;
      }
      propHost.position.set(preview.x, preview.y + OUTDOOR_PREVIEW_LIFT, preview.z);
      propHost.rotation.y = preview.rotationY;
      ringHost.position.set(preview.x, preview.y + OUTDOOR_PREVIEW_RING_Y, preview.z);
      ringHost.rotation.y = preview.rotationY;
    },
    setSurface(surface) {
      if (lastSurface && lastSurface.groundMood === surface.groundMood && lastSurface.isWet === surface.isWet) return;
      lastSurface = surface;
      for (const entry of cachedProps.values()) paintSurface(entry.materials, surface);
    },
    dispose() {
      for (const entry of cachedProps.values()) {
        for (const g of entry.geometries) g.dispose();
        for (const m of entry.materials.values()) m.dispose();
      }
      for (const entry of cachedRings.values()) {
        for (const g of entry.geometries) g.dispose();
      }
      cachedProps.clear();
      cachedRings.clear();
      fillMat.dispose();
      borderMat.dispose();
    }
  };
}
