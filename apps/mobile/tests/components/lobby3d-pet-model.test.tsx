// 라룹이 펫 3D(src/components/lobby3d/lobby3d-pet.tsx): writeloop.glb를 펫 크기로 줄여 그리고, 가볍게 그리는 약속(쓰는 클립만 믹서에 올림,
// 화면 밖이면 그리지 않게 몸 둘레 구를 둠, 그림자는 플레이어 그림자의 모양·재질을 함께 씀)을 지키며, PetSim 상태대로 자리·동작을 맞추는지 본다.
// Jest에서 돌지 않는 useLoader·GLTFLoader·SkeletonUtils만 가짜로 두고(플레이어 모델 테스트와 같은 방법), 가짜 펫 모델은 뼈 셋·메시 하나·
// writeloop.glb와 같은 이름의 클립 열아홉 개다.
import { act, render } from "@testing-library/react-native";
import { Suspense, type MutableRefObject } from "react";
import * as THREE from "three";
import { PET_BUBBLE_HEIGHT, PET_CLIPS, PET_HIT, Pet, type PetHandle } from "@/components/lobby3d/lobby3d-pet";
import type { ToonKit } from "@/components/lobby3d/lobby3d-character";
import { PET_SCALE, PetSim } from "@/lib/lobby3d/pet";

jest.unmock("@/components/lobby3d/lobby3d-pet");
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
const mockLoaded: string[] = [];
let mockGogglesPending: Promise<void> | null = null;
jest.mock("@react-three/fiber/native", () => ({
  useLoader: (_loader: unknown, url: unknown) => {
    mockLoaded.push(String(url));
    if (String(url) === "writeloop.glb") return mockModel.value;
    if (String(url) === "wear-goggles.glb") {
      if (mockGogglesPending) throw mockGogglesPending;
      return mockGoggles();
    }
    throw new Error(`테스트가 모르는 모델 파일: ${String(url)}`);
  }
}));
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class {} }));
jest.mock("three/examples/jsm/utils/SkeletonUtils.js", () => ({
  clone: (source: THREE.Object3D) => {
    const cloneOf = new Map<unknown, THREE.Object3D>();
    const sourceOf = new Map<unknown, THREE.Object3D>();
    const cloned = source.clone(true);
    const walk = (a: THREE.Object3D, b: THREE.Object3D) => {
      cloneOf.set(a, b);
      sourceOf.set(b, a);
      a.children.forEach((child, i) => walk(child, b.children[i]));
    };
    walk(source, cloned);
    cloned.traverse((node) => {
      const skinned = node as THREE.SkinnedMesh;
      if (!skinned.isSkinnedMesh) return;
      const from = sourceOf.get(node) as THREE.SkinnedMesh;
      skinned.skeleton = from.skeleton.clone();
      skinned.skeleton.bones = from.skeleton.bones.map((bone) => cloneOf.get(bone) as THREE.Bone);
      skinned.bind(skinned.skeleton, from.bindMatrix);
    });
    return cloned;
  }
}));
jest.mock("@/assets/models/writeloop.glb", () => "writeloop.glb");
jest.mock("@/assets/models/wear-goggles.glb", () => "wear-goggles.glb");

/** 라룹이 고글 모델(wear-goggles.glb): 라룹이 쉬는 자세의 이마 높이에 놓인 뼈대 없는 메시 하나. */
function mockGoggles() {
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.1), new THREE.MeshStandardMaterial());
  lens.name = "goggles";
  lens.position.set(0, 0.8, 0.3);
  const scene = new THREE.Group();
  scene.add(lens);
  return { scene, animations: [] };
}
jest.mock("../../assets/models/player-human.glb", () => "player-human.glb", { virtual: true });

const mockModel: { value: unknown } = { value: null };

/** writeloop.glb의 클립 이름(19개). */
const MODEL_CLIPS = [
  "book_put", "book_take", "chair_sit_down", "chair_sit_idle", "chair_stand_up", "hop", "idle", "jump", "look_around", "point", "poke",
  "sit_down", "sit_idle", "stand_up", "think_idle", "think_in", "think_out", "walk", "wave"
];

function fakePet() {
  const root = new THREE.Bone();
  root.name = "root";
  const hips = new THREE.Bone();
  hips.name = "hips";
  hips.position.set(0, 0.3, 0);
  const head = new THREE.Bone();
  head.name = "head";
  head.position.set(0, 0.4, 0);
  root.add(hips);
  hips.add(head);
  const geometry = new THREE.BoxGeometry(0.6, 1, 0.6, 1, 2, 1);
  geometry.translate(0, 0.5, 0);
  const count = geometry.attributes.position.count;
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Array(count * 4).fill(0).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(new Array(count * 4).fill(0).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  mesh.name = "writeloop_body";
  const scene = new THREE.Group();
  scene.add(root, mesh);
  // 모델 파일처럼 쉬는 자세의 뼈 역행렬을 갖게 뼈 자리를 먼저 계산하고 묶는다
  scene.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([root, hips, head]));
  const animations = MODEL_CLIPS.map(
    (name) =>
      new THREE.AnimationClip(name, 2, [new THREE.VectorKeyframeTrack("hips.position", [0, 1, 2], [0, 0.3, 0, 0, name === "hop" ? 0.5 : 0.3, 0, 0, 0.3, 0])])
  );
  return { scene, animations };
}

