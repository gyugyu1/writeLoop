// 실내 출구 앞 돌출 현관 통로(2026-12-06, exit-corridor): 출구가 있는 실내 11곳(라룹이 집 Lv.1~4, 가구점, 옷집 1층, 이웃 다섯 집, 점원 가게 셋)에서
// (a) 들어선 자리·방 안 바닥에서는 '나가기'가 뜨지 않고, (b) 통로 사각형 안에 들어섰을 때만 뜨며, (c) 통로 안으로는 걸어 들어가고 통로 좌우 바깥(허공)으로는
// 못 나가며, (d) 3D 통로 발판이 바닥 높이로 GLB 바닥과 틈 없이 붙는지 본다. 말풍선 '나가기'가 모든 실내 출구에서 마을로 가는지(브루노 포함)도 본다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import {
  BODY_RADIUS,
  LobbySim,
  activeBounds,
  activeSize,
  applyArea,
  applyLobbyLayout,
  applyRoom,
  exitCorridorOf,
  findPath,
  isClearLine,
  isFree,
  markInfo,
  placeZoneAt,
  type FloorPoint,
  type PlaceId,
  type PointerHit
} from "@/lib/lobby3d/engine";
import type { LobbyArea } from "@/lib/lobby3d/engine/types";
import { CORRIDOR_BODY_RADIUS, CORRIDOR_TRIGGER_GAP, inCorridorRect, type ExitCorridor } from "@/lib/lobby3d/exit-corridor";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { BASIC_ROOM, houseRoomOfLevel, roomEntrySpot } from "@/lib/lobby3d/room";
import { SHOP_NODES } from "@/lib/lobby3d/shop";
import { CLOTHING_FLOOR_FRONT_Z, CLOTHING_NODES } from "@/lib/lobby3d/clothing-shop";
import { INTERIOR_EXIT_IDS, RESIDENT_INTERIORS, isInteriorExitId, type ResidentArea } from "@/lib/lobby3d/resident-interiors";
import { buildExitCorridor } from "@/components/lobby3d/exit-corridor-mesh";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

interface Case {
  name: string;
  area: LobbyArea;
  exit: PlaceId;
  /** 들어선 자리(구역에 들어올 때 서는 곳). */
  spawns: FloorPoint[];
  /** 방 단계(라룹이 집만). */
  level?: number;
}

const RESIDENTS = Object.keys(RESIDENT_INTERIORS) as ResidentArea[];
const CASES: Case[] = [
  ...[1, 2, 3, 4].map((level) => ({ name: `room Lv.${level}`, area: "room" as const, exit: "door" as const, level, spawns: [roomEntrySpot(houseRoomOfLevel(level))] })),
  { name: "shop", area: "shop", exit: "shopExit", spawns: [SHOP_NODES.playerSpawn] },
  { name: "clothing1", area: "clothing1", exit: "clothingExit", spawns: [CLOTHING_NODES.entranceSpawn, CLOTHING_NODES.fromUpper] },
  ...RESIDENTS.map((area) => ({ name: area, area, exit: RESIDENT_INTERIORS[area].exit.id as PlaceId, spawns: [RESIDENT_INTERIORS[area].spawn, RESIDENT_INTERIORS[area].entry] }))
];

function enter(c: Case): ExitCorridor {
  if (c.level) {
    applyRoom(houseRoomOfLevel(c.level));
    applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
  }
  applyArea(c.area);
  return exitCorridorOf(c.area)!;
}

afterEach(() => {
  applyArea("room");
  applyRoom(BASIC_ROOM);
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});

/** 지금 구역 바닥과 통로를 덮는 0.125칸 격자의 점들(설 수 있는 점만). */
function freePoints(corridor: ExitCorridor): FloorPoint[] {
  const size = activeSize();
  const ox = size.originX ?? 0;
  const oz = size.originZ ?? 0;
  const points: FloorPoint[] = [];
  for (let x = ox + 0.0625; x < ox + size.width; x += 0.125) {
    for (let z = oz + 0.0625; z < Math.max(oz + size.depth, corridor.slab.z1 + 0.5); z += 0.125) {
      if (isFree(x, z)) points.push({ x, z });
    }
  }
  return points;
}

