// 마을 이웃의 느긋한 활동 그리기(2026-12-06): 책 읽기·멍 때리기(벤치), 낚시(낚싯대·줄·바다 위 찌, 입질), 조깅(Walk 1.55배·숨 고르기),
// 물주기(물뿌리개·물줄기)의 자세와 경량 프로시저럴 소품. 말을 걸거나 비가 오면 소품이 바로 숨고, 이웃을 버리면 소품 도형·재질도 모두 버린다.
import { readFileSync } from "fs";
import { join } from "path";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { ACTIVITY, biteIntervals } from "@/lib/lobby3d/village-activities";
import { islandZoneAt } from "@/lib/lobby3d/village-island";
import { VillageRoaming, roamingActivitySpots, roamingBenches, type Roamer } from "@/lib/lobby3d/village-roaming";
import { seededRandom } from "@/lib/lobby3d/village-roaming-schedule";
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
const { buildRoamers, poseRoamers, JOG_CLIP_SCALE, activityOf } = require("@/components/lobby3d/village-roamers") as typeof import("@/components/lobby3d/village-roamers");
const { buildNpcProps, PROP } = require("@/components/lobby3d/lobby3d-npc-props") as typeof import("@/components/lobby3d/lobby3d-npc-props");
const { UMBRELLA_STYLES } = require("@/components/lobby3d/lobby3d-npc-umbrella") as typeof import("@/components/lobby3d/lobby3d-npc-umbrella");
/* eslint-enable @typescript-eslint/no-require-imports */

const MOBILE = join(__dirname, "../..");
const IDS: NeighborId[] = ["oliver", "hazel", "milo", "luna", "kyle"];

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

const data = DEFAULT_VILLAGE_DATA;
const spots = roamingActivitySpots(data);
const world = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

function setup(id: NeighborId, seed = 3, relationship?: () => { relationshipTone: "reserved" | "distant" | null; level: number }) {
  const roaming = new VillageRoaming(data, [id], { random: seededRandom(seed), relationship });
  const k = kit();
  const built = buildRoamers(roaming, [models.get(id)!], k);
  return { roaming, built, r: roaming.roamers[0], entry: built.list[0], k };
}

function frames(roaming: VillageRoaming, built: ReturnType<typeof buildRoamers>, seconds: number, opts: { raining?: boolean; reduceMotion?: boolean } = {}) {
  for (let t = 0; t < seconds - 1e-9; t += 0.05) {
    roaming.update(0.05, null);
    poseRoamers(built, roaming, 0.05, null, opts.reduceMotion ?? false, opts.raining ?? false);
  }
  built.root.updateMatrixWorld(true);
}

/** 활동 자리로 가는 마지막 걸음만 남겨 바로 활동을 시작하게 한다. */
function arrive(r: Roamer, kind: "fish" | "jog" | "water", index = 0) {
  const spot = spots[kind][index];
  Object.assign(r, { x: spot.x, z: spot.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity, path: [{ x: spot.x, z: spot.z }],
    activity: kind, activitySpot: spot, socialCooldown: 99 });
}

/** 벤치 앞 마지막 걸음만 남긴다. sitMode는 앉은 뒤에 정한다. */
function arriveBench(r: Roamer) {
  const bench = roamingBenches(data)[0];
  Object.assign(r, { x: bench.approach.x, z: bench.approach.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity,
    path: [{ ...bench.approach }], bench: bench.index, socialCooldown: 99 });
}

