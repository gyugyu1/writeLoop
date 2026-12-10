// 플레이어 외모 입히기(캐릭터 외모 고르기 명세 "진행" 3의 화면 층): 피부색·머리색 칠하기와 부품(머리 모양·눈과 눈썹·코) 바꾸기.
// 진짜 Character를 그리고 react-three-fiber의 useLoader만 가짜로 둔다(파일 이름 → 가짜 모델). 부품 모델 파일 이름은 jest의 .glb 변환으로
// 앱 폴더 기준 경로("assets/models/appearance/…")가 된다.
// 가짜 플레이어(외모 부품 제작물의 색 바꾸기용 본체와 같은 짜임): 뼈 넷(root·hips·spine·head),
// 외모 메시 일곱(body_skin·head_skin·nose_default: 피부 재질(재질 색 #EFBA99), eyes(blink)·mouth(mouth_open): 정점 색과 피부 자리 표시,
// brows·buzz_cut)과 티셔츠 하나. idle 클립이 본체의 눈·눈썹·입 모프를 움직인다. 부품이 표정을 따르는지 이 값으로 본다.
import { act, render } from "@testing-library/react-native";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Suspense, type MutableRefObject } from "react";
import * as THREE from "three";
import { bonesOf, fakePart, skinnedBox } from "../__fixtures__/appearance-models";
import { imageBytes, imageSize } from "../__fixtures__/village-glb-098";
import { deviceUri, fakeRef, hold, putOnDevice, rejectHeld } from "../__fixtures__/wear-files-090";
import { APPEARANCE_PARTS } from "@/lib/lobby3d/appearance-parts";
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
const mockLoadWear = jest.fn<Promise<{ scene: THREE.Group }>, [string]>();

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
    loadAsync(uri: string) {
      return mockLoadWear(uri);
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
jest.mock("expo-file-system", () => jest.requireActual("../__fixtures__/wear-files-090").fakeExpoFileSystem());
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
const MORPHS: Record<string, string[]> = { eyes: ["blink"], brows: ["brow_raise"], mouth: ["mouth_open"] };
/** 본체 피부 재질의 재질 색(선형). 제작물 player-human-tint-ready.glb의 baseColorFactor와 같다. */
const MODEL_SKIN = new THREE.Color("#EFBA99");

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
    new THREE.NumberKeyframeTrack("brows.morphTargetInfluences", [0, 1], [0.3, 0.3]),
    new THREE.NumberKeyframeTrack("mouth.morphTargetInfluences", [0, 1], [0.5, 0.5])
  ]);
  return { scene, scenes: [scene], animations: [idle], cameras: [], asset: {}, parser: {}, userData: {} };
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
  outline?: number;
}

