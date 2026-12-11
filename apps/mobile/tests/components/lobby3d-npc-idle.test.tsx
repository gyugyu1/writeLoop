// 메인 세션 테스트(NPC 인사·Idle, 2026-11-30): 아서·클로이의 한 번 하는 동작(인사 Greet·딴짓 Fidget) 전환과 시선,
// 가게 그리기가 인사 신호(npcCue)를 따르는지. 지금 모델에는 Fidget이 없어 가짜 클립을 붙여 본다.
import { act, render } from "@testing-library/react-native";
import { readFileSync } from "fs";
import { join } from "path";
import * as THREE from "three";
import { MIRROR_ROOMS } from "@/lib/lobby3d/resident-interiors";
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
  useLoader: Object.assign(
    (_loader: unknown, url: string | string[]) => (Array.isArray(url) ? url.map((u) => mockGltf[u] ?? null) : mockGltf[url] ?? null),
    { clear: () => {} }
  ),
  useThree: () => ({ scene: {}, gl: {} })
}));
jest.mock("../../assets/models/shop/furniture-shop-interior.glb", () => "interior.glb");
jest.mock("../../assets/models/neighbors/hair-salon-interior.glb", () => "hair-salon-interior.glb");
jest.mock("../../assets/models/neighbors/leo.glb", () => "leo.glb");
jest.mock("../../assets/models/neighbors/makeup-shop-interior.glb", () => "makeup-shop-interior.glb");
jest.mock("../../assets/models/neighbors/celine.glb", () => "celine.glb");
jest.mock("../../assets/models/shop/beodeul.glb", () => "beodeul.glb");
jest.mock("../../assets/models/neighbors/oliver.glb", () => "oliver.glb");
jest.mock("../../assets/models/neighbors/hazel.glb", () => "hazel.glb");
jest.mock("../../assets/models/neighbors/oliver-house-interior.glb", () => "oliver-house-interior.glb");
jest.mock("../../assets/models/neighbors/hazel-house-interior.glb", () => "hazel-house-interior.glb");
jest.mock("../../assets/models/neighbors/milo.glb", () => "milo.glb");
jest.mock("../../assets/models/neighbors/luna.glb", () => "luna.glb");
jest.mock("../../assets/models/neighbors/kyle.glb", () => "kyle.glb");
jest.mock("../../assets/models/neighbors/milo-house-interior.glb", () => "milo-house-interior.glb");
jest.mock("../../assets/models/neighbors/luna-house-interior.glb", () => "luna-house-interior.glb");
jest.mock("../../assets/models/neighbors/kyle-house-interior.glb", () => "kyle-house-interior.glb");
jest.mock("../../assets/models/neighbors/interior-shop-interior.glb", () => "interior-shop-interior.glb");
jest.mock("../../assets/models/neighbors/bruno.glb", () => "bruno.glb");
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
const { ClothingFloorModel } = require("@/components/lobby3d/lobby3d-clothing-shop") as typeof import("@/components/lobby3d/lobby3d-clothing-shop");
const { buildShop } = require("@/components/lobby3d/lobby3d-shop") as typeof import("@/components/lobby3d/lobby3d-shop");
const { NEIGHBOR_GREET_OPEN_S, NPC_EXPRESSION, NPC_MOTION, buildNpc, followNpcCue, neighborGreetOpenNow } = require("@/components/lobby3d/lobby3d-npc") as typeof import("@/components/lobby3d/lobby3d-npc");
const { UMBRELLA_ARM, moodPose } = require("@/components/lobby3d/lobby3d-npc-pose") as typeof import("@/components/lobby3d/lobby3d-npc-pose");
const { ResidentInteriorModel } = require("@/components/lobby3d/lobby3d-resident-interior") as typeof import("@/components/lobby3d/lobby3d-resident-interior");
const { setHomeReadUser } = require("@/lib/api/home-read-cache") as typeof import("@/lib/api/home-read-cache");
const { captureRelationshipWriter, resetNpcRelationships } = require("@/lib/npc-relationship-cache") as typeof import("@/lib/npc-relationship-cache");
const engine = require("@/lib/lobby3d/engine") as typeof import("@/lib/lobby3d/engine");
/* eslint-enable @typescript-eslint/no-require-imports */

const MOBILE = join(__dirname, "../..");

