// 마을 건물 문 열기·드나들기 연출(2026-12-04, 동물의 숲처럼): 문 열기 곡선, 7채의 구역·문 노드 짝, 연출의 단계·자리, 시뮬레이션 상태 전이.
import { readFileSync } from "node:fs";
import { HOME_UPGRADE_WALK_IN_DEPTH } from "@/lib/lobby3d/engine/doorway";
import { join } from "node:path";
import {
  DOOR_BUILDINGS,
  DOOR_ENTER_SECONDS,
  DOOR_EXIT_SECONDS,
  DOOR_OPEN_ANGLE,
  DOOR_PUSH_SECONDS,
  DOOR_WALK_IN_DEPTH,
  DOOR_WALK_SECONDS,
  LobbySim,
  applyArea,
  doorAngleOf,
  doorBuildingOfArea,
  doorBuildingOfNode,
  doorInsidePoint,
  doorNodeName,
  doorOpenCurve,
  doorwayPose,
  type DoorwayMotion
} from "@/lib/lobby3d/engine";

const START = 1_000_000;
const APPROACH = { x: 35.5, z: 12.9 };
const INSIDE = doorInsidePoint(APPROACH, 12, DOOR_WALK_IN_DEPTH.home);
const enter = (startMs = START): DoorwayMotion => ({ kind: "enter", building: "home", startMs, from: APPROACH, to: INSIDE, heading: Math.PI });
const exit = (startMs = START): DoorwayMotion => ({ kind: "exit", building: "home", startMs, from: INSIDE, to: APPROACH, heading: 0 });
const at = (seconds: number) => START + seconds * 1000;

/** GLB의 JSON 덩어리에서 노드 이름들. */
function glbNodeNames(file: string): string[] {
  const bytes = readFileSync(join(__dirname, "../../assets/models", file));
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString("utf8")) as { nodes: { name?: string }[] };
  return json.nodes.map((n) => n.name ?? "");
}

afterEach(() => applyArea("room"));

describe("문 열기 곡선", () => {
  it("0에서 시작해 1에서 멈추고, 바깥은 잘리며, 늘 커지고 처음이 빠른 ease-out이다", () => {
    expect(doorOpenCurve(0)).toBe(0);
    expect(doorOpenCurve(1)).toBe(1);
    expect(doorOpenCurve(-1)).toBe(0);
    expect(doorOpenCurve(2)).toBe(1);
    let last = 0;
    for (let i = 1; i <= 20; i += 1) {
      const v = doorOpenCurve(i / 20);
      expect(v).toBeGreaterThan(last);
      last = v;
    }
    expect(doorOpenCurve(0.5)).toBeGreaterThan(0.8);
  });
});

describe("11채의 구역·문 노드 짝", () => {
  it("들어갈 구역마다 그 건물이고(옷집은 두 층 모두), 마을은 없다", () => {
    expect(
      ["room", "shop", "clothing1", "clothing2", "oliverHouse", "hazelHouse", "hairSalon", "makeupShop", "miloHouse", "lunaHouse", "kyleHouse", "interiorShop", "village"].map((a) => [a, doorBuildingOfArea(a)])
    ).toEqual([
      ["room", "home"],
      ["shop", "furnitureShop"],
      ["clothing1", "clothingShop"],
      ["clothing2", "clothingShop"],
      ["oliverHouse", "oliverHouse"],
      ["hazelHouse", "hazelHouse"],
      ["hairSalon", "hairSalon"],
      ["makeupShop", "makeupShop"],
      ["miloHouse", "miloHouse"],
      ["lunaHouse", "lunaHouse"],
      ["kyleHouse", "kyleHouse"],
      ["interiorShop", "interiorShop"],
      ["village", null]
    ]);
  });

  it("문 노드 이름은 door-<건물>이고, 이름에서 건물을 되찾는다(문짝·유리·불빛 메시는 문 노드가 아니다)", () => {
    expect(DOOR_BUILDINGS.map(doorNodeName)).toEqual([
      "door-home", "door-furnitureShop", "door-clothingShop", "door-oliverHouse", "door-hazelHouse", "door-hairSalon", "door-makeupShop",
      "door-miloHouse", "door-lunaHouse", "door-kyleHouse", "door-interiorShop"
    ]);
    for (const id of DOOR_BUILDINGS) expect(doorBuildingOfNode(doorNodeName(id))).toBe(id);
    for (const name of ["door-home-leaf", "glow-door-oliverHouse-window", "door-cafe", "bld-home", "door-", "door-miloHouse-leaf", "glass-door-kyleHouse",
      "glow-door-miloHouse-pane", "door-interiorShop-leaf", "door-homeLv2"]) expect(doorBuildingOfNode(name)).toBeNull();
  });

  it("앱이 읽는 모델 파일 아홉에 11채의 문 노드가 하나씩 있고, 증축한 집 모델 셋은 내 집 문(door-home)을 하나씩 가진다", () => {
    const files: Record<string, string[]> = {
      "lobby-village.glb": ["door-home", "door-furnitureShop", "door-clothingShop"],
      "village-buildings/oliver-house.glb": ["door-oliverHouse"],
      "village-buildings/hazel-house.glb": ["door-hazelHouse"],
      "village-buildings/hair-salon.glb": ["door-hairSalon"],
      "village-buildings/makeup-shop.glb": ["door-makeupShop"],
      "village-buildings/milo-house.glb": ["door-miloHouse"],
      "village-buildings/luna-house.glb": ["door-lunaHouse"],
      "village-buildings/kyle-house.glb": ["door-kyleHouse"],
      "village-buildings/interior-shop.glb": ["door-interiorShop"],
      "village-buildings/player-house-lv2.glb": ["door-home"],
      "village-buildings/player-house-lv3.glb": ["door-home"],
      "village-buildings/player-house-lv4.glb": ["door-home"]
    };
    for (const [file, doors] of Object.entries(files)) {
      const found = glbNodeNames(file).filter((n) => doorBuildingOfNode(n) !== null);
      expect({ file, found }).toEqual({ file, found: doors });
    }
  });
});

