import { useLoader } from "@react-three/fiber/native";
import { Component, Suspense, useEffect, useMemo, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { hairColorOf, skinToneColor, type Appearance } from "@/lib/lobby3d/appearance";
import { APPEARANCE_PART_SLOTS, APPEARANCE_PARTS, type AppearancePartSlot, type AppearancePart } from "@/lib/lobby3d/appearance-parts";
import type { ScalpTint } from "@/lib/lobby3d/scalp-tint";
import { hideObjects } from "./base-mesh-visibility";

/** 부품이 장착된 동안 본체 메시와 그 외곽선을 함께 숨긴다. */
export const PART_BASE_MESHES: Readonly<Record<AppearancePartSlot, readonly string[]>> = {
  hair: ["buzz_cut"],
  eyes: ["eyes", "brows"],
  nose: ["nose_default"]
};

export const SKIN_TINT_MESHES = ["body_skin", "head_skin", "nose_default"] as const;

/** 정점 색에 피부 자리(_skin_tint) 표시가 있는 메시인가(기본 눈·입). */
export function hasSkinMask(geometry: THREE.BufferGeometry): boolean {
  return Boolean(geometry.attributes._skin_tint && geometry.attributes.color);
}

/** 피부 자리(_skin_tint가 1) 꼭짓점의 정점 색을 고른 피부색으로 바꾼다. 다른 꼭짓점은 그대로다. */
export function paintSkinMask(geometry: THREE.BufferGeometry, skin: string): void {
  const mask = geometry.attributes._skin_tint as THREE.BufferAttribute | undefined;
  const paint = geometry.attributes.color as THREE.BufferAttribute | undefined;
  if (!mask || !paint) return;
  const color = new THREE.Color(skin);
  for (let i = 0; i < mask.count; i += 1) {
    if (mask.getX(i) > 0.5) paint.setXYZ(i, color.r, color.g, color.b);
  }
  paint.needsUpdate = true;
}

/** 플레이어 모델의 외모 메시와 색을 바꾸는 데 쓰는 것. */
export interface AppearanceBase {
  /** 피부색을 재질 색으로 곱하는 재질(몸·머리·기본 코). */
  skinMaterials: THREE.MeshToonMaterial[];
  /** 피부 자리를 정점 색으로 칠하는 기하(기본 눈·입. 복제본마다 따로 가진 것). */
  skinMasks: THREE.BufferGeometry[];
}

/** 본체 피부 재질과 입술 등의 피부색 정점을 갱신한다. */
export function paintAppearanceBase(base: AppearanceBase, skin: string): void {
  for (const material of base.skinMaterials) material.color.set(skin);
  for (const geometry of base.skinMasks) paintSkinMask(geometry, skin);
}

// ---------- 부품 ----------

/** 플레이어 쪽에서 넘겨 주는 것(착용 옷의 WearHost와 같은 모양에 외모에 필요한 것을 더했다). */
export interface AppearanceHost {
  /** 몸 메시(뼈대·묶음 행렬. 부품을 그 부모에 붙인다). */
  body: THREE.SkinnedMesh;
  /** 카툰 명암(부품 재질도 명암 단계를 따른다). */
  kit: { gradient: THREE.Texture; toonMaterials: THREE.MeshToonMaterial[] };
  /** 기본 메시(이름 → 메시와 외곽선 껍질). 첫 번째가 메시다. */
  baseMeshes: ReadonlyMap<string, readonly THREE.Object3D[]>;
  /** 헤어 부품의 외곽선 재질을 만든다. */
  outline: (geometry: THREE.BufferGeometry) => THREE.Material;
  /** 동작을 섞은 뒤 매 프레임 부르는 모프 값 맞추기(기본 메시와 모프 순서가 다른 부품만). */
  morphSyncs: Set<() => void>;
  /** 모자 아래 뒤통수 칠하기(모자용 헤어가 붙은 동안만 켠다). 없으면 칠하지 않는다. */
  scalp?: ScalpTint;
}

interface AppearanceColors {
  skin: string;
  hair: string;
}

/** 고른 머리·눈과 눈썹·코 부품을 붙인다. 고른 모자가 실제로 붙은 동안만 모자용 머리를 쓴다. */
export function AppearanceParts({ host, appearance, hatOn }: { host: AppearanceHost; appearance: Appearance; hatOn: boolean }) {
  const skin = skinToneColor(appearance.skin);
  const hair = hairColorOf(appearance.hairColor);
  const colors = useMemo<AppearanceColors>(() => ({ skin, hair }), [skin, hair]);
  return (
    <>
      {APPEARANCE_PART_SLOTS.map((slot) => {
        const part = APPEARANCE_PARTS.find((entry) => entry.slot === slot && entry.id === appearance[slot]);
        if (!part) return null;
        const underHat = Boolean(hatOn && part.underHat);
        const file = underHat && part.underHat ? part.underHat() : part.model();
        return (
          <AppearancePartErrorBoundary key={`${slot}:${part.id}:${file}`}>
            <Suspense fallback={null}>
              <AppearancePiece host={host} part={part} file={file} underHat={underHat} colors={colors} />
            </Suspense>
          </AppearancePartErrorBoundary>
        );
      })}
    </>
  );
}

/**
 * 부품 하나를 플레이어에 붙인다(사라지면 떼고 버린다). 착용 옷처럼 그리기 중에는 만들기만 하고, 붙이고 떼는 일은 화면에 들어간 뒤에 한다.
 * 붙어 있는 동안 그 칸의 기본 메시를 숨긴다(읽는 동안이나 읽지 못하면 기본 메시가 보인다).
 */
function AppearancePiece({
  host,
  part,
  file,
  underHat,
  colors
}: {
  host: AppearanceHost;
  part: AppearancePart;
  file: string;
  /** 모자용 헤어다(붙어 있는 동안 모자 아래 뒤통수를 머리색으로 칠한다). */
  underHat: boolean;
  colors: AppearanceColors;
}) {
  const gltf = useLoader(GLTFLoader, file) as GLTF;
  const built = useMemo(() => buildPart(host, part, gltf), [host, part, gltf]);

  useEffect(() => {
    const parent = host.body.parent;
    if (parent) for (const object of built.objects) parent.add(object);
    host.kit.toonMaterials.push(...built.materials);
    for (const sync of built.syncs) host.morphSyncs.add(sync);
    const baseObjects = PART_BASE_MESHES[part.slot].flatMap((name) => [...(host.baseMeshes.get(name) ?? [])]);
    const restoreBase = hideObjects(baseObjects);
    const hideScalp = underHat ? host.scalp?.show() : undefined;
    return () => {
      hideScalp?.();
      restoreBase();
      for (const sync of built.syncs) host.morphSyncs.delete(sync);
      for (const m of built.materials) {
        const i = host.kit.toonMaterials.indexOf(m);
        if (i >= 0) host.kit.toonMaterials.splice(i, 1);
      }
      for (const object of built.objects) object.removeFromParent();
      built.disposables.forEach((d) => d.dispose());
    };
  }, [built, host, part.slot, underHat]);

  useEffect(() => {
    for (const material of built.materials) {
      if (material.name === "hair_tint") material.color.set(colors.hair);
      if (material.name === "brow_tint") material.color.set(colors.hair).multiplyScalar(0.77);
      if (material.name === "nose_skin_tint") material.color.set(colors.skin);
    }
    if (underHat) host.scalp?.setHairColor(colors.hair);
  }, [built, colors, host, underHat]);

  return null;
}

interface BuiltPart {
  objects: THREE.SkinnedMesh[];
  materials: THREE.MeshToonMaterial[];
  syncs: (() => void)[];
  disposables: (THREE.Material | THREE.BufferGeometry)[];
}

/** 부품 메시를 플레이어 뼈대에 다시 묶고 헤어에 외곽선 껍질을 붙인다. */
export function buildPart(host: AppearanceHost, part: AppearancePart, gltf: GLTF): BuiltPart {
  const built: BuiltPart = { objects: [], materials: [], syncs: [], disposables: [] };
  const skeleton = host.body.skeleton;
  const boneIndex = new Map(skeleton.bones.map((bone, i) => [bone.name, i]));
  const sources: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) sources.push(o as THREE.SkinnedMesh);
  });
  for (const source of sources) {
    const from = source.skeleton;
    const geometry = source.geometry.clone();
    built.disposables.push(geometry);
    const skinIndex = geometry.attributes.skinIndex as THREE.BufferAttribute | undefined;
    if (!from || !skinIndex) continue;
    // 부품의 뼈 번호를 플레이어 뼈대의 번호로 바꾼다(이름이 같다)
    const remap = from.bones.map((bone) => boneIndex.get(bone.name) ?? 0);
    for (let i = 0; i < skinIndex.count; i += 1) {
      for (let k = 0; k < 4; k += 1) skinIndex.setComponent(i, k, remap[skinIndex.getComponent(i, k)] ?? 0);
    }
    skinIndex.needsUpdate = true;
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const sourceMaterial = source.material as THREE.MeshStandardMaterial;
    if (sourceMaterial.map) sourceMaterial.map.colorSpace = THREE.SRGBColorSpace;
    // 헤어 v3는 회색조 텍스처와 정점 색의 명암에 선택한 머리색(재질 색)을 곱한다.
    const material = new THREE.MeshToonMaterial({
      name: sourceMaterial.name,
      map: sourceMaterial.map ?? null,
      color: sourceMaterial.color.clone(),
      vertexColors: Boolean(geometry.attributes.color),
      gradientMap: host.kit.gradient,
      transparent: sourceMaterial.transparent,
      opacity: sourceMaterial.opacity,
      side: sourceMaterial.side
    });
    built.materials.push(material);
    built.disposables.push(material);
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = `appearance_${source.name}`;
    mesh.bind(skeleton, host.body.bindMatrix);
    mesh.raycast = () => {};
    mesh.frustumCulled = false;
    built.objects.push(mesh);
    if (part.slot === "eyes") {
      // 눈과 눈썹은 각각 본체의 동명 메시를 따른다.
      const base = host.baseMeshes.get(source.name)?.[0] as THREE.SkinnedMesh | undefined;
      shareMorphs(source, mesh, base, built.syncs);
    } else if (part.slot === "hair") {
      const shellMaterial = host.outline(geometry);
      built.disposables.push(shellMaterial);
      const shell = new THREE.SkinnedMesh(geometry, shellMaterial);
      shell.name = `${mesh.name}_outline`;
      shell.bind(skeleton, host.body.bindMatrix);
      shell.raycast = () => {};
      shell.frustumCulled = false;
      built.objects.push(shell);
    }
  }
  return built;
}