it.each([
  ["oliverHouse", "neighbors/oliver-house-interior", "neighbors/oliver", ["glow-bankers-lamp", "glow-porthole", "glow-letter-slot"]],
  ["hazelHouse", "neighbors/hazel-house-interior", "neighbors/hazel", ["glow-lanterns", "glow-specimens"]],
  ["hairSalon", "neighbors/hair-salon-interior", "neighbors/leo", ["glow-salon-mirror-01", "glow-salon-mirror-02", "glow-sconce-west", "glow-sconce-east"]],
  ["makeupShop", "neighbors/makeup-shop-interior", "neighbors/celine", ["glow-vanity-bulbs-01", "glow-vanity-bulbs-02", "glow-sconce-west", "glow-sconce-east"]],
  // 새 이웃 셋(2026-12-05): 마일로 화덕 불씨만 밤에 빛난다(루나·카일 실내 납품에는 발광 재질이 없다)
  ["miloHouse", "neighbors/milo-house-interior", "neighbors/milo", ["glow-hearth-embers"]],
  ["lunaHouse", "neighbors/luna-house-interior", "neighbors/luna", []],
  ["kyleHouse", "neighbors/kyle-house-interior", "neighbors/kyle", []],
  // 브루노의 인테리어 공방(2026-12-06): 제도등·양쪽 벽등이 밤에 빛난다
  ["interiorShop", "neighbors/interior-shop-interior", "neighbors/bruno", ["glow-drafting-lamp", "glow-sconce-west", "glow-sconce-east"]]
] as const)("%s 실제 모델의 야간 발광과 대화 동작", async (area, interiorFile, npcFile, lights) => {
  const { buildResidentInterior } = require("@/components/lobby3d/lobby3d-resident-interior") as typeof import("@/components/lobby3d/lobby3d-resident-interior");
  const room = await load(`${interiorFile}.glb`);
  const resident = await load(`${npcFile}.glb`);
  const built = buildResidentInterior(area, room, resident, kit());
  expect(built.keeper.model.scale.toArray()).toEqual([2.27, 2.27, 2.27]);
  const id = npcFile.split("/")[1];
  if (area.endsWith("House")) {
    expect(built.keeper.group.visible).toBe(true);
    const empty = buildResidentInterior(area, room, resident, kit(), false);
    expect(empty.keeper.group.visible).toBe(false);
    expect(empty.targets.some(target => target.userData.shopPlace === id)).toBe(false);
    expect(empty.targets.some(target => target.userData.shopPlace === `${id}Exit`)).toBe(true);
    empty.dispose();
  }
  expect(built.targets.slice(0, 2).map((target) => target.userData.shopPlace)).toEqual([id, `${id}Exit`]);
  // 출구 앞 돌출 통로 발판은 누르기 대상 맨 뒤이고, 모든 널판이 출구 장소다
  const corridor = built.targets.at(-1)!;
  expect(corridor.name).toBe("exit-corridor");
  corridor.traverse((part) => { if (part instanceof THREE.Mesh) expect(part.userData.shopPlace).toBe(`${id}Exit`); });
  if (area === "interiorShop") {
    // 상담대(Consultation-counter)를 누르면 상담대 앞(브루노와 대화하는 자리)으로 간다
    // 마지막은 출구 앞 돌출 통로 발판(누르면 통로 안까지 걸어간다. 2026-12-06 출구 통로)
    expect(built.targets.slice(2).map((target) => target.name)).toEqual(["Consultation-counter", "exit-corridor"]);
    const meshes: THREE.Mesh[] = [];
    built.targets[2].traverse((part) => { if (part instanceof THREE.Mesh) meshes.push(part); });
    expect(meshes.length).toBeGreaterThan(0);
    for (const mesh of meshes) expect(mesh.userData.shopPlace).toBe("brunoCounter");
  }
  if (area === "hairSalon" || area === "makeupShop") {
    expect(built.targets.slice(2).map((target) => target.name)).toEqual(["mirror-station-01", "mirror-station-02", "exit-corridor"]);
    built.root.updateMatrixWorld(true);
    built.targets.slice(2, 4).forEach((station, index) => {
      const meshes: THREE.Mesh[] = [];
      station.traverse((part) => { if (part instanceof THREE.Mesh) meshes.push(part); });
      expect(meshes.length).toBeGreaterThan(0);
      const mark = MIRROR_ROOMS[area].stations[index];
      for (const mesh of meshes) expect(mesh.userData.shopPlace).toBe(mark.id);
      const point = mark.approach[0];
      const rays = [
        new THREE.Raycaster(new THREE.Vector3(point.x, 1.8, point.z), new THREE.Vector3(0, 0, -1)),
        new THREE.Raycaster(new THREE.Vector3(point.x, 3, point.z - 0.65), new THREE.Vector3(0, -1, 0))
      ];
      for (const ray of rays) expect(ray.intersectObjects(built.targets, true)[0]?.object.userData.shopPlace).toBe(mark.id);
    });
  }
  for (const ceiling of [0, 0.5, 1, 0]) {
    built.light({ ambience: { ambientColor: 0xffffff, sunColor: 0xffffff, ambientIntensity: 1, sunIntensity: 1 }, ceiling } as never);
    for (const name of lights) {
      const source = (room.scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
      const converted = (built.root.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>).material;
      expect(source.emissive.getHex()).not.toBe(0);
      expect(converted.emissive.toArray()).toEqual(source.emissive.toArray());
      expect(converted.emissiveIntensity).toBeCloseTo(source.emissiveIntensity * ceiling);
    }
  }
  expect(built.keeper.greet()).toBe(true);
  for (const clip of ["Talk", "Surprised"] as const) {
    expect(built.keeper.react(clip)).toBe(true);
    built.keeper.update(0.35, null);
    expect(built.keeper.mixer.existingAction(clipOf(resident, clip))?.getEffectiveWeight()).toBeCloseTo(1);
    built.keeper.update(3, null);
    expect(built.keeper.motion()).toBe("idle");
  }
  built.dispose();
});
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


type Npc = ReturnType<typeof buildNpc>;

const clipOf = (gltf: GLTF, name: string) => gltf.animations.find((a) => a.name === name)!;

/** 모델의 Fidget을 가짜 Fidget(왼팔을 들었다 내림, duration초)으로 바꾼 사본(시간을 테스트가 정한다). */
function withFidget(gltf: GLTF, duration = 2): { gltf: GLTF; clip: THREE.AnimationClip } {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 40 * DEG);
  const track = new THREE.QuaternionKeyframeTrack("arm_l.quaternion", [0, duration / 2, duration], [0, 0, 0, 1, q.x, q.y, q.z, q.w, 0, 0, 0, 1]);
  const clip = new THREE.AnimationClip("Fidget", duration, [track]);
  return { gltf: { ...gltf, animations: [...gltf.animations.filter((a) => a.name !== "Fidget"), clip] } as GLTF, clip };
}

