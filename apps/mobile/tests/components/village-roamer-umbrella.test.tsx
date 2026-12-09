// 비 오는 마을의 산책 이웃 시그니처 우산(lobby3d-npc-umbrella): 저폴리 메시(삼각형 수·색·dispose), 비가 오면 오른손에 들고 머리 위로 펴며
// 대화 중에는 어깨 뒤로 젖혀 얼굴 앞을 비우고, 벤치에 앉거나 취미 동작을 하면 접는다. 비가 그치면 숨는다.
import { readFileSync } from "fs";
import { join } from "path";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { VillageRoaming, roamingBenches } from "@/lib/lobby3d/village-roaming";
import { seededRandom } from "@/lib/lobby3d/village-roaming-schedule";
import { smartSlots } from "@/lib/lobby3d/village-smart-objects";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { WEATHER_CONDITIONS, isRainy } from "@/lib/lobby3d/weather";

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
const { buildRoamers, poseRoamers, umbrellaModeOf } = require("@/components/lobby3d/village-roamers") as typeof import("@/components/lobby3d/village-roamers");
const { UMBRELLA, UMBRELLA_STYLES, buildUmbrella } = require("@/components/lobby3d/lobby3d-npc-umbrella") as typeof import("@/components/lobby3d/lobby3d-npc-umbrella");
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
const world = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

function colorsOf(geometry: THREE.BufferGeometry): Set<number> {
  const c = geometry.getAttribute("color");
  const out = new Set<number>();
  for (let i = 0; i < c.count; i += 1) out.add(new THREE.Color(c.getX(i), c.getY(i), c.getZ(i)).getHex());
  return out;
}

describe("우산 메시", () => {
  it.each(IDS)("%s: 텍스처 없는 저폴리 우산(80~120삼각형)이고 캐노피·포인트 색을 칠한다", (id) => {
    const k = kit();
    const u = buildUmbrella(id, k);
    expect(u.triangles).toBeGreaterThanOrEqual(80);
    expect(u.triangles).toBeLessThanOrEqual(120);
    expect(u.material.map).toBeNull();
    expect(u.material.vertexColors).toBe(true);
    expect(k.toonMaterials).toContain(u.material);
    const all = new Set(u.meshes.flatMap((m) => [...colorsOf(m.geometry)]));
    const near = (hex: number) => [...all].some((c) => {
      const a = new THREE.Color(c);
      const b = new THREE.Color(hex);
      return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 0.02;
    });
    expect(near(UMBRELLA_STYLES[id].canopy)).toBe(true);
    expect(near(UMBRELLA_STYLES[id].accent)).toBe(true);
    // 처음엔 숨어 있다(비가 오면 그리기가 보인다)
    expect(u.group.visible).toBe(false);
    u.dispose();
  });

  it("다섯 이웃의 캐노피 색과 무늬 조합이 모두 다르다", () => {
    const styles = IDS.map((id) => UMBRELLA_STYLES[id]);
    expect(new Set(styles.map((s) => s.canopy)).size).toBe(IDS.length);
    expect(new Set(styles.map((s) => `${s.pattern}:${s.accent}`)).size).toBe(IDS.length);
  });

  it("dispose하면 도형·재질을 버리고 카툰 재질 목록과 부모에서 빠진다(두 번 불러도 안전)", () => {
    const k = kit();
    const u = buildUmbrella("hazel", k);
    const parent = new THREE.Group();
    parent.add(u.group);
    const geometrySpies = u.meshes.map((m) => jest.spyOn(m.geometry, "dispose"));
    const materialSpy = jest.spyOn(u.material, "dispose");
    u.dispose();
    for (const spy of geometrySpies) expect(spy).toHaveBeenCalled();
    expect(materialSpy).toHaveBeenCalled();
    expect(k.toonMaterials).not.toContain(u.material);
    expect(u.group.parent).toBeNull();
    expect(() => u.dispose()).not.toThrow();
  });

  it("비(RAIN)·천둥 번개(THUNDERSTORM)만 우산을 펴는 날씨다", () => {
    expect(WEATHER_CONDITIONS.filter(isRainy)).toEqual(["RAIN", "THUNDERSTORM"]);
  });
});

