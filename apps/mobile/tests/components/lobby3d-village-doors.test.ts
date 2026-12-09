// 마을 건물 문 노드 돌리기(village-doors)와 문을 밀 때 오른팔 뻗기(door-push-arm). 2026-12-04 문 열기·입장 연출.
import * as THREE from "three";
import { ARM_PUSH_ANGLE, FOREARM_KNOCK_ANGLE, FOREARM_PUSH_ANGLE, createArmPush } from "@/components/lobby3d/door-push-arm";
import { closeVillageDoors, collectVillageDoors, measureDoorFrames, poseVillageDoors } from "@/components/lobby3d/village-doors";
import { DOOR_BUILDINGS, DOOR_ENTER_SECONDS, DOOR_OPEN_ANGLE, DOOR_WALK_IN_DEPTH, doorNodeName, type DoorwayMotion } from "@/lib/lobby3d/engine";
import { freezeMatrices } from "@/components/lobby3d/static-matrices";

// three는 다른 3D 단위 테스트(raycast-acceleration 등)와 같은 방법으로 진짜 모듈을 Node의 require로 읽는다
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

/** 마을 장면 흉내: 건물 묶음 bld-<id> 아래 경첩 노드 door-<id>와 그 아래 문짝. 따로 놓는 건물(배율 2)도 있다. */
function villageScene() {
  const root = new THREE.Group();
  for (const [i, id] of DOOR_BUILDINGS.entries()) {
    const building = new THREE.Group();
    building.name = `bld-${id}`;
    building.position.set(i * 10, 0, 5);
    if (id === "hairSalon") building.scale.setScalar(2);
    const door = new THREE.Group();
    door.name = doorNodeName(id);
    door.position.set(1, 0, 2);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.1));
    leaf.name = `${doorNodeName(id)}-leaf`;
    leaf.position.set(0.5, 1, 0);
    door.add(leaf);
    building.add(door);
    root.add(building);
  }
  return root;
}

const motion = (building: DoorwayMotion["building"], kind: DoorwayMotion["kind"] = "enter"): DoorwayMotion => ({
  kind, building, startMs: 0, from: { x: 0, z: 0 }, to: { x: 0, z: -1 }, heading: Math.PI
});

describe("마을 문 노드", () => {
  it("7채의 문 노드를 건물별로 모은다(문짝은 문 노드가 아니다)", () => {
    const doors = collectVillageDoors(villageScene());
    expect([...doors.keys()]).toEqual([...DOOR_BUILDINGS]);
    for (const [id, node] of doors) expect(node.name).toBe(`door-${id}`);
  });

  it("문의 세계 좌표 틀: 경첩 면 z와 걸어 들어갈 깊이(모델 깊이 × 건물 배율)", () => {
    const root = villageScene();
    root.updateWorldMatrix(true, true);
    const frames = measureDoorFrames(collectVillageDoors(root));
    expect(frames.home).toEqual({ front: 7, depth: DOOR_WALK_IN_DEPTH.home });
    expect(frames.hairSalon?.front).toBeCloseTo(9, 6);
    expect(frames.hairSalon?.depth).toBeCloseTo(DOOR_WALK_IN_DEPTH.hairSalon * 2, 6);
  });

  it.each(["enter", "exit", "knock"] as const)("플레이어 %s 중에는 같은 집 문이 플레이어를 따르고 옆집 문은 따로 움직인다", kind => {
    const doors = collectVillageDoors(villageScene());
    const angles = new Map([["oliverHouse", .6], ["lunaHouse", .8]] as const);
    poseVillageDoors(doors, motion("oliverHouse", kind), 0, angles);
    expect(doors.get("oliverHouse")!.rotation.y).toBe(kind === "exit" ? DOOR_OPEN_ANGLE : 0);
    expect(doors.get("lunaHouse")!.rotation.y).toBe(.8);
    closeVillageDoors(doors);
    expect(doors.get("lunaHouse")!.rotation.y).toBe(0);
  });

  it("얼린 장면에서도 연출 중인 건물 문만 안쪽(+rotation.y)으로 열리고 문짝의 세계 자리가 따라 돌며, 연출이 끝나거나 마을을 떠나면 모든 문이 닫힌다", () => {
    const root = villageScene();
    freezeMatrices(root);
    const doors = collectVillageDoors(root);
    const leaf = doors.get("furnitureShop")!.children[0];
    const closedAt = leaf.getWorldPosition(new THREE.Vector3()).clone();
    expect(poseVillageDoors(doors, motion("furnitureShop"), DOOR_ENTER_SECONDS * 1000)).toBe(true);
    for (const [id, node] of doors) expect({ id, angle: node.rotation.y }).toEqual({ id, angle: id === "furnitureShop" ? DOOR_OPEN_ANGLE : 0 });
    // 얼린 채(matrixAutoUpdate 꺼짐)로 행렬을 다시 계산해 문짝이 안쪽(-Z)으로 돈다
    expect(doors.get("furnitureShop")!.matrixAutoUpdate).toBe(false);
    const openAt = leaf.getWorldPosition(new THREE.Vector3());
    expect(openAt.z).toBeLessThan(closedAt.z - 0.3);
    // 같은 각이면 다시 계산하지 않는다
    expect(poseVillageDoors(doors, motion("furnitureShop"), DOOR_ENTER_SECONDS * 1000)).toBe(false);
    // 연출이 끝나면(null) 닫힌다
    poseVillageDoors(doors, null, 0);
    expect([...doors.values()].every((d) => d.rotation.y === 0)).toBe(true);
    expect(leaf.getWorldPosition(new THREE.Vector3()).distanceTo(closedAt)).toBeLessThan(1e-9);
    // 마을을 떠날 때(정리)도 모두 닫는다
    poseVillageDoors(doors, motion("makeupShop"), 1000);
    closeVillageDoors(doors);
    expect([...doors.values()].every((d) => d.rotation.y === 0)).toBe(true);
  });
});

