import type { LanguageRevealContext } from "./types";

// 학습자가 열어 본 정답은 현재 피드백 차수의 본문·도장 창·제출 요청에서 공유한다.
// 차수별로 기억해 같은 피드백 화면을 다시 열었을 때도 제출 전 열람을 이어 간다.

export type LanguageRevealFeedbackKey = { sessionId: string; attemptNo: number };

export type LanguageReveal = { fullSentence?: boolean; indexes?: number[] };

const reveals = new Map<string, LanguageRevealContext>();
const listeners = new Set<() => void>();

function keyOf({ sessionId, attemptNo }: LanguageRevealFeedbackKey) {
  return `${sessionId}:${attemptNo}`;
}

export function mergeLanguageReveal(
  current: LanguageRevealContext | undefined,
  { fullSentence = false, indexes = [] }: LanguageReveal
): LanguageRevealContext {
  return {
    fullSentenceRevealed: fullSentence || Boolean(current?.fullSentenceRevealed),
    revealedCorrectionIndexes: [...new Set([...(current?.revealedCorrectionIndexes ?? []), ...indexes])]
      .sort((a, b) => a - b)
  };
}

export function subscribeToLanguageReveals(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function recordLanguageReveal(feedback: LanguageRevealFeedbackKey, reveal: LanguageReveal) {
  if (!reveal.fullSentence && !reveal.indexes?.length) {
    return;
  }
  const key = keyOf(feedback);
  reveals.set(key, mergeLanguageReveal(reveals.get(key), reveal));
  listeners.forEach((listener) => listener());
}

export function getLanguageRevealContext(feedback: LanguageRevealFeedbackKey): LanguageRevealContext | undefined {
  return reveals.get(keyOf(feedback));
}

export function clearLanguageReveal(feedback: LanguageRevealFeedbackKey) {
  if (reveals.delete(keyOf(feedback))) {
    listeners.forEach((listener) => listener());
  }
}

export function clearLanguageReveals() {
  reveals.clear();
  listeners.forEach((listener) => listener());
}
