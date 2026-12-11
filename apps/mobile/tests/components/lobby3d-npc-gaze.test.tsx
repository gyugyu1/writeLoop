// 메인 세션 테스트(NPC 새 몸 스타일, 2026-11-30): 옷집 1층 계산대의 클로이(자리·방향·Idle·외곽선·걷기 막음·누르기)과,
// 아서·클로이의 시선이 라룹이를 따라가는지(좌우·위아래 제한, 뒤쪽·먼 곳이면 정면으로 천천히 돌아옴, 다른 뼈는 Idle 그대로).
import { act, render } from "@testing-library/react-native";
import { readFileSync } from "fs";
import { join } from "path";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

const mockGltf: Record<string, GLTF | null> = {};
const mockFrames = new Set<(state: unknown, delta: number) => void>();

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const nodePath = (process as unknown as { getBuiltinModule: (id: string) => typeof import("path") }).getBuiltinModule("path");
  const file = nodePath.join(nodePath.dirname(require.resolve("three")), "three.module.js");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const nodePath = (process as unknown as { getBuiltinModule: (id: string) => typeof import("path") }).getBuiltinModule("path");
  const file = nodePath.join(nodePath.dirname(require.resolve("three")), "..", "examples", "jsm", "loaders", "GLTFLoader.js");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/utils/SkeletonUtils.js", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const nodePath = (process as unknown as { getBuiltinModule: (id: string) => typeof import("path") }).getBuiltinModule("path");
  const file = nodePath.join(nodePath.dirname(require.resolve("three")), "..", "examples", "jsm", "utils", "SkeletonUtils.js");
  return nodeModule.createRequire(file)(file);
});
jest.mock("@react-three/fiber/native", () => ({
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    const React = jest.requireActual<typeof import("react")>("react");
    const ref = React.useRef(callback);
    ref.current = callback;
    React.useEffect(() => {
      const tick = (state: unknown, delta: number) => ref.current(state, delta);
      mockFrames.add(tick);
      return () => {
        mockFrames.delete(tick);
      };
    }, []);
  },
  useLoader: Object.assign((_loader: unknown, url: string) => mockGltf[url] ?? null, { clear: () => {} }),
  useThree: () => ({ scene: {}, gl: {} })
}));
jest.mock("../../assets/models/shop/furniture-shop-interior.glb", () => "interior.glb");
jest.mock("../../assets/models/shop/beodeul.glb", () => "beodeul.glb");
jest.mock("../../assets/models/clothing-shop/clothing-shop-interior-1f.glb", () => "f1.glb");
jest.mock("../../assets/models/clothing-shop/clothing-shop-interior-2f.glb", () => "f2.glb");
jest.mock("../../assets/models/clothing-shop/clothing-display-samples.glb", () => "samples.glb");
jest.mock("../../assets/models/clothing-shop/yeoul.glb", () => "yeoul.glb");

/* eslint-disable @typescript-eslint/no-require-imports */
const { GLTFLoader } = require("three/examples/jsm/loaders/GLTFLoader.js") as typeof import("three/examples/jsm/loaders/GLTFLoader.js");
const { clone: cloneSkinned } = require("three/examples/jsm/utils/SkeletonUtils.js") as typeof import("three/examples/jsm/utils/SkeletonUtils.js");
const { buildClothingFloor, ClothingFloorModel, CLOTHING_STAFF_SCALE } = require("@/components/lobby3d/lobby3d-clothing-shop") as typeof import("@/components/lobby3d/lobby3d-clothing-shop");
const { buildShop, ShopModel } = require("@/components/lobby3d/lobby3d-shop") as typeof import("@/components/lobby3d/lobby3d-shop");
const { NPC_GAZE, NPC_GAZE_AVERT, avertGazeGoal, gazeGoal } = require("@/components/lobby3d/lobby3d-npc") as typeof import("@/components/lobby3d/lobby3d-npc");
const { setHomeReadUser } = require("@/lib/api/home-read-cache") as typeof import("@/lib/api/home-read-cache");
const { captureRelationshipWriter, resetNpcRelationships } = require("@/lib/npc-relationship-cache") as typeof import("@/lib/npc-relationship-cache");
const clothing = require("@/lib/lobby3d/clothing-shop") as typeof import("@/lib/lobby3d/clothing-shop");
const engine = require("@/lib/lobby3d/engine") as typeof import("@/lib/lobby3d/engine");
/* eslint-enable @typescript-eslint/no-require-imports */