/** 그 클립 동작의 지금 무게(믹서에 없거나 멈췄으면 0). */
function weight(npc: Npc, clip: THREE.AnimationClip): number {
  const action = npc.mixer.existingAction(clip);
  return action && action.isScheduled() ? action.getEffectiveWeight() : 0;
}

const make = (gltf: GLTF, random: () => number = () => 0.5) => buildNpc(gltf, kit(), { name: "npc", scale: 1, heading: 0, random });

const STEP = 0.025;
/** seconds초 동안 STEP마다 갱신한다(바라볼 곳은 그때마다 정한다). 매 프레임 뒤 check를 부른다. */
function step(npc: Npc, seconds: number, lookAt: () => THREE.Vector3 | null = () => null, check?: () => void) {
  for (let i = 0; i < Math.round(seconds / STEP); i += 1) {
    npc.update(STEP, lookAt());
    check?.();
  }
}

describe("한 번 하는 동작 수치", () => {
  it("인사는 0.25초에 섞어 들어가고 0.3초에 돌아가며, 딴짓 간격은 8~15초, 나갈 때 기다림은 0.6초다", () => {
    expect(NPC_MOTION.greetIn).toBe(0.25);
    expect(NPC_MOTION.greetOut).toBe(0.3);
    expect(NPC_MOTION.fidgetMinGap).toBe(8);
    expect(NPC_MOTION.fidgetMaxGap).toBe(15);
    expect(engine.NPC_FAREWELL_MS).toBe(600);
  });
});

describe("이웃 인사 뒤 대화창 열기 시점(2026-12-03 반응 지연 단축)", () => {
  it("인사(Greet 2.4초)가 끝나길 기다리지 않고 0.8초에 연다", () => {
    expect(NEIGHBOR_GREET_OPEN_S).toBe(0.8);
    const g = beodeul;
    const npc = make(g);
    expect(npc.motionTime()).toBe(0);
    npc.greet();
    let opened = false;
    let wasGreeting = false;
    let openedAt = -1;
    let elapsed = 0;
    while (elapsed < 3 && openedAt < 0) {
      step(npc, STEP);
      elapsed += STEP;
      if (neighborGreetOpenNow(npc.motion(), npc.motionTime(), wasGreeting, opened)) {
        opened = true;
        openedAt = elapsed;
      }
      wasGreeting = npc.motion() === "greet";
    }
    expect(openedAt).toBeGreaterThanOrEqual(NEIGHBOR_GREET_OPEN_S - STEP);
    expect(openedAt).toBeLessThan(1);
    expect(clipOf(g, "Greet").duration).toBeGreaterThan(openedAt + 1);
    expect(npc.motion()).toBe("greet");
  });

  it("한 번만 열고, 인사가 그 전에 끝났어도 끝날 때 열며, 인사 중이 아니면 열지 않는다", () => {
    expect(neighborGreetOpenNow("greet", 0.79, true, false)).toBe(false);
    expect(neighborGreetOpenNow("greet", 0.8, true, false)).toBe(true);
    expect(neighborGreetOpenNow("greet", 1.5, true, true)).toBe(false);
    expect(neighborGreetOpenNow("idle", 0, true, false)).toBe(true);
    expect(neighborGreetOpenNow("idle", 0, false, false)).toBe(false);
    expect(neighborGreetOpenNow("idle", 0, true, true)).toBe(false);
  });
});

