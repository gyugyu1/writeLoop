// 마을 산책 이웃의 실제 모델(2026-12-05 Walk 클립 추가): 다섯 이웃 GLB의 여섯 클립, 걷기 섞기·몸 방향·머리 시선(buildNpc),
// 산책 행동 규칙 상태를 모델 동작으로 옮기기(village-roamers), 외출 집의 밤 창 불빛. 머리 위 3D 말풍선은 없다.
import { readFileSync } from "fs";
import { join } from "path";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { VillageRoaming } from "@/lib/lobby3d/village-roaming";
import { seededRandom, villageWindowGlow } from "@/lib/lobby3d/village-roaming-schedule";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";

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
jest.mock("@react-three/fiber/native", () => ({ useFrame: () => {}, useLoader: Object.assign(() => null, { clear: () => {} }), useThree: () => ({}) }));
jest.mock("@/components/lobby3d/lobby3d-character", () => ({}));
jest.mock("../../assets/models/neighbors/oliver.glb", () => "oliver.glb");
jest.mock("../../assets/models/neighbors/hazel.glb", () => "hazel.glb");
jest.mock("../../assets/models/neighbors/milo.glb", () => "milo.glb");
jest.mock("../../assets/models/neighbors/luna.glb", () => "luna.glb");
jest.mock("../../assets/models/neighbors/kyle.glb", () => "kyle.glb");
jest.mock("@/components/lobby3d/canvas/warmup", () => ({ warmUpScenes: () => {} }));

/* eslint-disable @typescript-eslint/no-require-imports */
const { GLTFLoader } = require("three/examples/jsm/loaders/GLTFLoader.js") as typeof import("three/examples/jsm/loaders/GLTFLoader.js");
const { NPC_MOTION, buildNpc } = require("@/components/lobby3d/lobby3d-npc") as typeof import("@/components/lobby3d/lobby3d-npc");
const { buildRoamers, poseRoamers, ROAMER_SCALE } = require("@/components/lobby3d/village-roamers") as typeof import("@/components/lobby3d/village-roamers");
/* eslint-enable @typescript-eslint/no-require-imports */

const MOBILE = join(__dirname, "../..");
const IDS: NeighborId[] = ["oliver", "hazel", "milo", "luna", "kyle"];
const CLIPS = ["Idle", "Fidget", "Greet", "Talk", "Surprised", "Walk"];