const MOBILE = join(__dirname, "../..");
const DEG = Math.PI / 180;
const FRAME_S = 1 / 30;

/** GLB의 JSON 조각에서 그림 참조를 빼고 다시 GLB로 묶는다(테스트에는 그림 해석기가 없다). */
function withoutImages(data: Buffer): ArrayBuffer {
  const jsonLength = data.readUInt32LE(12);
  const json = JSON.parse(data.toString("utf8", 20, 20 + jsonLength)) as {
    images?: unknown;
    textures?: unknown;
    samplers?: unknown;
    materials?: { pbrMetallicRoughness?: Record<string, unknown>; normalTexture?: unknown; emissiveTexture?: unknown; occlusionTexture?: unknown }[];
  };
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const m of json.materials ?? []) {
    if (m.pbrMetallicRoughness) {
      delete m.pbrMetallicRoughness.baseColorTexture;
      delete m.pbrMetallicRoughness.metallicRoughnessTexture;
    }
    delete m.normalTexture;
    delete m.emissiveTexture;
    delete m.occlusionTexture;
  }
  let text = Buffer.from(JSON.stringify(json), "utf8");
  const pad = (4 - (text.length % 4)) % 4;
  text = Buffer.concat([text, Buffer.alloc(pad, 0x20)]);
  const bin = data.subarray(20 + jsonLength);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + text.length + bin.length, 8);
  header.writeUInt32LE(text.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const out = Buffer.concat([header, text, bin]);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

const load = (file: string): Promise<GLTF> => new GLTFLoader().parseAsync(withoutImages(readFileSync(join(MOBILE, "assets/models", file))), "");

let f1: GLTF;
let f2: GLTF;
let yeoul: GLTF;
let beodeul: GLTF;
let interior: GLTF;
beforeAll(async () => {
  [f1, f2, yeoul, beodeul, interior] = await Promise.all([
    load("clothing-shop/clothing-shop-interior-1f.glb"),
    load("clothing-shop/clothing-shop-interior-2f.glb"),
    load("clothing-shop/yeoul.glb"),
    load("shop/beodeul.glb"),
    load("shop/furniture-shop-interior.glb")
  ]);
  mockGltf["f1.glb"] = f1;
  mockGltf["f2.glb"] = f2;
  mockGltf["yeoul.glb"] = yeoul;
  mockGltf["beodeul.glb"] = beodeul;
  mockGltf["interior.glb"] = interior;
  mockGltf["samples.glb"] = await load("clothing-shop/clothing-display-samples.glb");
  // 이 파일은 Idle 위의 시선만 본다(기준이 Idle 자세). 딴짓(Fidget)은 무작위 때에 끼어 기준을 바꾸므로 빼고 본다. 딴짓은 lobby3d-npc-idle 테스트가 본다
  for (const gltf of [yeoul, beodeul]) gltf.animations = gltf.animations.filter((clip) => clip.name !== "Fidget");
}, 60000);

afterEach(() => {
  engine.applyArea("room");
  resetNpcRelationships();
  setHomeReadUser(null);
  mockFrames.clear();
  jest.restoreAllMocks();
});

const kit = () => ({ gradient: new THREE.Texture(), toonMaterials: [] as THREE.MeshToonMaterial[] });

function bonesOf(root: THREE.Object3D): Map<string, THREE.Bone> {
  const out = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) out.set(o.name, o as THREE.Bone);
  });
  return out;
}

/** 모델 원본에 Idle만 시각 t로 적용한 기준 자세. */
function referenceIdle(gltf: GLTF, t: number): THREE.Object3D {
  const model = cloneSkinned(gltf.scene);
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(gltf.animations.find((a) => a.name === "Idle")!).play();
  mixer.setTime(t);
  model.updateMatrixWorld(true);
  return model;
}

/** 뼈 자세가 다른 뼈 이름(skip은 빼고 본다). */
function differentBones(a: THREE.Object3D, b: THREE.Object3D, skip: string[] = []): string[] {
  const bb = bonesOf(b);
  const out: string[] = [];
  for (const [name, bone] of bonesOf(a)) {
    if (skip.includes(name)) continue;
    const other = bb.get(name)!;
    // 섞인 동작의 회전값은 길이가 1에서 조금(1e-7 안) 어긋나므로 길이로 나눠 방향만 비교한다(같은 자세를 다르다고 보지 않게)
    const cos = Math.abs(bone.quaternion.dot(other.quaternion)) / (bone.quaternion.length() * other.quaternion.length());
    if (bone.position.distanceTo(other.position) > 1e-4 || 1 - cos > 1e-9) out.push(name);
  }
  return out;
}

