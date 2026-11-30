// 플레이어 외모 입히기(캐릭터 외모 고르기 명세 "진행" 3의 화면 층): 피부색·머리색 칠하기와 부품(머리 모양·눈·코·입) 바꾸기.
// 진짜 Character를 그리고 react-three-fiber의 useLoader만 가짜로 둔다(파일 이름 → 가짜 모델).
// 가짜 플레이어: 뼈 넷(root·hips·spine·head), 외모 메시 여섯(body_skin·head_skin·eyes(blink)·mouth(mouth_open)·brows·buzz_cut)과 티셔츠 하나.
// idle 클립은 눈을 감는다(eyes의 blink = 1). 부품이 표정을 따르는지 이 값으로 본다.
import { act, render } from "@testing-library/react-native";
import { Suspense, type MutableRefObject } from "react";
import * as THREE from "three";
import {
  APPEARANCE_PARTS,
  applyAppearanceColors,
  appearancePart,
  linearOf,
  patchAppearanceMaterial,
  PLAYER_SKIN_BASE,
  type AppearancePart,
  type AppearanceUniforms
} from "@/components/lobby3d/lobby3d-appearance";
import { Character, CharacterErrorBoundary, type CharacterHandle, type ToonKit } from "@/components/lobby3d/lobby3d-character";
import { setItemCatalog } from "@/lib/item-catalog-store";
import {
  DEFAULT_APPEARANCE,
  fillAppearance,
  hairColorOf,
  setPlayerAppearance,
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

// ---------- 가짜 모델 ----------

const PLAYER_BONES: [string, string | null][] = [
  ["root", null],
  ["hips", "root"],
  ["spine", "hips"],
  ["head", "spine"]
];
const APPEARANCE_MESHES = ["body_skin", "head_skin", "eyes", "mouth", "brows", "buzz_cut"];
const MORPHS: Record<string, string[]> = { eyes: ["blink"], mouth: ["mouth_open"] };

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
  const material = new THREE.MeshStandardMaterial({ map: new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) });
  for (const name of [...APPEARANCE_MESHES, "top_white_pocket_tee"]) {
    const mesh = skinnedBox(name, material, 3, MORPHS[name]);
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

/** 부품 모델: 뼈 순서가 플레이어와 다르다(head가 0번). 메시 이름은 칸 이름이다. */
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
  const material = new THREE.MeshStandardMaterial({ map: new THREE.DataTexture(new Uint8Array([200, 150, 120, 255]), 1, 1) });
  const mesh = skinnedBox(slot, material, 0, morphs);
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
  const uniformsOf = (mesh: THREE.Mesh) => ((mesh.material as THREE.Material).userData.appearance as { uniforms: AppearanceUniforms } | undefined)?.uniforms;
  const rerender = async (next: Props) => {
    await view.rerender(element(handleRef, kit, next));
    await flushAsync();
  };
  const tick = () => handle.update(new LobbySim({ x: 0, z: 0, reduceMotion: false }), 1 / 60, 0);
  return { handle, kit, base, shellOf, parts, uniformsOf, rerender, tick, unmount: view.unmount };
}

const vec = (v: THREE.Vector3) => [v.x, v.y, v.z];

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

