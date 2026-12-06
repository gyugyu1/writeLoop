import { easeInOut } from "./math";
import type { FloorPoint } from "./types";

// 마을 건물 문 열기·드나들기 연출(동물의 숲처럼). 3D 그리기와 떨어져 있어 테스트에서 바로 부른다.
// 들어갈 때: 문 앞에서 문(-Z)을 보고 오른팔을 뻗어 문을 밀어 열고(DOOR_PUSH_SECONDS), 팔을 내리며 문턱 안쪽 어두운 곳까지 걸어 들어간다(DOOR_WALK_SECONDS).
// 나올 때: 조리개가 열리면 문 안쪽에서 문 앞 자리로 한 걸음 걸어 나오고, 열려 있던 문이 뒤에서 닫힌다(DOOR_EXIT_SECONDS).
// 이웃 집(5채)은 남의 집이라 문을 열기 전에 노크한다: 집에 있으면 똑·똑(DOOR_KNOCK_TAPS) 뒤 문을 밀어 열고,
// 외출 중이면(kind "knock") 똑·똑·똑(DOOR_KNOCK_AWAY_TAPS) 두드리고 팔을 내린다(문은 열리지 않는다). 내 집·가게는 노크하지 않는다.
// 문 모델(village-building-doors 납품, 새 이웃집 셋은 new-neighbors-3-houses 납품, 인테리어 공방·증축한 집은 interior-shop-3d·player-house-upgrades-3d 납품)은
// 11채 모두 정면 기준 왼쪽 경첩의 단일문이다. rotation.y 0이 닫힘, +DOOR_OPEN_ANGLE이 안쪽 열림이다.

/** 문이 있는 마을 건물(문 노드 이름은 door-<id>). */
export type DoorBuildingId = "home" | "furnitureShop" | "clothingShop" | "oliverHouse" | "hazelHouse" | "hairSalon" | "makeupShop"
  | "miloHouse" | "lunaHouse" | "kyleHouse" | "interiorShop";

export const DOOR_BUILDINGS: readonly DoorBuildingId[] = [
  "home", "furnitureShop", "clothingShop", "oliverHouse", "hazelHouse", "hairSalon", "makeupShop", "miloHouse", "lunaHouse", "kyleHouse", "interiorShop"
];

/** 문 노드 이름(마을 모델 lobby-village.glb의 셋, 따로 놓는 건물 모델의 여덟. 증축한 집 모델도 door-home이다). */
export function doorNodeName(id: DoorBuildingId): string {
  return `door-${id}`;
}

/** 문 노드 이름에서 건물을 찾는다(문 노드가 아니면 null). 문짝 메시(door-<id>-leaf 등)는 문 노드가 아니다. */
export function doorBuildingOfNode(name: string): DoorBuildingId | null {
  const match = /^door-([A-Za-z]+)$/.exec(name);
  const id = match?.[1] as DoorBuildingId | undefined;
  return id && DOOR_BUILDINGS.includes(id) ? id : null;
}

/** 들어갈 실내 구역(또는 나온 실내 구역)의 마을 건물(옷집은 두 층 모두 옷집). 마을은 null. */
export function doorBuildingOfArea(area: string): DoorBuildingId | null {
  switch (area) {
    case "room":
      return "home";
    case "shop":
      return "furnitureShop";
    case "clothing1":
    case "clothing2":
      return "clothingShop";
    case "oliverHouse":
    case "hazelHouse":
    case "miloHouse":
    case "lunaHouse":
    case "kyleHouse":
    case "hairSalon":
    case "makeupShop":
    case "interiorShop":
      return area;
    default:
      return null;
  }
}

/** 문이 안쪽으로 열리는 각(라디안, 약 83°). */
export const DOOR_OPEN_ANGLE = 1.45;

/**
 * 닫힌 경첩 면에서 안쪽(-Z)으로 걸어 들어가는 깊이(건물 모델 단위, door-manifest.json의 walkInDepth). 세계 좌표에서는 건물 배율을 곱한다.
 * 증축한 집(Lv.2~4)은 문 노드의 userData.walkInDepth(HOME_UPGRADE_WALK_IN_DEPTH)가 이 값보다 먼저다(village-doors).
 */