/** 모델 뿌리 기준 머리 회전. */
function headInModel(model: THREE.Object3D): THREE.Quaternion {
  model.updateMatrixWorld(true);
  const head = bonesOf(model).get("head")!;
  const rootQ = model.getWorldQuaternion(new THREE.Quaternion());
  return rootQ.invert().multiply(head.getWorldQuaternion(new THREE.Quaternion()));
}

/** Idle 기준 자세에서 몸 기준으로 머리를 얼마나 돌렸는지(좌우 yaw: +X 쪽 양수, 위아래 pitch: 위 양수, 도). */
function headTurn(model: THREE.Object3D, reference: THREE.Object3D): { yaw: number; pitch: number } {
  const turn = headInModel(model).multiply(headInModel(reference).invert());
  const e = new THREE.Euler().setFromQuaternion(turn, "YXZ");
  return { yaw: e.y / DEG, pitch: -e.x / DEG };
}

/** NPC 머리 자리에서 몸 기준 (좌우 각, 위아래 각, 바닥 거리)로 떨어진 세계 좌표. */
function pointFromHead(group: THREE.Object3D, model: THREE.Object3D, yawDeg: number, pitchDeg: number, distance: number): THREE.Vector3 {
  group.updateMatrixWorld(true);
  const head = bonesOf(model).get("head")!.getWorldPosition(new THREE.Vector3());
  const body = group.getWorldQuaternion(new THREE.Quaternion());
  const local = new THREE.Vector3(Math.sin(yawDeg * DEG) * distance, Math.tan(pitchDeg * DEG) * distance, Math.cos(yawDeg * DEG) * distance);
  return head.add(local.applyQuaternion(body));
}