function kit(): ToonKit {
  return { gradient: new THREE.DataTexture(new Uint8Array(4), 1, 1), toonMaterials: [] };
}

async function draw(handleRef: MutableRefObject<PetHandle | null>, shadow: THREE.Mesh | null = null, onVisualReady?: (root: THREE.Object3D) => void) {
  const toon = kit();
  const view = await render(
    <Suspense fallback={null}>
      <Pet kit={toon} outline={1} handleRef={handleRef} shadowSource={shadow} onVisualReady={onVisualReady} />
    </Suspense>
  );
  expect(handleRef.current).not.toBeNull();
  expect(handleRef.current!.group.visible).toBe(false);
  handleRef.current!.setVisible(true);
  return { handle: handleRef.current!, toon, unmount: view.unmount };
}

function meshes(group: THREE.Object3D) {
  const list: THREE.Mesh[] = [];
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh);
  });
  return list;
}

beforeEach(() => {
  mockGogglesPending = null;
  mockLoaded.length = 0;
  mockModel.value = fakePet();
});

describe("라룹이 펫 3D", () => {
  it("펫을 먼저 준비하고 늦게 도착한 고글이 붙으면 새 메시를 워밍업에 넘긴다", async () => {
    let finish!: () => void;
    mockGogglesPending = new Promise<void>((resolve) => { finish = resolve; });
    const warm = jest.fn((root: THREE.Object3D) => meshes(root.getObjectByName("head")!).length);
    const { handle } = await draw({ current: null }, null, warm);
    expect(warm.mock.results.map(({ value }) => value)).toEqual([0]);
    await act(async () => {
      mockGogglesPending = null;
      finish();
    });
    expect(warm.mock.results.map(({ value }) => value)).toEqual([0, 2]);
    expect(handle.group.visible).toBe(true);
  });
  it("섞는 동안만 두 클립을 재생하고, 폴짝·걷기에 다시 들어가며, 떠날 때 복제 뼈대를 해제한다", async () => {
    const clipAction = jest.spyOn(THREE.AnimationMixer.prototype, "clipAction");
    try {
      const { handle, unmount } = await draw({ current: null });
      const actions = clipAction.mock.results.map((r) => r.value as THREE.AnimationAction);
      const playing = () => actions.filter((a) => a.isScheduled()).map((a) => a.getClip().name).sort();
      const body = handle.group.getObjectByName("writeloop_body") as THREE.SkinnedMesh;
      const dispose = jest.spyOn(body.skeleton, "dispose");
      const pet = new PetSim();
      expect(playing()).toEqual(["idle"]);
      for (let i = 0; i < 2; i++) {
        pet.vx = 0.4;
        handle.update(pet, 0.1);
        expect(playing()).toEqual(["idle", "walk"]);
        pet.action = { type: "hop", t: 1 };
        handle.update(pet, 0.1);
        expect(playing()).toEqual(["hop"]);
        expect(handle.group.getObjectByName("hips")!.position.y).toBeCloseTo(0.5);
        pet.action = null;
        pet.vx = 0;
        handle.update(pet, 0.1);
        expect(playing()).toEqual(["idle"]);
      }
      await unmount();
      expect(dispose).toHaveBeenCalledTimes(1);
    } finally {
      clipAction.mockRestore();
    }
  });

  it("writeloop.glb를 읽어 0.75배(플레이어 키 2.27의 약 1/3)로 그린다", async () => {
    const { handle } = await draw({ current: null });
    expect(mockLoaded).toEqual(["writeloop.glb", "wear-goggles.glb"]);
    const model = handle.group.children.find((c) => c.type !== "Mesh");
    expect(model?.scale.toArray()).toEqual([PET_SCALE, PET_SCALE, PET_SCALE]);
    expect(PET_SCALE).toBe(0.75);
    expect(PET_BUBBLE_HEIGHT).toBeCloseTo(0.9, 10);
  });

  it("몸은 화면 밖에서 생략하고, 메시 하나의 카툰 표면에서 외곽선 굵기를 갱신한다", async () => {
    const toon = kit();
    const handleRef: MutableRefObject<PetHandle | null> = { current: null };
    const pet = (outline: number) => <Pet kit={toon} outline={outline} handleRef={handleRef} />;
    const view = await render(pet(1));
    const skinned = meshes(handleRef.current!.group).filter((m) => (m as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh[];
    expect(skinned).toHaveLength(1);
    const [body] = skinned;
    expect(body.frustumCulled).toBe(true);
    expect(body.boundingSphere?.radius).toBe(0.9);
    const surface = body.material as THREE.MeshToonMaterial;
    expect(surface).toBeInstanceOf(THREE.MeshToonMaterial);
    expect(toon.toonMaterials).toContain(surface);
    const shader = { ...THREE.ShaderLib.toon, uniforms: { ...THREE.ShaderLib.toon.uniforms } };
    surface.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain("dot(normal, geometryViewDir)");
    expect(shader.vertexShader).toBe(THREE.ShaderLib.toon.vertexShader);
    for (const scale of [0, 2]) {
      await view.rerender(pet(scale));
      expect(shader.uniforms.petOutlineScale.value).toBe(scale);
      expect(handleRef.current!.group.getObjectByName("writeloop_body")).toBe(body);
    }
  });

  it("쓰는 클립(PET_CLIPS 아홉 개)만 믹서에 올린다(책·의자·생각하기·jump·poke 클립은 올리지 않는다)", async () => {
    const clipAction = jest.spyOn(THREE.AnimationMixer.prototype, "clipAction");
    try {
      await draw({ current: null });
      const names = clipAction.mock.calls.map(([clip]) => (typeof clip === "string" ? clip : clip.name));
      expect([...names].sort()).toEqual([...PET_CLIPS].sort());
      expect(PET_CLIPS).toHaveLength(9);
    } finally {
      clipAction.mockRestore();
    }
  });

  it("누르기 판정 통(보이지 않음, isPet)이 몸보다 넉넉하고, 몸 메시는 누르기 판정을 받지 않는다", async () => {
    const { handle } = await draw({ current: null });
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 5, 0.3), new THREE.Vector3(0, -1, 0));
    handle.group.updateMatrixWorld(true);
    const hits = raycaster.intersectObject(handle.group, true);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.object.userData.isPet === true)).toBe(true);
    expect(hits[0].object.visible).toBe(false);
    expect(PET_HIT.radius).toBeGreaterThan(0.3 * PET_SCALE);
  });

  it("그림자는 플레이어 그림자 판의 모양·재질을 그대로 써서 작게 한 장을 더한다(새 재질을 만들지 않는다)", async () => {
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true }));
    const { handle } = await draw({ current: null }, shadow);
    const petShadow = meshes(handle.group).find((m) => m.geometry === shadow.geometry);
    expect(petShadow).toBeTruthy();
    expect(petShadow!.material).toBe(shadow.material);
    expect(petShadow!.scale.x).toBeLessThan(1);
  });

  it("PetSim의 자리·방향을 따르고, 숨기면 자리를 바꾸지 않으며 말풍선 자리는 펫 머리 위다", async () => {
    const { handle } = await draw({ current: null });
    const pet = new PetSim();
    pet.x = 3;
    pet.z = 4;
    pet.heading = 1.2;
    await act(async () => handle.update(pet, 1 / 30));
    expect(handle.group.position.toArray()).toEqual([3, 0, 4]);
    expect(handle.group.rotation.y).toBeCloseTo(1.2, 10);
    expect(handle.bubblePoint(new THREE.Vector3()).toArray()).toEqual([3, PET_BUBBLE_HEIGHT, 4]);

    handle.setVisible(false);
    pet.x = 6;
    await act(async () => handle.update(pet, 1 / 30));
    expect(handle.group.visible).toBe(false);
    expect(handle.group.position.x).toBe(3);
  });

  it("폴짝(hop) 동작이면 hop 클립이 몸(엉덩이)을 들어 올린다", async () => {
    const { handle } = await draw({ current: null });
    const pet = new PetSim();
    pet.action = { type: "hop", t: 1 };
    await act(async () => handle.update(pet, 1 / 30));
    const hips = handle.group.getObjectByName("hips")!;
    expect(hips.position.y).toBeGreaterThan(0.45);
  });

  it("라룹이는 늘 고글을 쓴다: 라룹이 몸에 맞춘 고글(wear-goggles.glb)이 머리 뼈에 붙어 카툰 명암·외곽선으로 그려지고, 누르기 판정은 받지 않는다", async () => {
    const { handle, toon } = await draw({ current: null });
    const head = handle.group.getObjectByName("head")!;
    const attached = meshes(head).filter((m) => !(m as THREE.SkinnedMesh).isSkinnedMesh);
    // 고글 본 메시와 외곽선 껍질
    expect(attached).toHaveLength(2);
    const [lens, shell] = attached;
    expect(lens.material).toBeInstanceOf(THREE.MeshToonMaterial);
    expect(toon.toonMaterials).toContain(lens.material);
    expect((shell.material as THREE.Material).side).toBe(THREE.BackSide);
    // 쉬는 자세 그대로면 모델 파일의 자리(이마 높이)에 온다(펫 배율 포함)
    handle.group.updateMatrixWorld(true);
    const at = new THREE.Vector3();
    lens.getWorldPosition(at);
    expect(at.y).toBeCloseTo(0.8 * PET_SCALE, 5);
    expect(at.z).toBeCloseTo(0.3 * PET_SCALE, 5);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, at.y, 5), new THREE.Vector3(0, 0, -1));
    expect(raycaster.intersectObjects([lens, shell], false)).toHaveLength(0);
  });
});