export const DOOR_WALK_IN_DEPTH: Readonly<Record<DoorBuildingId, number>> = {
  home: 0.85,
  furnitureShop: 0.85,
  clothingShop: 0.85,
  oliverHouse: 1.09,
  hazelHouse: 1.01,
  hairSalon: 0.85,
  makeupShop: 0.85,
  miloHouse: 1.38,
  lunaHouse: 1.38,
  kyleHouse: 1.38,
  interiorShop: 1.25
};

/** 증축한 집 모델(player-house-lv2~4.glb)의 걸어 들어갈 깊이(door-manifest.json walkInDepth, 모델은 마을 크기라 배율 1). */
export const HOME_UPGRADE_WALK_IN_DEPTH = 1.25;

/** 문을 밀어 여는 동안(초). 팔을 뻗고 문이 열린다. */
export const DOOR_PUSH_SECONDS = 0.32;
/** 문턱을 넘어 안쪽으로 걸어 들어가는 동안(초). 끝나면 조리개를 닫는다. */
export const DOOR_WALK_SECONDS = 0.44;
/** 들어가기 연출 전체(초). */
export const DOOR_ENTER_SECONDS = DOOR_PUSH_SECONDS + DOOR_WALK_SECONDS;
/** 나올 때 문 안쪽에서 문 앞 자리까지 걸어 나오는 동안(초). */
export const DOOR_EXIT_WALK_SECONDS = 0.4;
/** 나올 때 문이 닫히기 시작하는 때와 다 닫히는 때(초). 라룹이가 문턱을 넘은 뒤 닫힌다. */
export const DOOR_EXIT_CLOSE_START = 0.12;
export const DOOR_EXIT_SECONDS = 0.45;
/** 나올 때 문 닫히는 소리를 내는 때(초). 문이 거의 다 닫힐 즈음이다. */
export const DOOR_EXIT_CLOSE_SFX_SECONDS = 0.3;

/** 문이 밀려 열리는 곡선(0~1 → 0~1). 손이 닿자마자 빠르게 열리고 끝에서 부드럽게 멈춘다(ease-out). */
export function doorOpenCurve(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return 1 - (1 - k) ** 3;
}

/** 손이 문에 닿은 뒤 문이 열리기 시작하는 때(초)와 다 열리는 데 걸리는 동안. */
const DOOR_SWING_DELAY = 0.06;
const DOOR_SWING_SECONDS = 0.3;
/** 팔을 다 뻗는 데 걸리는 동안(초). */
const ARM_REACH_SECONDS = 0.16;

/** 노크할 때 팔을 문 높이로 드는 동안(초). */
export const KNOCK_RAISE_SECONDS = 0.08;
/** 노크 한 번(손을 문에 대고 떼는 한 주기, 초). 주기의 가운데가 문에 닿는 때다. 노크 소리 파일(door-knock*.wav)의 타격 간격(0.16초)과 같아야 소리와 손이 맞는다. */
export const KNOCK_TAP_SECONDS = 0.16;
/** 마지막 노크 뒤 팔을 든 채 잠깐 멈추는 동안(초, 집에 있는 이웃: 이어서 문을 민다). */
export const KNOCK_HOLD_SECONDS = 0.1;
/** 마지막 노크 뒤 팔을 내리는 동안(초, 외출 중인 이웃: 문은 열리지 않는다). */
export const KNOCK_LOWER_SECONDS = 0.16;
/** 집에 있는 이웃 집 문을 열기 전 짧은 노크 수(똑·똑). */
export const DOOR_KNOCK_TAPS = 2;
/** 외출 중인 이웃 집 문을 두드리는 수(똑·똑·똑). */
export const DOOR_KNOCK_AWAY_TAPS = 3;
/** 노크하는 동안 위팔을 드는 정도(reach, 1 = 문 밀기만큼 다 뻗음). */
export const KNOCK_REACH = 0.7;
/** 노크 한 번에 손을 문 쪽으로 더 내미는 정도(reach). */
export const KNOCK_TAP_REACH = 0.18;

/** 노크(taps번) 동안(초). 문을 열 때(open)는 팔을 든 채 멈추고, 외출 집(lower)은 팔을 내린다. */
export function doorKnockSeconds(taps: number, end: "open" | "lower"): number {
  if (taps <= 0) return 0;
  return KNOCK_RAISE_SECONDS + taps * KNOCK_TAP_SECONDS + (end === "open" ? KNOCK_HOLD_SECONDS : KNOCK_LOWER_SECONDS);
}