describe("산책 이웃이 우산을 든다", () => {
  const models = new Map<NeighborId, GLTF>();
  beforeAll(async () => {
    const loaded = await Promise.all(IDS.map(load));
    IDS.forEach((id, i) => models.set(id, loaded[i]));
  }, 60000);

  function setup(id: NeighborId) {
    const roaming = new VillageRoaming(DEFAULT_VILLAGE_DATA, [id], { random: seededRandom(3) });
    const built = buildRoamers(roaming, [models.get(id)!], kit());
    const r = roaming.roamers[0];
    Object.assign(r, { state: "idle", stateTime: 0, stateDuration: 60, path: [], socialCooldown: 99, benchCooldown: 99 });
    return { roaming, built, r, entry: built.list[0] };
  }
  function frames(built: ReturnType<typeof buildRoamers>, roaming: VillageRoaming, seconds: number, raining: boolean, update = true) {
    for (let t = 0; t < seconds - 1e-9; t += 0.05) {
      if (update) roaming.update(0.05, null);
      poseRoamers(built, roaming, 0.05, null, false, raining);
    }
    built.root.updateMatrixWorld(true);
  }

  it.each(IDS)("%s: 비가 오면 오른손에 우산을 들고 캐노피 테두리가 머리(귀 포함) 위에 온다. 비가 그치면 숨는다", (id) => {
    const { roaming, built, entry } = setup(id);
    frames(built, roaming, 0.5, false);
    expect(entry.umbrella.group.visible).toBe(false);
    frames(built, roaming, 1, true);
    const u = entry.umbrella;
    expect(u.group.visible).toBe(true);
    expect(u.group.parent).toBe(entry.npc.group);
    // 손잡이(우산 원점)가 오른손 자리에 있다
    expect(world(u.group).distanceTo(world(entry.npc.rig.bones.hand_r!))).toBeLessThan(0.01);
    // 편 캐노피 테두리가 머리 꼭대기보다 위
    const apex = world(u.canopy);
    expect(apex.y - UMBRELLA.rimDrop).toBeGreaterThan(entry.npc.rig.height);
    expect(u.canopy.scale.x).toBeCloseTo(1, 3);
    // 오른팔을 들었다(손이 서 있을 때보다 높다)
    expect(world(entry.npc.rig.bones.hand_r!).y).toBeGreaterThan(entry.npc.rig.hipsHeight + 0.2);
    frames(built, roaming, 1, false);
    expect(u.group.visible).toBe(false);
    built.dispose();
  });

  it.each(IDS)("%s: 대화 중(talking)에는 우산을 어깨 뒤로 젖혀 캐노피가 머리 뒤에 가고 얼굴 앞을 가리지 않는다", (id) => {
    const { roaming, built, r, entry } = setup(id);
    const action = id === "oliver" ? "observe" : "stroll";
    const slot = smartSlots(DEFAULT_VILLAGE_DATA).find((s) => s.offers.includes(action))!;
    const lease = roaming.reservations.reserve(slot.id, id, "approach")!;
    Object.assign(r, { x: slot.x, z: slot.z, state: "walk", plan: { slot, action, lease } });
    roaming.setRainy(true);
    frames(built, roaming, 1, true);
    expect(lease.phase).toBe("using");
    roaming.beginTalk(id, { x: r.x, z: r.z + 4 }, () => true);
    expect(umbrellaModeOf(r)).toBe("shoulder");
    // 플레이어가 앞(+z)에 서 있다: 이웃이 그쪽을 본다
    for (let t = 0; t < 1.5; t += 0.05) {
      roaming.update(0.05, { x: r.x, z: r.z + 1.45 });
      poseRoamers(built, roaming, 0.05, null, false, true);
    }
    built.root.updateMatrixWorld(true);
    const head = entry.npc.group.worldToLocal(world(entry.npc.rig.bones.head!));
    const canopy = entry.npc.group.worldToLocal(world(entry.umbrella.canopy));
    expect(canopy.z).toBeLessThan(head.z - 0.2);
    expect(canopy.y).toBeGreaterThan(head.y);
    built.dispose();
  });

  it("벤치에 앉거나 취미 동작을 하면 우산을 접어(캐노피를 좁혀 거꾸로) 손에 늘어뜨리고, 꼭지가 땅에 닿지 않는다", () => {
    const { roaming, built, r, entry } = setup("luna");
    const bench = roamingBenches(DEFAULT_VILLAGE_DATA)[0];
    Object.assign(r, { x: bench.approach.x, z: bench.approach.z, state: "walk", stateDuration: Infinity, path: [{ ...bench.approach }],
      bench: bench.index, benchCooldown: 0 });
    frames(built, roaming, 1.5, true);
    expect(r.state).toBe("sit");
    expect(umbrellaModeOf(r)).toBe("closed");
    const u = entry.umbrella;
    expect(u.group.visible).toBe(true);
    expect(u.canopy.scale.x).toBeLessThan(0.2);
    // 거꾸로: 캐노피(꼭지 쪽)가 손보다 아래
    expect(world(u.canopy).y).toBeLessThan(world(u.group).y);
    expect(world(u.canopy).y).toBeGreaterThan(0.05);
    Object.assign(r, { state: "hobby", stateTime: 0, stateDuration: 9, bench: -1 });
    expect(umbrellaModeOf(r)).toBe("closed");
    built.dispose();
  });

  it("걷기·쉬기·인사·이웃 수다 중에는 우산을 머리 위로 펴고, 플레이어가 수다를 엿들으면 어깨 뒤로 젖힌다", () => {
    const { r } = setup("kyle");
    for (const state of ["walk", "idle", "fidget", "greetPlayer", "social"] as const) {
      r.state = state;
      expect(umbrellaModeOf(r)).toBe("open");
    }
    r.state = "social";
    r.chatter = "listen";
    expect(umbrellaModeOf(r)).toBe("shoulder");
  });
});
