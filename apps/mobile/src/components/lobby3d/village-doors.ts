import * as THREE from "three";
import {
  DOOR_WALK_IN_DEPTH,
  doorAngleOf,
  doorBuildingOfNode,
  type DoorBuildingId,
  type DoorwayMotion
} from "@/lib/lobby3d/engine";

// 마을 건물 11채의 문 노드(door-<건물>, 경첩이 원점인 묶음)를 찾고 돌린다.
// 마을 모델(lobby-village.glb)에 구운 집·가구점·옷집 문과, 따로 놓는 건물 모델(이웃집 다섯 채·미용실·메이크업 숍·인테리어 공방, 증축한 집)의 문이다.
// 문은 rotation.y만 바꾼다(0 닫힘, +DOOR_OPEN_ANGLE 안쪽 열림). 마을 모델은 위치 행렬을 얼려 두므로(freezeMatrices),
// 문을 돌릴 때마다 그 문과 문짝의 행렬만 다시 계산한다(얼린 채로 둔다).

export type VillageDoors = Map<DoorBuildingId, THREE.Object3D>;

/** 장면에서 문 노드를 건물별로 모은다(같은 건물 문이 둘이면 먼저 찾은 것). */
export function collectVillageDoors(root: THREE.Object3D): VillageDoors {
  const doors: VillageDoors = new Map();
  root.traverse((o) => {
    const id = doorBuildingOfNode(o.name);
    if (id && !doors.has(id)) doors.set(id, o);
  });
  return doors;
}

/** 문의 세계 좌표 틀: 닫힌 경첩 면의 z와 안쪽으로 걸어 들어갈 깊이(모델 깊이 × 건물 배율). 장면의 세계 행렬이 맞아야 한다. */
export function measureDoorFrames(doors: VillageDoors): Partial<Record<DoorBuildingId, { front: number; depth: number }>> {
  const frames: Partial<Record<DoorBuildingId, { front: number; depth: number }>> = {};
  const at = new THREE.Vector3();
  const scale = new THREE.Vector3();
  for (const [id, node] of doors) {
    node.updateWorldMatrix(true, false);
    node.getWorldPosition(at);
    node.getWorldScale(scale);
    // 모델마다 깊이가 다른 문(증축한 집)은 문 노드에 적어 둔 깊이를 먼저 쓴다
    const depth = typeof node.userData.walkInDepth === "number" ? node.userData.walkInDepth : DOOR_WALK_IN_DEPTH[id];
    frames[id] = { front: at.z, depth: depth * Math.abs(scale.z) };
  }
  return frames;
}

/** 문 하나를 그 각으로 돌리고 문과 그 아래의 행렬을 다시 계산한다. 각이 같으면 하지 않고 false. */
function setDoorAngle(node: THREE.Object3D, angle: number): boolean {
  if (node.rotation.y === angle) return false;
  node.rotation.y = angle;
  node.updateMatrix();
  node.updateMatrixWorld(true);
  return true;
}

/** 문 드나들기 연출에 맞춰 문을 돌린다(연출 밖의 문은 닫는다). 바뀐 문이 있으면 true. */
export function poseVillageDoors(doors: VillageDoors, motion: DoorwayMotion | null, nowMs: number, residents?: ReadonlyMap<DoorBuildingId, number>): boolean {
  let changed = false;
  for (const [id, node] of doors) {
    const angle = motion?.building === id ? doorAngleOf(motion, id, nowMs) : residents?.get(id) ?? 0;
    if (setDoorAngle(node, angle)) changed = true;
  }
  return changed;
}

/** 모든 문을 닫는다(마을을 떠나거나 다시 지을 때). */
export function closeVillageDoors(doors: VillageDoors): void {
  for (const node of doors.values()) setDoorAngle(node, 0);
}