const NOW = 1_000_000;

function runSim(sim: LobbySim, seconds: number, each?: () => void) {
  let now = NOW + 200;
  for (let t = 0; t < seconds; t += 0.05) {
    now += 50;
    sim.update(0.05, now);
    each?.();
  }
  return now;
}

function tap(sim: LobbySim, hit: PointerHit) {
  sim.pointerDown(hit, 100, 100, NOW);
  return sim.pointerUp(NOW + 80);
}

it("통로가 있는 실내는 11곳이고, 마을로 나가는 실내 출구 장소 전부(브루노 포함)가 '나가기' 출구다", () => {
  const areas = new Set(CASES.map((c) => c.area));
  expect(areas.size).toBe(11);
  for (const area of areas) expect(exitCorridorOf(area)).not.toBeNull();
  expect(exitCorridorOf("village")).toBeNull();
  expect(exitCorridorOf("clothing2")).toBeNull();
  expect([...INTERIOR_EXIT_IDS].sort()).toEqual(
    ["shopExit", "clothingExit", "oliverExit", "hazelExit", "miloExit", "lunaExit", "kyleExit", "leoExit", "celineExit", "brunoExit"].sort()
  );
  expect(isInteriorExitId("brunoExit")).toBe(true);
  expect(isInteriorExitId("door")).toBe(false);
  expect(CORRIDOR_BODY_RADIUS).toBe(BODY_RADIUS);
});