describe("새 이웃집 셋(2026-12-05)의 문 노드", () => {
  /** GLB의 노드(이름·자리·회전·배율). */
  function glbNodes(file: string) {
    const bytes = readFileSync(join(__dirname, "../../assets/models", file));
    const length = bytes.readUInt32LE(12);
    return (JSON.parse(bytes.subarray(20, 20 + length).toString("utf8")) as {
      nodes: { name?: string; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }[];
    }).nodes;
  }

  // 납품 door-manifest.json(new-neighbors-3-houses 납품)의 왼쪽 경첩 자리와 걸어 들어갈 깊이
  it.each([
    ["miloHouse", "milo-house.glb", [0.01, 0.208, 2.417]],
    ["lunaHouse", "luna-house.glb", [-0.22, 0.208, 2.417]],
    ["kyleHouse", "kyle-house.glb", [-0.13, 0.208, 2.417]]
  ] as const)("%s: 문 노드는 왼쪽 경첩 자리에 닫힌 채(회전 0·배율 1) 있고, 문짝은 그 아래에 있으며, 걸어 들어갈 깊이는 1.38이다", (id, file, hinge) => {
    const nodes = glbNodes(`village-buildings/${file}`);
    const door = nodes.find((n) => n.name === doorNodeName(id))!;
    door.translation!.forEach((v, i) => expect(v).toBeCloseTo(hinge[i], 4));
    expect(door.rotation ?? [0, 0, 0, 1]).toEqual([0, 0, 0, 1]);
    expect(door.scale ?? [1, 1, 1]).toEqual([1, 1, 1]);
    expect((door.children ?? []).map((i) => nodes[i].name)).toContain(`${doorNodeName(id)}-leaf`);
    expect(DOOR_WALK_IN_DEPTH[id]).toBe(1.38);
    expect(doorBuildingOfArea(id)).toBe(id);
  });
});

describe("인테리어 공방과 증축한 집(2026-12-06)의 문 노드", () => {
  function glbNodes(file: string) {
    const bytes = readFileSync(join(__dirname, "../../assets/models", file));
    const length = bytes.readUInt32LE(12);
    return (JSON.parse(bytes.subarray(20, 20 + length).toString("utf8")) as {
      nodes: { name?: string; translation?: number[]; rotation?: number[]; scale?: number[] }[];
    }).nodes;
  }

  // 납품 door-manifest.json(interior-shop-3d·player-house-upgrades-3d)의 왼쪽 경첩 자리. 모두 닫힌 채(회전 0·배율 1)이고 깊이는 1.25다
  it.each([
    ["interiorShop", "interior-shop.glb", "door-interiorShop", [-2.03, 0.202, 2.095]],
    ["home", "player-house-lv2.glb", "door-home", [-1.29, 0.18, 1.38]],
    ["home", "player-house-lv3.glb", "door-home", [-0.43, 0.18, 1.19]],
    ["home", "player-house-lv4.glb", "door-home", [-0.33, 0.255, 0.94]]
  ] as const)("%s(%s): 문 노드가 왼쪽 경첩 자리에 닫힌 채 있다", (id, file, node, hinge) => {
    const door = glbNodes(`village-buildings/${file}`).find((n) => n.name === node)!;
    door.translation!.forEach((v, i) => expect(v).toBeCloseTo(hinge[i], 4));
    expect(door.rotation ?? [0, 0, 0, 1]).toEqual([0, 0, 0, 1]);
    expect(door.scale ?? [1, 1, 1]).toEqual([1, 1, 1]);
    expect(doorBuildingOfNode(node)).toBe(id);
  });

  it("인테리어 공방 걸어 들어갈 깊이는 모델 1.25(건물 배율을 곱한다), 증축한 집은 문 노드에 적은 1.25다", () => {
    expect(DOOR_WALK_IN_DEPTH.interiorShop).toBe(1.25);
    expect(HOME_UPGRADE_WALK_IN_DEPTH).toBe(1.25);
    expect(doorBuildingOfArea("interiorShop")).toBe("interiorShop");
  });
});