describe("활동 소품(lobby3d-npc-props)", () => {
  it.each(IDS)("%s: 책 ~48, 낚시 ~56, 물뿌리개 ~54 삼각형의 가벼운 소품이고, 책 표지는 이웃 시그니처 색이며 처음에는 숨어 있다", (id) => {
    const k = kit();
    const props = buildNpcProps(id, k);
    expect(props.triangles.book).toBeLessThanOrEqual(50);
    expect(props.triangles.fishing).toBeLessThanOrEqual(64);
    expect(props.triangles.can).toBeLessThanOrEqual(64);
    expect(props.triangles.book).toBeGreaterThan(20);
    expect(props.book.visible || props.fishing.visible || props.can.visible || props.stream.visible).toBe(false);
    const coverMesh = props.book.children[0] as THREE.Mesh;
    const color = coverMesh.geometry.getAttribute("color");
    const expected = new THREE.Color(UMBRELLA_STYLES[id].canopy);
    expect(color.getX(0)).toBeCloseTo(expected.r, 5);
    expect(color.getY(0)).toBeCloseTo(expected.g, 5);
    expect(k.toonMaterials).toContain(props.material);
    props.dispose();
  });

  it("dispose는 소품 도형·재질(카툰 재질·낚싯줄·물줄기)을 빠짐없이 버리고 카툰 재질 목록과 부모에서 뺀다", () => {
    const k = kit();
    const props = buildNpcProps("milo", k);
    const parent = new THREE.Group();
    parent.add(props.group);
    const disposed = new Set<unknown>();
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    props.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
        geometries.push(o.geometry);
        materials.push(o.material as THREE.Material);
      }
    });
    for (const x of [...geometries, ...new Set(materials)]) x.addEventListener("dispose", () => disposed.add(x));
    props.dispose();
    for (const g of geometries) expect(disposed.has(g)).toBe(true);
    for (const m of new Set(materials)) expect(disposed.has(m)).toBe(true);
    expect(k.toonMaterials).not.toContain(props.material);
    expect(props.group.parent).toBeNull();
  });

  it("산책 이웃을 버리면(장면 전환) 활동 소품도 함께 버린다", () => {
    const { built, entry, k } = setup("luna");
    const spy = jest.spyOn(entry.props, "dispose");
    const material = entry.props.material;
    built.dispose();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(k.toonMaterials).not.toContain(material);
  });
});

describe("벤치: 책 읽기·멍 때리기", () => {
  it.each([false, true])("동작 줄이기 %s에서도 서운한(reserved) 이웃은 앉은 자세에서 인사 경계 안에서만 바라본다", reduceMotion => {
    const { roaming, built, r, entry } = setup("luna", 3, () => ({ relationshipTone: "reserved", level: 5 }));
    arriveBench(r);
    roaming.update(.05, null);
    const update = jest.spyOn(entry.npc, "update");
    for (const [distance, looking] of [[1.7, false], [1.4, true], [2.2, true], [2.5, false]] as const) {
      const player = new THREE.Vector3(r.x + distance, 1.75, r.z);
      roaming.update(.05, player);
      poseRoamers(built, roaming, .05, player, reduceMotion);
      expect(update).toHaveBeenLastCalledWith(.05, looking ? player : null);
      expect(r.state).toBe("sit");
    }
    built.dispose();
  });

  it.each([false, true])("동작 줄이기 %s에서 냉랭한(distant) 이웃은 앉기·낚시·물주기 중 플레이어가 가까이 와도 주시하지 않는다", reduceMotion => {
    for (const kind of ["sit", "fish", "water"] as const) {
      const { roaming, built, r, entry } = setup("luna", 3, () => ({ relationshipTone: "distant", level: 5 }));
      if (kind === "sit") arriveBench(r);
      else arrive(r, kind, 0);
      roaming.update(.05, null);
      expect(r.state).toBe(kind);
      const update = jest.spyOn(entry.npc, "update");
      for (const distance of [1.6, 1.2, 1.8, 2.5]) {
        const player = new THREE.Vector3(r.x + distance, 1.75, r.z);
        roaming.update(.05, player);
        poseRoamers(built, roaming, .05, player, reduceMotion);
        expect(update).toHaveBeenLastCalledWith(.05, null);
        expect(r.state).toBe(kind);
      }
      built.dispose();
    }
  });

  it("책을 읽으면 다 앉은 뒤 두 손 사이에 펼친 책을 들고 고개를 숙이며, 말을 걸어도 앉은 채 책을 그대로 들고 있다", () => {
    const { roaming, built, r, entry } = setup("luna");
    arriveBench(r);
    roaming.update(0.05, null);
    r.sitMode = "read";
    frames(roaming, built, 1.5);
    expect(r.state).toBe("sit");
    expect(activityOf(r)).toBe("read");
    expect(entry.props.book.visible).toBe(true);
    const book = world(entry.props.book);
    const hands = world(entry.npc.rig.bones.hand_r!).add(world(entry.npc.rig.bones.hand_l!)).multiplyScalar(0.5);
    expect(book.distanceTo(hands)).toBeLessThan(0.15);
    // 책은 엉덩이(좌석)보다 위, 머리보다 아래 앞쪽에 있다
    expect(book.y).toBeGreaterThan(world(entry.npc.rig.bones.hips!).y);
    expect(book.y).toBeLessThan(world(entry.npc.rig.bones.head!).y);
    expect(entry.props.fishing.visible || entry.props.can.visible).toBe(false);
    roaming.beginTalk("luna", { x: r.x + 4, z: r.z }, () => true);
    poseRoamers(built, roaming, 0.05, null, false);
    expect(r.state).toBe("sit");
    expect(entry.props.book.visible).toBe(true);
    frames(roaming, built, 1);
    expect(entry.sit).toBeGreaterThan(0.9);
    expect(entry.acts.read).toBeGreaterThan(0.9);
    // 대화가 끝나도 하던 책 읽기를 이어 간다
    roaming.endTalk();
    frames(roaming, built, 1);
    expect(r.state).toBe("sit");
    expect(entry.props.book.visible).toBe(true);
    built.dispose();
  });

  it("멍 때리기는 책 없이 천천히 하늘·좌우를 둘러본다(머리 자세가 시간에 따라 바뀐다)", () => {
    const { roaming, built, r, entry } = setup("kyle");
    arriveBench(r);
    roaming.update(0.05, null);
    r.sitMode = "daydream";
    frames(roaming, built, 1.5);
    expect(activityOf(r)).toBe("daydream");
    expect(entry.props.book.visible).toBe(false);
    const head = entry.npc.rig.bones.head!;
    const a = head.quaternion.clone();
    frames(roaming, built, 4);
    expect(head.quaternion.angleTo(a)).toBeGreaterThan(0.05);
    expect(r.state).toBe("sit");
    built.dispose();
  });
});

