import type { ActionType, LobbyArea, PlaceId } from "./types";

// ---------- 톡·꾹·끌기와 이동 ----------

export const TAP_MAX_MOVE_PX = 12;
export const HOLD_MS = 220;

export const ACTION_SECONDS: Record<ActionType, number> = {
  wave: 2.4,
  jump: 1.6,
  hop: 1.8,
  point: 2.2,
  spin: 0.9,
  look: 2.6,
  poke: 0.8
};
/** "동작 줄이기"가 켜져 있으면 하지 않는 동작. */
export const LARGE_MOTIONS: ReadonlySet<ActionType> = new Set(["jump", "hop", "spin", "poke"]);

/** 아무것도 하지 않은 채 이만큼(밀리초) 지나면 앉는다. */
export const SIT_AFTER_MS = 20_000;
/** 앉는 데(sit_down)와 일어나는 데(stand_up) 걸리는 시간(초). */
export const SIT_DOWN_SECONDS = 0.6;
export const STAND_UP_SECONDS = 0.6;

/** 앉기 자세. 앉는 중 → 앉아 있음(반복) → 일어나는 중. 서 있으면 null. */
export type PostureKind = "sitting-down" | "sitting" | "standing-up";

// ---------- 장소에서 '들어가기'를 누르면 하는 동작 ----------

/** 장소에서 '들어가기'를 누르면 하는 동작. 생각하기(게시판·창가), 의자에 앉기(일기 책상), 책 꺼내 펼치기(책장). */
export type SceneKind = "think" | "chair" | "book";
export const SCENE_FOR_MARK: Partial<Record<PlaceId, SceneKind>> = { board: "think", window: "think", desk: "chair", bookcase: "book" };
/** 들어가기 동작 → 판을 연 동안 유지 → 판을 닫으면(기록 화면에서 돌아오면) 제자리로. */
export type ScenePhase = "in" | "hold" | "out";
/** 들어가기 동작 시간(초). 이만큼 지나면 판을 연다(책장은 기록 화면으로 간다). */
export const SCENE_IN_SECONDS: Record<SceneKind, number> = { think: 1.0, chair: 1.2, book: 1.3 };
/** 제자리로 돌아오는 시간(초). */
export const SCENE_OUT_SECONDS: Record<SceneKind, number> = { think: 0.4, chair: 1.0, book: 1.1 };


export const POKE_LINES = ["헤헤, 간지러워!", "응? 불렀어?", "오늘도 같이 쓰자!"];

/** 의자: 옆으로 비켜서며 의자를 빼는 시간, 올라앉는 시간(초). 일어날 때도 같다. */
export const CHAIR_STEP_SECONDS = 0.4;
export const CHAIR_SIT_SECONDS = 0.6;
/** 책: 손이 책장 칸에 닿는 때, 앞(카메라 쪽)으로 돌아서는 시간, 펼치는 때(초). 클립 book_take와 맞춘다. */
export const BOOK_REACH_SECONDS = 0.4;
export const BOOK_OPEN_FROM = 0.7;
/** 책을 다시 꽂을 때 책장 쪽으로 돌아서는 시간(초). 그 뒤 클립 book_put을 재생한다. */
export const BOOK_TURN_BACK_SECONDS = 0.3;
export const BOOK_PUT_REACH = 0.35;

export interface SceneState {
  kind: SceneKind;
  mark: PlaceId;
  phase: ScenePhase;
  /** 이 단계가 시작된 뒤 지난 시간(초). */
  t: number;
}

/** 달리기(run 클립) 속도(칸/초). */
export const RUN_SPEED = 3.6;
/** 빠른 달리기(sprint 클립) 속도(칸/초). */
export const SPRINT_SPEED = 5.0;

/**
 * 갈 거리(칸)로 정하는 이동 목표 속도(2026-11-23 사용자 결정, 작업 137).
 * 4칸 미만은 걷기(walkSpeed), 4~10칸은 달리기, 10~16칸은 달리기에서 빠른 달리기로 고르게, 16칸 이상은 빠른 달리기.
 */
export function moveSpeedForDistance(d: number, walkSpeed: number, scale = 1): number {
  if (d < 4) return walkSpeed * scale;
  if (d < 10) return RUN_SPEED * scale;
  if (d < 16) return (RUN_SPEED + ((d - 10) / 6) * (SPRINT_SPEED - RUN_SPEED)) * scale;
  return SPRINT_SPEED * scale;
}

/**
 * 구역마다 다른 이동 느낌(2026-12-06, 동물의 숲처럼 경쾌하게).
 * 마을(1.5배 확장 섬)은 넓어서 걷기·달리기·빠른 달리기를 1.3배, 실내(방·가게·이웃 집)는 가구 사이가 좁아 1.2배로 올린다.
 * accel은 속도를 목표에 맞추는 빠르기(1/초, 옛 값 8), turn은 돌아서는 빠르기에 곱하는 값이다.
 */
export interface MoveProfile {
  speedScale: number;
  accel: number;
  turnScale: number;
}

export const VILLAGE_MOVE: MoveProfile = { speedScale: 1.3, accel: 11, turnScale: 1.3 };
export const INDOOR_MOVE: MoveProfile = { speedScale: 1.2, accel: 10, turnScale: 1.2 };

export function moveProfileFor(area: LobbyArea): MoveProfile {
  return area === "village" ? VILLAGE_MOVE : INDOOR_MOVE;
}

/** 가게 출입문 '나가기'를 누르고 NPC가 손을 흔들기 시작한 뒤 어두워지기 시작할 때까지(밀리초). "동작 줄이기"면 기다리지 않는다. */
export const NPC_FAREWELL_MS = 600;
/** 가게 NPC가 들어올 때·가까이 갈 때 하는 영어+한국어 한마디가 보이는 시간(밀리초). 두 줄이라 인사보다 길게 둔다. */
export const NPC_CHATTER_MS = 4500;
