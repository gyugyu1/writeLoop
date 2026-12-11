import type { LanguageRevealContext } from "./types";

// 다시 쓰기 전에 눌러서 연 고친 표현을 피드백 차수별로 기억해 다음 제출에 싣는다. 새 피드백은 차수가 달라 처음부터 시작한다.
// 처음부터 화면에 보이는 교정은 넣지 않는다. 화면을 나갔다 돌아와도 남도록 화면 상태가 아니라 여기에 둔다.

type FeedbackKey = { sessionId: string; attemptNo: number };

export type LanguageReveal = { fullSentence?: boolean; indexes?: number[] };

const reveals = new Map<string, { fullSentence: boolean; indexes: Set<number> }>();

function keyOf({ sessionId, attemptNo }: FeedbackKey) {
  return `${sessionId}:${attemptNo}`;
}

export function recordLanguageReveal(feedback: FeedbackKey, { fullSentence = false, indexes = [] }: LanguageReveal) {
  if (!fullSentence && indexes.length === 0) {
    return;
  }
  const current = reveals.get(keyOf(feedback)) ?? { fullSentence: false, indexes: new Set<number>() };
  current.fullSentence ||= fullSentence;
  indexes.forEach((index) => current.indexes.add(index));
  reveals.set(keyOf(feedback), current);
}

export function getLanguageRevealContext(feedback: FeedbackKey): LanguageRevealContext | undefined {
  const current = reveals.get(keyOf(feedback));
  return current
    ? {
        fullSentenceRevealed: current.fullSentence,
        revealedCorrectionIndexes: [...current.indexes].sort((a, b) => a - b)
      }
    : undefined;
}

export function clearLanguageReveals() {
  reveals.clear();
}