/** 집에 있는 이웃 집 문 앞 노크(똑·똑) 동안(초). 이어서 문을 밀어 연다. */
export const DOOR_KNOCK_SECONDS = doorKnockSeconds(DOOR_KNOCK_TAPS, "open");
/** 외출 중인 이웃 집 문 앞 노크(똑·똑·똑) 동안(초). */
export const DOOR_KNOCK_AWAY_SECONDS = doorKnockSeconds(DOOR_KNOCK_AWAY_TAPS, "lower");

/** 노크 소리를 낼 때(초, 연출 시작부터): 노크마다 손이 문에 닿는 때. */
export function doorKnockTapTimes(taps: number): number[] {
  return Array.from({ length: Math.max(0, taps) }, (_, i) => KNOCK_RAISE_SECONDS + (i + 0.5) * KNOCK_TAP_SECONDS);
}

/** 노크하는 팔의 이 시각 모습(t초): reach(위팔 들기)와 knock(아래팔을 접어 주먹을 문 높이로 드는 정도, 0~1). */
export function knockArmPose(t: number, taps: number, end: "open" | "lower"): { reach: number; knock: number } {
  if (taps <= 0 || t <= 0) return { reach: 0, knock: 0 };
  const tapEnd = KNOCK_RAISE_SECONDS + taps * KNOCK_TAP_SECONDS;
  let raised = easeInOut(Math.min(1, t / KNOCK_RAISE_SECONDS));
  if (end === "lower" && t > tapEnd) raised = 1 - easeInOut(Math.min(1, (t - tapEnd) / KNOCK_LOWER_SECONDS));
  let tap = 0;
  if (t >= KNOCK_RAISE_SECONDS && t < tapEnd) tap = Math.sin(Math.PI * (((t - KNOCK_RAISE_SECONDS) / KNOCK_TAP_SECONDS) % 1));
  return { reach: raised * (KNOCK_REACH + KNOCK_TAP_REACH * tap), knock: raised };
}

/** 문 드나들기 연출 하나. 시각은 밀리초(Date.now). */
export interface DoorwayMotion {
  /** enter: 문을 열고 들어감, exit: 걸어 나옴, knock: 외출 집 문을 두드리기만 함(문은 닫힌 채, from = to 제자리). */
  kind: "enter" | "exit" | "knock";
  building: DoorBuildingId;
  startMs: number;
  /** 들어갈 때는 문 앞 자리, 나올 때는 문 안쪽 자리. */
  from: FloorPoint;
  /** 들어갈 때는 문 안쪽 자리, 나올 때는 문 앞 자리. */
  to: FloorPoint;
  /** 그동안 바라보는 방향(들어갈 때 문 쪽 π, 나올 때 카메라 쪽 0). */
  heading: number;
  /** 들어가기 전(또는 knock) 문을 두드리는 수. 없으면 enter는 노크 없이 바로 밀고, knock은 DOOR_KNOCK_AWAY_TAPS번. */
  knockTaps?: number;
}

/** 들어가기 연출 전체(초, 노크 포함). */
export function doorEnterSeconds(motion: Pick<DoorwayMotion, "knockTaps">): number {
  return doorKnockSeconds(motion.knockTaps ?? 0, "open") + DOOR_ENTER_SECONDS;
}

export interface DoorwayPose {
  /** knock: 문을 두드리는 중, push: 팔을 뻗어 문을 미는 중, walk: 걸어 드나드는 중, done: 끝(들어갈 때는 문 안쪽에 서서 조리개를 기다린다). */
  phase: "knock" | "push" | "walk" | "done";
  /** 문 노드 rotation.y(0 닫힘 ~ DOOR_OPEN_ANGLE 열림). */
  doorAngle: number;
  /** 오른팔 뻗기(0 내림 ~ 1 앞으로 다 뻗음). */
  reach: number;
  /** 노크: 오른 아래팔을 접어 주먹을 문 높이로 드는 정도(0 ~ 1). 노크하지 않으면 0. */
  knock: number;
  x: number;
  z: number;
  /** 이 순간의 걷는 빠르기(걷기 동작 섞기에 쓴다). */
  vx: number;
  vz: number;
}

/** 문 안쪽 자리: 문 앞 자리(approach)에서 문 가운데 앞면(front)을 지나 안쪽으로 depth만큼. */
export function doorInsidePoint(approach: FloorPoint, front: number, depth: number): FloorPoint {
  return { x: approach.x, z: front - depth };
}