describe("옷집 1층 계산대의 클로이", () => {
  it("F1_CheckoutNPC 자리에 배율 2.27로 서서 손님 자리(F1_CheckoutInteract)를 본다", () => {
    const built = buildClothingFloor(1, f1, { gltf: yeoul, kit: kit() });
    const staff = built.staff!;
    expect(staff).not.toBeNull();
    expect(staff.group.parent).toBe(built.root);
    built.root.updateMatrixWorld(true);
    const at = staff.group.getWorldPosition(new THREE.Vector3());
    expect(at.x).toBeCloseTo(clothing.CLOTHING_NODES.checkoutNpc.x, 3);
    expect(at.z).toBeCloseTo(clothing.CLOTHING_NODES.checkoutNpc.z, 3);
    expect(at.y).toBeCloseTo(0, 3);
    expect(CLOTHING_STAFF_SCALE).toBe(2.27);
    expect(staff.model.scale.x).toBeCloseTo(2.27, 6);
    // 몸 정면(+Z)이 손님 자리 쪽이다
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(staff.group.getWorldQuaternion(new THREE.Quaternion()));
    const toCustomer = new THREE.Vector3(clothing.CLOTHING_NODES.checkoutInteract.x - at.x, 0, clothing.CLOTHING_NODES.checkoutInteract.z - at.z).normalize();
    expect(forward.dot(toCustomer)).toBeGreaterThan(0.999);
    // 키는 v2 모델 0.9824(본체 배율 0.96 + 포니테일) × 2.27, 발이 바닥에 닿는다
    const box = new THREE.Box3().setFromObject(staff.model);
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(box.max.y - box.min.y).toBeCloseTo(0.9824 * 2.27, 1);
  });

  it("원본의 스킨 메시마다 복제한 본과 카툰 재질로 표면 하나만 그린다", () => {
    const toon = kit();
    const built = buildClothingFloor(1, f1, { gltf: yeoul, kit: toon });
    const model = built.staff!.model;
    const sources = yeoul.scene.getObjectsByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh[];
    const meshes = model.getObjectsByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh[];
    expect(sources.length).toBeGreaterThan(0);
    expect(meshes).toHaveLength(sources.length);
    const bones = bonesOf(model);
    meshes.forEach((mesh, i) => {
      const source = sources[i];
      expect(mesh.geometry).toBe(source.geometry);
      expect(mesh.material).toBeInstanceOf(THREE.MeshToonMaterial);
      expect(toon.toonMaterials).toContain(mesh.material);
      expect(mesh.skeleton).not.toBe(source.skeleton);
      source.skeleton.bones.forEach((bone, j) => {
        expect(mesh.skeleton.bones[j]).toBe(bones.get(bone.name));
        expect(mesh.skeleton.bones[j]).not.toBe(bone);
      });
    });
    expect(differentBones(model, referenceIdle(yeoul, 0))).toEqual([]);
    built.dispose();
  });

  it("말하는 표정은 복제한 얼굴에서만 움직인다", () => {
    const built = buildClothingFloor(1, f1, { gltf: yeoul, kit: kit() });
    const npc = built.staff!;
    const source = yeoul.scene.getObjectsByProperty("isSkinnedMesh", true)
      .map((o) => o as THREE.SkinnedMesh).find((mesh) => mesh.morphTargetInfluences?.length)!;
    const face = npc.model.getObjectByName(source.name) as THREE.SkinnedMesh;
    const original = [...source.morphTargetInfluences!];
    const idle = [...face.morphTargetInfluences!];
    expect(npc.react("Talk")).toBe(true);
    let moved = false;
    for (let i = 0; i < 30; i++) {
      npc.update(FRAME_S, null);
      if (face.morphTargetInfluences!.some((v, j) => Math.abs(v - idle[j]) > 0.01)) moved = true;
    }
    expect(moved).toBe(true);
    expect(source.morphTargetInfluences).toEqual(original);
    built.dispose();
  });

  it("외곽선 굵기를 바꾸면 같은 카툰 표면의 셰이더에 반영된다", () => {
    const toon = kit();
    const built = buildClothingFloor(1, f1, { gltf: yeoul, kit: toon });
    const surface = toon.toonMaterials[0];
    const shader = { ...THREE.ShaderLib.toon, uniforms: { ...THREE.ShaderLib.toon.uniforms } };
    surface.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain("uniform float npcOutlineScale;");
    expect(shader.vertexShader).toBe(THREE.ShaderLib.toon.vertexShader);
    built.setOutline(2);
    expect(shader.uniforms.npcOutlineScale.value).toBe(2);
    built.dispose();
  });

  it("2층이나 클로이 모델이 없으면 클로이를 세우지 않는다", () => {
    expect(buildClothingFloor(2, f2, { gltf: yeoul, kit: kit() }).staff).toBeNull();
    expect(buildClothingFloor(1, f1).staff).toBeNull();
    expect(buildClothingFloor(1, f1).pickTargets.some((t) => t.parent?.name === "clothing-staff")).toBe(false);
  });

  it("누르기는 보이지 않는 통 하나가 받고(장소 없음: 계산대 부품처럼 그쪽으로 걷는다), 뼈대로 휘는 메시는 판정에서 빠진다", () => {
    const built = buildClothingFloor(1, f1, { gltf: yeoul, kit: kit() });
    const hits = built.pickTargets.filter((t) => t.parent === built.staff!.group);
    expect(hits).toHaveLength(1);
    expect(hits[0].visible).toBe(false);
    expect((hits[0].userData as { shopPlace?: unknown }).shopPlace).toBeNull();
    built.root.updateMatrixWorld(true);
    const center = hits[0].getWorldPosition(new THREE.Vector3());
    const ray = new THREE.Raycaster(center.add(new THREE.Vector3(0, 0, 3)), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(built.staff!.group)[0]?.object).toBe(hits[0]);
    built.staff!.model.traverse((o) => {
      if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
      const found: THREE.Intersection[] = [];
      o.raycast(ray, found);
      expect(found).toHaveLength(0);
    });
  });

  it("라룹이는 클로이 자리를 지나갈 수 없고, 입구에서 계산대 손님 자리까지 길은 그대로 있다", () => {
    engine.applyArea("clothing1");
    const npc = clothing.CLOTHING_NODES.checkoutNpc;
    expect(clothing.clothingSolidAt(1, npc.x, npc.z)).toBe(true);
    expect(engine.isFree(npc.x, npc.z)).toBe(false);
    expect(engine.findPath(clothing.CLOTHING_NODES.entranceSpawn, engine.markInfo("clothingCheckout").approach)).not.toBeNull();
  });

  it("나가면(층 장면을 버리면) 클로이 믹서를 멈추고 정리하고 카툰 재질 목록에서 뺀다", () => {
    const stop = jest.spyOn(THREE.AnimationMixer.prototype, "stopAllAction");
    const uncache = jest.spyOn(THREE.AnimationMixer.prototype, "uncacheRoot");
    const toon = kit();
    const built = buildClothingFloor(1, f1, { gltf: yeoul, kit: toon });
    expect(toon.toonMaterials.length).toBeGreaterThan(0);
    const materials = toon.toonMaterials.map((m) => jest.spyOn(m, "dispose"));
    const source = yeoul.scene.getObjectByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh;
    const mesh = built.staff!.model.getObjectByName(source.name) as THREE.SkinnedMesh;
    mesh.skeleton.computeBoneTexture();
    const boneTexture = jest.spyOn(mesh.skeleton.boneTexture!, "dispose");
    const geometry = jest.spyOn(source.geometry, "dispose");
    built.dispose();
    expect(stop.mock.contexts).toContain(built.staff!.mixer);
    expect(uncache.mock.contexts).toContain(built.staff!.mixer);
    expect(toon.toonMaterials).toHaveLength(0);
    for (const dispose of materials) expect(dispose).toHaveBeenCalledTimes(1);
    expect(geometry).not.toHaveBeenCalled();
    expect(boneTexture).toHaveBeenCalledTimes(1);
  });
});