describe("인사(Greet)", () => {
  it.each([
    { who: "아서", gltf: () => beodeul },
    { who: "클로이", gltf: () => yeoul }
  ])("$who: 한 번 하면 Idle에서 섞어 들어가 끝까지 하고, 끝 0.3초에 Idle로 섞어 돌아간 뒤 Idle만 남는다", ({ gltf }) => {
    const g = gltf();
    const greet = clipOf(g, "Greet");
    const idle = clipOf(g, "Idle");
    const npc = make(g);
    expect(npc.motion()).toBe("idle");
    // 하지 않은 동작은 믹서에 붙이지 않는다
    expect(npc.mixer.existingAction(greet)).toBeNull();
    expect(npc.greet()).toBe(true);
    expect(npc.motion()).toBe("greet");
    step(npc, 0.125);
    expect(weight(npc, greet)).toBeCloseTo(0.5, 2);
    expect(weight(npc, idle)).toBeCloseTo(0.5, 2);
    step(npc, 0.875);
    expect(weight(npc, greet)).toBeCloseTo(1, 6);
    expect(weight(npc, idle)).toBeCloseTo(0, 6);
    // 손을 흔드는 자세(Idle과 다르다)
    expect(differentBones(npc.model, referenceIdle(g, Math.round(1 / STEP) * STEP)).length).toBeGreaterThan(0);
    // 인사 중에 다시 불러도 처음부터 하지 않는다
    expect(npc.greet()).toBe(false);
    step(npc, greet.duration - 1 - 0.15);
    expect(weight(npc, greet)).toBeCloseTo(0.5, 1);
    expect(weight(npc, greet) + weight(npc, idle)).toBeCloseTo(1, 6);
    step(npc, 0.2);
    expect(npc.motion()).toBe("idle");
    expect(weight(npc, greet)).toBe(0);
    expect(weight(npc, idle)).toBe(1);
    // 끝나면 다시 할 수 있다
    expect(npc.greet()).toBe(true);
  });

  it("인사하는 동안에도 머리는 라룹이를 따라가고, 다른 뼈는 시선 없이 인사한 것과 같다. 끝나고 정면으로 돌아오면 Idle 그대로다", () => {
    const looking = make(beodeul);
    const plain = make(beodeul);
    looking.greet();
    plain.greet();
    const target = () => pointFromHead(looking.group, looking.model, 30, 0, 3);
    for (let i = 0; i < Math.round(1.5 / STEP); i += 1) {
      looking.update(STEP, target());
      plain.update(STEP, null);
    }
    expect(differentBones(looking.model, plain.model, ["head"])).toEqual([]);
    expect(headTurn(looking.model, plain.model).yaw).toBeCloseTo(30, 0);
    // 인사가 끝나고 라룹이가 없으면 정면으로 돌아와, 돌림이 쌓이지 않고 Idle 그대로가 된다
    step(looking, 1.5, target);
    step(looking, 9);
    const t = Math.round(1.5 / STEP) * STEP * 2 + Math.round(9 / STEP) * STEP;
    expect(looking.motion()).toBe("idle");
    expect(differentBones(looking.model, referenceIdle(beodeul, t))).toEqual([]);
  });
});

