// 플레이어 외모 입히기(캐릭터 외모 고르기 명세 "진행" 3의 화면 층): 피부색·머리색 칠하기와 부품(머리 모양·눈·코·입) 바꾸기.
// 진짜 Character를 그리고 react-three-fiber의 useLoader만 가짜로 둔다(파일 이름 → 가짜 모델). 부품 모델 파일 이름은 jest의 .glb 변환으로
// 앱 폴더 기준 경로("assets/models/appearance/…")가 된다.
// 가짜 플레이어(외모 부품 제작물의 색 바꾸기용 본체와 같은 짜임): 뼈 넷(root·hips·spine·head),
// 외모 메시 일곱(body_skin·head_skin·nose_default: 피부 재질(재질 색 #EFBA99), eyes(blink)·mouth(mouth_open): 정점 색과 피부 자리 표시,
// brows·buzz_cut)과 티셔츠 하나. idle 클립은 눈을 감는다(eyes의 blink = 1). 부품이 표정을 따르는지 이 값으로 본다.
import { act, render } from "@testing-library/react-native";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Suspense, type MutableRefObject } from "react";
import * as THREE from "three";
import { APPEARANCE_PARTS, appearancePart, type AppearancePart } from "@/components/lobby3d/lobby3d-appearance";
import { Character, CharacterErrorBoundary, type CharacterHandle, type ToonKit } from "@/components/lobby3d/lobby3d-character";
import { setItemCatalog } from "@/lib/item-catalog-store";
import {
  DEFAULT_APPEARANCE,
  fillAppearance,
  HAIR_COLORS,
  hairColorOf,
  setPlayerAppearance,
  SKIN_TONES,
  skinToneColor,
  usePlayerAppearance,
  type AppearanceValue
} from "@/lib/lobby3d/appearance";
import { LobbySim } from "@/lib/lobby3d/engine";
import { NO_LOOK, type WearLook } from "@/lib/lobby3d/wear";

const mockModels = new Map<string, unknown>();
const mockLoaded: string[] = [];

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("@react-three/fiber/native", () => ({
  useLoader: (_loader: unknown, url: unknown) => {
    mockLoaded.push(String(url));
    const model = mockModels.get(String(url));
    if (!model) throw new Error(`테스트가 모르는 모델 파일: ${String(url)}`);
    return model;
  }
}));
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    loadAsync() {
      return new Promise(() => {});
    }
  }
}));
jest.mock("three/examples/jsm/utils/SkeletonUtils.js", () => ({
  clone: (source: THREE.Object3D) => {
    const sourceOf = new Map<unknown, THREE.Object3D>();
    const cloneOf = new Map<unknown, THREE.Object3D>();
    const cloned = source.clone(true);
    const walk = (a: THREE.Object3D, b: THREE.Object3D) => {
      sourceOf.set(b, a);
      cloneOf.set(a, b);
      a.children.forEach((child, i) => walk(child, b.children[i]));
    };
    walk(source, cloned);
    cloned.traverse((node) => {
      const skinned = node as THREE.SkinnedMesh;
      if (!skinned.isSkinnedMesh) return;
      const from = sourceOf.get(node) as THREE.SkinnedMesh;
      skinned.skeleton = from.skeleton.clone();
      skinned.bindMatrix.copy(from.bindMatrix);
      skinned.skeleton.bones = from.skeleton.bones.map((bone) => cloneOf.get(bone) as THREE.Bone);
      skinned.bind(skinned.skeleton, skinned.bindMatrix);
    });
    return cloned;
  }
}));
jest.mock("expo-file-system", () => require("../__fixtures__/wear-files-090").fakeExpoFileSystem());
jest.mock("../../assets/models/player-human.glb", () => "player-human.glb", { virtual: true });
jest.mock("../../assets/models/wear-goggles-human.glb", () => "wear-goggles-human.glb", { virtual: true });