describe("시선 목표 계산(gazeGoal)", () => {
  const goal = (yawDeg: number, pitchDeg: number, distance: number) => {
    const out = { yaw: NaN, pitch: NaN, tracking: false };
    gazeGoal(Math.sin(yawDeg * DEG) * distance, Math.tan(pitchDeg * DEG) * distance, Math.cos(yawDeg * DEG) * distance, out);
    return { yaw: out.yaw / DEG, pitch: out.pitch / DEG, tracking: out.tracking };
  };

  it("수치: 좌우 ±50°, 위 20°·아래 15°, 110°보다 뒤쪽이거나 8m보다 멀면 정면, 따라갈 때 6/초·돌아올 때 2/초", () => {
    expect(NPC_GAZE.yawLimit / DEG).toBeCloseTo(50, 6);
    expect(NPC_GAZE.pitchUp / DEG).toBeCloseTo(20, 6);
    expect(NPC_GAZE.pitchDown / DEG).toBeCloseTo(15, 6);
    expect(NPC_GAZE.behindYaw / DEG).toBeCloseTo(110, 6);
    expect(NPC_GAZE.maxDistance).toBe(8);
    expect(NPC_GAZE.followRate).toBe(6);
    expect(NPC_GAZE.returnRate).toBe(2);
  });

  it("제한 안이면 그 방향 그대로, 밖이면 제한 각도에서 멈춘다", () => {
    const front = goal(30, 10, 3);
    expect(front.yaw).toBeCloseTo(30, 4);
    expect(front.pitch).toBeCloseTo(10, 4);
    expect(front.tracking).toBe(true);
    expect(goal(-80, 0, 3).yaw).toBeCloseTo(-50, 4);
    expect(goal(80, 0, 3).yaw).toBeCloseTo(50, 4);
    expect(goal(0, 40, 3).pitch).toBeCloseTo(20, 4);
    expect(goal(0, -40, 3).pitch).toBeCloseTo(-15, 4);
  });

  it("뒤쪽(110° 넘게)이거나 8m보다 멀면 정면(0, 0)이고 따라가지 않는다", () => {
    expect(goal(150, 0, 3)).toEqual({ yaw: 0, pitch: 0, tracking: false });
    expect(goal(-120, 0, 3)).toEqual({ yaw: 0, pitch: 0, tracking: false });
    expect(goal(0, 0, 8.5)).toEqual({ yaw: 0, pitch: 0, tracking: false });
    expect(goal(100, 0, 7.5).tracking).toBe(true);
  });
});