describe("딴짓(Fidget)", () => {
  it("Idle로 서 있는 시간이 무작위 간격(8~15초)만큼 지나면 한 번 하고 Idle로 돌아간다", () => {
    const { gltf, clip } = withFidget(beodeul);
    const idle = clipOf(gltf, "Idle");
    const rolls = [0, 1];
    const npc = make(gltf, () => rolls.shift() ?? 0.5);
    step(npc, 7.9);
    expect(npc.motion()).toBe("idle");
    expect(npc.mixer.existingAction(clip)).toBeNull();
    step(npc, 0.15);
    expect(npc.motion()).toBe("fidget");
    step(npc, 0.5);
    expect(weight(npc, clip)).toBeCloseTo(1, 6);
    expect(weight(npc, idle)).toBeCloseTo(0, 6);
    step(npc, 1.5);
    expect(npc.motion()).toBe("idle");
    expect(weight(npc, clip)).toBe(0);
    expect(weight(npc, idle)).toBe(1);
    // 다음 간격은 새로 뽑은 값(1 → 15초)
    step(npc, 14.8);
    expect(npc.motion()).toBe("idle");
    step(npc, 0.3);
    expect(npc.motion()).toBe("fidget");
  });

  it("딴짓 중에 인사하면 인사가 이긴다: 딴짓을 0.25초에 섞어 내리고(무게 합은 늘 1) 인사가 끝나면 간격을 처음부터 다시 잰다", () => {
    const { gltf, clip } = withFidget(beodeul);
    const greet = clipOf(gltf, "Greet");
    const idle = clipOf(gltf, "Idle");
    const npc = make(gltf, () => 0);
    step(npc, 9);
    expect(npc.motion()).toBe("fidget");
    expect(weight(npc, clip)).toBeCloseTo(1, 6);
    expect(npc.greet()).toBe(true);
    expect(npc.motion()).toBe("greet");
    let last = 1;
    step(npc, NPC_MOTION.greetIn - STEP, undefined, () => {
      const f = weight(npc, clip);
      expect(f).toBeLessThanOrEqual(last + 1e-9);
      last = f;
      expect(weight(npc, greet) + f + weight(npc, idle)).toBeCloseTo(1, 6);
    });
    step(npc, 0.05);
    expect(weight(npc, clip)).toBe(0);
    expect(npc.mixer.existingAction(clip)!.isScheduled()).toBe(false);
    // 인사가 끝나는 프레임까지
    let guard = 0;
    while (npc.motion() === "greet" && guard < 200) {
      step(npc, STEP);
      guard += 1;
    }
    expect(npc.motion()).toBe("idle");
    expect(guard * STEP).toBeCloseTo(greet.duration - NPC_MOTION.greetIn - 0.025, 1);
    // 인사가 끝난 뒤부터 다시 8초
    step(npc, 7.9);
    expect(npc.motion()).toBe("idle");
    step(npc, 0.15);
    expect(npc.motion()).toBe("fidget");
  });

  it.each([
    { who: "아서", gltf: () => beodeul },
    { who: "클로이", gltf: () => yeoul }
  ])("$who: 모델에 든 Fidget으로 딴짓하는 동안에도 머리는 라룹이를 따라가고, 다른 뼈는 시선 없이 딴짓한 것과 같다", ({ gltf }) => {
    const g = gltf();
    expect(g.animations.some((a) => a.name === "Fidget")).toBe(true);
    const looking = make(g, () => 0);
    const plain = make(g, () => 0);
    const target = () => pointFromHead(looking.group, looking.model, -30, 0, 3);
    for (let i = 0; i < Math.round(9 / STEP); i += 1) {
      looking.update(STEP, target());
      plain.update(STEP, null);
    }
    expect(looking.motion()).toBe("fidget");
    expect(weight(looking, clipOf(g, "Fidget"))).toBeCloseTo(1, 6);
    expect(differentBones(looking.model, plain.model, ["head"])).toEqual([]);
    expect(headTurn(looking.model, plain.model).yaw).toBeCloseTo(-30, 0);
  });

  it("인사 중에는 딴짓을 시작하지 않는다", () => {
    const { gltf } = withFidget(beodeul);
    const npc = make(gltf, () => 0);
    step(npc, 7);
    npc.greet();
    step(npc, 2, undefined, () => expect(npc.motion()).toBe("greet"));
  });
});

describe("클립이 없거나 동작 줄이기", () => {
  it("Greet·Fidget이 없으면 조용히 건너뛰고 Idle만 한다(Idle도 없으면 그대로 선다)", () => {
    const onlyIdle = make({ ...beodeul, animations: [clipOf(beodeul, "Idle")] } as GLTF);
    expect(onlyIdle.greet()).toBe(false);
    step(onlyIdle, 30);
    expect(onlyIdle.motion()).toBe("idle");
    expect(differentBones(onlyIdle.model, referenceIdle(beodeul, Math.round(30 / STEP) * STEP))).toEqual([]);
    const none = make({ ...beodeul, animations: [] } as GLTF);
    expect(none.greet()).toBe(false);
    expect(() => step(none, 1)).not.toThrow();
    expect(none.motion()).toBe("idle");
  });

  it("동작 줄이기면 인사를 받지 않고 딴짓을 시작하지 않는다. 끄면 다시 딴짓한다", () => {
    const { gltf, clip } = withFidget(beodeul);
    const npc = make(gltf, () => 0);
    npc.reduceMotion = true;
    expect(npc.greet()).toBe(false);
    step(npc, 30);
    expect(npc.motion()).toBe("idle");
    expect(npc.mixer.existingAction(clip)).toBeNull();
    npc.reduceMotion = false;
    step(npc, 8.1);
    expect(npc.motion()).toBe("fidget");
  });
});

