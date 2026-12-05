import { easeInOut } from "./math";
import type { FloorPoint } from "./types";

// 마을 건물 문 열기·드나들기 연출(동물의 숲처럼). 3D 그리기와 떨어져 있어 테스트에서 바로 부른다.
// 들어갈 때: 문 앞에서 문(-Z)을 보고 오른팔을 뻗어 문을 밀어 열고(DOOR_PUSH_SECONDS), 팔을 내리며 문턱 안쪽 어두운 곳까지 걸어 들어간다(DOOR_WALK_SECONDS).
// 나올 때: 조리개가 열리면 문 안쪽에서 문 앞 자리로 한 걸음 걸어 나오고, 열려 있던 문이 뒤에서 닫힌다(DOOR_EXIT_SECONDS).
// 문 모델(village-building-doors 납품, 새 이웃집 셋은 new-neighbors-3-houses 납품)은 10채 모두 정면 기준 왼쪽 경첩의 단일문이다. rotation.y 0이 닫힘, +DOOR_OPEN_ANGLE이 안쪽 열림이다.

/** 문이 있는 마을 건물(문 노드 이름은 door-<id>). */
export type DoorBuildingId = "home" | "furnitureShop" | "clothingShop" | "oliverHouse" | "hazelHouse" | "hairSalon" | "makeupShop"
  | "miloHouse" | "lunaHouse" | "kyleHouse";

export const DOOR_BUILDINGS: readonly DoorBuildingId[] = [
  "home", "furnitureShop", "clothingShop", "oliverHouse", "hazelHouse", "hairSalon", "makeupShop", "miloHouse", "lunaHouse", "kyleHouse"
];

/** 문 노드 이름(마을 모델 lobby-village.glb의 셋, 따로 놓는 건물 모델의 일곱). */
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
      return area;
    default:
      return null;
  }
}

/** 문이 안쪽으로 열리는 각(라디안, 약 83°). */
export const DOOR_OPEN_ANGLE = 1.45;

/** 닫힌 경첩 면에서 안쪽(-Z)으로 걸어 들어가는 깊이(건물 모델 단위, door-manifest.json의 walkInDepth). 세계 좌표에서는 건물 배율을 곱한다. */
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
  kyleHouse: 1.38
};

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

/** 문 드나들기 연출 하나. 시각은 밀리초(Date.now). */
export interface DoorwayMotion {
  kind: "enter" | "exit";
  building: DoorBuildingId;
  startMs: number;
  /** 들어갈 때는 문 앞 자리, 나올 때는 문 안쪽 자리. */
  from: FloorPoint;
  /** 들어갈 때는 문 안쪽 자리, 나올 때는 문 앞 자리. */
  to: FloorPoint;
  /** 그동안 바라보는 방향(들어갈 때 문 쪽 π, 나올 때 카메라 쪽 0). */
  heading: number;
}

export interface DoorwayPose {
  /** push: 팔을 뻗어 문을 미는 중, walk: 걸어 드나드는 중, done: 끝(들어갈 때는 문 안쪽에 서서 조리개를 기다린다). */
  phase: "push" | "walk" | "done";
  /** 문 노드 rotation.y(0 닫힘 ~ DOOR_OPEN_ANGLE 열림). */
  doorAngle: number;
  /** 오른팔 뻗기(0 내림 ~ 1 앞으로 다 뻗음). */
  reach: number;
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
  const t = Math.max(0, (nowMs - motion.startMs) / 1000);
  const dx = motion.to.x - motion.from.x;
  const dz = motion.to.z - motion.from.z;
  if (motion.kind === "enter") {
    const doorAngle = DOOR_OPEN_ANGLE * doorOpenCurve((t - DOOR_SWING_DELAY) / DOOR_SWING_SECONDS);
    if (t < DOOR_PUSH_SECONDS) {
      return { phase: "push", doorAngle, reach: doorOpenCurve(t / ARM_REACH_SECONDS), x: motion.from.x, z: motion.from.z, vx: 0, vz: 0 };
    }
    const w = (t - DOOR_PUSH_SECONDS) / DOOR_WALK_SECONDS;
    if (w < 1) {
      // 걷기 시작하며 팔을 내린다(걷는 동안의 앞 절반)
      return {
        phase: "walk", doorAngle, reach: 1 - easeInOut(w / 0.5),
        x: motion.from.x + dx * w, z: motion.from.z + dz * w,
        vx: dx / DOOR_WALK_SECONDS, vz: dz / DOOR_WALK_SECONDS
      };
    }
    return { phase: "done", doorAngle: DOOR_OPEN_ANGLE, reach: 0, x: motion.to.x, z: motion.to.z, vx: 0, vz: 0 };
  }
  // 나오기: 걸어 나오며 멈춰 서고(ease-out), 문은 라룹이가 문턱을 넘은 뒤 뒤에서 스르륵 닫힌다
  const close = easeInOut((t - DOOR_EXIT_CLOSE_START) / (DOOR_EXIT_SECONDS - DOOR_EXIT_CLOSE_START));
  const doorAngle = DOOR_OPEN_ANGLE * (1 - close);
  const w = t / DOOR_EXIT_WALK_SECONDS;
  if (w < 1) {
    const p = 1 - (1 - w) ** 2;
    const rate = (2 * (1 - w)) / DOOR_EXIT_WALK_SECONDS;
    return { phase: "walk", doorAngle, reach: 0, x: motion.from.x + dx * p, z: motion.from.z + dz * p, vx: dx * rate, vz: dz * rate };
  }
  return { phase: t < DOOR_EXIT_SECONDS ? "walk" : "done", doorAngle, reach: 0, x: motion.to.x, z: motion.to.z, vx: 0, vz: 0 };
}

/** 그 건물 문의 이 시각 각도. 연출이 없거나 다른 건물이면 0(닫힘). */
export function doorAngleOf(motion: DoorwayMotion | null, building: DoorBuildingId, nowMs: number): number {
  if (!motion || motion.building !== building) return 0;
  return doorwayPose(motion, nowMs).doorAngle;
}