describe("낚시", () => {
  it("낚싯대를 들고 바다를 보며, 찌는 앞쪽 바다 수면에 뜨고 낚싯줄이 낚싯대 끝에서 찌로 이어진다", () => {
    const { roaming, built, r, entry } = setup("oliver");
    arrive(r, "fish", 1);
    frames(roaming, built, 1.5);
    expect(r.state).toBe("fish");
    const { fishing, bobber, line, rod } = entry.props;
    expect(fishing.visible).toBe(true);
    const b = world(bobber);
    expect(islandZoneAt(b.x, b.z, data.shape)).toBe("sea");
    expect(Math.abs(b.y + 0.75)).toBeLessThan(0.1);
    // 찌는 이웃 정면 앞 bobberDistance쯤
    const forward = Math.sin(r.heading) * (b.x - r.x) + Math.cos(r.heading) * (b.z - r.z);
    expect(forward).toBeGreaterThan(ACTIVITY.bobberDistance - 0.3);
    // 낚싯대는 오른손에서 앞·위로 뻗는다
    const hand = world(entry.npc.rig.bones.hand_r!);
    expect(world(rod).distanceTo(hand)).toBeLessThan(0.02);
    const pos = line.geometry.getAttribute("position");
    const tip = new THREE.Vector3(pos.getX(0), pos.getY(0), pos.getZ(0)).applyMatrix4(fishing.matrixWorld);
    expect(tip.y).toBeGreaterThan(hand.y + 0.5);
    const end = new THREE.Vector3(pos.getX(1), pos.getY(1), pos.getZ(1)).applyMatrix4(fishing.matrixWorld);
    expect(end.distanceTo(b)).toBeLessThan(PROP.bobberRadius + 0.01);
    built.dispose();
  });

  it("입질 때 찌가 잠기고 이웃이 놀라며(Surprised) 낚싯대를 들어 올린다", () => {
    const { roaming, built, r, entry } = setup("milo");
    arrive(r, "fish", 0);
    frames(roaming, built, 0.1);
    const first = biteIntervals("milo")[0];
    frames(roaming, built, first - 1);
    const calmY = world(entry.props.bobber).y;
    const calmTilt = entry.props.rod.rotation.x;
    let surprised = false;
    let minY = Infinity;
    let minTilt = Infinity;
    for (let t = 0; t < 2.6; t += 0.05) {
      frames(roaming, built, 0.05);
      surprised ||= entry.npc.motion() === "Surprised";
      minY = Math.min(minY, world(entry.props.bobber).y);
      minTilt = Math.min(minTilt, entry.props.rod.rotation.x);
    }
    expect(r.state).toBe("fish");
    expect(surprised).toBe(true);
    expect(minY).toBeLessThan(calmY - 0.04);
    expect(minTilt).toBeLessThan(calmTilt - 0.3);
    built.dispose();
  });

  it("비가 오기 시작하면 낚시를 멈추고 그 프레임에 낚시 소품을 치우며 우산을 편다", () => {
    const { roaming, built, r, entry } = setup("luna");
    arrive(r, "fish", 2);
    frames(roaming, built, 1);
    expect(entry.props.fishing.visible).toBe(true);
    roaming.setRainy(true);
    expect(r.state).toBe("idle");
    poseRoamers(built, roaming, 0.05, null, false, true);
    expect(entry.props.fishing.visible).toBe(false);
    frames(roaming, built, 1, { raining: true });
    expect(entry.umbrella.group.visible).toBe(true);
    expect(entry.open).toBe(1);
    built.dispose();
  });
});