describe("인사 신호(followNpcCue)와 가게 그리기", () => {
  it("요청 수가 늘면 한 번 인사하고, 같은 수면 다시 하지 않는다. 동작 줄이기를 옮긴다", () => {
    const npc = make(beodeul);
    const cue = { npcGreets: 4, reduceMotion: false };
    expect(followNpcCue(npc, cue, 4)).toBe(4);
    expect(npc.motion()).toBe("idle");
    cue.npcGreets = 5;
    expect(followNpcCue(npc, cue, 4)).toBe(5);
    expect(npc.motion()).toBe("greet");
    step(npc, 0.5);
    const greet = clipOf(beodeul, "Greet");
    const before = npc.mixer.existingAction(greet)!.time;
    expect(followNpcCue(npc, cue, 5)).toBe(5);
    expect(npc.mixer.existingAction(greet)!.time).toBe(before);
    cue.reduceMotion = true;
    followNpcCue(npc, cue, 5);
    expect(npc.reduceMotion).toBe(true);
    // NPC가 없는 층(2층)이나 신호가 없으면
    expect(followNpcCue(null, cue, 2)).toBe(5);
    expect(followNpcCue(npc, undefined, 2)).toBe(2);
  });

  it("가구점은 아서 NPC를 내보이고, 갱신하면 인사가 진행된다", () => {
    const shop = buildShop(interior, beodeul, [], kit());
    expect(shop.keeper.group).toBe(shop.shopkeeper);
    expect(shop.keeper.greet()).toBe(true);
    for (let i = 0; i < 40; i += 1) shop.updateShopkeeper(STEP, null);
    expect(weight(shop.keeper, clipOf(beodeul, "Greet"))).toBeCloseTo(1, 6);
  });

  it("옷집 1층 그리기는 붙을 때의 요청 수는 넘기고, 그 뒤 늘면 클로이가 인사한다. 동작 줄이기면 하지 않는다", async () => {
    const builtRef = { current: null as import("@/components/lobby3d/lobby3d-clothing-shop").BuiltClothingFloor | null };
    const daylight = { ambience: { ambientColor: 0xffffff, ambientIntensity: 1, sunColor: 0xffffff, sunIntensity: 1 } } as never;
    const cue = { npcGreets: 3, reduceMotion: false };
    const view = await render(
      <ClothingFloorModel floor={1} daylight={daylight} pickTargets={{ current: [] }} selected={null} builtRef={builtRef} kit={kit()} outline={1} npcCue={cue} />
    );
    const staff = builtRef.current!.staff!;
    const frames = async (n: number) => {
      await act(async () => {
        for (let i = 0; i < n; i += 1) for (const frame of mockFrames) frame({}, FRAME_S);
      });
    };
    await frames(5);
    expect(staff.motion()).toBe("idle");
    cue.npcGreets = 4;
    await frames(1);
    expect(staff.motion()).toBe("greet");
    await frames(90);
    expect(staff.motion()).toBe("idle");
    cue.reduceMotion = true;
    cue.npcGreets = 5;
    await frames(1);
    expect(staff.reduceMotion).toBe(true);
    expect(staff.motion()).toBe("idle");
    await act(async () => {
      view.unmount();
    });
  });
});

describe("대화 중 몸 돌리기(마주 보기)", () => {
  const { NPC_TURN, turnToward } = require("@/components/lobby3d/lobby3d-npc") as typeof import("@/components/lobby3d/lobby3d-npc");
  const wrapGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  it("turnToward는 가장 짧은 쪽으로 감쇠해 돌고, 거의 다 돌면 목표에 맞춘다", () => {
    const half = turnToward(0, 1, Math.log(2) / NPC_TURN.rate);
    expect(half).toBeCloseTo(0.5, 5);
    // 3.0 → -3.0은 2π를 건너 짧은 쪽(+)으로 돈다
    expect(turnToward(3.0, -3.0, 0.1)).toBeGreaterThan(3.0);
    expect(turnToward(0.5, 0.5 + NPC_TURN.settle / 2, 0)).toBeCloseTo(0.5 + NPC_TURN.settle / 2, 9);
  });

  it("faceToward로 플레이어 쪽으로 부드럽게 돌고, null이면 처음 서 있던 방향(baseHeading)으로 돌아온다", () => {
    const npc = buildNpc(beodeul, kit(), { name: "npc", scale: 1, heading: 0.3, random: () => 0.5 });
    expect(npc.baseHeading).toBe(0.3);
    expect(npc.turning()).toBe(false);
    // 오른쪽(+x)에 선 플레이어를 본다: 목표 방향 π/2
    npc.faceToward({ x: 2, z: 0 });
    expect(npc.turning()).toBe(true);
    step(npc, 0.05);
    const mid = npc.group.rotation.y;
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(Math.PI / 2);
    step(npc, 3);
    expect(npc.group.rotation.y).toBe(Math.PI / 2);
    expect(npc.turning()).toBe(false);
    npc.faceToward(null);
    step(npc, 0.05);
    expect(wrapGap(npc.group.rotation.y, 0.3)).toBeGreaterThan(0.05);
    step(npc, 3);
    expect(npc.group.rotation.y).toBe(0.3);
  });

  it("동작 줄이기면 한 번에 돈다", () => {
    const npc = buildNpc(beodeul, kit(), { name: "npc", scale: 1, heading: 0, random: () => 0.5 });
    npc.reduceMotion = true;
    npc.faceToward({ x: 0, z: -3 });
    step(npc, 0.05);
    expect(wrapGap(npc.group.rotation.y, Math.PI)).toBeLessThan(1e-9);
  });

  it("followNpcCue: 대화 상대 NPC만 플레이어 쪽으로 돌고, 대화가 끝나면 처음 방향으로 돌아온다", () => {
    const partner = buildNpc(beodeul, kit(), { name: "a", scale: 1, heading: 0, random: () => 0.5 });
    const other = buildNpc(beodeul, kit(), { name: "b", scale: 1, heading: 0, random: () => 0.5 });
    other.group.position.set(5, 0, 5);
    const cue: { npcGreets: number; reduceMotion: boolean; dialogue: { npc: { x: number; z: number } } | null; x: number; z: number } = {
      npcGreets: 0, reduceMotion: false, dialogue: { npc: { x: 0.1, z: 0 } }, x: -2, z: 0
    };
    for (let i = 0; i < 60; i += 1) {
      followNpcCue(partner, cue, 0);
      followNpcCue(other, cue, 0);
      step(partner, 0.05);
      step(other, 0.05);
    }
    expect(wrapGap(partner.group.rotation.y, -Math.PI / 2)).toBeLessThan(1e-6);
    expect(other.group.rotation.y).toBe(0);
    cue.dialogue = null;
    for (let i = 0; i < 60; i += 1) {
      followNpcCue(partner, cue, 0);
      step(partner, 0.05);
    }
    expect(partner.group.rotation.y).toBe(0);
  });
});

