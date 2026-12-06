import * as THREE from "three";

// 문을 밀어 열 때 오른팔(arm_r·forearm_r 뼈)을 앞으로 뻗는 절차적 회전.
// 머리 두리번(lobby3d-character)처럼 클립을 섞은 뒤 뼈 회전 앞에 더 곱하고(quaternion.premultiply), 다음 프레임 처음에 되돌린다
// (섞은 값이 바뀌지 않은 프레임에는 클립이 뼈를 다시 쓰지 않아, 되돌리지 않으면 회전이 쌓인다).
// 돌리는 축은 몸(캐릭터 묶음)의 오른쪽 가로축(+X)이다. 몸은 +Z를 보므로 아래로 내린 팔을 이 축으로 음의 각만큼 돌리면 앞(+Z)을 가리킨다.

/** 다 뻗었을 때 위팔을 앞으로 드는 각(라디안). 어깨 높이보다 조금 낮게 문을 민다. */
export const ARM_PUSH_ANGLE = 1.35;
/** 다 뻗었을 때 아래팔을 더 드는 각(라디안). 손바닥으로 미는 듯 팔꿈치를 편다. */
export const FOREARM_PUSH_ANGLE = 0.22;
/** 노크할 때 아래팔을 더 접어 드는 각(라디안). 팔꿈치를 굽혀 주먹이 문 높이에 오게 한다(이웃 집 문 두드리기). */
export const FOREARM_KNOCK_ANGLE = 1.1;

export interface ArmPush {
  /** 지난 프레임에 더한 회전을 되돌린다(클립을 섞기 전에 부른다). */
  undo(): void;
  /**
   * 클립을 섞은 뒤 reach(0 내림 ~ 1 다 뻗음)만큼 팔을 앞으로 든다. knock(0~1)만큼 아래팔을 더 접어 주먹을 문 높이로 든다(노크).
   * body는 세계 행렬이 이번 프레임 값이어야 한다.
   */
  apply(reach: number, knock?: number): void;
}

export function createArmPush(body: THREE.Object3D, arm: THREE.Object3D | null, forearm: THREE.Object3D | null): ArmPush {
  const appliedArm = new THREE.Quaternion();
  const appliedForearm = new THREE.Quaternion();
  const bodyQuat = new THREE.Quaternion();
  const parentQuat = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const inverse = new THREE.Quaternion();

  /** 몸의 가로축(+X)을 bone의 부모 공간으로 옮겨 angle만큼 bone을 돌리고, 더한 회전을 applied에 적는다. */
  const rotate = (bone: THREE.Object3D, angle: number, applied: THREE.Quaternion) => {
    if (!bone.parent) return;
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(parentQuat);
    axis.set(1, 0, 0).applyQuaternion(bodyQuat).applyQuaternion(parentQuat.invert()).normalize();
    turn.setFromAxisAngle(axis, angle);
    bone.quaternion.premultiply(turn);
    applied.copy(turn);
  };

  return {
    undo() {
      // 아래팔 먼저(위팔 회전과 상관없이 자기 부모 공간의 회전이다)
      if (forearm) forearm.quaternion.premultiply(inverse.copy(appliedForearm).invert());
      if (arm) arm.quaternion.premultiply(inverse.copy(appliedArm).invert());
      appliedForearm.identity();
      appliedArm.identity();
    },
    apply(reach: number, knock = 0) {
      const k = Math.min(1, Math.max(0, reach));
      const bend = Math.min(1, Math.max(0, knock));
      if (k < 1e-4 && bend < 1e-4) return;
      body.updateWorldMatrix(true, false);
      body.getWorldQuaternion(bodyQuat);
      if (arm) rotate(arm, -ARM_PUSH_ANGLE * k, appliedArm);
      if (forearm) rotate(forearm, -FOREARM_PUSH_ANGLE * k - FOREARM_KNOCK_ANGLE * bend, appliedForearm);
    }
  };
}