const MOBILE = join(__dirname, "..", "..");
const PART_FILE = (slot: string, id: string) => `assets/models/appearance/${slot}/${id}.glb`;

// ---------- 가짜 모델 ----------

const PLAYER_BONES: [string, string | null][] = [
  ["root", null],
  ["hips", "root"],
  ["spine", "hips"],
  ["head", "spine"]
];
const SKIN_MESHES = ["body_skin", "head_skin", "nose_default"];
const MASK_MESHES = ["eyes", "mouth"];
const MORPHS: Record<string, string[]> = { eyes: ["blink"], mouth: ["mouth_open"] };
/** 본체 피부 재질의 재질 색(선형). 제작물 player-human-tint-ready.glb의 baseColorFactor와 같다. */
const MODEL_SKIN = new THREE.Color("#EFBA99");

/** 뼈대로 휘는 상자 메시. 모든 꼭짓점이 bone 번호 뼈를 따른다. morphs가 있으면 그 이름의 모프를 둔다. */
function skinnedBox(name: string, material: THREE.Material, boneNumber: number, morphs: string[] = []): THREE.SkinnedMesh {
  const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const count = geometry.attributes.position.count;
  const skinIndex = new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4);
  const skinWeight = new THREE.Float32BufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < count; i += 1) {
    skinIndex.setX(i, boneNumber);
    skinWeight.setX(i, 1);
  }
  geometry.setAttribute("skinIndex", skinIndex);
  geometry.setAttribute("skinWeight", skinWeight);
  if (morphs.length) {
    geometry.morphAttributes.position = morphs.map((morph) => {
      const attribute = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
      attribute.name = morph;
      return attribute;
    });
    geometry.morphTargetsRelative = true;
  }
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  return mesh;
}

/** 정점 색(모두 color)과, 앞 절반 꼭짓점이 피부 자리(_skin_tint 1)인 표시를 단다. */
function addSkinMask(geometry: THREE.BufferGeometry, color: THREE.Color) {
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const mask = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    colors.set([1, 1, 1], i * 3);
    if (i < count / 2) {
      colors.set([color.r, color.g, color.b], i * 3);
      mask[i] = 1;
    }
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("_skin_tint", new THREE.Float32BufferAttribute(mask, 1));
}

function bonesOf(list: [string, string | null][]) {
  const byName = new Map<string, THREE.Bone>();
  for (const [name, parent] of list) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.y = parent ? 0.25 : 0;
    if (parent) byName.get(parent)!.add(bone);
    byName.set(name, bone);
  }
  return { byName, bones: list.map(([name]) => byName.get(name)!) };
}

function fakePlayer() {
  const { byName, bones } = bonesOf(PLAYER_BONES);
  const scene = new THREE.Group();
  scene.add(byName.get("root")!);
  scene.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const matte = new THREE.MeshStandardMaterial({ map });
  const skin = new THREE.MeshStandardMaterial({ map, color: MODEL_SKIN.clone() });
  const meshes = [...SKIN_MESHES, ...MASK_MESHES, "brows", "buzz_cut", "top_white_pocket_tee"];
  for (const name of meshes) {
    const mesh = skinnedBox(name, SKIN_MESHES.includes(name) ? skin : matte, 3, MORPHS[name]);
    if (MASK_MESHES.includes(name)) addSkinMask(mesh.geometry, MODEL_SKIN);
    scene.add(mesh);
    mesh.bind(skeleton);
  }
  // idle: 눈을 감고(blink 1) 입을 반쯤 벌린다(mouth_open 0.5)
  const idle = new THREE.AnimationClip("idle", 1, [
    new THREE.NumberKeyframeTrack("eyes.morphTargetInfluences", [0, 1], [1, 1]),
    new THREE.NumberKeyframeTrack("mouth.morphTargetInfluences", [0, 1], [0.5, 0.5])
  ]);
  return { scene, scenes: [scene], animations: [idle], cameras: [], asset: {}, parser: {}, userData: {} };
}

