// 방 가구 상호작용 3D 효과(canvas/furniture-fx): 매 프레임 sim만 읽어 three 물체를 바꾼다.
// 누워 있으면 Zzz 입자와 카메라 확대, 책상에 앉으면 둥근 의자, 켠 스탠드는 불빛과 무드등, 물주기는 물방울과 흔들림. 동작 줄이기·꾸미기도 본다.
import * as THREE from "three";
import { applyArea, applyLobbyLayout, type FurnitureCue, type FurnitureUseState, type LobbySim } from "@/lib/lobby3d/engine";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { COZY_ZOOM, createFurnitureFx } from "@/components/lobby3d/canvas/furniture-fx";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/geometries/RoundedBoxGeometry.js", () => {
  const T = jest.requireMock<typeof import("three")>("three");
  return {
    RoundedBoxGeometry: function RoundedBoxGeometry(width: number, height: number, depth: number) {
      return new T.BoxGeometry(width, height, depth);
    }
  };
});

interface FakeSim {
  reduceMotion: boolean;
  furnitureUse: FurnitureUseState | null;
  furnitureCue: FurnitureCue | null;
  lightsOn: Set<string>;
  lightsVersion: number;
}

function fakeSim(partial: Partial<FakeSim> = {}): FakeSim {
  return { reduceMotion: false, furnitureUse: null, furnitureCue: null, lightsOn: new Set(), lightsVersion: 0, ...partial };
}

function use(kind: "lie" | "desk", phase: FurnitureUseState["phase"], k = 1): FurnitureUseState {
  return {
    itemId: kind === "lie" ? "bed" : "cat-desk",
    type: kind === "lie" ? "bed" : "catPostDesk",
    kind,
    phase,
    t: 0,
    k,
    from: { x: 4.5, z: 7.5 },
    faceTo: { x: 6, z: 7.5 },
    anchor: { x: 6, z: 8.45, y: 0.82, heading: 0 },
    effectY: 1.3,
    petSpot: null
  };
}

const meshes = (group: THREE.Object3D) => group.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);

function run(fx: ReturnType<typeof createFurnitureFx>, sim: FakeSim, scene: THREE.Object3D, seconds: number, startMs = 10_000, editing = false) {
  let now = startMs;
  for (let i = 0; i < seconds * 30; i += 1) {
    now += 1000 / 30;
    fx.update(sim as unknown as LobbySim, now, 1 / 30, scene, editing);
  }
  return now;
}

beforeEach(() => {
  applyArea("room");
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});

test("누워 있으면 Zzz가 떠오르고(그리기를 이어 감) 카메라가 포근하게 다가간다", () => {
  const fx = createFurnitureFx();
  const sim = fakeSim({ furnitureUse: use("lie", "hold") });
  run(fx, sim, new THREE.Group(), 1.5);
  expect(meshes(fx.group).some((m) => m.visible && m.count > 0)).toBe(true);
  expect(fx.busy()).toBe(true);
  expect(fx.cozyZoom(sim as unknown as LobbySim)).toBeCloseTo(COZY_ZOOM.lie, 6);
});

test("동작 줄이기면 입자·카메라 확대가 없고 그리기를 이어 가지 않는다", () => {
  const fx = createFurnitureFx();
  const sim = fakeSim({ furnitureUse: use("lie", "hold"), reduceMotion: true });
  run(fx, sim, new THREE.Group(), 1.5);
  expect(meshes(fx.group).every((m) => m.count === 0)).toBe(true);
  expect(fx.busy()).toBe(false);
  expect(fx.cozyZoom(sim as unknown as LobbySim)).toBe(1);
});

test("책상에 앉으면 앞에 둥근 의자가 나타나고, 일어나 끝나면 사라진다", () => {
  const fx = createFurnitureFx();
  const stool = () => fx.group.children.find((c) => c instanceof THREE.Group && c.children.length === 6)!;
  const sim = fakeSim({ furnitureUse: use("desk", "hold") });
  run(fx, sim, new THREE.Group(), 0.2);
  expect(stool().visible).toBe(true);
  expect(stool().position.x).toBe(6);
  expect(fx.cozyZoom(sim as unknown as LobbySim)).toBeCloseTo(COZY_ZOOM.desk, 6);
  sim.furnitureUse = null;
  run(fx, sim, new THREE.Group(), 0.1);
  expect(stool().visible).toBe(false);
});

test("켠 스탠드에 불빛이 붙고 무드등이 켜지며, 끄면 서서히 꺼진다", () => {
  const fx = createFurnitureFx();
  const light = fx.group.children.find((c): c is THREE.PointLight => c instanceof THREE.PointLight)!;
  const sim = fakeSim({ lightsOn: new Set(["lamp"]), lightsVersion: 1 });
  run(fx, sim, new THREE.Group(), 0.05);
  expect(fx.busy()).toBe(true);
  run(fx, sim, new THREE.Group(), 2);
  expect(light.intensity).toBeGreaterThan(1);
  expect(fx.busy()).toBe(false);
  sim.lightsOn.clear();
  sim.lightsVersion = 2;
  run(fx, sim, new THREE.Group(), 2);
  expect(light.intensity).toBe(0);
});

test("물주기 신호: 물방울이 떨어지고 그 화분 모델이 통통 흔들린 뒤 원래 크기로 돌아온다", () => {
  const fx = createFurnitureFx();
  const scene = new THREE.Group();
  const plant = new THREE.Group();
  plant.userData.furnitureOf = "plant";
  plant.scale.set(0.9, 1, 0.8);
  scene.add(plant);
  const sim = fakeSim({ furnitureCue: { seq: 1, itemId: "plant", kind: "waterPlant", x: 2, z: 2, y: 1.2, atMs: 10_000 } });
  run(fx, sim, scene, 0.3);
  expect(plant.scale.y).not.toBeCloseTo(1, 3);
  expect(meshes(fx.group).some((m) => m.count > 0)).toBe(true);
  run(fx, sim, scene, 2, 10_300);
  expect(plant.scale.toArray()).toEqual([0.9, 1, 0.8]);
  expect(plant.rotation.z).toBe(0);
  expect(fx.busy()).toBe(false);
});

test("꾸미기 중에는 효과 묶음을 숨긴다", () => {
  const fx = createFurnitureFx();
  run(fx, fakeSim({ furnitureUse: use("lie", "hold") }), new THREE.Group(), 0.1, 10_000, true);
  expect(fx.group.visible).toBe(false);
});

afterAll(() => {
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});