describe("아서·클로이의 머리가 라룹이를 따라간다", () => {
  const FRAME = 1 / 30;

  /** NPC를 seconds초 동안 프레임마다 갱신한다(바라볼 곳은 그때마다 정한다). */
  function run(update: (delta: number, lookAt: THREE.Vector3 | null) => void, seconds: number, lookAt: () => THREE.Vector3 | null) {
    for (let i = 0; i < Math.round(seconds / FRAME); i += 1) update(FRAME, lookAt());
  }

  const cases = [
    {
      who: "아서(가구점)",
      make: () => {
        const shop = buildShop(interior, beodeul, [], kit());
        const model = shop.shopkeeper.children[0];
        return { group: shop.shopkeeper, model, gltf: beodeul, update: (d: number, l: THREE.Vector3 | null) => shop.updateShopkeeper(d, l) };
      }
    },
    {
      who: "클로이(옷집 1층)",
      make: () => {
        const floor = buildClothingFloor(1, f1, { gltf: yeoul, kit: kit() });
        return { group: floor.staff!.group, model: floor.staff!.model, gltf: yeoul, update: (d: number, l: THREE.Vector3 | null) => floor.updateStaff(d, l) };
      }
    }
  ];

  it.each(cases)("$who: 앞 왼쪽 30°·위 10°의 라룹이를 감쇠하며 따라가고, 머리 말고 다른 뼈는 Idle 그대로다", ({ make }) => {
    const npc = make();
    const target = pointFromHead(npc.group, npc.model, 30, 10, 3);
    // 처음 한 프레임은 조금만 돈다(감쇠)
    run(npc.update, FRAME, () => target);
    const first = headTurn(npc.model, referenceIdle(npc.gltf, FRAME));
    expect(first.yaw).toBeGreaterThan(1);
    expect(first.yaw).toBeLessThan(10);
    run(npc.update, 3 - FRAME, () => target);
    const t = Math.round(3 / FRAME) * FRAME;
    const reference = referenceIdle(npc.gltf, t);
    const turn = headTurn(npc.model, reference);
    // 머리 위치가 Idle로 조금씩 움직여 목표 방향이 조금 달라진다(1° 안)
    expect(turn.yaw).toBeCloseTo(30, 0);
    expect(turn.pitch).toBeCloseTo(10, 0);
    expect(differentBones(npc.model, reference, ["head"])).toEqual([]);
  });

  it.each(cases)("$who: 옆(80°)이면 50°에서 멈추고, 아래로 크게 내려다볼 곳이면 15°까지만 숙인다", ({ make }) => {
    const npc = make();
    run(npc.update, 3, () => pointFromHead(npc.group, npc.model, 80, 0, 3));
    const t = Math.round(3 / FRAME) * FRAME;
    expect(headTurn(npc.model, referenceIdle(npc.gltf, t)).yaw).toBeCloseTo(50, 0);
    run(npc.update, 3, () => pointFromHead(npc.group, npc.model, 0, -50, 2));
    const t2 = Math.round(6 / FRAME) * FRAME;
    expect(headTurn(npc.model, referenceIdle(npc.gltf, t2)).pitch).toBeCloseTo(-15, 0);
  });

  it.each(cases)("$who: 라룹이가 뒤쪽으로 가거나 멀어지거나 없으면 정면으로 천천히 돌아와 Idle 자세 그대로가 된다", ({ make }) => {
    const npc = make();
    run(npc.update, 3, () => pointFromHead(npc.group, npc.model, 40, 0, 3));
    let t = Math.round(3 / FRAME) * FRAME;
    const before = headTurn(npc.model, referenceIdle(npc.gltf, t)).yaw;
    expect(before).toBeCloseTo(40, 0);
    // 뒤쪽(150°): 0.5초 뒤에도 아직 다 돌아오지 않았다(따라갈 때보다 느리다)
    run(npc.update, 0.5, () => pointFromHead(npc.group, npc.model, 150, 0, 3));
    t += Math.round(0.5 / FRAME) * FRAME;
    const half = headTurn(npc.model, referenceIdle(npc.gltf, t)).yaw;
    expect(half).toBeGreaterThan(before * Math.exp(-2 * 0.5) - 2);
    expect(half).toBeLessThan(before * Math.exp(-2 * 0.5) + 2);
    // 8초 뒤에는 정면(머리도 Idle 그대로)
    run(npc.update, 8, () => pointFromHead(npc.group, npc.model, 150, 0, 3));
    t += Math.round(8 / FRAME) * FRAME;
    expect(differentBones(npc.model, referenceIdle(npc.gltf, t))).toEqual([]);
    // 다시 앞으로 왔다가 멀어지면(10m) 돌아온다
    run(npc.update, 3, () => pointFromHead(npc.group, npc.model, -30, 0, 3));
    t += Math.round(3 / FRAME) * FRAME;
    expect(headTurn(npc.model, referenceIdle(npc.gltf, t)).yaw).toBeCloseTo(-30, 0);
    run(npc.update, 10, () => pointFromHead(npc.group, npc.model, -30, 0, 10));
    t += Math.round(10 / FRAME) * FRAME;
    expect(differentBones(npc.model, referenceIdle(npc.gltf, t))).toEqual([]);
    // 라룹이가 없으면(null) 정면
    run(npc.update, 3, () => pointFromHead(npc.group, npc.model, 20, 0, 3));
    run(npc.update, 10, () => null);
    t += Math.round(13 / FRAME) * FRAME;
    expect(differentBones(npc.model, referenceIdle(npc.gltf, t))).toEqual([]);
  });
});

