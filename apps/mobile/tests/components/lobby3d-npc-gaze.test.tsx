// 메인 세션 테스트(NPC 새 몸 스타일, 2026-11-30): 옷집 1층 계산대의 클로이(자리·방향·Idle·외곽선·걷기 막음·누르기)과,
// 아서·클로이의 시선이 라룹이를 따라가는지(좌우·위아래 제한, 뒤쪽·먼 곳이면 정면으로 천천히 돌아옴, 다른 뼈는 Idle 그대로).
import { act, render } from "@testing-library/react-native";
import { readFileSync } from "fs";
import { join } from "path";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

const mockGltf: Record<string, GLTF | null> = {};
const mockFrames = new Set<(state: unknown, delta: number) => void>();
const mockOutlineGeometries: (THREE.BufferGeometry | undefined)[] = [];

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
jest.mock("@/components/lobby3d/lobby3d-character", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const three = require("three") as typeof import("three");
  return {
    OUTLINE_THICKNESS: 0.012,
    characterOutlineMaterial: (_uniforms: unknown, geometry?: THREE.BufferGeometry) => {
      mockOutlineGeometries.push(geometry);
      return new three.MeshBasicMaterial({ side: three.BackSide });
    }
  };
});

/* eslint-disable @typescript-eslint/no-require-imports */
const { GLTFLoader } = require("three/examples/jsm/loaders/GLTFLoader.js") as typeof import("three/examples/jsm/loaders/GLTFLoader.js");
const { clone: cloneSkinned } = require("three/examples/jsm/utils/SkeletonUtils.js") as typeof import("three/examples/jsm/utils/SkeletonUtils.js");
const { buildClothingFloor, ClothingFloorModel, CLOTHING_STAFF_SCALE } = require("@/components/lobby3d/lobby3d-clothing-shop") as typeof import("@/components/lobby3d/lobby3d-clothing-shop");
const { buildShop } = require("@/components/lobby3d/lobby3d-shop") as typeof import("@/components/lobby3d/lobby3d-shop");
const { NPC_GAZE, gazeGoal } = require("@/components/lobby3d/lobby3d-npc") as typeof import("@/components/lobby3d/lobby3d-npc");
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
  mockGltf["samples.glb"] = await load("clothing-shop/clothing-display-samples.glb");
  // 이 파일은 Idle 위의 시선만 본다(기준이 Idle 자세). 딴짓(Fidget)은 무작위 때에 끼어 기준을 바꾸므로 빼고 본다. 딴짓은 lobby3d-npc-idle 테스트가 본다
  for (const gltf of [yeoul, beodeul]) gltf.animations = gltf.animations.filter((clip) => clip.name !== "Fidget");
}, 60000);

afterEach(() => {
  engine.applyArea("room");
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
    // 키는 모델 0.96 × 2.27, 발이 바닥에 닿는다
    const box = new THREE.Box3().setFromObject(staff.model);
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(box.max.y - box.min.y).toBeCloseTo(0.96 * 2.27, 1);
  });

  it("카툰 명암, 모델에 구운 외곽선 속성으로 만든 껍질(본체의 표정 값을 함께 씀), Idle 첫 프레임 자세로 지어진다", () => {
    mockOutlineGeometries.length = 0;
    const toon = kit();
    const built = buildClothingFloor(1, f1, { gltf: yeoul, kit: toon });
    const bodies: THREE.SkinnedMesh[] = [];
    const shells: THREE.SkinnedMesh[] = [];
    built.staff!.group.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      if (mesh.material instanceof THREE.MeshToonMaterial) bodies.push(mesh);
      else shells.push(mesh);
    });
    expect(bodies.length).toBeGreaterThan(0);
    expect(shells).toHaveLength(bodies.length);
    expect(toon.toonMaterials).toEqual(expect.arrayContaining(bodies.map((b) => b.material)));
    expect(mockOutlineGeometries).toHaveLength(bodies.length);
    for (const geometry of mockOutlineGeometries) expect(Boolean(geometry?.attributes._outline_normal)).toBe(true);
    bodies.forEach((body, i) => {
      expect(shells[i].geometry).toBe(body.geometry);
      if (body.morphTargetInfluences) expect(shells[i].morphTargetInfluences).toBe(body.morphTargetInfluences);
    });
    expect(differentBones(built.staff!.model, referenceIdle(yeoul, 0))).toEqual([]);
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
    const ray = new THREE.Raycaster();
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
    built.dispose();
    expect(stop.mock.contexts).toContain(built.staff!.mixer);
    expect(uncache.mock.contexts).toContain(built.staff!.mixer);
    expect(toon.toonMaterials).toHaveLength(0);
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

