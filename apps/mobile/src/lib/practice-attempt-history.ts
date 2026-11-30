import type { Feedback } from "./types";

// 도장 카드에서 찍힌 차수를 누르면 그때 쓴 답과 피드백을 다시 본다. 그 차수들의 기록이다.
// 기기에 저장하지 않고 앱이 켜져 있는 동안만 둔다. 피드백 응답은 커서, 차수마다 기기 저장소(SecureStore)에 쌓으면
// 저장 크기가 빠르게 커진다. 앱을 다시 켜서 이어 쓰면 마지막 차수(저장된 피드백 상태)만 다시 볼 수 있다.

export type PracticeAttemptRecord = {
  attemptNo: number;
  answer: string;
  feedback: Feedback;
};

const MAX_SESSIONS = 5;
const historyBySession = new Map<string, PracticeAttemptRecord[]>();

export function recordPracticeAttempt(record: PracticeAttemptRecord) {
  const sessionId = record.feedback.sessionId;
  if (!sessionId) {
    return;
  }

  const current = historyBySession.get(sessionId) ?? [];
  const next = [...current.filter((item) => item.attemptNo !== record.attemptNo), record].sort(
    (left, right) => left.attemptNo - right.attemptNo
  );
  historyBySession.delete(sessionId);
  historyBySession.set(sessionId, next);

  // 오래된 세션부터 버린다(Map은 넣은 순서를 지킨다)
  while (historyBySession.size > MAX_SESSIONS) {
    const oldest = historyBySession.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    historyBySession.delete(oldest);
  }
}

export function getPracticeAttempts(sessionId: string | null | undefined): PracticeAttemptRecord[] {
  if (!sessionId) {
    return [];
  }
  return historyBySession.get(sessionId) ?? [];
}

export function clearPracticeAttemptHistory() {
  historyBySession.clear();
}