describe("옷집 1층 화면(ClothingFloorModel)", () => {
  it("프레임마다 클로이 Idle을 진행하고 라룹이(lookAt 묶음의 발 자리 + 1.75m)를 본다. 층이 빠지면 믹서를 멈춘다", async () => {
    const stop = jest.spyOn(THREE.AnimationMixer.prototype, "stopAllAction");
    const builtRef = { current: null as import("@/components/lobby3d/lobby3d-clothing-shop").BuiltClothingFloor | null };
    const player = new THREE.Group();
    const lookAt = { current: { group: player } as unknown as import("@/components/lobby3d/lobby3d-character").CharacterHandle };
    const daylight = { ambience: { ambientColor: 0xffffff, ambientIntensity: 1, sunColor: 0xffffff, sunIntensity: 1 } } as never;
    const view = await render(
      <ClothingFloorModel floor={1} daylight={daylight} pickTargets={{ current: [] }} selected={null} builtRef={builtRef} kit={kit()} outline={1} lookAt={lookAt} />
    );
    const staff = builtRef.current!.staff!;
    expect(staff).not.toBeNull();
    // 라룹이를 클로이 몸 기준 왼쪽 앞 30°, 바닥 거리 3m에 세운다(머리 높이 차는 작다)
    staff.group.updateMatrixWorld(true);
    const at = staff.group.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(Math.sin(30 * DEG), 0, Math.cos(30 * DEG)).applyQuaternion(staff.group.getWorldQuaternion(new THREE.Quaternion()));
    player.position.set(at.x + dir.x * 3, 0, at.z + dir.z * 3);
    await act(async () => {
      for (let i = 0; i < 90; i += 1) for (const frame of mockFrames) frame({}, FRAME_S);
    });
    expect(staff.gaze.yaw / DEG).toBeGreaterThan(25);
    expect(staff.gaze.yaw / DEG).toBeLessThan(35);
    // 라룹이 머리(1.75m)가 클로이 머리보다 조금 아래·위인 만큼만 든다(제한 안)
    expect(Math.abs(staff.gaze.pitch / DEG)).toBeLessThan(15);
    await act(async () => {
      view.unmount();
    });
    expect(stop.mock.contexts).toContain(staff.mixer);
  });
});

