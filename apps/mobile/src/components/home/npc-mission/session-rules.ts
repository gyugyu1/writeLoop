import { ApiError } from "@/lib/api";
import type { NpcMissionSession } from "@/lib/types";

// 이웃 대화창이 오늘의 세션을 읽는 규칙(대화 종료·선물 가능·서버 안내). 화면 없이 테스트할 수 있게 따로 둔다.

/** 409 같은 오류에서 서버가 준 안내가 있으면 그것을, 없으면 앱의 안내를 쓴다(고정 문구가 실제 사유와 어긋나지 않게) */
export function npcServerMessage(cause: unknown, fallback: string): string {
  const message = cause instanceof ApiError ? cause.body?.message : undefined;
  return typeof message === "string" && message.trim() ? message.trim() : fallback;
}

/** 오늘 내가 보낸 답장 수(서버가 준 userTurnCount, 옛 응답이면 USER 턴 수) */
export function userTurnsOf(session: NpcMissionSession): number {
  return session.userTurnCount ?? session.turns.filter((turn) => turn.speaker === "USER").length;
}

/** 하루에 한 이웃과 나누는 내 답장 수(서버가 maxUserTurns를 주지 않는 옛 응답의 기본값) */
export const DEFAULT_MAX_USER_TURNS = 3;

/**
 * 서버의 작별 신호 또는 오늘의 답장 수로 대화 종료를 판별한다.
 * 서버가 준 userTurnCount·maxUserTurns를 먼저 쓰고, 옛 응답에서는 USER 턴 수와 기본 3턴으로 판단한다.
 */
export function isNpcConversationFinished(session: NpcMissionSession | null): boolean {
  if (!session) return false;
  const used = session.userTurnCount ?? session.turns.filter((turn) => turn.speaker === "USER").length;
  return session.conversationEnded === true || used >= Math.min(4, session.maxUserTurns ?? DEFAULT_MAX_USER_TURNS);
}

/** 이웃에게 선물을 건넬 수 있게 되는 우정 레벨 */
const GIFT_MIN_FRIENDSHIP_LEVEL = 2;

/** 오늘 선물을 건넬 수 있는지: 우정 Lv.2 이상(우정 정보가 없으면 아직 아님)이고 오늘 건네지 않았을 때(옛 서버 응답처럼 필드가 없으면 건넬 수 있는 것으로 본다) */
export function canOfferGift(session: NpcMissionSession): boolean {
  return (session.friendship?.level ?? 0) >= GIFT_MIN_FRIENDSHIP_LEVEL && session.giftGivenToday !== true;
}