describe("감정 표정 모프 레이어링·감정 절차 자세·실내 톤 동기화(Wave 3)", () => {
  const morphMesh = (root: THREE.Object3D) =>
    root.getObjectsByProperty("isSkinnedMesh", true).find((o) => Boolean((o as THREE.SkinnedMesh).morphTargetDictionary)) as THREE.SkinnedMesh;

  it("10명 전원의 GLB에 expr_happy·expr_reserved·expr_distant·mouth_open 모프 타깃이 들어 있다", async () => {
    const files = [
      "neighbors/oliver.glb",
      "neighbors/hazel.glb",
      "neighbors/milo.glb",
      "neighbors/luna.glb",
      "neighbors/kyle.glb",
      "neighbors/leo.glb",
      "neighbors/celine.glb",
      "neighbors/bruno.glb",
      "shop/beodeul.glb",
      "clothing-shop/yeoul.glb"
    ];
    const loaded = await Promise.all(files.map(load));
    for (const gltf of loaded) {
      const dict = morphMesh(gltf.scene).morphTargetDictionary!;
      expect(typeof dict.mouth_open).toBe("number");
      expect(typeof dict.expr_happy).toBe("number");
      expect(typeof dict.expr_reserved).toBe("number");
      expect(typeof dict.expr_distant).toBe("number");
    }
  });

  it("mixer.update(delta) 이후에도 expr_reserved·expr_distant 가중치가 0으로 초기화되지 않고 지수 감쇠로 유지된다", () => {
    const npc = make(beodeul);
    const mesh = morphMesh(npc.model);
    const dict = mesh.morphTargetDictionary!;
    const influences = mesh.morphTargetInfluences!;

    npc.setRelationshipTone("reserved");
    step(npc, 0.1);
    const rising = influences[dict.expr_reserved];
    expect(rising).toBeGreaterThan(0.2);
    expect(rising).toBeLessThan(0.9);
    step(npc, 1.5);
    expect(influences[dict.expr_reserved]).toBeGreaterThan(0.95);
    expect(influences[dict.expr_happy]).toBe(0);
    expect(influences[dict.expr_distant]).toBe(0);

    // 관계 톤이 있을 때는 greet·Surprised·pulseHappy가 와도 관계 톤 표정이 우선 유지된다
    npc.setRelationshipTone("distant");
    step(npc, 1.5);
    npc.greet();
    npc.pulseHappy();
    step(npc, 0.2);
    expect(npc.mood()).toBe("distant");
    expect(influences[dict.expr_distant]).toBeGreaterThan(0.4);
    expect(influences[dict.expr_happy]).toBe(0);
    npc.dispose();
  });

  it("Talk 재생 중 mouth_open 가중치가 커지면 입 간섭을 줄이기 위해 expr_* 가중치를 일시 감쇠한다(leo·bruno 포함)", async () => {
    const leoGltf = await load("neighbors/leo.glb");
    const npc = make(leoGltf);
    const mesh = morphMesh(npc.model);
    const dict = mesh.morphTargetDictionary!;
    const influences = mesh.morphTargetInfluences!;
    npc.setRelationshipTone("distant");
    step(npc, 1.5);
    expect(influences[dict.expr_distant]).toBeGreaterThan(0.98);

    expect(npc.react("Talk")).toBe(true);
    let sawMouthAttenuation = false;
    for (let i = 0; i < 80; i += 1) {
      npc.update(STEP, null);
      const mouth = influences[dict.mouth_open];
      const distant = influences[dict.expr_distant];
      if (mouth > 0.1) {
        const expected = 1 - NPC_EXPRESSION.mouthAttenuation * mouth;
        expect(distant).toBeCloseTo(expected, 2);
        expect(distant).toBeLessThan(0.98);
        sawMouthAttenuation = true;
      }
    }
    expect(sawMouthAttenuation).toBe(true);
    // Talk 종료 후 입이 다물어지면 다시 1에 가깝게 복원된다
    step(npc, 2);
    expect(influences[dict.mouth_open]).toBeLessThan(0.05);
    expect(influences[dict.expr_distant]).toBeGreaterThan(0.95);
    npc.dispose();
  });

  it("평소(null)에서 greet·Surprised·pulseHappy 시 expr_happy가 올라갔다 유지 시간 뒤 0으로 복귀하고, 모프 없는 모델은 무시한다", () => {
    const npc = make(beodeul);
    const mesh = morphMesh(npc.model);
    const dict = mesh.morphTargetDictionary!;
    const influences = mesh.morphTargetInfluences!;

    expect(npc.greet()).toBe(true);
    step(npc, 0.6);
    expect(npc.mood()).toBe("happy");
    expect(influences[dict.expr_happy]).toBeGreaterThan(0.8);
    step(npc, 4);
    expect(npc.mood()).toBe("neutral");
    expect(influences[dict.expr_happy]).toBe(0);

    expect(npc.react("Surprised")).toBe(true);
    step(npc, 0.5);
    expect(npc.mood()).toBe("happy");
    expect(influences[dict.expr_happy]).toBeGreaterThan(0.4);

    // 모프가 없는 mock 모델도 오류 없이 동작
    const bareScene = new THREE.Group();
    const bareNpc = buildNpc({ scene: bareScene, animations: [] } as unknown as GLTF, kit(), { name: "bare", scale: 1, heading: 0 });
    bareNpc.setRelationshipTone("distant");
    expect(() => step(bareNpc, 0.3)).not.toThrow();
    bareNpc.dispose();
    npc.dispose();
  });

  it("감정 절차 자세(moodPose): happy·reserved·distant가 구분되고 reduceMotion을 존중하며 우산·Talk 팔 충돌을 피한다", () => {
    expect(moodPose("neutral", 1)).toEqual({ bones: {} });
    expect(moodPose("happy", 0.5, false).bones.head?.x).toBeLessThan(0);
    expect(moodPose("happy", 0.4, true)).toEqual(moodPose("happy", 1.7, true));
    expect(moodPose("reserved", 0.5, false).bones.head?.x).toBeGreaterThan(0);
    expect(moodPose("reserved", 0.5, false).bones.spine?.x).toBeGreaterThan(0);
    expect(moodPose("distant", 0.5, false).bones.spine?.y).not.toBe(0);
    expect(moodPose("distant", 0.5, false).bones.arm_r).toBeDefined();

    // 우산(UMBRELLA_ARM.open)을 든 상태에서 distant 자세가 오른팔과 충돌하지 않는다
    const umbrellaOnly = make(beodeul);
    const umbrellaDistant = make(beodeul);
    umbrellaOnly.setPoses([{ pose: UMBRELLA_ARM.open, weight: 1 }]);
    umbrellaDistant.setPoses([{ pose: UMBRELLA_ARM.open, weight: 1 }]);
    umbrellaDistant.setRelationshipTone("distant");
    step(umbrellaOnly, 1);
    step(umbrellaDistant, 1);
    expect(umbrellaDistant.rig.bones.arm_r!.quaternion.angleTo(umbrellaOnly.rig.bones.arm_r!.quaternion)).toBeLessThan(1e-6);
    expect(umbrellaDistant.rig.bones.forearm_r!.quaternion.angleTo(umbrellaOnly.rig.bones.forearm_r!.quaternion)).toBeLessThan(1e-6);
    // 상체(spine)는 여전히 distant 틀기가 적용된다
    expect(umbrellaDistant.rig.bones.spine!.quaternion.angleTo(umbrellaOnly.rig.bones.spine!.quaternion)).toBeGreaterThan(0.05);
    umbrellaOnly.dispose();
    umbrellaDistant.dispose();
  });

  it("ResidentInteriorModel은 관계 캐시 톤을 keeper에 즉시 반영하고, 화해(reserved → null) 시 happy 펄스를 켠다", async () => {
    mockGltf["oliver-house-interior.glb"] = await load("neighbors/oliver-house-interior.glb");
    mockGltf["oliver.glb"] = await load("neighbors/oliver.glb");
    setHomeReadUser(21);
    captureRelationshipWriter()("oliver", { relationshipTone: "reserved", friendship: { level: 3 } });
    const keeperRef = { current: null as import("@/components/lobby3d/lobby3d-npc").BuiltNpc | null };
    const daylight = { ambience: { ambientColor: 0xffffff, ambientIntensity: 1, sunColor: 0xffffff, sunIntensity: 1 }, ceiling: 0 } as never;
    const view = await render(
      <ResidentInteriorModel
        area="oliverHouse"
        daylight={daylight}
        kit={kit()}
        outline={1}
        pickTargets={{ current: [] }}
        lookAt={{ current: null }}
        npcCue={{ npcGreets: 0, reduceMotion: false }}
        keeperRef={keeperRef}
      />
    );
    expect(keeperRef.current!.mood()).toBe("reserved");
    await act(async () => {
      captureRelationshipWriter()("oliver", { relationshipTone: null, friendship: { level: 3 } });
    });
    expect(keeperRef.current!.mood()).toBe("happy");
    await act(async () => {
      view.unmount();
    });
  });
});