function element(handleRef: MutableRefObject<CharacterHandle | null>, kit: ToonKit, { outline = 1, ...props }: Props) {
  return (
    <CharacterErrorBoundary>
      <Suspense fallback={null}>
        <Character kit={kit} outline={outline} handleRef={handleRef} {...props} />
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

beforeEach(() => {
  mockModels.clear();
  mockLoaded.length = 0;
  mockModels.set("player-human.glb", fakePlayer());
  for (const part of APPEARANCE_PARTS) {
    const model = fakePart(part.slot, part.slot === "eyes" ? ["blink"] : []);
    mockModels.set(part.model(), model);
    if (part.underHat) {
      const underHat = fakePart("hair");
      underHat.scene.getObjectByName("hair")!.name = "hair_under_hat";
      mockModels.set(part.underHat(), underHat);
    }
  }
  setPlayerAppearance(null);
});
afterEach(() => {
  setPlayerAppearance(null);
});

// ---------- 외모 값 ----------

/** 외모 부품 제작물(C:\WriteLoop-asset\플레이어\외모_부품_v2\out\colors.json)의 색. */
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
  hair: ["buzz-cut", "side-part", "soft-fringe", "spiky-crop", "bob", "long-straight", "ponytail", "twin-tails", "quiff", "curl-cloud", "wolf-cut", "double-buns", "wave-long", "twin-braids"],
  eyes: ["button", "sharp", "relaxed", "happy-arc", "round-lash", "sweet-lash", "cat-lash", "droopy-lash", "starry", "sleepy", "sparkle-boy", "wink-charm"],
  nose: ["triangle", "round", "small-button", "square"]
};

describe("외모 값", () => {
  it("기본 외모는 제작물의 기본 부품 id와 모델 그대로의 색 id다", () => {
    expect(DEFAULT_APPEARANCE).toEqual({ hair: "buzz-cut", eyes: "button", nose: "triangle", mouth: "classic", skin: "peach", hairColor: "ink" });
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

  it("옛 모양과 알 수 없는 색은 부위별 기본값으로 정규화한다", () => {
    expect(fillAppearance({ hair: "crop", eyes: "pebble", nose: "none", mouth: "smile", hairColor: "unknown" })).toEqual(DEFAULT_APPEARANCE);
    expect(fillAppearance({ hair: "swept", nose: "dot", skin: "amber" })).toEqual({ ...DEFAULT_APPEARANCE, skin: "amber" });
  });
});

describe("부품 목록", () => {
  it("칸마다 제작물의 부품 id를 그 순서로 갖고, 첫 줄이 기본이다", () => {
    for (const [slot, ids] of Object.entries(PRODUCED_PARTS)) {
      expect({ slot, ids: APPEARANCE_PARTS.filter((p) => p.slot === slot).map((p) => p.id) }).toEqual({ slot, ids });
    }
    expect(APPEARANCE_PARTS.filter((p) => p.slot === "hair").map((p) => p.id)[0]).toBe(DEFAULT_APPEARANCE.hair);
  });

  it("외모 번들 파일 44개가 메시·모프·재질·크기 기준을 충족한다", () => {
    const files: string[] = [];
    let bytes = 0;
    for (const part of APPEARANCE_PARTS) {
      const variants = [part.model()];
      expect(part.model()).toBe(PART_FILE(part.slot, part.id));
      if (part.slot === "hair") {
        expect(part.underHat?.()).toBe(PART_FILE("hair", `${part.id}-under-hat`));
        variants.push(part.underHat!());
      }
      for (const file of variants) {
        files.push(file);
        const buffer = readFileSync(join(MOBILE, file));
        bytes += buffer.length;
        const jsonEnd = 20 + buffer.readUInt32LE(12);
        const gltf = JSON.parse(buffer.toString("utf8", 20, jsonEnd));
        expect(gltf.meshes.map((m: { name: string }) => m.name)).toEqual(part.slot === "eyes" ? ["eyes", "brows"] : [part.slot]);
        for (const mesh of gltf.meshes) {
          const primitive = mesh.primitives[0];
          const material = gltf.materials[primitive.material];
          expect(primitive.attributes.COLOR_0).toBeDefined();
          expect(material.name).toBe({ hair: "hair_tint", eyes: "eyes", brows: "brow_tint", nose: "nose_skin_tint" }[mesh.name as string]);
          expect(mesh.extras?.targetNames).toEqual({ eyes: ["blink"], brows: ["brow_raise"] }[mesh.name as string]);
          const pbr = material.pbrMetallicRoughness;
          expect(pbr.baseColorFactor).toEqual([1, 1, 1, 1]);
          if (part.slot !== "hair") {
            expect(primitive.attributes.TEXCOORD_0).toBeUndefined();
            expect(pbr.baseColorTexture).toBeUndefined();
            expect(gltf.textures).toBeUndefined();
            expect(material.doubleSided).toBe(false);
          } else {
            const roots = gltf.scenes[gltf.scene ?? 0].nodes.map((index: number) => gltf.nodes[index]);
            const hair = roots.find((node: { name: string }) => node.name === "hair");
            expect(gltf.meshes[hair.mesh]).toBe(mesh);
            expect(gltf.skins[hair.skin].joints.length).toBeGreaterThan(0);
            for (const [attribute, type] of Object.entries({
              TEXCOORD_0: "VEC2", JOINTS_0: "VEC4", WEIGHTS_0: "VEC4", _OUTLINE_NORMAL: "VEC3", _OUTLINE_BIAS: "SCALAR"
            })) {
              expect(gltf.accessors[primitive.attributes[attribute]]).toMatchObject({ type, count: gltf.accessors[primitive.attributes.POSITION].count });
            }
            const texture = gltf.textures[pbr.baseColorTexture.index];
            expect(gltf.images[texture.source].mimeType).toBe("image/jpeg");
            const jpeg = imageBytes({ json: gltf, bin: buffer.subarray(jsonEnd + 8) }, texture.source);
            expect(jpeg.readUInt16BE(0)).toBe(0xffd8);
            expect(imageSize(jpeg)).toEqual({ width: 512, height: 512 });
          }
        }
      }
    }
    const dir = join(MOBILE, "assets/models/appearance");
    const onDisk = readdirSync(dir).flatMap((slot) => readdirSync(join(dir, slot)).map((file) => `assets/models/appearance/${slot}/${file}`));
    expect(files).toHaveLength(44);
    expect(onDisk.sort()).toEqual(files.sort());
    expect(bytes).toBeLessThanOrEqual(3_777_628);
  });
});

// ---------- 색 ----------

describe("피부색·머리색 칠하기", () => {
  it("기본 외모는 번들 부품을 읽고 본체 피부와 입술에는 기본 피부색을 칠한다", async () => {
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
    expect(parts()).toHaveLength(5);
    expect(mockLoaded).toEqual(["player-human.glb", PART_FILE("hair", "buzz-cut"), PART_FILE("eyes", "button"), PART_FILE("nose", "triangle")]);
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

  it("선택한 머리색과 피부색을 선형 RGB로 곱하고, 선택안이 저장소보다 우선한다", async () => {
    const { parts, toon, rerender } = await draw();
    const material = (name: string) => toon(parts().find((m) => m.name === `appearance_${name}`)!);
    await act(async () => setPlayerAppearance({ hairColor: "mint", skin: "ebony" }));
    const mint = new THREE.Color("#659E91");
    expect(rgb(material("hair").color)).toEqual(rgb(mint));
    expect(rgb(material("brows").color)).toEqual(rgb(mint.clone().multiplyScalar(0.77)));
    expect(rgb(material("nose").color)).toEqual(rgb(new THREE.Color("#55362B")));
    expect(rgb(material("eyes").color)).toEqual([1, 1, 1]);
    for (const name of ["hair", "eyes", "brows", "nose"]) expect(material(name).vertexColors).toBe(true);
    await rerender({ appearance: { hairColor: "ink" } });
    expect(rgb(material("hair").color)).toEqual(rgb(new THREE.Color("#232427")));
  });

  it.each([
    ["round-lash", "7e4c2e"],
    ["cat-lash", "c4883e"]
  ])("v2 %s GLB를 장착하면 정점색과 본체 표정을 유지한다", async (id, iris) => {
    const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
    const { GLTFLoader } = nodeModule.createRequire(require.resolve("three"))("three/examples/jsm/loaders/GLTFLoader.js") as typeof import("three/examples/jsm/loaders/GLTFLoader.js");
    for (const file of [PART_FILE("eyes", id), PART_FILE("nose", "round")]) {
      const data = readFileSync(join(MOBILE, file));
      const model = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, "");
      mockModels.set(file, model);
    }
    const { base, parts, toon, tick } = await draw({ appearance: { eyes: id, nose: "round", hairColor: "mint", skin: "ebony" } });
    const face = (name: string) => parts().find((mesh) => mesh.name === `appearance_${name}`)!;
    for (const name of ["eyes", "brows", "nose"]) {
      expect(toon(face(name)).map).toBeNull();
      expect(toon(face(name)).vertexColors).toBe(true);
      expect(face(name).skeleton).toBe(base("body_skin").skeleton);
    }
    const colors = face("eyes").geometry.getAttribute("color");
    const palette = new Set<string>();
    for (let i = 0; i < colors.count; i++) palette.add(new THREE.Color().fromBufferAttribute(colors, i).getHexString());
    expect(palette).toEqual(new Set(["2e1f1c", "fffcf6", iris]));
    expect(toon(face("eyes")).color.getHexString()).toBe("ffffff");
    expect(rgb(toon(face("brows")).color)).toEqual(rgb(new THREE.Color("#659E91").multiplyScalar(0.77)));
    expect(toon(face("nose")).color.getHexString()).toBe("55362b");
    tick();
    for (const [name, morph, weight] of [["eyes", "blink", 1], ["brows", "brow_raise", 0.3]] as const) {
      expect(face(name).morphTargetInfluences).toBe(base(name).morphTargetInfluences);
      expect(face(name).morphTargetInfluences![face(name).morphTargetDictionary![morph]]).toBeCloseTo(weight);
    }
  });

  it("눈 Toon 재질은 원본 눈동자 맵을 sRGB로 사용한다", async () => {
    const model = fakePart("eyes", ["blink"]);
    const source = model.scene.getObjectByName("eyes") as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const map = new THREE.Texture();
    source.material.map = map;
    mockModels.set(PART_FILE("eyes", "button"), model);

    const { parts, toon } = await draw();
    const material = toon(parts().find((mesh) => mesh.name === "appearance_eyes")!);
    expect(material.map).toBe(map);
    expect(material.map?.colorSpace).toBe(THREE.SRGBColorSpace);
  });

  it("헤어 Toon 재질은 머리색을 바꿔도 sRGB 텍스처와 정점 색을 유지한다", async () => {
    const map = new THREE.DataTexture(new Uint8Array([192, 192, 192, 255]), 1, 1);
    const model = fakePart("hair");
    const source = model.scene.getObjectByName("hair") as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    source.material.map = map;
    mockModels.set(PART_FILE("hair", "buzz-cut"), model);

    const { parts, toon, rerender } = await draw({ appearance: { hairColor: "mint" } });
    const hair = parts().find((mesh) => mesh.name === "appearance_hair")!;
    const material = toon(hair);
    expect(material).toBeInstanceOf(THREE.MeshToonMaterial);
    expect(material.map).toBe(map);
    expect(material.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(material.vertexColors).toBe(true);
    expect(colorAt(hair.geometry, 0)).toEqual(colorAt(source.geometry, 0));
    expect(material.color.getHexString()).toBe("659e91");

    await rerender({ appearance: { hairColor: "silver" } });
    expect(parts()).toContain(hair);
    expect(material.map).toBe(map);
    expect(colorAt(hair.geometry, 0)).toEqual([0.8, 0.8, 0.8]);
    expect(material.color.getHexString()).toBe("a8a4a6");
    expect(source.material.color.getHexString()).toBe("ffffff");
  });
});

describe("부품 바꾸기", () => {
  it("기본값부터 외모 부품으로 교체하고 본체 메시와 외곽선을 함께 숨긴다", async () => {
    const { base, shellOf, parts, tick, rerender, kit } = await draw();
    for (const name of ["buzz_cut", "eyes", "brows", "nose_default"]) {
      expect(base(name).visible).toBe(false);
      expect(shellOf(name).visible).toBe(false);
    }
    const meshes = new Map(parts().map((m) => [m.name, m]));
    expect([...meshes.keys()].sort()).toEqual(["appearance_brows", "appearance_eyes", "appearance_hair", "appearance_hair_outline", "appearance_nose"]);
    for (const mesh of meshes.values()) {
      expect(mesh.skeleton).toBe(base("body_skin").skeleton);
      expect(mesh.bindMatrix.equals(base("body_skin").bindMatrix)).toBe(true);
      expect(mesh.parent).toBe(base("body_skin").parent);
      expect(mesh.geometry.attributes.skinIndex.getX(0)).toBe(3);
    }
    tick();
    expect(meshes.get("appearance_eyes")!.morphTargetInfluences![0]).toBeCloseTo(1);
    expect(meshes.get("appearance_brows")!.morphTargetInfluences![1]).toBeCloseTo(0.3);
    expect(meshes.get("appearance_brows")!.morphTargetInfluences![0]).toBe(0);
    expect(base("mouth").visible).toBe(true);
    expect(base("mouth").morphTargetInfluences![0]).toBeCloseTo(0.5);
    await rerender({ appearance: { eyes: "sharp", nose: "round" } });
    expect(mockLoaded).toContain(PART_FILE("eyes", "sharp"));
    expect(mockLoaded).toContain(PART_FILE("nose", "round"));
    expect(kit.toonMaterials).not.toContain(meshes.get("appearance_brows")!.material);
    expect(base("brows").visible).toBe(false);
  });

  it("코는 외곽선이 없고 헤어와 몸의 외곽선은 설정 배율을 따른다", async () => {
    const { parts, shellOf, rerender } = await draw();
    const shells = [parts().find((mesh) => mesh.name === "appearance_hair_outline")!, shellOf("body_skin")];
    const thicknesses = shells.map((shell) => {
      const material = shell.material as THREE.MeshBasicMaterial;
      const shader = { uniforms: {}, vertexShader: "" } as Parameters<typeof material.onBeforeCompile>[0];
      material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      return shader.uniforms.outlineThickness;
    });
    expect(thicknesses.map(({ value }) => value)).toEqual([0.006, 0.012]);
    await rerender({ outline: 2 });
    expect(thicknesses.map(({ value }) => value)).toEqual([0.012, 0.024]);
    expect(parts().map((mesh) => mesh.name)).not.toContain("appearance_nose_outline");
  });

  it("고른 모자 메시가 머리에 붙을 때만 모자용 헤어를 쓰고, 전환·실패·해제 시 일반 헤어를 복원한다", async () => {
    const hats = ["ready", "broken", "missing", "empty"].map((id) => ({ id, model: fakeRef(id, "glb") }));
    const [ready, broken, missing, empty] = hats;
    for (const hat of [ready, broken, empty]) putOnDevice(hat.model);
    hold(missing.model);
    let finish!: (value: { scene: THREE.Group }) => void;
    let fail!: (error: Error) => void;
    mockLoadWear.mockImplementation((uri) => {
      if (uri === deviceUri(ready.model)) return new Promise((resolve) => { finish = resolve; });
      if (uri === deviceUri(broken.model)) return new Promise((_, reject) => { fail = reject; });
      return Promise.resolve({ scene: new THREE.Group() });
    });
    setItemCatalog({
      version: "appearance-test",
      items: hats.map(({ id, model }) => ({
        id,
        kind: "wearable",
        name: "모자",
        shopName: "모자",
        description: "",
        category: "clothes",
        slot: "hat",
        price: null,
        draw: { attach: "bone", bone: "head", body: 3 },
        assets: { model, icon: null }
      }))
    });
    const { rerender, parts, handle, base } = await draw({ look: NO_LOOK });
    const head = handle.group.getObjectByName("head")!;
    const hair = () => parts().find((mesh) => mesh.name.startsWith("appearance_hair"))?.name;
    const select = (hat: string | null) => rerender({ look: { ...NO_LOOK, hat } });
    expect(hair()).toBe("appearance_hair");
    await select(ready.id);
    expect(hair()).toBe("appearance_hair");
    expect(head.children).toHaveLength(0);
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    await act(async () => finish({ scene }));
    expect(head.getObjectsByProperty("isMesh", true).length).toBeGreaterThan(0);
    expect(mockLoaded).toContain(PART_FILE("hair", "buzz-cut-under-hat"));
    expect(base("buzz_cut").visible).toBe(false);
    expect(hair()).toBe("appearance_hair_under_hat");
    await rerender({ appearance: { hair: "bob" }, look: { ...NO_LOOK, hat: ready.id } });
    expect(mockLoaded).toContain(PART_FILE("hair", "bob-under-hat"));
    await rerender({ appearance: { hair: "bob" }, look: { ...NO_LOOK, hat: broken.id } });
    expect(mockLoaded).toContain(PART_FILE("hair", "bob"));
    expect(hair()).toBe("appearance_hair");
    expect(head.children).toHaveLength(0);
    await act(async () => fail(new Error("잘못된 GLB")));
    expect(hair()).toBe("appearance_hair");
    await select(missing.id);
    expect(hair()).toBe("appearance_hair");
    await act(async () => rejectHeld(missing.model));
    expect(hair()).toBe("appearance_hair");
    await select(empty.id);
    expect(hair()).toBe("appearance_hair");
    await select(ready.id);
    expect(hair()).toBe("appearance_hair_under_hat");
    await select(null);
    expect(hair()).toBe("appearance_hair");
    expect(head.children).toHaveLength(0);
  });

  it("모자용 헤어가 붙은 동안만 이 플레이어의 head_skin 뒤통수를 머리색으로 칠하고, 머리색을 바로 따르며, 벗거나 헤어가 없으면 피부색 그대로다", async () => {
    const hat = { id: "scalp-hat", model: fakeRef("scalp-hat", "glb") };
    putOnDevice(hat.model);
    mockLoadWear.mockImplementation(() => {
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
      return Promise.resolve({ scene });
    });
    setItemCatalog({
      version: "scalp-test",
      items: [
        {
          id: hat.id,
          kind: "wearable",
          name: "모자",
          shopName: "모자",
          description: "",
          category: "clothes",
          slot: "hat",
          price: null,
          draw: { attach: "bone", bone: "head", body: 3 },
          assets: { model: hat.model, icon: null }
        }
      ]
    });
    const renderer = {} as THREE.WebGLRenderer;
    const compile = (material: THREE.Material) => {
      const lib = THREE.ShaderLib.toon;
      const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, renderer);
      return shader;
    };
    const { rerender, parts, base, toon } = await draw({ look: NO_LOOK });
    const headShader = compile(toon(base("head_skin")));
    const tint = () => headShader.uniforms.scalpTint.value as number;
    const hairColor = () => (headShader.uniforms.scalpHairColor.value as THREE.Color).getHexString();
    const hair = () => parts().find((mesh) => mesh.name.startsWith("appearance_hair"))?.name;
    // 몸·코 피부 재질은 같은 설정이어도 셰이더·캐시 키가 그대로다
    for (const name of ["body_skin", "nose_default"]) {
      const material = toon(base(name));
      expect(material.customProgramCacheKey()).not.toContain("scalp");
      expect(compile(material).fragmentShader).toBe(THREE.ShaderLib.toon.fragmentShader);
    }
    expect(toon(base("head_skin")).customProgramCacheKey()).toContain("writeloop-scalp-tint");
    expect(tint()).toBe(0);

    await rerender({ look: { ...NO_LOOK, hat: hat.id } });
    expect(hair()).toBe("appearance_hair_under_hat");
    expect(tint()).toBe(1);
    expect(hairColor()).toBe(new THREE.Color(hairColorOf(DEFAULT_APPEARANCE.hairColor)).getHexString());
    // 머리색을 바꾸면 셰이더를 다시 만들지 않고 같은 유니폼 값이 바로 바뀐다
    await rerender({ appearance: { hairColor: "mint" }, look: { ...NO_LOOK, hat: hat.id } });
    expect(hairColor()).toBe("659e91");
    expect(tint()).toBe(1);
    await rerender({ appearance: { hairColor: "copper", hair: "bob" }, look: { ...NO_LOOK, hat: hat.id } });
    expect(hair()).toBe("appearance_hair_under_hat");
    expect(hairColor()).toBe("9b5235");
    expect(tint()).toBe(1);

    // 모자를 벗으면 피부색 그대로
    await rerender({ appearance: { hairColor: "copper", hair: "bob" }, look: NO_LOOK });
    expect(hair()).toBe("appearance_hair");
    expect(tint()).toBe(0);

    // 모자를 써도 모자용 헤어를 붙이지 못하면(헤어 없음) 칠하지 않는다
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    mockModels.delete(PART_FILE("hair", "wolf-cut-under-hat"));
    await rerender({ appearance: { hair: "wolf-cut" }, look: { ...NO_LOOK, hat: hat.id } });
    expect(hair()).toBeUndefined();
    expect(base("buzz_cut").visible).toBe(true);
    expect(tint()).toBe(0);
    warn.mockRestore();
    error.mockRestore();
  });

  it("두피 칠하기는 플레이어마다 따로다: 한 플레이어가 모자를 써도 다른 플레이어의 head_skin은 피부색 그대로다", async () => {
    const hat = { id: "scalp-hat-2", model: fakeRef("scalp-hat-2", "glb") };
    putOnDevice(hat.model);
    mockLoadWear.mockImplementation(() => {
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
      return Promise.resolve({ scene });
    });
    setItemCatalog({
      version: "scalp-test-2",
      items: [
        {
          id: hat.id,
          kind: "wearable",
          name: "모자",
          shopName: "모자",
          description: "",
          category: "clothes",
          slot: "hat",
          price: null,
          draw: { attach: "bone", bone: "head", body: 3 },
          assets: { model: hat.model, icon: null }
        }
      ]
    });
    const renderer = {} as THREE.WebGLRenderer;
    const scalpTintOf = (material: THREE.Material) => {
      const lib = THREE.ShaderLib.toon;
      const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, renderer);
      return shader.uniforms.scalpTint as { value: number };
    };
    const kits = [newKit(), newKit()];
    const refs: MutableRefObject<CharacterHandle | null>[] = [{ current: null }, { current: null }];
    const tree = (hats: (string | null)[]) => (
      <>
        {refs.map((ref, i) => (
          <Suspense key={i} fallback={null}>
            <Character kit={kits[i]} outline={1} handleRef={ref} look={{ ...NO_LOOK, hat: hats[i] }} />
          </Suspense>
        ))}
      </>
    );
    const view = await render(tree([hat.id, null]));
    await flushAsync();
    const headOf = (ref: MutableRefObject<CharacterHandle | null>) => {
      let found: THREE.Mesh | undefined;
      ref.current!.group.traverse((o) => {
        if (o.name === "head_skin" && (o as THREE.Mesh).material instanceof THREE.MeshToonMaterial) found = o as THREE.Mesh;
      });
      return found!.material as THREE.MeshToonMaterial;
    };
    const [wearing, bare] = refs.map((ref) => scalpTintOf(headOf(ref)));
    expect(headOf(refs[0])).not.toBe(headOf(refs[1]));
    expect(wearing).not.toBe(bare);
    expect(wearing.value).toBe(1);
    expect(bare.value).toBe(0);
    await view.rerender(tree([null, hat.id]));
    await flushAsync();
    expect(wearing.value).toBe(0);
    expect(bare.value).toBe(1);
    view.unmount();
  });

  it("부품 모델을 읽지 못하면 그 칸은 기본 메시 그대로다", async () => {
    mockModels.delete(PART_FILE("eyes", "sharp"));
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const { base, parts } = await draw({ appearance: { eyes: "sharp" } });
    expect(parts().some((mesh) => mesh.name === "appearance_eyes")).toBe(false);
    expect(base("brows").visible).toBe(true);
    expect(base("eyes").visible).toBe(true);
    warn.mockRestore();
    error.mockRestore();
  });
});
