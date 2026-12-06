import type { FloorPoint, PointerHit } from "./engine/types";

// 시청 오른쪽 현관의 건의 게시판(마을 장소 suggestionBoard). 3D 그리기와 떨어진 규칙만 둔다(테스트에서 바로 부른다).
// - 게시판(또는 위에 떠 있는 표시)을 누르면 게시판 정면 앞 광장 자리로 걸어가고, 도착하면 게시판을 연다. 이미 가까이 있으면 바로 연다.
// - 3D 표시(village-suggestion-board)는 화면이 고치는 상태(SuggestionBoardCue)를 매 프레임 읽기만 한다(React 다시 그리기 없음).

export const SUGGESTION_BOARD_PLACE = "suggestionBoard" as const;

/** 이 거리(칸) 안에서 누르면 걸어가기를 기다리지 않고 바로 연다(장소 구역 반지름 MARK_ZONE_RADIUS와 같다). */
export const SUGGESTION_BOARD_NEAR = 1;

/** 화면과 3D 표시가 함께 보는 상태. 객체 하나를 그대로 두고 값만 바꾼다. */
export interface SuggestionBoardCue {
  /** 새 쪽지(읽지 않은 활동)가 있으면 따뜻한 알림 점을 띄운다. */
  hasActivity: boolean;
  /** 마지막으로 게시판을 누른 시각(ms, Date.now). 0이면 누른 적 없다. 3D 표시가 짧게 튀어 오르며 빛난다. */
  tappedAt: number;
}

export function createSuggestionBoardCue(): SuggestionBoardCue {
  return { hasActivity: false, tappedAt: 0 };
}

/** 누른 곳이 건의 게시판(누르기 상자·떠 있는 표시)인지. */
export function isSuggestionBoardHit(hit: PointerHit | null | undefined): boolean {
  return Boolean(hit && (hit.mark === SUGGESTION_BOARD_PLACE || hit.building === SUGGESTION_BOARD_PLACE));
}

/** 지금 자리가 게시판 서는 자리 가까이인지. */
export function nearSuggestionBoard(at: FloorPoint, approach: FloorPoint | undefined): boolean {
  return Boolean(approach) && Math.hypot(at.x - approach!.x, at.z - approach!.z) <= SUGGESTION_BOARD_NEAR;
}

export type SuggestionBoardTapResult = "open" | "walk" | null;

/**
 * 게시판 누르기 → 걸어가기 → 열기 흐름. 누를 때(down) 게시판인지 기억하고, 손을 뗄 때(up) 톡이었으면
 * 가까이면 "open", 걸어가기 시작했으면 "walk"(도착하면 frame이 "open"을 준다)를 돌려준다.
 */
export class SuggestionBoardVisit {
  private downOnBoard = false;
  private pending = false;

  get walking(): boolean {
    return this.pending;
  }

  down(hit: PointerHit | null | undefined): void {
    this.downOnBoard = isSuggestionBoardHit(hit);
    this.pending = false;
  }

  /** result는 sim.pointerUp 결과. near는 이미 게시판 가까이인지(게시판을 누른 톡일 때만 부른다). */
  up(result: "drag-end" | "poke" | "pet" | "walk" | "none", near: () => boolean): SuggestionBoardTapResult {
    const onBoard = this.downOnBoard;
    this.downOnBoard = false;
    if (!onBoard || result === "drag-end" || result === "poke" || result === "pet") return null;
    if (near()) {
      this.pending = false;
      return "open";
    }
    if (result === "walk") {
      this.pending = true;
      return "walk";
    }
    return null;
  }

  /** 매 프레임. 걸어가던 중 게시판 자리에 도착해 멈췄으면 "open". */
  frame(arrived: string | null, walking: boolean): SuggestionBoardTapResult {
    if (!this.pending || walking || arrived !== SUGGESTION_BOARD_PLACE) return null;
    this.pending = false;
    return "open";
  }

  /** 다른 곳을 누르거나 입력이 막히면 거둔다. */
  cancel(): void {
    this.downOnBoard = false;
    this.pending = false;
  }
}

/** 떠 있는 표시의 위아래 흔들림(칸). 동작 줄이기면 0. */
export function boardMarkerBob(seconds: number, reduceMotion: boolean): number {
  return reduceMotion ? 0 : Math.sin(seconds * 2.1) * 0.07;
}

/** 누른 뒤 표시가 커졌다 돌아오는 배율(1 = 그대로). 0.45초 동안. 동작 줄이기면 늘 1. */
export const BOARD_PULSE_MS = 450;
export function boardPulseScale(sinceTapMs: number, reduceMotion: boolean): number {
  if (reduceMotion || sinceTapMs < 0 || sinceTapMs >= BOARD_PULSE_MS) return 1;
  const t = sinceTapMs / BOARD_PULSE_MS;
  return 1 + 0.28 * Math.sin(Math.PI * t) * (1 - t * 0.35);
}

/** 누른 뒤 빛 번쩍임(0~1). 동작 줄이기여도 밝기만 짧게 바뀌므로 그대로 둔다. */
export function boardTapFlash(sinceTapMs: number): number {
  if (sinceTapMs < 0 || sinceTapMs >= BOARD_PULSE_MS) return 0;
  return 1 - sinceTapMs / BOARD_PULSE_MS;
}

/**
 * 게시판 둘레 따뜻한 빛 세기(0~1). 천장 조명·창 불빛과 같은 신호(daylight.ceiling: 낮 0, 노을·밤 1)를 따르고,
 * 새 쪽지가 있으면 낮에도 은은히, 누르면 잠깐 더 밝다.
 */
export function boardGlowLevel(ceiling: number, hasActivity: boolean, flash: number): number {
  const base = Math.min(1, Math.max(0, ceiling));
  return Math.min(1, Math.max(base, hasActivity ? 0.25 : 0) + flash * 0.5);
}