describe.each(CASES.map((c) => [c.name, c] as const))("%s 출구 통로", (_name, c) => {
  it("(a)(b) 들어선 자리와 방 안 바닥에서는 '나가기'가 없고, 출구 구역은 통로 사각형 안과 정확히 같다", () => {
    const corridor = enter(c);
    const frontEdge = corridor.trigger.z0 - CORRIDOR_TRIGGER_GAP;
    for (const spawn of c.spawns) {
      expect(isFree(spawn.x, spawn.z)).toBe(true);
      expect(inCorridorRect(corridor.trigger, spawn.x, spawn.z)).toBe(false);
      const snap = new LobbySim({ x: spawn.x, z: spawn.z, random: () => 0.5 }).snapshot(NOW);
      expect({ place: snap.place, button: snap.bubbleButton }).not.toEqual({ place: c.exit, button: "나가기" });
      expect(snap.place).not.toBe(c.exit);
    }
    const points = freePoints(corridor);
    const wrong = points.filter((p) => (placeZoneAt(p.x, p.z) === c.exit) !== inCorridorRect(corridor.trigger, p.x, p.z));
    expect(wrong.slice(0, 5)).toEqual([]);
    // 방 안 바닥(앞끝 안쪽)에서는 어디서도 출구가 아니다
    expect(points.filter((p) => p.z <= frontEdge && placeZoneAt(p.x, p.z) === c.exit)).toEqual([]);
    // 통로 안 자리는 설 수 있고 그 자리에서 '나가기'가 뜬다
    expect(points.some((p) => inCorridorRect(corridor.trigger, p.x, p.z))).toBe(true);
    const stand = markInfo(c.exit).approach[0];
    expect(stand).toEqual(corridor.stand);
    expect(isFree(stand.x, stand.z)).toBe(true);
    const snap = new LobbySim({ x: stand.x, z: stand.z, random: () => 0.5 }).snapshot(NOW);
    expect({ place: snap.place, text: snap.bubbleText, button: snap.bubbleButton }).toEqual({
      place: c.exit,
      text: markInfo(c.exit).prompt,
      button: "나가기"
    });
  });

  it("(c) 출구를 누르면 들어선 자리에서 통로 안까지 걸어 들어가 도착하고, 통로 좌우 바깥·끝 너머로는 못 간다", () => {
    const corridor = enter(c);
    const spawn = c.spawns[0];
    expect(findPath(spawn, [corridor.stand])).not.toBeNull();
    const sim = new LobbySim({ x: spawn.x, z: spawn.z, random: () => 0.5 });
    expect(tap(sim, { point: null, mark: c.exit, onCharacter: false })).toBe("walk");
    const off: FloorPoint[] = [];
    let wasOutside = false;
    const now = runSim(sim, 20, () => {
      if (!isFree(sim.x, sim.z)) off.push({ x: sim.x, z: sim.z });
      if (!inCorridorRect(corridor.trigger, sim.x, sim.z) && sim.snapshot(NOW).place === c.exit && !sim.snapshot(NOW).arrived) wasOutside = true;
    });
    expect(off).toEqual([]);
    expect(wasOutside).toBe(false);
    expect(Math.hypot(sim.x - corridor.stand.x, sim.z - corridor.stand.z)).toBeLessThan(0.06);
    expect(sim.snapshot(now).arrived).toBe(c.exit);
    expect(sim.snapshot(now).bubbleButton).toBe("나가기");

    // 통로 옆 허공·통로 끝 너머·통로 가장자리 몸 반지름 안은 설 수 없다
    const midZ = (corridor.slab.z1 + Math.max(corridor.slab.z0, corridor.trigger.z0)) / 2;
    for (const p of [
      { x: corridor.slab.x0 - 0.05, z: midZ },
      { x: corridor.slab.x1 + 0.05, z: midZ },
      { x: corridor.slab.x0 + 0.1, z: midZ },
      { x: corridor.slab.x1 - 0.1, z: midZ },
      { x: corridor.stand.x, z: corridor.slab.z1 + 0.05 }
    ]) {
      expect({ p, free: isFree(p.x, p.z) }).toEqual({ p, free: false });
    }
    expect(isClearLine(corridor.stand, { x: corridor.slab.x0 - 1, z: midZ })).toBe(false);
    expect(isClearLine(corridor.stand, { x: corridor.slab.x1 + 1, z: midZ })).toBe(false);

    // 통로 안에서 옆 허공 쪽으로 끌어도 통로 발 영역 밖으로 나가지 않는다
    for (const side of [-1, 1]) {
      const drag = new LobbySim({ x: corridor.stand.x, z: corridor.stand.z, random: () => 0.5 });
      const finger = { x: corridor.stand.x + side * 4, z: corridor.stand.z };
      drag.pointerDown({ point: finger, mark: null, onCharacter: false }, 100, 100, NOW);
      drag.pointerMove({ point: finger, mark: null, onCharacter: false }, 100 + side * 60, 100);
      runSim(drag, 3);
      expect(drag.x).toBeGreaterThanOrEqual(corridor.walk.x0 - 1e-9);
      expect(drag.x).toBeLessThanOrEqual(corridor.walk.x1 + 1e-9);
    }
  });

  it("(c) 통로 안 바닥을 누르면 걸어 들어가 멈추고 '나가기'가 뜨며, 방 안으로 한 걸음 나오면 사라진다", () => {
    const corridor = enter(c);
    const spawn = c.spawns[0];
    const sim = new LobbySim({ x: spawn.x, z: spawn.z, random: () => 0.5 });
    const deep = { x: corridor.stand.x, z: corridor.walk.z1 - 0.05 };
    expect(tap(sim, { point: deep, mark: null, onCharacter: false })).toBe("walk");
    let now = runSim(sim, 20);
    expect(Math.hypot(sim.x - deep.x, sim.z - deep.z)).toBeLessThan(0.06);
    expect(sim.snapshot(now).place).toBe(c.exit);
    // 통로 앞 방 바닥(앞끝에서 0.4칸 안쪽)으로 나오면 '나가기'가 없다
    const back = { x: corridor.stand.x, z: corridor.trigger.z0 - CORRIDOR_TRIGGER_GAP - 0.4 };
    expect(isFree(back.x, back.z)).toBe(true);
    expect(tap(sim, { point: back, mark: null, onCharacter: false })).toBe("walk");
    now = runSim(sim, 20);
    expect(Math.hypot(sim.x - back.x, sim.z - back.z)).toBeLessThan(0.06);
    expect(sim.snapshot(now).place).not.toBe(c.exit);
    expect(sim.snapshot(now).bubbleButton).toBeNull();
  });

  it("(c) 카메라 끝 상자가 통로 끝까지 늘어 통로 끝에 서도 잘리지 않는다", () => {
    const corridor = enter(c);
    const b = activeBounds();
    expect(b.maxZ).toBeGreaterThanOrEqual(corridor.slab.z1);
    expect(b.minX).toBeLessThanOrEqual(corridor.slab.x0);
    expect(b.maxX).toBeGreaterThanOrEqual(corridor.slab.x1);
  });

  it("(d) 3D 통로 발판: 바닥 높이 널판이 통로 사각형을 덮고, 방 쪽 끝은 GLB 바닥 밑으로 들어가며, 누르면 출구 장소다", () => {
    const corridor = enter(c);
    const built = buildExitCorridor(corridor, { place: c.exit });
    built.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(built.group);
    expect(box.min.x).toBeCloseTo(corridor.slab.x0, 1);
    expect(box.max.x).toBeCloseTo(corridor.slab.x1, 1);
    expect(box.min.z).toBeLessThanOrEqual(corridor.slab.z0 + 1e-9);
    expect(box.max.z).toBeGreaterThanOrEqual(corridor.slab.z1);
    // 통로가 걷는 발 영역과 서는 자리를 모두 덮는다(발이 허공에 뜨지 않는다)
    expect(corridor.slab.x0).toBeLessThan(corridor.walk.x0);
    expect(corridor.slab.x1).toBeGreaterThan(corridor.walk.x1);
    expect(corridor.slab.z1).toBeGreaterThan(corridor.walk.z1);
    expect(inCorridorRect(corridor.slab, corridor.stand.x, corridor.stand.z)).toBe(true);
    // 널판 윗면은 바닥 높이(0)보다 아주 조금 낮다(GLB 바닥과 겹치는 곳에서 번갈아 그려지지 않고, 걸어도 발이 묻히지 않는다)
    const planks = built.meshes.filter((m) => m.name.startsWith("exit-corridor-plank-"));
    expect(planks).toHaveLength(5);
    for (const plank of planks) {
      const top = new THREE.Box3().setFromObject(plank).max.y;
      expect(top).toBeCloseTo(corridor.top, 6);
      expect(top).toBeLessThan(0);
      expect(top).toBeGreaterThan(-0.01);
    }
    for (const mesh of built.meshes) expect(mesh.userData.shopPlace).toBe(c.exit);
    built.dispose();
  });
});