describe("조깅", () => {
  it("달리는 동안은 Walk 클립을 1.55배로 돌리고 상체를 앞으로 기울이며, 숨 고르기에서는 멈춰 선다", () => {
    const { roaming, built, r, entry } = setup("kyle");
    arrive(r, "jog", 0);
    frames(roaming, built, 1);
    expect(r.state).toBe("jog");
    expect(activityOf(r)).toBe("jog");
    const walkClip = models.get("kyle")!.animations.find((a) => a.name === "Walk")!;
    const action = entry.npc.mixer.existingAction(walkClip)!;
    expect(action.timeScale).toBeCloseTo(JOG_CLIP_SCALE, 5);
    expect(JOG_CLIP_SCALE).toBeGreaterThan(1.4);
    expect(action.getEffectiveWeight()).toBeGreaterThan(0.9);
    expect(entry.acts.jog).toBe(1);
    expect(entry.props.book.visible || entry.props.fishing.visible || entry.props.can.visible).toBe(false);
    // 숨 고르기로 넘어가면 걷기를 끈다
    r.stateTime = r.jogRun + 0.01;
    frames(roaming, built, 1);
    expect(activityOf(r)).toBe("breathe");
    expect(action.getEffectiveWeight()).toBeLessThan(0.1);
    expect(entry.acts.breathe).toBe(1);
    built.dispose();
  });
});

describe("물주기", () => {
  it("오른손에 물뿌리개를 들고 기울여 물줄기를 땅으로 내리며, 말을 걸어도 하던 물주기를 그대로 한다", () => {
    const { roaming, built, r, entry } = setup("hazel");
    arrive(r, "water", 0);
    frames(roaming, built, 1);
    expect(r.state).toBe("water");
    const { can, stream } = entry.props;
    expect(can.visible && stream.visible).toBe(true);
    expect(world(can).distanceTo(world(entry.npc.rig.bones.hand_r!))).toBeLessThan(0.02);
    expect(can.rotation.x).toBeGreaterThan(0.5);
    const pos = stream.geometry.getAttribute("position");
    const parent = stream.parent!;
    const top = new THREE.Vector3(pos.getX(0), pos.getY(0), pos.getZ(0)).applyMatrix4(parent.matrixWorld);
    const bottom = new THREE.Vector3(pos.getX(1), pos.getY(1), pos.getZ(1)).applyMatrix4(parent.matrixWorld);
    expect(bottom.y).toBeLessThan(0.05);
    expect(top.y).toBeGreaterThan(bottom.y + 0.2);
    roaming.beginTalk("hazel", { x: r.x + 3, z: r.z }, () => true);
    poseRoamers(built, roaming, 0.05, null, false);
    expect(r.state).toBe("water");
    expect(can.visible && stream.visible).toBe(true);
    built.dispose();
  });

  it("동작 줄이기에서도 활동 자세와 소품을 그대로 보여 준다(흔들림만 멈춘다)", () => {
    const { roaming, built, r, entry } = setup("hazel");
    arrive(r, "water", 1);
    frames(roaming, built, 1, { reduceMotion: true });
    expect(entry.acts.water).toBe(1);
    expect(entry.props.can.visible).toBe(true);
    built.dispose();
  });
});