/** GLB의 JSON 조각에서 그림 참조를 빼고 다시 GLB로 묶는다(테스트에는 그림 해석기가 없다). */
function withoutImages(data: Buffer): ArrayBuffer {
  const jsonLength = data.readUInt32LE(12);
  const json = JSON.parse(data.toString("utf8", 20, 20 + jsonLength)) as {
    images?: unknown; textures?: unknown; samplers?: unknown;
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
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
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
const load = (id: NeighborId): Promise<GLTF> =>
  new GLTFLoader().parseAsync(withoutImages(readFileSync(join(MOBILE, "assets/models/neighbors", `${id}.glb`))), "");

const models = new Map<NeighborId, GLTF>();
beforeAll(async () => {
  const loaded = await Promise.all(IDS.map(load));
  IDS.forEach((id, i) => models.set(id, loaded[i]));
}, 60000);

const kit = () => ({ gradient: new THREE.Texture(), toonMaterials: [] as THREE.MeshToonMaterial[] });
const clipOf = (gltf: GLTF, name: string) => gltf.animations.find((a) => a.name === name)!;
type Npc = ReturnType<typeof buildNpc>;
const weight = (npc: Npc, clip: THREE.AnimationClip) => npc.mixer.existingAction(clip)?.getEffectiveWeight() ?? 0;
function step(npc: Npc, seconds: number, look: THREE.Vector3 | null = null) {
  for (let t = 0; t < seconds - 1e-9; t += 0.025) npc.update(0.025, look);
}

describe("Walk 클립이 든 이웃 모델", () => {
  it.each(IDS)("%s: 여섯 클립(Idle·Fidget·Greet·Talk·Surprised·Walk)과 머리 뼈, 0.8초대 걷기 주기", (id) => {
    const gltf = models.get(id)!;
    expect(gltf.animations.map((a) => a.name)).toEqual(CLIPS);
    expect(clipOf(gltf, "Walk").duration).toBeGreaterThan(0.75);
    expect(clipOf(gltf, "Walk").duration).toBeLessThan(0.9);
    let head = false;
    gltf.scene.traverse((o) => {
      if ((o as THREE.Bone).isBone && o.name === "head") head = true;
    });
    expect(head).toBe(true);
  });
});

describe("걷기 섞기·몸 방향·시선(buildNpc)", () => {
  it.each(IDS)("%s: 걷기를 켜면 Idle에서 Walk로 부드럽게 섞여 넘어가고, 끄면 돌아온다", (id) => {
    const gltf = models.get(id)!;
    const npc = buildNpc(gltf, kit(), { name: id, scale: ROAMER_SCALE, heading: 0, autoFidget: false });
    expect(npc.canWalk).toBe(true);
    const idle = clipOf(gltf, "Idle");
    const walk = clipOf(gltf, "Walk");
    step(npc, 0.1);
    expect(weight(npc, idle)).toBeCloseTo(1);
    expect(weight(npc, walk)).toBeCloseTo(0);
    npc.setWalking(true);
    expect(npc.motion()).toBe("walk");
    npc.update(NPC_MOTION.walkBlend / 2, null);
    // 반쯤 섞인 때는 둘 다 일부(튀지 않는다)
    expect(weight(npc, walk)).toBeGreaterThan(0.3);
    expect(weight(npc, walk)).toBeLessThan(0.7);
    expect(weight(npc, idle) + weight(npc, walk)).toBeCloseTo(1);
    step(npc, NPC_MOTION.walkBlend);
    expect(weight(npc, walk)).toBeCloseTo(1);
    expect(weight(npc, idle)).toBeCloseTo(0);
    npc.setWalking(false);
    step(npc, NPC_MOTION.walkBlend + 0.05);
    expect(npc.motion()).toBe("idle");
    expect(weight(npc, idle)).toBeCloseTo(1);
    npc.dispose();
  });

  it("산책 이웃은 딴짓을 저절로 하지 않고(행동 규칙이 fidget()으로 정한다), 걷는 중에 인사하면 걷기 위에 섞인다", () => {
    const gltf = models.get("oliver")!;
    const npc = buildNpc(gltf, kit(), { name: "oliver", scale: ROAMER_SCALE, heading: 0, autoFidget: false, random: () => 0 });
    step(npc, NPC_MOTION.fidgetMaxGap + 2);
    expect(npc.motion()).toBe("idle");
    expect(npc.fidget()).toBe(true);
    expect(npc.motion()).toBe("fidget");
    step(npc, clipOf(gltf, "Fidget").duration + 0.1);
    npc.setWalking(true);
    step(npc, 0.3);
    expect(npc.greet()).toBe(true);
    step(npc, NPC_MOTION.greetIn + 0.05);
    expect(weight(npc, clipOf(gltf, "Greet"))).toBeCloseTo(1);
    npc.dispose();
  });

  it("steer로 정한 몸 방향은 update가 되돌리지 않고, 머리는 옆에 선 플레이어 쪽으로 돈다", () => {
    const gltf = models.get("luna")!;
    const npc = buildNpc(gltf, kit(), { name: "luna", scale: ROAMER_SCALE, heading: 0, autoFidget: false });
    npc.steer(1.2);
    step(npc, 1);
    expect(npc.group.rotation.y).toBeCloseTo(1.2);
    expect(npc.turning()).toBe(false);
    // 몸 정면(1.2 rad)에서 왼쪽으로 30° 돌아간 곳의 플레이어 머리
    const a = 1.2 + (30 * Math.PI) / 180;
    step(npc, 1.5, new THREE.Vector3(Math.sin(a) * 2, 1.75, Math.cos(a) * 2));
    expect(npc.gaze.yaw).toBeGreaterThan((20 * Math.PI) / 180);
    npc.dispose();
  });
});

describe("산책 이웃 그리기(village-roamers)", () => {
  function setup(ids: NeighborId[], seed = 3) {
    const roaming = new VillageRoaming(DEFAULT_VILLAGE_DATA, ids, { random: seededRandom(seed) });
    const built = buildRoamers(roaming, ids.map((id) => models.get(id)!), kit());
    return { roaming, built };
  }

  it("산책 이웃마다 모델 하나와 누르기 캡슐(userData.roamer)을 두고, 머리 위 말풍선·글자는 없다", () => {
    const { built } = setup(["hazel", "kyle"]);
    expect(built.list.map((r) => r.id)).toEqual(["hazel", "kyle"]);
    expect(built.targets.map((t) => t.userData.roamer)).toEqual(["hazel", "kyle"]);
    for (const t of built.targets) expect(t.visible).toBe(false);
    for (const r of built.list) expect(r.npc.model.scale.x).toBeCloseTo(ROAMER_SCALE);
    built.root.traverse((o) => {
      expect(o).not.toBeInstanceOf(THREE.Sprite);
      expect(o.name).not.toMatch(/bubble|label/i);
    });
    built.dispose();
  });

  it("행동 규칙의 자리·방향을 따라가고, 걷는 동안은 Walk, 멈추면 Idle이다", () => {
    const { roaming, built } = setup(["milo"], 8);
    const r = roaming.roamers[0];
    const entry = built.list[0];
    const walk = clipOf(models.get("milo")!, "Walk");
    let sawWalk = false;
    for (let i = 0; i < 400; i += 1) {
      roaming.update(0.05, null);
      poseRoamers(built, roaming, 0.05, null, false);
      expect(entry.npc.group.position.x).toBeCloseTo(r.x);
      expect(entry.npc.group.position.z).toBeCloseTo(r.z);
      expect(entry.npc.group.rotation.y).toBeCloseTo(r.heading);
      if (r.state === "walk" && r.stateTime > 0.5) {
        sawWalk = true;
        expect(weight(entry.npc, walk)).toBeGreaterThan(0.95);
      }
    }
    expect(sawWalk).toBe(true);
    built.dispose();
  });

  it("플레이어가 다가오면 손을 흔들고(Greet), 대화하러 오는 동안은 기다렸다 곁에 서면 손을 흔든다", () => {
    const { roaming, built } = setup(["oliver"], 2);
    const r = roaming.roamers[0];
    const entry = built.list[0];
    poseRoamers(built, roaming, 0.05, null, false);
    const player = { x: r.x + 1.6, z: r.z };
    roaming.update(0.05, player);
    poseRoamers(built, roaming, 0.05, new THREE.Vector3(player.x, 1.75, player.z), false);
    expect(r.state).toBe("greetPlayer");
    expect(entry.npc.motion()).toBe("greet");
    // 인사를 마치고, 말을 걸러 온다
    for (let i = 0; i < 80; i += 1) poseRoamers(built, roaming, 0.05, null, false);
    roaming.beginTalk("oliver", { x: r.x + 6, z: r.z }, () => true);
    poseRoamers(built, roaming, 0.05, null, false);
    expect(entry.npc.motion()).toBe("idle");
    roaming.cueTalkGreet();
    poseRoamers(built, roaming, 0.05, null, false);
    expect(entry.npc.motion()).toBe("greet");
    built.dispose();
  });

  it("이웃끼리 만나면 먼저 본 쪽은 손을 흔들고(Greet) 다른 쪽은 수다(Talk)로 받는다", () => {
    const { roaming, built } = setup(["hazel", "luna"], 1);
    const [a, b] = roaming.roamers;
    Object.assign(a, { socialCooldown: 0, state: "idle", stateDuration: 9 });
    Object.assign(b, { x: a.x + 1.2, z: a.z, socialCooldown: 0, state: "idle", stateDuration: 9 });
    poseRoamers(built, roaming, 0.05, null, false);
    roaming.update(0.05, null);
    poseRoamers(built, roaming, 0.05, null, false);
    const lead = a.socialLead ? built.list[0] : built.list[1];
    const other = a.socialLead ? built.list[1] : built.list[0];
    expect(lead.npc.motion()).toBe("greet");
    expect(other.npc.motion()).toBe("Talk");
    built.dispose();
  });

  it("동작 줄이기면 걷기·인사를 섞지 않고 바로 바꾸며 손을 흔들지 않는다", () => {
    const { roaming, built } = setup(["kyle"], 4);
    const r = roaming.roamers[0];
    const player = { x: r.x + 1.6, z: r.z };
    roaming.update(0.05, player);
    poseRoamers(built, roaming, 0.05, null, true);
    expect(r.state).toBe("greetPlayer");
    expect(built.list[0].npc.motion()).toBe("idle");
    built.dispose();
  });
});

describe("외출 중인 집의 밤 창 불빛", () => {
  it("산책으로 빈 이웃 집은 밤에도 불을 끄고, 다른 건물은 하루의 때를 따른다", () => {
    const away = new Set(["oliverHouse"]);
    expect(villageWindowGlow("oliverHouse", 1, away)).toBe(0);
    expect(villageWindowGlow("hazelHouse", 1, away)).toBe(1);
    expect(villageWindowGlow("home", 0.4, away)).toBe(0.4);
    expect(villageWindowGlow(null, 0.7, away)).toBe(0.7);
  });
});

describe("산책 이웃 누르기 판정", () => {
  it("마을에서 산책 이웃의 캡슐을 누르면 그 이웃(roamer)을 돌려주고, 누르고 있어도 끌기가 되지 않게 물체를 누른 것으로 본다", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createPicker } = require("@/components/lobby3d/canvas/picking") as typeof import("@/components/lobby3d/canvas/picking");
    const roaming = new VillageRoaming(DEFAULT_VILLAGE_DATA, ["luna"], { random: seededRandom(6) });
    const built = buildRoamers(roaming, [models.get("luna")!], kit());
    const r = roaming.roamers[0];
    built.root.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
    camera.position.set(r.x, 6, r.z + 12);
    camera.lookAt(r.x, 1.15, r.z);
    camera.updateMatrixWorld(true);
    const far = new THREE.Vector3(0, -1000, 0);
    const labels = new Proxy({}, { get: () => far }) as never;
    const pick = createPicker({
      size: { width: 400, height: 400 }, camera, raycaster: new THREE.Raycaster(), world: {} as never,
      villageData: DEFAULT_VILLAGE_DATA, villageLabels: labels, shopLabels: labels, clothingLabels: labels,
      areaRef: { current: "village" }, character: { current: null }, petHandle: { current: null },
      villagePick: { current: [] }, shopPick: { current: [] }, clothingPick: { current: [] },
      roamerPick: { current: built.targets }, currentEdit: () => null
    });
    const hit = pick(200, 200, "down");
    expect(hit?.roamer).toBe("luna");
    expect(hit?.onScenery).toBe(true);
    expect(hit?.mark).toBeNull();
    // 옆 빈 땅을 누르면 이웃이 아니다
    expect(pick(10, 390, "down")?.roamer).toBeUndefined();
    built.dispose();
  });
});