describe("외모 값", () => {
  it("비운 칸·빈 글·null은 기본값으로 채운다", () => {
    expect(fillAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(fillAppearance({ hair: "", eyes: null, skin: "cocoa" })).toEqual({ ...DEFAULT_APPEARANCE, skin: "cocoa" });
  });

  it("기본 피부색·머리색과 모르는 id는 모델 그림 그대로(null)이고, 다른 색은 #rrggbb다", () => {
    expect(skinToneColor(DEFAULT_APPEARANCE.skin)).toBeNull();
    expect(hairColorOf(DEFAULT_APPEARANCE.hairColor)).toBeNull();
    expect(skinToneColor("no-such")).toBeNull();
    expect(skinToneColor("cocoa")).toMatch(/^#[0-9a-f]{6}$/);
    expect(hairColorOf("blonde")).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("저장소 값을 바꾸면 구독한 화면이 새 값으로 다시 그린다", async () => {
    const seen: (AppearanceValue | null)[] = [];
    function Probe() {
      seen.push(usePlayerAppearance());
      return null;
    }
    await render(<Probe />);
    await act(async () => setPlayerAppearance({ hair: "buzz" }));
    expect(seen[0]).toBeNull();
    expect(seen[seen.length - 1]).toEqual({ hair: "buzz" });
  });

  it("모르는 부품 id는 그 칸의 기본 부품(지금 모델 메시)이다", () => {
    expect(appearancePart("eyes", "no-such").id).toBe(DEFAULT_APPEARANCE.eyes);
    expect(appearancePart("nose", "no-such").model).toBeNull();
  });
});

// ---------- 색 ----------

describe("피부색·머리색 칠하기", () => {
  it("외모 재질은 셰이더 하나를 함께 쓰고, 그림을 읽은 바로 뒤에 색을 바꾼다", () => {
    const a = new THREE.MeshToonMaterial();
    const b = new THREE.MeshToonMaterial();
    patchAppearanceMaterial(a);
    patchAppearanceMaterial(b, { hair: "#212225" });
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    const shader = { uniforms: {} as Record<string, unknown>, fragmentShader: "void main() {\n#include <map_fragment>\n}", vertexShader: "" };
    a.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain("#include <map_fragment>\n#ifdef USE_MAP");
    expect(Object.keys(shader.uniforms).sort()).toEqual(
      ["appearanceHairBase", "appearanceHairColor", "appearanceHairOn", "appearanceSkinBase", "appearanceSkinTint"].sort()
    );
  });

  it("피부색은 기준색에서 고른 색으로 가는 배율(선형)을 넣고, 머리색은 머리 기준색이 있는 재질에만 켠다", () => {
    const skinOnly = new THREE.MeshToonMaterial();
    const hair = new THREE.MeshToonMaterial();
    const u1 = patchAppearanceMaterial(skinOnly);
    const u2 = patchAppearanceMaterial(hair, { hair: "#212225" });
    applyAppearanceColors([skinOnly, hair], "#9a6544", "#e2bf72");
    const target = linearOf("#9a6544");
    const base = linearOf(PLAYER_SKIN_BASE);
    vec(u1.skinTint.value).forEach((v, i) => expect(v).toBeCloseTo(target[i] / base[i], 5));
    expect(u1.hairOn.value).toBe(0);
    expect(u2.hairOn.value).toBe(1);
    vec(u2.hairColor.value).forEach((v, i) => expect(v).toBeCloseTo(linearOf("#e2bf72")[i], 5));
    applyAppearanceColors([skinOnly, hair], null, null);
    expect(vec(u1.skinTint.value)).toEqual([1, 1, 1]);
    expect(u2.hairOn.value).toBe(0);
  });

  it("값이 없으면 플레이어 외모 메시 여섯만 외모 재질이고 색은 그대로다(옷은 그대로의 카툰 재질)", async () => {
    const { base, uniformsOf } = await draw();
    for (const name of APPEARANCE_MESHES) {
      const u = uniformsOf(base(name));
      expect(u).toBeDefined();
      expect(vec(u!.skinTint.value)).toEqual([1, 1, 1]);
      expect(u!.hairOn.value).toBe(0);
    }
    expect(uniformsOf(base("top_white_pocket_tee"))).toBeUndefined();
  });

  it("저장소의 외모를 따르고, prop으로 준 외모가 저장소보다 앞선다", async () => {
    const { base, uniformsOf, rerender } = await draw();
    await act(async () => setPlayerAppearance({ skin: "cocoa", hairColor: "blonde" }));
    expect(uniformsOf(base("head_skin"))!.skinTint.value.x).toBeLessThan(1);
    expect(uniformsOf(base("head_skin"))!.hairOn.value).toBe(0);
    expect(uniformsOf(base("buzz_cut"))!.hairOn.value).toBe(1);
    expect(uniformsOf(base("brows"))!.hairOn.value).toBe(1);
    await rerender({ appearance: { skin: "ivory" } });
    expect(uniformsOf(base("head_skin"))!.skinTint.value.x).toBeGreaterThan(1);
    expect(uniformsOf(base("buzz_cut"))!.hairOn.value).toBe(0);
    await rerender({ appearance: null });
    expect(vec(uniformsOf(base("head_skin"))!.skinTint.value)).toEqual([1, 1, 1]);
  });
});

// ---------- 부품 ----------

describe("부품 바꾸기", () => {
  it("부품을 고르면 그 칸의 기본 메시·외곽선을 숨기고, 부품을 플레이어 뼈대에 뼈 이름으로 다시 묶어 붙인다", async () => {
    addPart({ id: "round", slot: "eyes", model: () => "eyes-round.glb" });
    mockModels.set("eyes-round.glb", fakePart("eyes", ["blink"]));
    const { base, shellOf, parts, rerender, kit } = await draw({ appearance: { eyes: "round" } });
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
    expect((mesh.material as THREE.Material).userData.appearance).toBeDefined();

    // 기본으로 돌리면 부품을 떼고 기본 메시를 다시 보인다
    await rerender({ appearance: { eyes: "basic" } });
    expect(parts()).toHaveLength(0);
    expect(base("eyes").visible).toBe(true);
    expect(shellOf("eyes").visible).toBe(true);
    expect(kit.toonMaterials).not.toContain(mesh.material);
  });

  it("부품의 눈 깜빡임·입 모프는 동작 클립이 기본 메시에 쓴 값을 따른다(모프 순서가 달라도 이름으로)", async () => {
    addPart({ id: "round", slot: "eyes", model: () => "eyes-round.glb" });
    addPart({ id: "smile", slot: "mouth", model: () => "mouth-smile.glb" });
    mockModels.set("eyes-round.glb", fakePart("eyes", ["blink"]));
    // 입 부품은 다른 모프가 앞에 있어 mouth_open이 1번이다
    mockModels.set("mouth-smile.glb", fakePart("mouth", ["grin", "mouth_open"]));
    const { parts, tick } = await draw({ appearance: { eyes: "round", mouth: "smile" } });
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

  it("코는 기본 메시가 없어 아무것도 숨기지 않고 더한다", async () => {
    addPart({ id: "button", slot: "nose", model: () => "nose-button.glb" });
    mockModels.set("nose-button.glb", fakePart("nose"));
    const { base, parts } = await draw({ appearance: { nose: "button" } });
    expect(parts().map((m) => m.name)).toEqual(["appearance_nose", "appearance_nose_outline"]);
    for (const name of APPEARANCE_MESHES) expect(base(name).visible).toBe(true);
  });

  it("부품 재질도 고른 피부색·머리색을 따른다", async () => {
    addPart({ id: "long", slot: "hair", model: () => "hair-long.glb" });
    mockModels.set("hair-long.glb", fakePart("hair"));
    const { parts, uniformsOf, base } = await draw({ appearance: { hair: "long", hairColor: "ginger", skin: "honey" } });
    const hair = parts().find((m) => m.name === "appearance_hair")!;
    expect(base("buzz_cut").visible).toBe(false);
    expect(uniformsOf(hair)!.hairOn.value).toBe(1);
    expect(uniformsOf(hair)!.skinTint.value.x).not.toBe(1);
  });

  it("모자를 쓰면 머리 부품은 모자 아래용 모델을 쓴다", async () => {
    addPart({ id: "long", slot: "hair", model: () => "hair-long.glb", underHat: () => "hair-long-under-hat.glb" });
    mockModels.set("hair-long.glb", fakePart("hair"));
    mockModels.set("hair-long-under-hat.glb", fakePart("hair"));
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
    const { rerender } = await draw({ appearance: { hair: "long" }, look: NO_LOOK });
    expect(mockLoaded).toContain("hair-long.glb");
    expect(mockLoaded).not.toContain("hair-long-under-hat.glb");
    await rerender({ appearance: { hair: "long" }, look: { ...NO_LOOK, hat: "hat-test" } });
    expect(mockLoaded).toContain("hair-long-under-hat.glb");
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