describe("냉랭(-2) 시선 회피(avertGazeGoal · 3D 모델 · 실내 톤 동기화)", () => {
  it("avertGazeGoal: 플레이어가 시야 안에 오면 반대쪽 좌우 ±25°~35° + 아래 8°~12°로 회피하고, 대화 중에는 각도를 완화한다", () => {
    const calc = (yawDeg: number, distance: number, inDialogue = false) => {
      const out = { yaw: NaN, pitch: NaN, tracking: false };
      avertGazeGoal(Math.sin(yawDeg * DEG) * distance, 0, Math.cos(yawDeg * DEG) * distance, out, inDialogue);
      return { yaw: out.yaw / DEG, pitch: out.pitch / DEG, tracking: out.tracking };
    };
    const leftPlayer = calc(30, 3, false);
    expect(leftPlayer.tracking).toBe(true);
    expect(leftPlayer.yaw).toBeLessThanOrEqual(-25);
    expect(leftPlayer.yaw).toBeGreaterThanOrEqual(-35);
    expect(leftPlayer.pitch).toBeLessThanOrEqual(-8);
    expect(leftPlayer.pitch).toBeGreaterThanOrEqual(-12);

    const rightPlayer = calc(-30, 3, false);
    expect(rightPlayer.yaw).toBeGreaterThanOrEqual(25);
    expect(rightPlayer.yaw).toBeLessThanOrEqual(35);
    expect(rightPlayer.pitch).toBeCloseTo(-NPC_GAZE_AVERT.pitchDown / DEG, 5);

    const dialog = calc(30, 2, true);
    expect(Math.abs(dialog.yaw)).toBeLessThan(Math.abs(leftPlayer.yaw));
    expect(Math.abs(dialog.pitch)).toBeLessThan(Math.abs(leftPlayer.pitch));

    expect(calc(30, 9)).toEqual({ yaw: 0, pitch: 0, tracking: false });
    expect(calc(140, 3)).toEqual({ yaw: 0, pitch: 0, tracking: false });
  });

  it("아서·클로이가 distant(-2)일 때 플레이어를 외면하고, 대화 중에는 회피 각도가 완화되며, 다른 이웃(target: other)은 정상 주시한다", () => {
    const built = buildShop(interior, beodeul, [], kit());
    const npc = built.keeper;
    npc.setRelationshipTone("distant");
    const targetLeft = pointFromHead(npc.group, npc.model, 30, 5, 3);
    for (let i = 0; i < 90; i += 1) npc.update(FRAME_S, targetLeft);
    expect(npc.gaze.yaw / DEG).toBeCloseTo(-30, 0);
    expect(npc.gaze.pitch / DEG).toBeCloseTo(-10, 0);

    npc.setInDialogue(true);
    for (let i = 0; i < 90; i += 1) npc.update(FRAME_S, targetLeft);
    expect(npc.gaze.yaw / DEG).toBeCloseTo(-NPC_GAZE_AVERT.dialogueYaw / DEG, 0);
    expect(npc.gaze.pitch / DEG).toBeCloseTo(-NPC_GAZE_AVERT.dialoguePitchDown / DEG, 0);

    // 이웃 간 수다(target: other)는 정상적으로 상대를 바라본다
    npc.setInDialogue(false);
    for (let i = 0; i < 90; i += 1) npc.update(FRAME_S, targetLeft, { target: "other" });
    expect(npc.gaze.yaw / DEG).toBeCloseTo(30, 0);
    built.dispose();
  });

  it("옷집 클로이·가구점 아서는 npc-relationship-cache 변경을 즉시 구독해 시선 회피와 화해 happy 펄스를 반영한다", async () => {
    setHomeReadUser(11);
    captureRelationshipWriter()("chloe", { relationshipTone: "distant", friendship: { level: 2 } });
    const builtRef = { current: null as import("@/components/lobby3d/lobby3d-clothing-shop").BuiltClothingFloor | null };
    const player = new THREE.Group();
    const lookAt = { current: { group: player } as unknown as import("@/components/lobby3d/lobby3d-character").CharacterHandle };
    const daylight = { ambience: { ambientColor: 0xffffff, ambientIntensity: 1, sunColor: 0xffffff, sunIntensity: 1 } } as never;
    const view = await render(
      <ClothingFloorModel floor={1} daylight={daylight} pickTargets={{ current: [] }} selected={null} builtRef={builtRef} kit={kit()} outline={1} lookAt={lookAt} />
    );
    const staff = builtRef.current!.staff!;
    expect(staff.mood()).toBe("distant");
    staff.group.updateMatrixWorld(true);
    const at = staff.group.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(Math.sin(30 * DEG), 0, Math.cos(30 * DEG)).applyQuaternion(staff.group.getWorldQuaternion(new THREE.Quaternion()));
    player.position.set(at.x + dir.x * 3, 0, at.z + dir.z * 3);
    await act(async () => {
      for (let i = 0; i < 90; i += 1) for (const frame of mockFrames) frame({}, FRAME_S);
    });
    expect(staff.gaze.yaw / DEG).toBeLessThan(-25);
    expect(staff.gaze.pitch / DEG).toBeLessThan(-8);

    // 대화 화해로 관계 톤이 풀리면 즉시 happy 펄스 후 플레이어를 다시 주시한다
    await act(async () => {
      captureRelationshipWriter()("chloe", { relationshipTone: null, friendship: { level: 2 } });
    });
    expect(staff.mood()).toBe("happy");
    await act(async () => {
      for (let i = 0; i < 90; i += 1) for (const frame of mockFrames) frame({}, FRAME_S);
    });
    expect(staff.gaze.yaw / DEG).toBeGreaterThan(25);
    await act(async () => {
      view.unmount();
    });

    // 가구점 아서도 relationshipTone prop 전달을 반영한다
    captureRelationshipWriter()("arthur", { relationshipTone: "reserved", friendship: { level: 3 } });
    const shopPick = { current: [] as THREE.Object3D[] };
    const shopView = await render(
      <ShopModel products={{} as never} daylight={daylight} kit={kit()} outline={1} pickTargets={shopPick} lookAt={lookAt} relationshipTone="distant" />
    );
    await act(async () => {
      for (let i = 0; i < 10; i += 1) for (const frame of mockFrames) frame({}, FRAME_S);
    });
    const keeperGroup = shopPick.current.find((t) => t.parent?.name === "shopkeeper")!.parent!;
    const keeperMesh = keeperGroup.getObjectsByProperty("isSkinnedMesh", true).find((o) => (o as THREE.SkinnedMesh).morphTargetDictionary?.expr_distant !== undefined) as THREE.SkinnedMesh;
    expect(keeperMesh.morphTargetInfluences![keeperMesh.morphTargetDictionary!.expr_distant]).toBeGreaterThan(0.5);
    await act(async () => {
      shopView.unmount();
    });
  });
});

