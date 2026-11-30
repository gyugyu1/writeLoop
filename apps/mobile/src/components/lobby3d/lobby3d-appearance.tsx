import { useLoader } from "@react-three/fiber/native";
import { Component, Suspense, useEffect, useMemo, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { APPEARANCE_PART_SLOTS, hairColorOf, MODEL_HAIR_COLOR, skinToneColor, type Appearance, type AppearancePartSlot } from "@/lib/lobby3d/appearance";
import { wearDraw } from "@/lib/lobby3d/wear";
import { hideObjects } from "./base-mesh-visibility";

// 플레이어 외모 입히기(캐릭터 외모 고르기): 부품(머리 모양·눈·코·입) 바꾸기와 피부색·머리색 칠하기.
// 플레이어 모델은 외모 부품 제작물의 색 바꾸기용 본체(player-human.glb, 제작물의 player-human-tint-ready.glb)다.
//
// 색(제작물 notes.md "앱 연결"의 방식): 셰이더를 고치지 않고 재질 색과 정점 색만 바꾼다.
// - 피부: 몸·머리·기본 코(body_skin·head_skin·nose_default)는 그림의 피부 자리가 중립색이고 재질 색(기본 #EFBA99)을 곱한다. 고른 피부색을 재질 색에 넣는다.
//   기본 눈·입(eyes·mouth)은 눈꺼풀·아랫입술 꼭짓점(_skin_tint가 1)의 정점 색을 고른 피부색으로 바꾼다(정점 색을 켠다).
// - 머리: 머리 부품은 중립 회색 정점 색이고 재질 색에 고른 머리색을 넣어 곱한다. 모델의 기본 머리(buzz_cut)와 눈썹은 그림이 거의 검은색이라
//   곱해서는 밝아지지 않는다. 그래서 머리색이 모델 그대로(먹빛)가 아니면 짧은 머리도 부품(buzz-cut.glb)으로 그리고, 눈썹은 그림 없는 단색 재질로 바꾼다.
//
// 부품: 부품마다 GLB 하나(뼈대로 휘는 메시, 플레이어와 같은 뼈 이름·역바인드 행렬). 눈은 blink, 입은 mouth_open 모프를 갖는다.
// 착용 옷(skin)처럼 플레이어 뼈대에 뼈 이름으로 다시 묶고, 그리는 동안 그 칸의 기본 메시(buzz_cut·eyes·mouth, 코는 기본 코)를 숨긴다.
// 표정은 동작 클립이 기본 메시(eyes·mouth)의 모프 값을 움직이므로, 부품은 숨긴 기본 메시의 모프 값을 함께 쓴다(이름이 같은 모프끼리).
// 모자를 쓰면 머리 부품은 모자 아래용 모델(underHat)을 쓴다. 부품은 고른 것만 읽는다.
//
// 그리기 횟수·셰이더: 기본 외모는 부품을 읽지 않고 모델 메시만 그린다. 본체에서 떨어진 기본 코는 머리에 합쳐 그려(mergeDefaultNose)
// 그리기 횟수가 코가 떨어지기 전과 같다. 정점 색을 켠 눈·입 재질이 셰이더 하나를 더 쓴다(색을 바꾸는 셰이더 조각을 쓰던 앞 방식과 같은 수).
// 부품을 더하려면 모델을 assets/models/appearance/<칸>/에 넣고 APPEARANCE_PARTS에 한 줄 더한다.

/** 부품 칸마다 부품을 그리는 동안 숨길 플레이어 기본 메시. 코는 머리에 합쳐 그리므로 AppearanceHost.hideDefaultNose로 숨긴다. */
export const PART_BASE_MESHES: Readonly<Record<AppearancePartSlot, readonly string[]>> = {
  hair: ["buzz_cut"],
  eyes: ["eyes"],
  nose: [],
  mouth: ["mouth"]
};

/** 고른 피부색을 재질 색으로 곱하는 플레이어 메시. */
export const SKIN_TINT_MESHES = ["body_skin", "head_skin", "nose_default"] as const;
/** 머리색을 따르는 눈썹 메시. */
export const BROW_MESH = "brows";
/** 모델의 머리카락·눈썹 그림 색. 눈썹을 머리색으로 칠할 때 이 비율만큼 머리색보다 어둡게 한다. */
const MODEL_HAIR_TEXEL = "#232427";
const MODEL_BROW_TEXEL = "#151619";

export interface AppearancePart {
  id: string;
  slot: AppearancePartSlot;
  /** 부품 모델 파일(require한 번들 자산을 돌려준다. 그릴 때 처음 찾는다). null이면 늘 플레이어 모델의 기본 메시를 쓴다. */
  model: (() => string) | null;
  /** 모자를 쓸 때 쓰는 머리 모델. 없으면 모자를 써도 model을 쓴다. */
  underHat?: (() => string) | null;
  /**
   * 플레이어 모델의 기본 메시(buzz_cut)와 같은 모양이다. 머리색이 모델 그대로이면 모자를 써도 부품을 읽지 않고 기본 메시를 그린다
   * (기본 외모가 지금 모습 그대로이고 그리기·셰이더가 늘지 않게). 다른 머리색이면 부품으로 그린다.
   */
  sameAsBase?: boolean;
}

/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * 그릴 수 있는 부품(외모 부품 제작물 manifest.json의 id). 칸마다 첫 줄이 기본이다.
 * 기본 눈(button)·입(classic)·코(none)는 플레이어 모델의 메시 그대로라 부품 파일이 없다(제작물의 button.glb·classic.glb는 모델 메시와 같고, none.glb는 빈 자리표시자다).
 */
export const APPEARANCE_PARTS: readonly AppearancePart[] = [
  {
    id: "buzz-cut",
    slot: "hair",
    sameAsBase: true,
    model: () => require("../../../assets/models/appearance/hair/buzz-cut.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/buzz-cut-under-hat.glb") as string
  },
  {
    id: "crop",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/crop.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/crop-under-hat.glb") as string
  },
  {
    id: "side-part",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/side-part.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/side-part-under-hat.glb") as string
  },
  {
    id: "soft-fringe",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/soft-fringe.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/soft-fringe-under-hat.glb") as string
  },
  {
    id: "swept",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/swept.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/swept-under-hat.glb") as string
  },
  {
    id: "bob",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/bob.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/bob-under-hat.glb") as string
  },
  {
    id: "curl-cloud",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/curl-cloud.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/curl-cloud-under-hat.glb") as string
  },
  {
    id: "double-buns",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/double-buns.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/double-buns-under-hat.glb") as string
  },
  {
    id: "quiff",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/quiff.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/quiff-under-hat.glb") as string
  },
  {
    id: "ponytail",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/ponytail.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/ponytail-under-hat.glb") as string
  },
  {
    id: "petal-shag",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/petal-shag.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/petal-shag-under-hat.glb") as string
  },
  {
    id: "twin-braids",
    slot: "hair",
    model: () => require("../../../assets/models/appearance/hair/twin-braids.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/twin-braids-under-hat.glb") as string
  },
  { id: "button", slot: "eyes", model: null },
  { id: "pebble", slot: "eyes", model: () => require("../../../assets/models/appearance/eyes/pebble.glb") as string },
  { id: "oval", slot: "eyes", model: () => require("../../../assets/models/appearance/eyes/oval.glb") as string },
  { id: "mellow", slot: "eyes", model: () => require("../../../assets/models/appearance/eyes/mellow.glb") as string },
  { id: "crescent", slot: "eyes", model: () => require("../../../assets/models/appearance/eyes/crescent.glb") as string },
  { id: "doe", slot: "eyes", model: () => require("../../../assets/models/appearance/eyes/doe.glb") as string },
  { id: "starry", slot: "eyes", model: () => require("../../../assets/models/appearance/eyes/starry.glb") as string },
  { id: "tilt", slot: "eyes", model: () => require("../../../assets/models/appearance/eyes/tilt.glb") as string },
  { id: "none", slot: "nose", model: null },
  { id: "dot", slot: "nose", model: () => require("../../../assets/models/appearance/nose/dot.glb") as string },
  { id: "round", slot: "nose", model: () => require("../../../assets/models/appearance/nose/round.glb") as string },
  { id: "button", slot: "nose", model: () => require("../../../assets/models/appearance/nose/button.glb") as string },
  { id: "petal", slot: "nose", model: () => require("../../../assets/models/appearance/nose/petal.glb") as string },
  { id: "bridge", slot: "nose", model: () => require("../../../assets/models/appearance/nose/bridge.glb") as string },
  { id: "classic", slot: "mouth", model: null },
  { id: "smile", slot: "mouth", model: () => require("../../../assets/models/appearance/mouth/smile.glb") as string },
  { id: "smirk", slot: "mouth", model: () => require("../../../assets/models/appearance/mouth/smirk.glb") as string },
  { id: "pout", slot: "mouth", model: () => require("../../../assets/models/appearance/mouth/pout.glb") as string },
  { id: "flat", slot: "mouth", model: () => require("../../../assets/models/appearance/mouth/flat.glb") as string },
  { id: "dimple", slot: "mouth", model: () => require("../../../assets/models/appearance/mouth/dimple.glb") as string },
  { id: "kitty", slot: "mouth", model: () => require("../../../assets/models/appearance/mouth/kitty.glb") as string },
  { id: "grin", slot: "mouth", model: () => require("../../../assets/models/appearance/mouth/grin.glb") as string }
];
/* eslint-enable @typescript-eslint/no-require-imports */

/** 칸의 그 id 부품. 모르는 id면 그 칸의 기본 부품이다. */
export function appearancePart(slot: AppearancePartSlot, id: string, parts: readonly AppearancePart[] = APPEARANCE_PARTS): AppearancePart {
  const inSlot = parts.filter((part) => part.slot === slot);
  return inSlot.find((part) => part.id === id) ?? inSlot[0] ?? { id, slot, model: null };
}

/**
 * 이 부품을 그릴 모델 파일(require 함수). null이면 플레이어 모델의 기본 메시를 그린다.
 * hairColor는 고른 머리색(#RRGGBB)이다. 모델 그대로의 머리색이면 기본 메시와 같은 모양의 부품(sameAsBase)은 읽지 않는다.
 */
export function partModel(part: AppearancePart, hatOn: boolean, hairColor: string): (() => string) | null {
  if (part.sameAsBase && sameColor(hairColor, MODEL_HAIR_COLOR)) return null;
  return (hatOn && part.underHat ? part.underHat : part.model) ?? null;
}

function sameColor(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

// ---------- 플레이어 모델의 외모 메시 ----------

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

/** 기본 코를 머리에 합친 결과. head는 머리 메시와 외곽선 껍질이고, 코를 바꾸면 headOnly로 바꿔 그린다. */
export interface MergedNose {
  merged: THREE.BufferGeometry;
  headOnly: THREE.BufferGeometry;
}

/**
 * 본체에서 떨어진 기본 코(nose_default)를 머리(head_skin)에 합친 기하를 만든다(같은 재질·뼈대라 한 번에 그린다).
 * 합칠 수 없으면(위치·뼈대·속성이 다름) null이고, 그때는 코를 따로 그린다. 돌려준 merged는 부르는 쪽이 버린다(dispose).
 */
export function mergeDefaultNose(head: THREE.SkinnedMesh, nose: THREE.SkinnedMesh): MergedNose | null {
  if (!head.matrix.equals(nose.matrix) || !head.bindMatrix.equals(nose.bindMatrix)) return null;
  const a = head.skeleton.bones;
  const b = nose.skeleton.bones;
  if (a.length !== b.length || a.some((bone, i) => bone !== b[i])) return null;
  const merged = appendGeometry(head.geometry, nose.geometry);
  return merged ? { merged, headOnly: head.geometry } : null;
}

/** 같은 속성을 가진 두 기하(번호 매긴 삼각형, 모프 없음)를 이어 붙인다. 못 하면 null. */
function appendGeometry(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry | null {
  if (!a.index || !b.index) return null;
  if (Object.keys(a.morphAttributes).length > 0 || Object.keys(b.morphAttributes).length > 0) return null;
  const names = Object.keys(a.attributes);
  if (names.length !== Object.keys(b.attributes).length) return null;
  const merged = new THREE.BufferGeometry();
  for (const name of names) {
    const x = a.attributes[name] as THREE.BufferAttribute;
    const y = b.attributes[name] as THREE.BufferAttribute | undefined;
    if (!y || (x as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || (y as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return null;
    if (x.itemSize !== y.itemSize || x.normalized !== y.normalized || x.array.constructor !== y.array.constructor) return null;
    const Typed = x.array.constructor as new (length: number) => THREE.TypedArray;
    const array = new Typed(x.count * x.itemSize + y.count * y.itemSize);
    array.set(x.array.subarray(0, x.count * x.itemSize));
    array.set(y.array.subarray(0, y.count * y.itemSize), x.count * x.itemSize);
    merged.setAttribute(name, new THREE.BufferAttribute(array, x.itemSize, x.normalized));
  }
  const offset = a.attributes.position.count;
  const total = offset + b.attributes.position.count;
  const index = total > 65535 ? new Uint32Array(a.index.count + b.index.count) : new Uint16Array(a.index.count + b.index.count);
  for (let i = 0; i < a.index.count; i += 1) index[i] = a.index.getX(i);
  for (let i = 0; i < b.index.count; i += 1) index[a.index.count + i] = b.index.getX(i) + offset;
  merged.setIndex(new THREE.BufferAttribute(index, 1));
  return merged;
}

/** 플레이어 모델의 외모 메시와 색을 바꾸는 데 쓰는 것. */
export interface AppearanceBase {
  /** 피부색을 재질 색으로 곱하는 재질(몸·머리·기본 코). */
  skinMaterials: THREE.MeshToonMaterial[];
  /** 피부 자리를 정점 색으로 칠하는 기하(기본 눈·입. 복제본마다 따로 가진 것). */
  skinMasks: THREE.BufferGeometry[];
  /** 눈썹: 모델 그림 재질과, 머리색을 바꿀 때 쓰는 단색 재질. */
  brows: { mesh: THREE.Mesh; drawn: THREE.Material; tinted: THREE.MeshToonMaterial } | null;
}

/** 머리색 → 눈썹 색(모델의 머리·눈썹 그림 색 비율만큼 어둡게). */
function browColor(hair: string): THREE.Color {
  const brow = new THREE.Color(MODEL_BROW_TEXEL);
  const base = new THREE.Color(MODEL_HAIR_TEXEL);
  const color = new THREE.Color(hair);
  return color.setRGB((color.r * brow.r) / base.r, (color.g * brow.g) / base.g, (color.b * brow.b) / base.b);
}

/** 고른 피부색·머리색(#RRGGBB)을 플레이어 모델의 외모 메시에 칠한다. 셰이더는 다시 만들지 않는다(눈썹만 머리색이 바뀌면 단색 재질로 바꾼다). */
export function paintAppearanceBase(base: AppearanceBase, skin: string, hair: string): void {
  for (const material of base.skinMaterials) material.color.set(skin);
  for (const geometry of base.skinMasks) paintSkinMask(geometry, skin);
  if (base.brows) {
    const modelColor = sameColor(hair, MODEL_HAIR_COLOR);
    if (!modelColor) base.brows.tinted.color.copy(browColor(hair));
    base.brows.mesh.material = modelColor ? base.brows.drawn : base.brows.tinted;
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
  /** 기본 코를 숨기고 되돌리는 함수를 돌려준다(코 부품을 그리는 동안). */
  hideDefaultNose: () => () => void;
  /** 플레이어와 같은 외곽선 재질을 만든다. */
  outline: (geometry: THREE.BufferGeometry) => THREE.Material;
  /** 동작을 섞은 뒤 매 프레임 부르는 모프 값 맞추기(기본 메시와 모프 순서가 다른 부품만). */
  morphSyncs: Set<() => void>;
}

interface AppearanceColors {
  skin: string;
  hair: string;
}

/** 고른 외모의 부품을 붙인다. 기본 메시로 그리는 부품은 아무것도 하지 않는다. hat은 지금 쓴 모자 id다. */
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
        const model = partModel(part, hatOn, hair);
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
    const restoreBase = hideObjects(baseObjects);
    const restoreNose = part.slot === "nose" ? host.hideDefaultNose() : null;
    return () => {
      restoreBase();
      restoreNose?.();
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
    for (const material of built.hairMaterials) material.color.set(colors.hair);
    for (const geometry of built.skinMasks) paintSkinMask(geometry, colors.skin);
  }, [built, colors]);

  return null;
}

interface BuiltPart {
  objects: THREE.SkinnedMesh[];
  materials: THREE.MeshToonMaterial[];
  /** 머리색을 재질 색으로 곱하는 재질(머리 부품). */
  hairMaterials: THREE.MeshToonMaterial[];
  /** 피부 자리를 정점 색으로 칠하는 기하. */
  skinMasks: THREE.BufferGeometry[];
  syncs: (() => void)[];
  disposables: (THREE.Material | THREE.BufferGeometry)[];
}

/** 부품 모델의 뼈대로 휘는 메시마다 플레이어 뼈대에 다시 묶은 메시와 외곽선 껍질을 만든다. */
export function buildPart(host: AppearanceHost, part: AppearancePart, gltf: GLTF): BuiltPart {
  const built: BuiltPart = { objects: [], materials: [], hairMaterials: [], skinMasks: [], syncs: [], disposables: [] };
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
    // 부품 색은 정점 색에 있다(머리는 중립 회색이라 재질 색에 머리색을 넣어 곱한다)
    const material = new THREE.MeshToonMaterial({
      map: sourceMaterial.map ?? null,
      color: sourceMaterial.color.clone(),
      vertexColors: Boolean(geometry.attributes.color),
      gradientMap: host.kit.gradient,
      side: THREE.DoubleSide
    });
    built.materials.push(material);
    built.disposables.push(material);
    if (part.slot === "hair") built.hairMaterials.push(material);
    if (hasSkinMask(geometry)) built.skinMasks.push(geometry);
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