describe("GLB 바닥과 통로 발판의 맞물림", () => {
  /** GLB의 메시 노드(이름)마다 세계 좌표 상자(앱 좌표 오프셋 전). */
  function glbBoxes(file: string): Map<string, THREE.Box3> {
    const bytes = readFileSync(join(__dirname, "../../assets/models", file));
    const json = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))) as {
      scenes: { nodes: number[] }[];
      nodes: { name?: string; mesh?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[] }[];
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      accessors: { min: number[]; max: number[] }[];
    };
    const boxes = new Map<string, THREE.Box3>();
    const walk = (index: number, parent: THREE.Matrix4) => {
      const node = json.nodes[index];
      const local = new THREE.Matrix4();
      if (node.matrix) local.fromArray(node.matrix);
      else local.compose(new THREE.Vector3(...(node.translation ?? [0, 0, 0])), new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(node.scale ?? [1, 1, 1])));
      const world = parent.clone().multiply(local);
      if (node.mesh !== undefined) {
        const box = new THREE.Box3();
        for (const p of json.meshes[node.mesh].primitives) {
          const a = json.accessors[p.attributes.POSITION];
          box.union(new THREE.Box3(new THREE.Vector3(...a.min), new THREE.Vector3(...a.max)).applyMatrix4(world));
        }
        boxes.set(node.name ?? String(index), box);
      }
      for (const child of node.children ?? []) walk(child, world);
    };
    for (const root of json.scenes[0].nodes) walk(root, new THREE.Matrix4());
    return boxes;
  }

  it("라룹이 집 Lv.1 구운 방(lobby-room.glb)의 입구 발판(step)은 통로 발판 안에 묻히고(통로가 덮는다), 바닥 앞끝과 통로 사이에 틈이 없다", () => {
    const boxes = glbBoxes("lobby-room.glb");
    const corridor = exitCorridorOf("room")!;
    const step = boxes.get("step")!;
    const floor = boxes.get("floor")!;
    expect(step).toBeDefined();
    // 구운 입구 발판은 통로 사각형 안이고 윗면이 통로 윗면보다 낮다(숨기지 않아도 통로 밑에 있다)
    expect(step.min.x).toBeGreaterThanOrEqual(corridor.slab.x0 - 1e-6);
    expect(step.max.x).toBeLessThanOrEqual(corridor.slab.x1 + 1e-6);
    expect(step.min.z).toBeGreaterThanOrEqual(corridor.slab.z0);
    expect(step.max.z).toBeLessThanOrEqual(corridor.slab.z1);
    expect(step.max.y).toBeLessThan(corridor.top);
    // 바닥 앞끝(11)을 통로 발판이 조금 넘어 덮고, 통로 윗면은 바닥보다 아주 조금 낮다
    expect(corridor.slab.z0).toBeLessThan(floor.max.z);
    expect(floor.max.y - corridor.top).toBeGreaterThan(0);
    expect(floor.max.y - corridor.top).toBeLessThan(0.01);
  });

  it.each([
    ["shop", "shop/furniture-shop-interior.glb", "ShopFloor_Platform", { x: 9, z: 8 }],
    ["clothing1", "clothing-shop/clothing-shop-interior-1f.glb", "F1_Floor", { x: 9, z: 8 }]
  ] as const)("%s: 통로 발판은 GLB 바닥 받침 앞끝 밑으로 들어가 틈이 없고 윗면이 바닥과 같은 높이다", (area, file, floorNode, offset) => {
    const corridor = exitCorridorOf(area)!;
    const floor = glbBoxes(file).get(floorNode)!;
    const front = floor.max.z + offset.z;
    expect(corridor.slab.z0).toBeLessThan(front);
    expect(front - corridor.slab.z0).toBeLessThan(0.05);
    expect(Math.abs(floor.max.y - corridor.top)).toBeLessThan(0.02);
    if (area === "clothing1") expect(CLOTHING_FLOOR_FRONT_Z).toBeCloseTo(front, 2);
  });

  it.each(RESIDENTS)("%s: 통로 발판은 실내 GLB 앞끝 밑으로 들어가 틈이 없고, 문(ExitDoor) 앞에 있다", (area) => {
    const room = RESIDENT_INTERIORS[area];
    const corridor = room.corridor;
    const stem = area === "hairSalon" ? "hair-salon" : area === "makeupShop" ? "makeup-shop" : area === "interiorShop" ? "interior-shop" : `${room.id}-house`;
    const boxes = [...glbBoxes(`neighbors/${stem}-interior.glb`).values()];
    const [dx, dz] = room.grid.offsetXZ;
    const front = Math.max(...boxes.map((b) => b.max.z)) + dz;
    expect(corridor.slab.z0).toBeLessThan(front);
    expect(front - corridor.slab.z0).toBeLessThan(0.05);
    // 바닥 높이와 통로 윗면 차이가 2cm 안: 문 마커(ExitDoor)는 바닥 위에 있다. 바닥이 따로 된 메시(윗면이 바닥 높이 근처, 앞끝까지 오는 넓은 판)면 그 윗면도 본다
    // (헤이즐·미용실·메이크업 숍은 바닥이 벽 껍데기 메시에 합쳐져 있어 문 마커로만 본다)
    expect(Math.abs(room.door.y - corridor.top)).toBeLessThan(0.02);
    const floors = boxes.filter((b) => b.max.y < 0.05 && b.max.y > -0.05 && b.max.z + dz > front - 0.1 && b.max.x - b.min.x > 5);
    for (const f of floors) expect(Math.abs(f.max.y - corridor.top)).toBeLessThan(0.02);
    expect(corridor.stand.x).toBeCloseTo(room.door.x, 6);
    expect(corridor.stand.z).toBeGreaterThan(room.door.z);
    expect(dx).toBeGreaterThan(0);
  });
});