/** 부품 모델: 뼈 순서가 플레이어와 다르다(head가 0번). 메시 이름은 칸 이름이고 중립 회색 정점 색을 갖는다. */
function fakePart(slot: string, morphs: string[] = []) {
  const { byName, bones } = bonesOf([
    ["root", null],
    ["hips", "root"],
    ["spine", "hips"],
    ["head", "spine"]
  ]);
  const ordered = [bones[3], bones[2], bones[1], bones[0]];
  const scene = new THREE.Group();
  scene.add(byName.get("root")!);
  scene.updateMatrixWorld(true);
  const material = new THREE.MeshStandardMaterial();
  const mesh = skinnedBox(slot, material, 0, morphs);
  const count = mesh.geometry.attributes.position.count;
  mesh.geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(0.8), 3));
  scene.add(mesh);
  mesh.bind(new THREE.Skeleton(ordered));
  return { scene, scenes: [scene], animations: [], cameras: [], asset: {}, parser: {}, userData: {} };
}

// ---------- 그리기 ----------

function newKit(): ToonKit {
  return { gradient: new THREE.DataTexture(new Uint8Array([150, 210, 255]), 3, 1), toonMaterials: [] };
}

async function flushAsync() {
  for (let index = 0; index < 6; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

interface Props {
  appearance?: AppearanceValue | null;
  look?: WearLook | null;
}

function element(handleRef: MutableRefObject<CharacterHandle | null>, kit: ToonKit, props: Props) {
  return (
    <CharacterErrorBoundary>
      <Suspense fallback={null}>
        <Character kit={kit} outline={1} handleRef={handleRef} {...props} />
      </Suspense>
    </CharacterErrorBoundary>
  );
}

async function draw(props: Props = {}) {
  const handleRef: MutableRefObject<CharacterHandle | null> = { current: null };
  const kit = newKit();
  const view = await render(element(handleRef, kit, props));
  await flushAsync();
  expect(handleRef.current).not.toBeNull();
  const handle = handleRef.current!;
  const meshes = () => {
    const list: THREE.SkinnedMesh[] = [];
    handle.group.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) list.push(o as THREE.SkinnedMesh);
    });
    return list;
  };
  /** 기본 메시(외곽선 껍질이 아닌 것). */
  const base = (name: string) => meshes().find((m) => m.name === name && m.material instanceof THREE.MeshToonMaterial)!;
  const shellOf = (name: string) => meshes().find((m) => m.name === "" && m.geometry === base(name).geometry)!;
  const parts = () => meshes().filter((m) => m.name.startsWith("appearance_"));
  const toon = (mesh: THREE.Mesh) => mesh.material as THREE.MeshToonMaterial;
  const rerender = async (next: Props) => {
    await view.rerender(element(handleRef, kit, next));
    await flushAsync();
  };
  const tick = () => handle.update(new LobbySim({ x: 0, z: 0, reduceMotion: false }), 1 / 60, 0);
  return { handle, kit, meshes, base, shellOf, parts, toon, rerender, tick, unmount: view.unmount };
}

const rgb = (c: THREE.Color) => [c.r, c.g, c.b].map((v) => Number(v.toFixed(5)));
const colorAt = (geometry: THREE.BufferGeometry, i: number) => {
  const attribute = geometry.attributes.color as THREE.BufferAttribute;
  return [attribute.getX(i), attribute.getY(i), attribute.getZ(i)].map((v) => Number(v.toFixed(5)));
};
/** 상자 하나의 꼭짓점 수(BoxGeometry 24개). */
const BOX_VERTICES = 24;

const added: AppearancePart[] = [];
function addPart(part: AppearancePart) {
  (APPEARANCE_PARTS as AppearancePart[]).push(part);
  added.push(part);
}

beforeEach(() => {
  mockModels.clear();
  mockLoaded.length = 0;
  mockModels.set("player-human.glb", fakePlayer());
  setPlayerAppearance(null);
});
afterEach(() => {
  for (const part of added.splice(0)) {
    const list = APPEARANCE_PARTS as AppearancePart[];
    list.splice(list.indexOf(part), 1);
  }
  setPlayerAppearance(null);
});

