import type { FurnitureAnchor, FurnitureInteractionKind, FurnitureUseTarget } from "../furniture-interactions";
import { easeInOut, lerpPoint } from "./math";
import type { FloorPoint } from "./types";

// 방 가구 상호작용(눕기·책상에 앉기·조명·물주기)의 몸 움직임 규칙. sim이 상태를 들고, 3D 그리기(캐릭터·효과)는 이 값만 읽는다.
// 눕기·앉기는 진행도 k(0 서는 자리에 섬 ~ 1 누움/앉음) 하나로 자리·높이·기울기를 정해, 들어가는 도중에 다른 곳을 눌러도
// 그 자리에서 거꾸로 돌아 나온다(out은 in을 거꾸로 돈다).

/** 가구 상호작용 단계. approach 걸어가는 중, in 눕기·앉기(조명·물주기는 동작), hold 누워·앉아 있음, out 일어나 서는 자리로. */
export type FurnitureUsePhase = "approach" | "in" | "hold" | "out";

export interface FurnitureUseState {
  itemId: string;
  type: string;
  kind: FurnitureInteractionKind;
  phase: FurnitureUsePhase;
  /** 이 단계가 시작된 뒤 지난 시간(초). hold는 누워·앉아 있은 시간이다. */
  t: number;
  /** 진행도(0 서는 자리 ~ 1 누움·앉음). 조명·물주기는 동작 진행도다. */
  k: number;
  /** 서는 자리(들어가기 시작, 일어나 돌아오는 곳). 걸어가는 중에는 길의 끝이다. */
  from: FloorPoint;
  /** 바라볼 점(가구 가운데·소품 자리). */
  faceTo: FloorPoint;
  anchor: FurnitureAnchor | null;
  /** 효과(빛·물방울·반짝임)를 띄울 높이(칸). */
  effectY: number;
  /** 라룹이 펫이 와서 쉴 자리(눕기). */
  petSpot: FloorPoint | null;
  sparkle?: "stars";
  /** 받침 가구가 장소(일기 책상)면 그 장소로 걸어간다. */
  viaMark?: "desk";
}

/** 단계마다 걸리는 시간(초). "동작 줄이기"면 눕기·앉기는 바로 그 자세가 된다(0). */
export const FURNITURE_IN_SECONDS: Record<FurnitureInteractionKind, number> = { lie: 1.1, desk: 1.0, toggleLight: 0.8, waterPlant: 1.6 };
export const FURNITURE_OUT_SECONDS: Record<FurnitureInteractionKind, number> = { lie: 0.9, desk: 1.0, toggleLight: 0, waterPlant: 0 };
/** 책상: 서는 자리에서 의자 앞으로 옮겨 가는 몫(진행도), 나머지는 올라앉는다. 일기 책상 의자(0.4초 + 0.6초)와 같다. */
export const DESK_STEP_SHARE = 0.4;
/** sleep 클립 길이(초, 반복). */
export const SLEEP_CLIP_SECONDS = 3;
/** 앉은 몸이 폴짝 올라앉는 높이(칸). 일기 책상 의자와 같다. */
const SIT_HOP = 0.25;
const LIE_HOP = 0.3;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 들어가기·나오기 시간. "동작 줄이기"면 눕기·앉기도 바로 바뀐다. */
export function furniturePhaseSeconds(kind: FurnitureInteractionKind, phase: "in" | "out", reduceMotion: boolean): number {
  if (reduceMotion && (kind === "lie" || kind === "desk")) return 0;
  return (phase === "in" ? FURNITURE_IN_SECONDS : FURNITURE_OUT_SECONDS)[kind];
}

/** 몸을 누이거나 앉히는 가구인지(서는 자리 ↔ 쓰는 자리를 오간다). */
export function isRestKind(kind: FurnitureInteractionKind): boolean {
  return kind === "lie" || kind === "desk";
}

/** 진행도 k에서의 바닥 자리. 눕기는 앞 60% 동안 침대 위로 옮겨 가고, 책상은 앞 40% 동안 의자 앞으로 옮겨 간다. */
export function furnitureSpot(state: Pick<FurnitureUseState, "kind" | "from" | "anchor">, k: number): FloorPoint {
  const { anchor, from } = state;
  if (!anchor) return from;
  const share = state.kind === "lie" ? 0.6 : DESK_STEP_SHARE;
  return lerpPoint(from, anchor, easeInOut(clamp01(k / share)));
}

/** 진행도 k에서 몸 전체가 들린 높이(칸). hop이면 폴짝 뛰어오르는 호를 더한다("동작 줄이기"면 뺀다). */
export function furnitureLift(state: Pick<FurnitureUseState, "kind" | "anchor">, k: number, hop = true): number {
  const anchor = state.anchor;
  if (!anchor) return 0;
  if (state.kind === "lie") {
    const climb = clamp01(k / 0.5);
    return anchor.y * easeInOut(climb) + (hop ? LIE_HOP * Math.sin(Math.PI * climb) : 0);
  }
  const sit = clamp01((k - DESK_STEP_SHARE) / (1 - DESK_STEP_SHARE));
  return anchor.y * easeInOut(sit) + (hop ? SIT_HOP * Math.sin(Math.PI * sit) : 0);
}

/** 눕기: 몸을 뒤로 눕힌 정도(0 섬 ~ 1 반듯이 누움). 침대에 올라선 뒤(진행도 0.4부터) 눕는다. */
export function furnitureTilt(state: Pick<FurnitureUseState, "kind">, k: number): number {
  if (state.kind !== "lie") return 0;
  return easeInOut(clamp01((k - 0.4) / 0.6));
}

/** 동작 진행도(0~1)를 단계와 지난 시간에서. hold는 1, out은 in을 거꾸로 돈다. */
export function furnitureProgress(phase: FurnitureUsePhase, t: number, seconds: number, startK = 1): number {
  if (phase === "approach") return 0;
  if (phase === "hold") return 1;
  if (seconds <= 0) return phase === "in" ? 1 : 0;
  if (phase === "in") return clamp01(t / seconds);
  return clamp01(startK - t / seconds);
}

/** 가구를 쓰는 상태를 만든다(걸어가기부터). */
export function startFurnitureUse(target: FurnitureUseTarget, from: FloorPoint, petSpot: FloorPoint | null): FurnitureUseState {
  return {
    itemId: target.itemId,
    type: target.type,
    kind: target.spec.kind,
    phase: "approach",
    t: 0,
    k: 0,
    from,
    faceTo: target.faceTo,
    anchor: target.anchor ?? null,
    effectY: target.effectY,
    petSpot,
    ...(target.spec.sparkle ? { sparkle: target.spec.sparkle } : {}),
    ...(target.viaMark ? { viaMark: target.viaMark } : {})
  };
}
