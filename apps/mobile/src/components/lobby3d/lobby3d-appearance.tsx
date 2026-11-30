import { useLoader } from "@react-three/fiber/native";
import { Component, Suspense, useEffect, useMemo, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { APPEARANCE_PART_SLOTS, hairColorOf, skinToneColor, type Appearance, type AppearancePartSlot } from "@/lib/lobby3d/appearance";
import { wearDraw } from "@/lib/lobby3d/wear";
import { hideObjects } from "./base-mesh-visibility";

// 플레이어 외모 입히기(캐릭터 외모 고르기): 부품(머리 모양·눈·코·입) 바꾸기와 피부색·머리색 칠하기.
//
// 색: 피부·머리색을 따르는 재질에 셰이더 조각 하나를 더한다(patchAppearanceMaterial). 그림의 텍셀이 피부 기준색에 가까우면 고른 피부색 쪽으로 곱하고,
// 머리카락 기준색에 가까우면 고른 머리색으로 바꾼다. 재질 색을 통째로 곱하지 않는 것은, 눈·입 메시 그림에 눈꺼풀·입술(피부색)과 눈동자가 함께 있고
// 머리카락 그림이 거의 검은색(곱해서는 밝은 색이 나오지 않는다)이기 때문이다. 이 재질들은 같은 셰이더 하나를 함께 쓴다.
//
// 부품: 부품마다 GLB 하나(뼈대로 휘는 메시, player-human.glb와 같은 뼈 이름·묶음 행렬). 눈은 blink, 입은 mouth_open 모프를 갖는다.
// 착용 옷(skin)처럼 플레이어 뼈대에 뼈 이름으로 다시 묶고, 그리는 동안 그 칸의 기본 메시(buzz_cut·eyes·mouth)를 숨긴다(그리기 횟수는 그대로다).
// 표정은 동작 클립이 기본 메시(eyes·mouth)의 모프 값을 움직이므로, 부품은 숨긴 기본 메시의 모프 값 배열을 함께 쓴다(이름이 같은 모프끼리).
// 모자를 쓰면 머리 부품은 모자 아래용 모델(underHat)을 쓴다.
// 부품을 더하려면 모델을 assets/models/appearance/에 넣고 APPEARANCE_PARTS에 한 줄 더한다.

/** player-human.glb 그림에서 잰 피부색(몸·얼굴의 대부분 텍셀). */
export const PLAYER_SKIN_BASE = "#efba99";
/** player-human.glb 그림에서 잰 머리카락 색(buzz_cut 텍셀 대부분). */
export const PLAYER_HAIR_BASE = "#212225";
/** player-human.glb 그림에서 잰 눈썹 색. 눈썹도 머리색을 따른다. */
export const PLAYER_BROW_BASE = "#151619";

/** 외모 색을 따르는 플레이어 기본 메시와 그 메시의 머리색 기준(null이면 머리색을 따르지 않는다). 피부색은 모두 따른다(눈꺼풀·입술·머리 선). */
export const APPEARANCE_BASE_MESHES: Readonly<Record<string, { hairBase: string | null }>> = {
  body_skin: { hairBase: null },
  head_skin: { hairBase: null },
  eyes: { hairBase: null },
  mouth: { hairBase: null },
  brows: { hairBase: PLAYER_BROW_BASE },
  buzz_cut: { hairBase: PLAYER_HAIR_BASE }
};

/** 부품 칸마다 부품을 그리는 동안 숨길 플레이어 기본 메시. 코는 기본 메시가 없다. */
export const PART_BASE_MESHES: Readonly<Record<AppearancePartSlot, readonly string[]>> = {
  hair: ["buzz_cut"],
  eyes: ["eyes"],
  nose: [],
  mouth: ["mouth"]
};

export interface AppearancePart {
  id: string;
  slot: AppearancePartSlot;
  /** 부품 모델 파일(require한 번들 자산을 돌려준다. 그릴 때 처음 찾는다). null이면 플레이어 모델의 기본 메시를 그대로 쓴다(코는 아무것도 그리지 않는다). */
  model: (() => string) | null;
  /** 모자를 쓸 때 쓰는 머리 모델. 없으면 모자를 써도 model을 쓴다. */
  underHat?: (() => string) | null;
  /** 이 부품 그림의 피부 기준색(없으면 플레이어 모델과 같다). */
  skinBase?: string;
  /** 이 부품 그림의 머리카락 기준색(머리 부품만. 없으면 플레이어 모델과 같다). */
  hairBase?: string;
}

/**
 * 그릴 수 있는 부품. 칸마다 첫 줄이 기본(지금 모델의 메시)이다.
 * 새 부품: `{ id: "<id>", slot: "hair", model: () => require("../../../assets/models/appearance/hair-<id>.glb") as string,
 *   underHat: () => require("../../../assets/models/appearance/hair-<id>-under-hat.glb") as string }`처럼 더한다.
 */
export const APPEARANCE_PARTS: readonly AppearancePart[] = [
  { id: "buzz", slot: "hair", model: null },
  { id: "basic", slot: "eyes", model: null },
  { id: "none", slot: "nose", model: null },
  { id: "basic", slot: "mouth", model: null }
];

/** 칸의 그 id 부품. 모르는 id면 그 칸의 기본 부품이다. */
export function appearancePart(slot: AppearancePartSlot, id: string, parts: readonly AppearancePart[] = APPEARANCE_PARTS): AppearancePart {
  const inSlot = parts.filter((part) => part.slot === slot);
  return inSlot.find((part) => part.id === id) ?? inSlot[0] ?? { id, slot, model: null };
}

// ---------- 색 ----------

/** 외모 색 재질의 값(재질마다 따로, 셰이더는 함께 쓴다). */
export interface AppearanceUniforms {
  /** 피부 기준색(화면 색 0~1). */
  skinBase: { value: THREE.Vector3 };
  /** 피부 텍셀에 곱할 값(선형). 1,1,1이면 그대로. */
  skinTint: { value: THREE.Vector3 };
  /** 머리카락 기준색(화면 색 0~1). */
  hairBase: { value: THREE.Vector3 };
  /** 머리카락 텍셀을 바꿀 색(선형). */
  hairColor: { value: THREE.Vector3 };
  /** 1이면 머리카락 텍셀을 바꾼다. */
  hairOn: { value: number };
}

interface AppearanceMaterialData {
  uniforms: AppearanceUniforms;
  skinBase: string;
  hairBase: string | null;
}

/** #rrggbb를 화면 색(0~1)으로. */
function srgbOf(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** #rrggbb를 선형 값으로(셰이더가 색을 섞는 값). */
export function linearOf(hex: string): [number, number, number] {
  return srgbOf(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
}

function srgbVector(hex: string): THREE.Vector3 {
  return new THREE.Vector3(...srgbOf(hex));
}

/**
 * 카툰 재질에 외모 색 조각을 더한다. 기준색과 가까운 텍셀만 바꾸므로 눈동자·입 안·머리 선의 다른 색은 그대로다.
 * hairBase가 null이면 머리색을 따르지 않는다. 처음에는 아무 색도 바꾸지 않는다(applyAppearanceColors로 정한다).
 */
export function patchAppearanceMaterial(material: THREE.MeshToonMaterial, bases: { skin?: string; hair?: string | null } = {}): AppearanceUniforms {
  const skinBase = bases.skin ?? PLAYER_SKIN_BASE;
  const hairBase = bases.hair ?? null;
  const uniforms: AppearanceUniforms = {
    skinBase: { value: srgbVector(skinBase) },
    skinTint: { value: new THREE.Vector3(1, 1, 1) },
    hairBase: { value: srgbVector(hairBase ?? PLAYER_HAIR_BASE) },
    hairColor: { value: new THREE.Vector3(1, 1, 1) },
    hairOn: { value: 0 }
  };
  const data: AppearanceMaterialData = { uniforms, skinBase, hairBase };
  material.userData.appearance = data;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.appearanceSkinBase = uniforms.skinBase;
    shader.uniforms.appearanceSkinTint = uniforms.skinTint;
    shader.uniforms.appearanceHairBase = uniforms.hairBase;
    shader.uniforms.appearanceHairColor = uniforms.hairColor;
    shader.uniforms.appearanceHairOn = uniforms.hairOn;
    shader.fragmentShader =
      "uniform vec3 appearanceSkinBase;\nuniform vec3 appearanceSkinTint;\nuniform vec3 appearanceHairBase;\nuniform vec3 appearanceHairColor;\nuniform float appearanceHairOn;\n" +
      shader.fragmentShader.replace("#include <map_fragment>", APPEARANCE_FRAGMENT);
  };
  // 외모 재질은 모두 같은 셰이더다(값만 재질마다 다르다)
  material.customProgramCacheKey = () => "writeloop-appearance";
  return uniforms;
}

/** 그림 텍셀(선형)을 화면 색으로 바꿔 기준색과 거리를 잰다. 피부는 0.24 안이면 모두, 0.30 밖이면 바꾸지 않는다(눈 흰자 0.31). 머리카락은 0.10~0.18. */
const APPEARANCE_FRAGMENT = `#include <map_fragment>
#ifdef USE_MAP
{
	vec3 appearanceTexel = sRGBTransferOETF( vec4( sampledDiffuseColor.rgb, 1.0 ) ).rgb;
	float appearanceSkinKey = 1.0 - smoothstep( 0.24, 0.30, distance( appearanceTexel, appearanceSkinBase ) );
	float appearanceHairKey = appearanceHairOn * ( 1.0 - smoothstep( 0.10, 0.18, distance( appearanceTexel, appearanceHairBase ) ) );
	diffuseColor.rgb *= mix( vec3( 1.0 ), appearanceSkinTint, appearanceSkinKey );
	vec3 appearanceLuma = vec3( 0.2126, 0.7152, 0.0722 );
	float appearanceBaseLuma = max( dot( sRGBTransferEOTF( vec4( appearanceHairBase, 1.0 ) ).rgb, appearanceLuma ), 1e-4 );
	float appearanceShade = clamp( dot( sampledDiffuseColor.rgb, appearanceLuma ) / appearanceBaseLuma, 0.6, 1.6 );
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuse * appearanceHairColor * appearanceShade, appearanceHairKey );
}
#endif`;

/** 외모 색 재질에 고른 피부색·머리색(화면 색 #rrggbb, null이면 그림 그대로)을 넣는다. 셰이더는 다시 만들지 않는다. */
export function applyAppearanceColors(materials: Iterable<THREE.Material>, skin: string | null, hair: string | null): void {
  for (const material of materials) {
    const data = material.userData.appearance as AppearanceMaterialData | undefined;
    if (!data) continue;
    if (skin) {
      const target = linearOf(skin);
      const base = linearOf(data.skinBase);
      data.uniforms.skinTint.value.set(...(target.map((c, i) => c / Math.max(base[i], 1e-4)) as [number, number, number]));
    } else {
      data.uniforms.skinTint.value.set(1, 1, 1);
    }
    const hairOn = Boolean(hair && data.hairBase);
    data.uniforms.hairOn.value = hairOn ? 1 : 0;
    if (hair && hairOn) data.uniforms.hairColor.value.set(...linearOf(hair));
  }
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
  /** 플레이어와 같은 외곽선 재질을 만든다. */
  outline: (geometry: THREE.BufferGeometry) => THREE.Material;
  /** 동작을 섞은 뒤 매 프레임 부르는 모프 값 맞추기(기본 메시와 모프 순서가 다른 부품만). */
  morphSyncs: Set<() => void>;
}

interface AppearanceColors {
  skin: string | null;
  hair: string | null;
}

/** 고른 외모의 부품을 붙인다. 기본 부품(모델 없음)은 아무것도 하지 않는다. hat은 지금 쓴 모자 id다. */
export function AppearanceParts({ host, appearance, hat }: { host: AppearanceHost; appearance: Appearance; hat: string | null }) {
  // 모자를 받은 목록으로 그릴 수 있을 때만 모자를 쓴 것으로 본다(목록이 바뀌면 다시 본다)
  useItemCatalog();
  const hatOn = Boolean(hat) && wearDraw(hat)?.slot === "hat";
  const skin = skinToneColor(appearance.skin);
  const hair = hairColorOf(appearance.hairColor);
  const colors = useMemo<AppearanceColors>(() => ({ skin, hair }), [skin, hair]);
  return (
    <>
      {APPEARANCE_PART_SLOTS.map((slot) => {
        const part = appearancePart(slot, appearance[slot]);
        const model = hatOn && part.underHat ? part.underHat : part.model;
        if (!model) return null;
        const file = model();
        return (
          <AppearancePartErrorBoundary key={`${slot}:${part.id}:${file}`}>
            <Suspense fallback={null}>
              <AppearancePiece host={host} part={part} file={file} colors={colors} />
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
function AppearancePiece({ host, part, file, colors }: { host: AppearanceHost; part: AppearancePart; file: string; colors: AppearanceColors }) {
  const gltf = useLoader(GLTFLoader, file) as GLTF;
  const built = useMemo(() => buildPart(host, part, gltf), [host, part, gltf]);

  useEffect(() => {
    const parent = host.body.parent;
    if (parent) for (const object of built.objects) parent.add(object);
    host.kit.toonMaterials.push(...built.materials);
    for (const sync of built.syncs) host.morphSyncs.add(sync);
    const baseObjects = PART_BASE_MESHES[part.slot].flatMap((name) => [...(host.baseMeshes.get(name) ?? [])]);
    const restore = hideObjects(baseObjects);
    return () => {
      restore();
      for (const sync of built.syncs) host.morphSyncs.delete(sync);
      for (const m of built.materials) {
        const i = host.kit.toonMaterials.indexOf(m);
        if (i >= 0) host.kit.toonMaterials.splice(i, 1);
      }
      for (const object of built.objects) object.removeFromParent();
      built.disposables.forEach((d) => d.dispose());
    };
  }, [built, host, part.slot]);

  useEffect(() => {
    applyAppearanceColors(built.materials, colors.skin, colors.hair);
  }, [built, colors]);

  return null;
}

interface BuiltPart {
  objects: THREE.SkinnedMesh[];
  materials: THREE.MeshToonMaterial[];
  syncs: (() => void)[];
  disposables: (THREE.Material | THREE.BufferGeometry)[];
}

/** 부품 모델의 뼈대로 휘는 메시마다 플레이어 뼈대에 다시 묶은 메시와 외곽선 껍질을 만든다. */
export function buildPart(host: AppearanceHost, part: AppearancePart, gltf: GLTF): BuiltPart {
  const built: BuiltPart = { objects: [], materials: [], syncs: [], disposables: [] };
  const skeleton = host.body.skeleton;
  const boneIndex = new Map(skeleton.bones.map((bone, i) => [bone.name, i]));
  const sources: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) sources.push(o as THREE.SkinnedMesh);
  });
  // 표정 모프를 함께 쓸 기본 메시(눈·입)
  const baseName = PART_BASE_MESHES[part.slot][0];
  const base = baseName ? (host.baseMeshes.get(baseName)?.[0] as THREE.SkinnedMesh | undefined) : undefined;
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
    const material = new THREE.MeshToonMaterial({
      map: sourceMaterial.map ?? null,
      color: sourceMaterial.map ? 0xffffff : sourceMaterial.color.clone(),
      gradientMap: host.kit.gradient,
      side: THREE.DoubleSide
    });
    patchAppearanceMaterial(material, { skin: part.skinBase, hair: part.slot === "hair" ? (part.hairBase ?? PLAYER_HAIR_BASE) : null });
    built.materials.push(material);
    built.disposables.push(material);
    const shellMaterial = host.outline(geometry);
    built.disposables.push(shellMaterial);
    const mesh = new THREE.SkinnedMesh(geometry, material);
    const shell = new THREE.SkinnedMesh(geometry, shellMaterial);
    // 동작 클립은 기본 메시 이름(eyes·mouth)으로 모프를 찾는다. 부품이 그 이름을 가로채지 않게 이름을 따로 둔다
    mesh.name = `appearance_${part.slot}`;
    shell.name = `appearance_${part.slot}_outline`;
    for (const m of [mesh, shell]) {
      m.bind(skeleton, host.body.bindMatrix);
      m.raycast = () => {};
      m.frustumCulled = false;
    }
    shareMorphs(source, mesh, shell, base, built.syncs);
    built.objects.push(mesh, shell);
  }
  return built;
}

/**
 * 부품의 모프(blink·mouth_open)가 기본 메시의 같은 이름 모프를 따르게 한다. 번호까지 같으면 값 배열을 함께 쓰고(동작 클립이 쓴 값이 그대로 보인다),
 * 다르면 매 프레임 이름으로 옮겨 적는 함수를 syncs에 넣는다. 외곽선 껍질도 같은 값을 쓴다.
 */
function shareMorphs(source: THREE.Mesh, mesh: THREE.SkinnedMesh, shell: THREE.SkinnedMesh, base: THREE.SkinnedMesh | undefined, syncs: (() => void)[]) {
  const dictionary = source.morphTargetDictionary;
  if (!dictionary || !source.morphTargetInfluences?.length) return;
  mesh.morphTargetDictionary = { ...dictionary };
  shell.morphTargetDictionary = mesh.morphTargetDictionary;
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
    shell.morphTargetInfluences = baseInfluences;
    return;
  }
  const influences = source.morphTargetInfluences.map(() => 0);
  mesh.morphTargetInfluences = influences;
  shell.morphTargetInfluences = influences;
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