// ---------- 외모 값 ----------

/** 외모 부품 제작물(C:\WriteLoop-asset\플레이어\외모_부품\out\colors.json)의 색. */
const PRODUCED_SKIN = [
  ["porcelain", "#F8DCC7", "우윳빛"],
  ["peach", "#EFBA99", "복숭아빛"],
  ["wheat", "#DBA27B", "밀빛"],
  ["sand", "#C89265", "모래빛"],
  ["amber", "#AF774F", "호박빛"],
  ["umber", "#915B3D", "갈색빛"],
  ["chestnut", "#75482F", "밤빛"],
  ["ebony", "#55362B", "짙은 밤빛"]
];
const PRODUCED_HAIR = [
  ["ink", "#232427", "먹빛"],
  ["espresso", "#392821", "에스프레소"],
  ["chestnut", "#654334", "밤나무"],
  ["copper", "#9B5235", "구리빛"],
  ["honey", "#C08C4E", "꿀빛"],
  ["silver", "#A8A4A6", "은빛"],
  ["lavender", "#9576AB", "라벤더"],
  ["mint", "#659E91", "민트"]
];
/** 제작물 manifest.json의 부품 id(모자용 머리 빼고). */
const PRODUCED_PARTS = {
  hair: ["buzz-cut", "crop", "side-part", "soft-fringe", "swept", "bob", "curl-cloud", "double-buns", "quiff", "ponytail", "petal-shag", "twin-braids"],
  eyes: ["button", "pebble", "oval", "mellow", "crescent", "doe", "starry", "tilt"],
  nose: ["none", "dot", "round", "button", "petal", "bridge"],
  mouth: ["classic", "smile", "smirk", "pout", "flat", "dimple", "kitty", "grin"]
};