describe("연출의 단계·문 각·자리", () => {
  it("들어가기: 문 앞에서 팔을 뻗어 문을 열고(push), 팔을 내리며 문턱 안쪽으로 걸어 들어가(walk), 문 안쪽에 선다(done)", () => {
    const motion = enter();
    const first = doorwayPose(motion, at(0));
    expect(first).toMatchObject({ phase: "push", doorAngle: 0, reach: 0, x: APPROACH.x, z: APPROACH.z, vx: 0, vz: 0 });
    const reaching = doorwayPose(motion, at(0.2));
    expect(reaching.phase).toBe("push");
    expect(reaching.reach).toBe(1);
    expect(reaching.doorAngle).toBeGreaterThan(0.7 * DOOR_OPEN_ANGLE);
    expect(reaching.doorAngle).toBeLessThan(DOOR_OPEN_ANGLE);
    // 문 각은 0 → DOOR_OPEN_ANGLE로 늘기만 한다
    let last = -1;
    for (let t = 0; t <= DOOR_ENTER_SECONDS + 0.2; t += 0.02) {
      const angle = doorwayPose(motion, at(t)).doorAngle;
      expect(angle).toBeGreaterThanOrEqual(last);
      expect(angle).toBeLessThanOrEqual(DOOR_OPEN_ANGLE);
      last = angle;
    }
    const walking = doorwayPose(motion, at(DOOR_PUSH_SECONDS + DOOR_WALK_SECONDS / 2));
    expect(walking.phase).toBe("walk");
    expect(walking.reach).toBeCloseTo(0, 6);
    expect(walking.x).toBeCloseTo(APPROACH.x, 6);
    expect(walking.z).toBeCloseTo((APPROACH.z + INSIDE.z) / 2, 6);
    // 걷는 빠르기는 문 쪽(-Z)이고 걷기 동작이 섞일 만큼 빠르다
    expect(walking.vz).toBeCloseTo((INSIDE.z - APPROACH.z) / DOOR_WALK_SECONDS, 6);
    expect(walking.vz).toBeLessThan(-0.3);
    expect(doorwayPose(motion, at(DOOR_ENTER_SECONDS + 0.01))).toMatchObject({ phase: "done", doorAngle: DOOR_OPEN_ANGLE, reach: 0, x: INSIDE.x, z: INSIDE.z, vx: 0, vz: 0 });
  });

  it("문 안쪽 자리는 경첩 면에서 안쪽(-Z)으로 걸어 들어갈 깊이만큼이다(문 가운데 x)", () => {
    expect(INSIDE).toEqual({ x: APPROACH.x, z: 12 - DOOR_WALK_IN_DEPTH.home });
    expect(DOOR_WALK_IN_DEPTH).toEqual({
      home: 0.85, furnitureShop: 0.85, clothingShop: 0.85, oliverHouse: 1.09, hazelHouse: 1.01, hairSalon: 0.85, makeupShop: 0.85,
      miloHouse: 1.38, lunaHouse: 1.38, kyleHouse: 1.38, interiorShop: 1.25
    });
  });

  it("나오기: 문 안쪽에서 열린 문을 지나 문 앞 자리로 걸어 나오고, 문이 뒤에서 닫힌다", () => {
    const motion = exit();
    expect(doorwayPose(motion, at(0))).toMatchObject({ phase: "walk", doorAngle: DOOR_OPEN_ANGLE, reach: 0, x: INSIDE.x, z: INSIDE.z });
    const mid = doorwayPose(motion, at(0.2));
    expect(mid.z).toBeGreaterThan(INSIDE.z);
    expect(mid.z).toBeLessThan(APPROACH.z);
    expect(mid.vz).toBeGreaterThan(0.3);
    expect(mid.doorAngle).toBeLessThan(DOOR_OPEN_ANGLE);
    expect(mid.doorAngle).toBeGreaterThan(0);
    let last = Infinity;
    for (let t = 0; t <= DOOR_EXIT_SECONDS + 0.1; t += 0.02) {
      const angle = doorwayPose(motion, at(t)).doorAngle;
      expect(angle).toBeLessThanOrEqual(last);
      last = angle;
    }
    expect(doorwayPose(motion, at(DOOR_EXIT_SECONDS))).toMatchObject({ phase: "done", doorAngle: 0, x: APPROACH.x, z: APPROACH.z, vx: 0, vz: 0 });
  });

  it("문 각은 연출 중인 그 건물 문만 열리고, 연출이 없거나 다른 건물이면 닫혀 있다", () => {
    expect(doorAngleOf(null, "home", at(0.3))).toBe(0);
    expect(doorAngleOf(enter(), "furnitureShop", at(0.3))).toBe(0);
    expect(doorAngleOf(enter(), "home", at(DOOR_ENTER_SECONDS))).toBe(DOOR_OPEN_ANGLE);
  });
});