/** 연출의 이 시각 모습. */
export function doorwayPose(motion: DoorwayMotion, nowMs: number): DoorwayPose {
  const elapsed = Math.max(0, (nowMs - motion.startMs) / 1000);
  const dx = motion.to.x - motion.from.x;
  const dz = motion.to.z - motion.from.z;
  if (motion.kind === "knock") {
    // 외출 집: 문 앞 제자리에서 두드리고 팔을 내린다. 문은 닫힌 채다
    const taps = motion.knockTaps ?? DOOR_KNOCK_AWAY_TAPS;
    if (elapsed < doorKnockSeconds(taps, "lower")) {
      const arm = knockArmPose(elapsed, taps, "lower");
      return { phase: "knock", doorAngle: 0, reach: arm.reach, knock: arm.knock, x: motion.from.x, z: motion.from.z, vx: 0, vz: 0 };
    }
    return { phase: "done", doorAngle: 0, reach: 0, knock: 0, x: motion.from.x, z: motion.from.z, vx: 0, vz: 0 };
  }
  if (motion.kind === "enter") {
    // 이웃 집이면 먼저 똑·똑 두드리고(팔을 든 채 멈춤), 든 팔을 그대로 뻗어 문을 민다
    const taps = motion.knockTaps ?? 0;
    const knockSeconds = doorKnockSeconds(taps, "open");
    if (elapsed < knockSeconds) {
      const arm = knockArmPose(elapsed, taps, "open");
      return { phase: "knock", doorAngle: 0, reach: arm.reach, knock: arm.knock, x: motion.from.x, z: motion.from.z, vx: 0, vz: 0 };
    }
    const t = elapsed - knockSeconds;
    const doorAngle = DOOR_OPEN_ANGLE * doorOpenCurve((t - DOOR_SWING_DELAY) / DOOR_SWING_SECONDS);
    if (t < DOOR_PUSH_SECONDS) {
      const push = doorOpenCurve(t / ARM_REACH_SECONDS);
      // 노크한 뒤면 든 팔(KNOCK_REACH)에서 이어 뻗고, 접었던 아래팔을 편다
      const carried = taps > 0 ? 1 - push : 0;
      return { phase: "push", doorAngle, reach: Math.max(push, KNOCK_REACH * carried), knock: carried, x: motion.from.x, z: motion.from.z, vx: 0, vz: 0 };
    }
    const w = (t - DOOR_PUSH_SECONDS) / DOOR_WALK_SECONDS;
    if (w < 1) {
      // 걷기 시작하며 팔을 내린다(걷는 동안의 앞 절반)
      return {
        phase: "walk", doorAngle, reach: 1 - easeInOut(w / 0.5), knock: 0,
        x: motion.from.x + dx * w, z: motion.from.z + dz * w,
        vx: dx / DOOR_WALK_SECONDS, vz: dz / DOOR_WALK_SECONDS
      };
    }
    return { phase: "done", doorAngle: DOOR_OPEN_ANGLE, reach: 0, knock: 0, x: motion.to.x, z: motion.to.z, vx: 0, vz: 0 };
  }
  const t = elapsed;
  // 나오기: 걸어 나오며 멈춰 서고(ease-out), 문은 라룹이가 문턱을 넘은 뒤 뒤에서 스르륵 닫힌다
  const close = easeInOut((t - DOOR_EXIT_CLOSE_START) / (DOOR_EXIT_SECONDS - DOOR_EXIT_CLOSE_START));
  const doorAngle = DOOR_OPEN_ANGLE * (1 - close);
  const w = t / DOOR_EXIT_WALK_SECONDS;
  if (w < 1) {
    const p = 1 - (1 - w) ** 2;
    const rate = (2 * (1 - w)) / DOOR_EXIT_WALK_SECONDS;
    return { phase: "walk", doorAngle, reach: 0, knock: 0, x: motion.from.x + dx * p, z: motion.from.z + dz * p, vx: dx * rate, vz: dz * rate };
  }
  return { phase: t < DOOR_EXIT_SECONDS ? "walk" : "done", doorAngle, reach: 0, knock: 0, x: motion.to.x, z: motion.to.z, vx: 0, vz: 0 };
}

/** 그 건물 문의 이 시각 각도. 연출이 없거나 다른 건물이면 0(닫힘). */
export function doorAngleOf(motion: DoorwayMotion | null, building: DoorBuildingId, nowMs: number): number {
  if (!motion || motion.building !== building) return 0;
  return doorwayPose(motion, nowMs).doorAngle;
}
