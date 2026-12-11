import type { PracticeFeedbackState } from "@/lib/practice-feedback-state";
import type { WritingDraft } from "@/lib/types";

// 다시 쓰기 칸을 무엇으로 채워 여는지. 서버가 clearInput을 주면(뼈대 붕괴·주제 이탈) 빈 칸에서 시작하고,
// 직전 답은 위 지난 답 카드에서만 참고한다. 필드가 없는 옛 응답은 직전 답을 채운다.

function startsEmpty(state: PracticeFeedbackState) {
  return state.feedback.rewriteWorkspace?.clearInput === true;
}

/** 다시 쓰기 칸의 처음 글이자 임시저장 기준 시드 */
export function rewriteSeedOf(state: PracticeFeedbackState) {
  return startsEmpty(state) ? "" : state.answer ?? state.feedback.rewriteWorkspace?.seedText ?? "";
}

/**
 * 다시 쓰기 초안에서 되살릴 글. 다시 쓰기 글이 비면 초안의 answer(직전 답)로 대신하지만,
 * 빈 칸에서 시작하는 피드백이면 직전 답을 다시 채우지 않는다(웹은 빈 rewrite 초안도 저장한다).
 */
export function restoredRewriteText(draft: WritingDraft, state: PracticeFeedbackState | null) {
  return draft.rewrite || (state && startsEmpty(state) ? "" : draft.answer);
}