describe("시뮬레이션의 드나들기 상태 전이", () => {
  function villageSim() {
    applyArea("village");
    const sim = new LobbySim();
    sim.placeAt(APPROACH, 0, START);
    return sim;
  }

  it("들어가기: 시작하면 걷던 길을 거두고 말풍선을 숨기며, 프레임마다 연출 자리·빠르기로 움직이고 문 쪽으로 돈다. 다 들어가도 다른 구역에 설 때까지 문 안쪽에 남는다", () => {
    const sim = villageSim();
    sim.goTo({ x: APPROACH.x + 3, z: APPROACH.z + 3 }, null);
    sim.startDoorway(enter());
    expect(sim.walking).toBe(false);
    expect(sim.hasRenderActivity(at(0))).toBe(true);
    const snap = sim.snapshot(at(0.1));
    expect(snap.bubbleText).toBe("");
    expect(snap.place).toBeNull();
    for (let t = 0.05; t <= DOOR_PUSH_SECONDS + DOOR_WALK_SECONDS / 2 + 1e-9; t += 0.05) sim.update(0.05, at(t));
    expect(sim.z).toBeLessThan(APPROACH.z);
    expect(sim.snapshot(at(0.6)).moving).toBe(true);
    expect(Math.abs(Math.cos(sim.heading - Math.PI) - 1)).toBeLessThan(1e-3);
    for (let t = 0.6; t <= DOOR_ENTER_SECONDS + 0.5; t += 0.05) sim.update(0.05, at(t));
    expect(sim.doorway?.kind).toBe("enter");
    expect({ x: sim.x, z: sim.z }).toEqual(INSIDE);
    // 조리개가 닫혀 다른 구역에 서면 끝난다(문은 닫힌다)
    sim.placeAt({ x: 4, z: 10.5 }, Math.PI, at(2));
    expect(sim.doorway).toBeNull();
    expect(doorAngleOf(sim.doorway, "home", at(2))).toBe(0);
  });

  it("나오기: 문 안쪽에서 카메라 쪽을 보고 시작해 문이 다 닫히면 스스로 끝나고 문 앞 자리에 선다", () => {
    const sim = villageSim();
    sim.startDoorway(exit());
    expect({ x: sim.x, z: sim.z, heading: sim.heading }).toEqual({ ...INSIDE, heading: 0 });
    for (let t = 0.05; t <= DOOR_EXIT_SECONDS + 0.05 + 1e-9; t += 0.05) sim.update(0.05, at(t));
    expect(sim.doorway).toBeNull();
    expect({ x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz }).toEqual({ ...APPROACH, vx: 0, vz: 0 });
  });

  it("나오기를 중간에 그치면(프레임이 없던 때) 문 앞 자리에 연출 방향으로 선다. 들어가기를 그치면 그 자리에 멈춘다", () => {
    const sim = villageSim();
    sim.startDoorway(exit());
    sim.endDoorway();
    expect({ x: sim.x, z: sim.z, heading: sim.heading, doorway: sim.doorway }).toEqual({ ...APPROACH, heading: 0, doorway: null });
    sim.startDoorway(enter(at(1)));
    sim.update(0.05, at(1 + DOOR_PUSH_SECONDS + 0.1));
    const stopped = { x: sim.x, z: sim.z };
    sim.endDoorway();
    expect({ x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz, doorway: sim.doorway }).toEqual({ ...stopped, vx: 0, vz: 0, doorway: null });
  });
});
