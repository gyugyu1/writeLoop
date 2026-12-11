// 마을 산책 이웃의 실제 모델(2026-12-05 Walk 클립 추가): 다섯 이웃 GLB의 여섯 클립, 걷기 섞기·몸 방향·머리 시선(buildNpc),
// 산책 행동 규칙 상태를 모델 동작으로 옮기기(village-roamers), 외출 집의 밤 창 불빛. 머리 위 3D 말풍선은 없다.
import { readFileSync } from "fs";
import { act, render } from "@testing-library/react-native";
import { useLoader } from "@react-three/fiber/native";
import { RoamersLayer } from "@/components/lobby3d/canvas/layers";
import { join } from "path";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { FloorPoint } from "@/lib/lobby3d/engine";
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
jest.mock("@react-three/fiber/native", () => ({ useFrame: () => {}, useLoader: Object.assign(jest.fn(), { clear: () => {} }), useThree: () => ({}) }));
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
const CLIPS = ["Idle", "Walk", "Fidget", "Greet", "Talk", "Surprised"];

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
  it.each(IDS)("%s: 여섯 클립(Idle·Walk·Fidget·Greet·Talk·Surprised)과 머리 뼈, 0.8초대 걷기 주기", (id) => {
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

  it("야외 명단이 교대해도 남은 주민의 실제 모델·피킹 캡슐을 유지한다", async () => {
    jest.mocked(useLoader).mockImplementation((_loader, url) => models.get(String(url).split(".")[0] as NeighborId));
    const roaming = new VillageRoaming(DEFAULT_VILLAGE_DATA, ["milo", "luna"]);
    const pickTargets = { current: [] as THREE.Object3D[] };
    const view = await render(<RoamersLayer roaming={roaming} kit={kit()} outline={1} pickTargets={pickTargets}
      motion={{ reduceMotion: true }} lookAt={{ current: null }} />);
    const hit = pickTargets.current.find(t => t.userData.roamer === "milo");
    expect(hit).toBeDefined();
    const model = hit!.parent;
    await act(async () => {
      roaming.setTimeSlot("night");
      roaming.setTargets(["milo", "hazel"]);
      for (let i = 0; i < 1800; i++) roaming.update(.1, null);
    });
    expect(pickTargets.current.map(t => t.userData.roamer).sort()).toEqual(["hazel", "milo"]);
    expect(pickTargets.current.find(t => t.userData.roamer === "milo")).toBe(hit);
    expect(hit!.parent).toBe(model);
    await view.unmount();
    expect(pickTargets.current).toHaveLength(0);
  });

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
      // 벤치에 앉는 동안은 좌석으로 옮겨 앉는다(아래 '벤치 앉기'에서 본다)
      if (r.state === "sit" || entry.sit > 0) continue;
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

  it("플레이어가 수다를 엿들으면 턴마다 말하는 쪽만 수다(Talk)를 하고 듣는 쪽은 서서 화자를 본다", () => {
    const { roaming, built } = setup(["hazel", "luna"], 1);
    const [a, b] = roaming.roamers;
    Object.assign(a, { socialCooldown: 0, state: "idle", stateDuration: 9, path: [] });
    Object.assign(b, { x: a.x + 1.2, z: a.z, socialCooldown: 0, state: "idle", stateDuration: 9, path: [] });
    roaming.update(0.05, null);
    // 인사·수다가 끝나 Idle로 돌아온 뒤 엿듣기를 시작한다
    for (let i = 0; i < 120; i += 1) poseRoamers(built, roaming, 0.05, null, false);
    expect(roaming.beginOverhear("luna")).toBe("hazel");
    const hazel = built.list.find((e) => e.id === "hazel")!;
    const luna = built.list.find((e) => e.id === "luna")!;
    roaming.setChatterSpeaker("hazel");
    poseRoamers(built, roaming, 0.05, null, false);
    expect(hazel.npc.motion()).toBe("Talk");
    expect(luna.npc.motion()).toBe("idle");
    for (let i = 0; i < 120; i += 1) poseRoamers(built, roaming, 0.05, null, false);
    roaming.setChatterSpeaker("luna");
    poseRoamers(built, roaming, 0.05, null, false);
    expect(luna.npc.motion()).toBe("Talk");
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

describe("벤치 앉기와 취미 동작(절차적 본 자세)", () => {
  const { roamingBenches } = jest.requireActual("@/lib/lobby3d/village-roaming") as typeof import("@/lib/lobby3d/village-roaming");
  const { BENCH_SEAT, HOBBY_KINDS } = jest.requireActual("@/components/lobby3d/lobby3d-npc-pose") as typeof import("@/components/lobby3d/lobby3d-npc-pose");
  const bench = roamingBenches(DEFAULT_VILLAGE_DATA)[0];
  const world = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
  function seated(id: NeighborId) {
    const roaming = new VillageRoaming(DEFAULT_VILLAGE_DATA, [id], { random: seededRandom(2) });
    const built = buildRoamers(roaming, [models.get(id)!], kit());
    const r = roaming.roamers[0];
    Object.assign(r, { x: bench.approach.x, z: bench.approach.z, state: "walk", stateDuration: Infinity, path: [{ ...bench.approach }],
      bench: bench.index, socialCooldown: 99 });
    return { roaming, built, r, entry: built.list[0] };
  }
  function frames(roaming: VillageRoaming, built: ReturnType<typeof buildRoamers>, seconds: number, player: FloorPoint | null = null) {
    for (let t = 0; t < seconds - 1e-9; t += 0.05) {
      roaming.update(0.05, player);
      poseRoamers(built, roaming, 0.05, null, false);
    }
    built.root.updateMatrixWorld(true);
  }

  it.each(IDS)("%s: 벤치에 앉으면 좌석으로 옮겨 정면을 보고, 엉덩이는 좌석 높이·무릎은 앞 끝 가까이에 온다", (id) => {
    const { roaming, built, r, entry } = seated(id);
    frames(roaming, built, 1.5);
    expect(r.state).toBe("sit");
    const { bones, hipsHeight, thighLength } = entry.npc.rig;
    expect(hipsHeight).toBeGreaterThan(0.4);
    expect(thighLength).toBeGreaterThan(0.15);
    // 묶음이 좌석(벤치 가운데에서 정면으로 forward) 위로 옮겼다
    const seatX = bench.x + Math.sin(bench.heading) * BENCH_SEAT.forward;
    const seatZ = bench.z + Math.cos(bench.heading) * BENCH_SEAT.forward;
    expect(entry.npc.group.position.x).toBeCloseTo(seatX, 3);
    expect(entry.npc.group.position.z).toBeCloseTo(seatZ, 3);
    expect(Math.cos(entry.npc.group.rotation.y - bench.heading)).toBeGreaterThan(0.99);
    const hips = world(bones.hips!);
    expect(hips.y).toBeGreaterThan(BENCH_SEAT.height);
    expect(hips.y).toBeLessThan(BENCH_SEAT.height + 0.25);
    // 무릎(정강이 뼈)은 엉덩이보다 정면으로 나와 좌석 앞 끝 근처, 엉덩이 높이 근처(허벅지가 거의 수평)
    for (const side of ["shin_l", "shin_r"] as const) {
      const knee = world(bones[side]!);
      const ahead = Math.sin(bench.heading) * (knee.x - bench.x) + Math.cos(bench.heading) * (knee.z - bench.z);
      expect(ahead).toBeGreaterThan(BENCH_SEAT.frontEdge - 0.2);
      expect(ahead).toBeLessThan(BENCH_SEAT.frontEdge + 0.2);
      expect(Math.abs(knee.y - hips.y)).toBeLessThan(0.12);
    }
    // 발(foot)은 무릎 아래로 늘어진다
    let foot: THREE.Object3D | undefined;
    entry.npc.model.traverse((o) => {
      if (o.name === "foot_l") foot = o;
    });
    expect(world(foot!).y).toBeLessThan(world(bones.shin_l!).y - 0.15);
    built.dispose();
  });

  it("말을 걸어도 앉은 자세를 그대로 지키고 대화가 끝나도 이어 앉는다(엉덩이가 앉은 높이로)", () => {
    const { roaming, built, r, entry } = seated("milo");
    frames(roaming, built, 1.5);
    const seatedY = world(entry.npc.rig.bones.hips!).y;
    roaming.beginTalk("milo", { x: r.x + 4, z: r.z }, () => true);
    frames(roaming, built, 1);
    expect(r.state).toBe("sit");
    expect(entry.sit).toBe(1);
    expect(world(entry.npc.rig.bones.hips!).y).toBeCloseTo(seatedY, 2);
    roaming.endTalk();
    frames(roaming, built, 1);
    expect(r.state).toBe("sit");
    expect(entry.sit).toBe(1);
    built.dispose();
  });

  it.each(IDS)("%s: 취미 동작은 이웃마다 다른 뼈 자세를 얹고, 인사로 바뀌면 자세를 부드럽게 푼다", (id) => {
    const roaming = new VillageRoaming(DEFAULT_VILLAGE_DATA, [id], { random: seededRandom(4) });
    const built = buildRoamers(roaming, [models.get(id)!], kit());
    const r = roaming.roamers[0];
    const entry = built.list[0];
    const bones = entry.npc.rig.bones;
    Object.assign(r, { state: "idle", stateTime: 0, stateDuration: 30, path: [], socialCooldown: 99 });
    frames(roaming, built, 0.5);
    const rest = new Map(Object.entries(bones).map(([name, bone]) => [name, bone!.quaternion.clone()]));
    Object.assign(r, { state: "hobby", stateTime: 0, stateDuration: 9 });
    r.motionSeq += 1;
    frames(roaming, built, 1.2);
    expect(entry.hobby).toBe(1);
    const turned = Object.entries(bones).filter(([name, bone]) => bone!.quaternion.angleTo(rest.get(name)!) > 0.2).map(([name]) => name);
    expect(turned.length).toBeGreaterThanOrEqual(2);
    expect(HOBBY_KINDS[id]).toBeTruthy();
    // 플레이어가 다가오면 인사로 바뀌고, 자세는 ROAMER_POSE_BLEND 안에 다 풀린다
    const player = { x: r.x + 1.5, z: r.z };
    roaming.update(0.05, player);
    expect(r.state).toBe("greetPlayer");
    for (let t = 0; t < 0.6; t += 0.05) poseRoamers(built, roaming, 0.05, null, false);
    expect(entry.hobby).toBe(0);
    built.dispose();
  });

  it("다섯 취미 동작은 서로 다르다(같은 때의 뼈 자세가 이웃마다 다르다)", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { hobbyPose } = require("@/components/lobby3d/lobby3d-npc-pose") as typeof import("@/components/lobby3d/lobby3d-npc-pose");
    const keys = IDS.map((id) => JSON.stringify(hobbyPose(id, 1.3)));
    expect(new Set(keys).size).toBe(IDS.length);
    expect(new Set(Object.values(HOBBY_KINDS)).size).toBe(IDS.length);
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

  it("냉랭(-2) 산책 이웃은 플레이어 근접 시 반대쪽으로 시선을 회피하고 expr_distant를 유지하며, 화해 시 happy로 전환한다", () => {
    let tone: "distant" | null = "distant";
    const roaming = new VillageRoaming(DEFAULT_VILLAGE_DATA, ["oliver"], {
      random: seededRandom(2),
      relationship: () => ({ relationshipTone: tone, level: 2 })
    });
    const built = buildRoamers(roaming, [models.get("oliver")!], kit());
    const r = roaming.roamers[0];
    const entry = built.list[0];
    Object.assign(r, { state: "idle", stateTime: 0, stateDuration: 20, heading: 0, path: [], socialCooldown: 99 });
    // 몸 정면(+Z) 왼쪽 앞 30°, 거리 3m(조기 출발 거리 1.5m 밖·시선 거리 8m 안)
    const DEG = Math.PI / 180;
    const player = new THREE.Vector3(r.x + Math.sin(30 * DEG) * 3, 1.75, r.z + Math.cos(30 * DEG) * 3);
    for (let i = 0; i < 60; i += 1) poseRoamers(built, roaming, 0.05, player, false);
    expect(entry.npc.mood()).toBe("distant");
    expect(entry.npc.gaze.yaw / DEG).toBeLessThan(-25);
    expect(entry.npc.gaze.pitch / DEG).toBeLessThan(-8);
    const face = entry.npc.model.getObjectsByProperty("isSkinnedMesh", true).find((o) => Boolean((o as THREE.SkinnedMesh).morphTargetDictionary)) as THREE.SkinnedMesh;
    expect(face.morphTargetInfluences![face.morphTargetDictionary!.expr_distant]).toBeGreaterThan(0.9);
    // 머리 위 기분 게이지·말풍선 금지 확인
    built.root.traverse((o) => {
      expect(o).not.toBeInstanceOf(THREE.Sprite);
      expect(o.name).not.toMatch(/bubble|label|mood|gauge/i);
    });
    // 화해로 관계 톤이 풀리면 happy 펄스
    tone = null;
    poseRoamers(built, roaming, 0.05, player, false);
    expect(entry.npc.mood()).toBe("happy");
    built.dispose();
  });
});