describe("외모 값", () => {
  it("기본 외모는 제작물의 기본 부품 id와 모델 그대로의 색 id다", () => {
    expect(DEFAULT_APPEARANCE).toEqual({ hair: "buzz-cut", eyes: "button", nose: "none", mouth: "classic", skin: "peach", hairColor: "ink" });
  });

  it("비운 칸·빈 글·null은 기본값으로 채운다", () => {
    expect(fillAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(fillAppearance({ hair: "", eyes: null, skin: "ebony" })).toEqual({ ...DEFAULT_APPEARANCE, skin: "ebony" });
  });

  it("피부색·머리색은 제작물의 colors.json 여덟 개씩 그대로다(id·색·이름, 순서)", () => {
    expect(SKIN_TONES.map((t) => [t.id, t.color, t.label])).toEqual(PRODUCED_SKIN);
    expect(HAIR_COLORS.map((t) => [t.id, t.color, t.label])).toEqual(PRODUCED_HAIR);
  });

  it("색 id의 색을 돌려주고, 모르는 id는 기본 색이다", () => {
    expect(skinToneColor("ebony")).toBe("#55362B");
    expect(hairColorOf("mint")).toBe("#659E91");
    expect(skinToneColor("no-such")).toBe("#EFBA99");
    expect(hairColorOf("no-such")).toBe("#232427");
  });

  it("저장소 값을 바꾸면 구독한 화면이 새 값으로 다시 그린다", async () => {
    const seen: (AppearanceValue | null)[] = [];
    function Probe() {
      seen.push(usePlayerAppearance());
      return null;
    }
    await render(<Probe />);
    await act(async () => setPlayerAppearance({ hair: "crop" }));
    expect(seen[0]).toBeNull();
    expect(seen[seen.length - 1]).toEqual({ hair: "crop" });
  });

  it("모르는 부품 id는 그 칸의 기본 부품이다", () => {
    expect(appearancePart("eyes", "no-such").id).toBe(DEFAULT_APPEARANCE.eyes);
    expect(appearancePart("nose", "no-such").model).toBeNull();
  });
});

describe("부품 목록", () => {
  it("칸마다 제작물의 부품 id를 그 순서로 갖고, 첫 줄이 기본이다", () => {
    for (const [slot, ids] of Object.entries(PRODUCED_PARTS)) {
      expect({ slot, ids: APPEARANCE_PARTS.filter((p) => p.slot === slot).map((p) => p.id) }).toEqual({ slot, ids });
    }
    expect(APPEARANCE_PARTS.filter((p) => p.slot === "hair").map((p) => p.id)[0]).toBe(DEFAULT_APPEARANCE.hair);
  });

  it("기본 눈·코·입은 모델 메시로 그려 파일이 없고, 짧은 머리만 모델 메시와 같은 모양의 부품 파일을 갖는다", () => {
    expect(appearancePart("eyes", "button").model).toBeNull();
    expect(appearancePart("nose", "none").model).toBeNull();
    expect(appearancePart("mouth", "classic").model).toBeNull();
    expect(APPEARANCE_PARTS.filter((p) => p.sameAsBase).map((p) => p.id)).toEqual(["buzz-cut"]);
  });

  it("부품 파일은 칸 폴더의 <id>.glb이고 앱 자산에 있다. 머리는 모두 모자 아래용(<id>-under-hat.glb)을 갖는다", () => {
    const files: string[] = [];
    for (const part of APPEARANCE_PARTS) {
      if (!part.model) continue;
      expect(part.model()).toBe(PART_FILE(part.slot, part.id));
      files.push(part.model());
      if (part.slot === "hair") {
        expect(part.underHat?.()).toBe(PART_FILE("hair", `${part.id}-under-hat`));
        files.push(part.underHat!());
      } else {
        expect(part.underHat).toBeUndefined();
      }
    }
    // 머리 12 + 모자용 12, 눈 7, 코 5, 입 7(기본 눈·코·입은 파일이 없다)
    expect(files).toHaveLength(43);
    expect(files.filter((file) => !existsSync(join(MOBILE, file)))).toEqual([]);
  });

  it("부품 파일은 제작물처럼 메시 하나가 칸 이름이고, 눈은 blink, 입은 mouth_open 모프를 갖는다", () => {
    for (const part of APPEARANCE_PARTS) {
      if (!part.model) continue;
      const buffer = readFileSync(join(MOBILE, part.model()));
      const gltf = JSON.parse(buffer.toString("utf8", 20, 20 + buffer.readUInt32LE(12))) as { meshes: { name: string; extras?: { targetNames?: string[] } }[] };
      const morphs = { eyes: ["blink"], mouth: ["mouth_open"] }[part.slot as "eyes" | "mouth"];
      expect({ id: part.id, meshes: gltf.meshes.map((m) => m.name), morphs: gltf.meshes[0].extras?.targetNames }).toEqual({
        id: part.id,
        meshes: [part.slot],
        morphs
      });
    }
  });
});

// ---------- 색 ----------

describe("피부색·머리색 칠하기", () => {
  it("값이 없으면 모델 그대로다: 피부 재질은 모델의 피부색, 눈·입은 정점 색을 켜고 피부 자리도 모델의 피부색이다", async () => {
    const { base, toon, parts } = await draw();
    expect(rgb(toon(base("body_skin")).color)).toEqual(rgb(MODEL_SKIN));
    expect(rgb(toon(base("head_skin")).color)).toEqual(rgb(MODEL_SKIN));
    for (const name of MASK_MESHES) {
      expect(toon(base(name)).vertexColors).toBe(true);
      expect(colorAt(base(name).geometry, 0)).toEqual(rgb(MODEL_SKIN));
      expect(colorAt(base(name).geometry, BOX_VERTICES - 1)).toEqual([1, 1, 1]);
    }
    // 정점 색이 없는 메시는 정점 색을 켜지 않고 재질 색이 흰색이다(셰이더가 늘지 않게)
    for (const name of ["brows", "buzz_cut", "top_white_pocket_tee"]) {
      expect(toon(base(name)).vertexColors).toBe(false);
      expect(rgb(toon(base(name)).color)).toEqual([1, 1, 1]);
      expect(toon(base(name)).map).not.toBeNull();
    }
    expect(parts()).toHaveLength(0);
    expect(mockLoaded).toEqual(["player-human.glb"]);
  });

  it("기본 코는 머리에 합쳐 한 번에 그린다(코 메시·외곽선이 따로 없다)", async () => {
    const { base, meshes } = await draw();
    expect(meshes().some((m) => m.name === "nose_default")).toBe(false);
    expect(base("head_skin").geometry.attributes.position.count).toBe(BOX_VERTICES * 2);
    expect(base("head_skin").geometry.index!.count).toBe(36 * 2);
    // 외곽선 껍질도 합친 기하를 쓴다: 메시 일곱(몸·머리·눈·입·눈썹·머리카락·티셔츠)과 껍질이 하나씩
    expect(meshes()).toHaveLength(7 * 2);
  });

  it("고른 피부색은 피부 재질 색과 눈·입의 피부 자리 정점 색에 들어가고, 다른 정점은 그대로다", async () => {
    const { base, toon, rerender } = await draw({ appearance: { skin: "ebony" } });
    const ebony = new THREE.Color("#55362B");
    expect(rgb(toon(base("head_skin")).color)).toEqual(rgb(ebony));
    expect(rgb(toon(base("body_skin")).color)).toEqual(rgb(ebony));
    for (const name of MASK_MESHES) {
      expect(colorAt(base(name).geometry, 0)).toEqual(rgb(ebony));
      expect(colorAt(base(name).geometry, BOX_VERTICES - 1)).toEqual([1, 1, 1]);
    }
    await rerender({ appearance: null });
    expect(rgb(toon(base("head_skin")).color)).toEqual(rgb(MODEL_SKIN));
    expect(colorAt(base("eyes").geometry, 0)).toEqual(rgb(MODEL_SKIN));
  });

  it("눈·입의 정점 색은 복제본마다 따로라, 한 플레이어의 피부색이 불러온 모델과 다른 플레이어로 번지지 않는다", async () => {
    const source = (mockModels.get("player-human.glb") as { scene: THREE.Object3D }).scene.getObjectByName("eyes") as THREE.Mesh;
    const first = await draw({ appearance: { skin: "ebony" } });
    const second = await draw({ appearance: { skin: "porcelain" } });
    expect(first.base("eyes").geometry).not.toBe(source.geometry);
    expect(colorAt(source.geometry, 0)).toEqual(rgb(MODEL_SKIN));
    expect(colorAt(first.base("eyes").geometry, 0)).toEqual(rgb(new THREE.Color("#55362B")));
    expect(colorAt(second.base("eyes").geometry, 0)).toEqual(rgb(new THREE.Color("#F8DCC7")));
  });

  it("머리색을 바꾸면 짧은 머리를 부품으로 그려 머리색을 곱하고, 눈썹은 머리색보다 어두운 단색 재질로 바꾼다. 먹빛으로 돌리면 모델 메시로 돌아온다", async () => {
    mockModels.set(PART_FILE("hair", "buzz-cut"), fakePart("hair"));
    const { base, parts, toon, rerender } = await draw();
    const drawnBrows = base("brows").material;
    await act(async () => setPlayerAppearance({ hairColor: "mint" }));
    await flushAsync();
    const mint = new THREE.Color("#659E91");
    expect(mockLoaded).toContain(PART_FILE("hair", "buzz-cut"));
    expect(base("buzz_cut").visible).toBe(false);
    const hair = parts().find((m) => m.name === "appearance_hair")!;
    expect(rgb(toon(hair).color)).toEqual(rgb(mint));
    expect(toon(hair).vertexColors).toBe(true);
    const brows = toon(base("brows"));
    expect(brows).not.toBe(drawnBrows);
    expect(brows.map).toBeNull();
    expect(brows.color.g).toBeLessThan(mint.g);
    expect(brows.color.g).toBeGreaterThan(0);

    // prop으로 준 외모가 저장소보다 앞선다
    await rerender({ appearance: { hairColor: "ink" } });
    expect(parts()).toHaveLength(0);
    expect(base("buzz_cut").visible).toBe(true);
    expect(base("brows").material).toBe(drawnBrows);
  });
});

// ---------- 부품 ----------

describe("부품 바꾸기", () => {
  it("부품을 고르면 그 칸의 기본 메시·외곽선을 숨기고, 고른 파일만 읽어 플레이어 뼈대에 뼈 이름으로 다시 묶어 붙인다", async () => {
    mockModels.set(PART_FILE("eyes", "pebble"), fakePart("eyes", ["blink"]));
    const { base, shellOf, parts, rerender, kit, toon } = await draw({ appearance: { eyes: "pebble" } });
    expect(mockLoaded).toEqual(["player-human.glb", PART_FILE("eyes", "pebble")]);
    expect(base("eyes").visible).toBe(false);
    expect(shellOf("eyes").visible).toBe(false);
    expect(base("mouth").visible).toBe(true);
    const [mesh, shell] = parts();
    expect(parts()).toHaveLength(2);
    expect(mesh.skeleton).toBe(base("body_skin").skeleton);
    expect(mesh.parent).toBe(base("body_skin").parent);
    // 부품의 0번 뼈(head)는 플레이어 뼈대의 3번이다
    expect((mesh.geometry.attributes.skinIndex as THREE.BufferAttribute).getX(0)).toBe(3);
    expect(shell.geometry).toBe(mesh.geometry);
    expect(kit.toonMaterials).toContain(mesh.material);
    // 부품 색은 정점 색이다(재질 색은 흰색)
    expect(toon(mesh).vertexColors).toBe(true);
    expect(rgb(toon(mesh).color)).toEqual([1, 1, 1]);

    // 기본으로 돌리면 부품을 떼고 기본 메시를 다시 보인다
    await rerender({ appearance: { eyes: "button" } });
    expect(parts()).toHaveLength(0);
    expect(base("eyes").visible).toBe(true);
    expect(shellOf("eyes").visible).toBe(true);
    expect(kit.toonMaterials).not.toContain(mesh.material);
  });

  it("부품의 눈 깜빡임·입 모프는 동작 클립이 기본 메시에 쓴 값을 따른다(모프 순서가 달라도 이름으로)", async () => {
    mockModels.set(PART_FILE("eyes", "pebble"), fakePart("eyes", ["blink"]));
    // 입 부품은 다른 모프가 앞에 있어 mouth_open이 1번이다
    mockModels.set(PART_FILE("mouth", "smile"), fakePart("mouth", ["grin", "mouth_open"]));
    const { parts, tick } = await draw({ appearance: { eyes: "pebble", mouth: "smile" } });
    tick();
    const eyes = parts().find((m) => m.name === "appearance_eyes")!;
    const mouth = parts().find((m) => m.name === "appearance_mouth")!;
    expect(eyes.morphTargetInfluences![0]).toBeCloseTo(1);
    expect(mouth.morphTargetInfluences![1]).toBeCloseTo(0.5);
    expect(mouth.morphTargetInfluences![0]).toBe(0);
    // 외곽선 껍질도 같은 값을 쓴다
    const mouthShell = parts().find((m) => m.name === "appearance_mouth_outline")!;
    expect(mouthShell.morphTargetInfluences).toBe(mouth.morphTargetInfluences);
  });

  it("코 부품을 고르면 머리를 코 없는 기하로 그리고 부품을 더한다. 기본 코(none)로 돌리면 코를 합친 머리로 돌아온다", async () => {
    mockModels.set(PART_FILE("nose", "dot"), fakePart("nose"));
    const { base, shellOf, parts, rerender } = await draw({ appearance: { nose: "dot" } });
    expect(parts().map((m) => m.name)).toEqual(["appearance_nose", "appearance_nose_outline"]);
    expect(base("head_skin").geometry.attributes.position.count).toBe(BOX_VERTICES);
    expect(shellOf("head_skin").geometry).toBe(base("head_skin").geometry);
    for (const name of ["body_skin", "head_skin", ...MASK_MESHES, "brows", "buzz_cut"]) expect(base(name).visible).toBe(true);
    await rerender({ appearance: { nose: "none" } });
    expect(parts()).toHaveLength(0);
    expect(base("head_skin").geometry.attributes.position.count).toBe(BOX_VERTICES * 2);
    expect(shellOf("head_skin").geometry).toBe(base("head_skin").geometry);
  });

  it("머리 부품은 고른 머리색을 재질 색으로 곱한다(먹빛이어도 부품이면 먹빛을 곱한다)", async () => {
    mockModels.set(PART_FILE("hair", "crop"), fakePart("hair"));
    const { parts, toon, base, rerender } = await draw({ appearance: { hair: "crop", hairColor: "copper" } });
    const hair = parts().find((m) => m.name === "appearance_hair")!;
    expect(base("buzz_cut").visible).toBe(false);
    expect(rgb(toon(hair).color)).toEqual(rgb(new THREE.Color("#9B5235")));
    await rerender({ appearance: { hair: "crop" } });
    expect(rgb(toon(parts().find((m) => m.name === "appearance_hair")!).color)).toEqual(rgb(new THREE.Color("#232427")));
  });

  it("모자를 쓰면 머리 부품은 모자 아래용 모델을 쓰고, 먹빛 짧은 머리는 모자를 써도 모델 메시 그대로다", async () => {
    for (const id of ["crop", "crop-under-hat", "buzz-cut-under-hat"]) mockModels.set(PART_FILE("hair", id), fakePart("hair"));
    setItemCatalog({
      version: "appearance-test",
      items: [
        {
          id: "hat-test",
          kind: "wearable",
          name: "모자",
          shopName: "모자",
          description: "",
          category: "clothes",
          slot: "hat",
          price: null,
          draw: { attach: "bone", bone: "head", body: 3 },
          assets: { model: { url: "/api/catalog/files/hat.glb", sha256: "hat-test-sha", bytes: 10 }, icon: null }
        }
      ]
    });
    const hat = { ...NO_LOOK, hat: "hat-test" };
    const { rerender, base, parts } = await draw({ appearance: null, look: hat });
    expect(mockLoaded.filter((file) => file.startsWith("assets/models/appearance/"))).toEqual([]);
    expect(base("buzz_cut").visible).toBe(true);
    expect(parts()).toHaveLength(0);

    await rerender({ appearance: { hair: "crop" }, look: NO_LOOK });
    expect(mockLoaded).toContain(PART_FILE("hair", "crop"));
    expect(mockLoaded).not.toContain(PART_FILE("hair", "crop-under-hat"));
    await rerender({ appearance: { hair: "crop" }, look: hat });
    expect(mockLoaded).toContain(PART_FILE("hair", "crop-under-hat"));
    await rerender({ appearance: { hairColor: "honey" }, look: hat });
    expect(mockLoaded).toContain(PART_FILE("hair", "buzz-cut-under-hat"));
    expect(mockLoaded).not.toContain(PART_FILE("hair", "buzz-cut"));
  });

  it("부품 모델을 읽지 못하면 그 칸은 기본 메시 그대로다", async () => {
    addPart({ id: "broken", slot: "eyes", model: () => "eyes-broken.glb" });
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const { base, parts } = await draw({ appearance: { eyes: "broken" } });
    expect(parts()).toHaveLength(0);
    expect(base("eyes").visible).toBe(true);
    warn.mockRestore();
    error.mockRestore();
  });
});