describe("문을 밀 때 오른팔 뻗기", () => {
  /** 몸(+Z를 봄) → 척추 → 위팔(arm_r, 아래로 내림) → 아래팔(forearm_r) → 손. */
  function rig(heading = 0) {
    const body = new THREE.Group();
    body.rotation.y = heading;
    const spine = new THREE.Object3D();
    spine.position.set(0, 1, 0);
    const arm = new THREE.Object3D();
    arm.name = "arm_r";
    arm.position.set(-0.2, 0.3, 0);
    // 쉬는 자세가 T포즈(팔이 -X)인 뼈를 클립이 아래로 내린 것처럼: 위팔 자기 +X 축이 아래(-Y)를 보게 둔다
    arm.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
    const forearm = new THREE.Object3D();
    forearm.name = "forearm_r";
    forearm.position.set(0.3, 0, 0);
    const hand = new THREE.Object3D();
    hand.position.set(0.3, 0, 0);
    forearm.add(hand);
    arm.add(forearm);
    spine.add(arm);
    body.add(spine);
    body.updateMatrixWorld(true);
    return { body, arm, forearm, hand };
  }
  const handDirection = (r: ReturnType<typeof rig>) => {
    r.body.updateMatrixWorld(true);
    const shoulder = r.arm.getWorldPosition(new THREE.Vector3());
    return r.hand.getWorldPosition(new THREE.Vector3()).sub(shoulder).normalize();
  };

  it("다 뻗으면 내린 팔이 몸 앞(+Z)으로 올라오고, 되돌리면 클립 자세 그대로다", () => {
    const r = rig();
    const rest = { arm: r.arm.quaternion.clone(), forearm: r.forearm.quaternion.clone() };
    expect(handDirection(r).y).toBeLessThan(-0.99);
    const push = createArmPush(r.body, r.arm, r.forearm);
    push.apply(1);
    const dir = handDirection(r);
    expect(dir.z).toBeGreaterThan(0.85);
    expect(Math.abs(dir.x)).toBeLessThan(1e-6);
    // 위팔은 ARM_PUSH_ANGLE만큼 앞으로 들렸다
    const upper = r.forearm.getWorldPosition(new THREE.Vector3()).sub(r.arm.getWorldPosition(new THREE.Vector3())).normalize();
    expect(Math.acos(-upper.y)).toBeCloseTo(ARM_PUSH_ANGLE, 5);
    push.undo();
    expect(r.arm.quaternion.angleTo(rest.arm)).toBeLessThan(1e-6);
    expect(r.forearm.quaternion.angleTo(rest.forearm)).toBeLessThan(1e-6);
  });

  it("몸이 문(-Z)을 보고 있으면 팔도 -Z로 뻗는다. reach 0이면 돌리지 않고, 프레임마다 되돌리고 다시 해도 회전이 쌓이지 않는다", () => {
    const r = rig(Math.PI);
    const push = createArmPush(r.body, r.arm, r.forearm);
    push.apply(0);
    expect(handDirection(r).y).toBeLessThan(-0.99);
    for (let i = 0; i < 10; i += 1) {
      push.undo();
      push.apply(1);
    }
    const dir = handDirection(r);
    expect(dir.z).toBeLessThan(-0.85);
    push.undo();
    push.apply(0.5);
    const half = handDirection(r);
    expect(half.z).toBeLessThan(-0.3);
    expect(half.z).toBeGreaterThan(dir.z);
  });

  it("노크(knock)는 위팔을 든 채 아래팔(forearm_r)을 더 접어 주먹이 위로 오고, 되돌리면 클립 자세 그대로다", () => {
    const r = rig();
    const rest = { arm: r.arm.quaternion.clone(), forearm: r.forearm.quaternion.clone() };
    const push = createArmPush(r.body, r.arm, r.forearm);
    push.apply(0.7);
    const reachOnly = handDirection(r);
    const forearmOnly = r.forearm.quaternion.clone();
    push.undo();
    push.apply(0.7, 1);
    const knocking = handDirection(r);
    // 아래팔만 FOREARM_KNOCK_ANGLE만큼 더 돌았다(위팔은 같다)
    expect(r.forearm.quaternion.angleTo(forearmOnly)).toBeCloseTo(FOREARM_KNOCK_ANGLE, 5);
    expect(r.forearm.quaternion.angleTo(rest.forearm)).toBeCloseTo(FOREARM_PUSH_ANGLE * 0.7 + FOREARM_KNOCK_ANGLE, 5);
    // 손이 앞(+Z)에 있고 접힌 만큼 더 위로 올라온다(문 높이 주먹)
    expect(knocking.z).toBeGreaterThan(0.3);
    expect(knocking.y).toBeGreaterThan(reachOnly.y);
    push.undo();
    expect(r.arm.quaternion.angleTo(rest.arm)).toBeLessThan(1e-6);
    expect(r.forearm.quaternion.angleTo(rest.forearm)).toBeLessThan(1e-6);
    // reach 0이어도 knock만 있으면 아래팔을 접는다
    push.apply(0, 1);
    expect(r.forearm.quaternion.angleTo(rest.forearm)).toBeCloseTo(FOREARM_KNOCK_ANGLE, 5);
    push.undo();
  });

  it("팔 뼈가 없는 모델이면 아무것도 하지 않는다", () => {
    const push = createArmPush(new THREE.Group(), null, null);
    expect(() => {
      push.apply(1);
      push.undo();
    }).not.toThrow();
  });
});