/**
 * 부품의 모프(blink·brow_raise)가 기본 메시의 같은 이름 모프를 따르게 한다. 번호까지 같으면 값 배열을 함께 쓰고(동작 클립이 쓴 값이 그대로 보인다),
 * 다르면 매 프레임 이름으로 옮겨 적는 함수를 syncs에 넣는다.
 */
function shareMorphs(source: THREE.Mesh, mesh: THREE.SkinnedMesh, base: THREE.SkinnedMesh | undefined, syncs: (() => void)[]) {
  const dictionary = source.morphTargetDictionary;
  if (!dictionary || !source.morphTargetInfluences?.length) return;
  mesh.morphTargetDictionary = { ...dictionary };

  const baseDictionary = base?.morphTargetDictionary;
  const baseInfluences = base?.morphTargetInfluences;
  const pairs: [number, number][] = [];
  if (baseDictionary && baseInfluences) {
    for (const [name, index] of Object.entries(dictionary)) {
      const from = baseDictionary[name];
      if (from !== undefined) pairs.push([index, from]);
    }
  }
  const sameOrder =
    baseInfluences !== undefined && baseInfluences.length === source.morphTargetInfluences.length && pairs.length === baseInfluences.length && pairs.every(([a, b]) => a === b);
  if (sameOrder && baseInfluences) {
    mesh.morphTargetInfluences = baseInfluences;
    return;
  }
  const influences = source.morphTargetInfluences.map(() => 0);
  mesh.morphTargetInfluences = influences;

  if (baseInfluences && pairs.length > 0) {
    syncs.push(() => {
      for (const [to, from] of pairs) influences[to] = baseInfluences[from] ?? 0;
    });
  }
}

/** 부품을 읽거나 그리다 오류가 나면 그 칸은 기본 메시로 둔다. */
class AppearancePartErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 외모 부품을 불러오지 못했습니다", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
