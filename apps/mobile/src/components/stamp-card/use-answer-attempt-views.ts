import { useEffect, useMemo, useState } from "react";
import { pickFirstNonEmpty, trimText } from "@/components/practice-feedback/feedback-helpers";
import { getAnswerHistory } from "@/lib/api";
import type { PracticeAttemptRecord } from "@/lib/practice-attempt-history";
import type { HistoryAttempt, PreviousMissionResult } from "@/lib/types";

/** 도장 카드의 'N차에 쓴 답' 묶음이 한 차수에 보이는 것 */
export type AnswerAttemptView = {
  attemptNo: number;
  answer: string;
  answerKo: string;
  previousMissionResult: PreviousMissionResult | null;
  strength: string;
};

export function attemptViewFromRecord(record: PracticeAttemptRecord): AnswerAttemptView {
  const { feedback } = record;
  return {
    attemptNo: record.attemptNo,
    answer: record.answer,
    answerKo: pickFirstNonEmpty(feedback.answerKo, feedback.visibleFeedback?.answerKo),
    previousMissionResult: feedback.previousMissionResult ?? feedback.visibleFeedback?.previousMissionResult ?? null,
    strength: pickFirstNonEmpty(feedback.visibleFeedback?.strength, feedback.strengths?.[0])
  };
}

function attemptViewFromHistory(attempt: HistoryAttempt): AnswerAttemptView {
  return {
    attemptNo: attempt.attemptNo,
    answer: attempt.answerText,
    answerKo: trimText(attempt.visibleFeedback?.answerKo),
    previousMissionResult: attempt.visibleFeedback?.previousMissionResult ?? null,
    strength: trimText(attempt.visibleFeedback?.strength)
  };
}

/**
 * 1차부터 지금(latest)까지 제출한 차수 중 화면에서 넘겨 볼 수 있는 차수를 차수 순으로 준다.
 * 앱이 켜져 있는 동안의 기록(practice-attempt-history)을 먼저 쓰고, 그 기록에 없는 차수는 로그인 사용자면
 * 작문 기록 API에서 이 세션의 차수를 한 번 받아 채운다. 게스트는 기기 기록만 쓴다. 어디에도 없는 차수는 빠진다.
 */
export function useAnswerAttemptViews({
  sessionId,
  latest,
  records,
  isSignedIn
}: {
  sessionId: string | null | undefined;
  latest: AnswerAttemptView | null;
  records: PracticeAttemptRecord[];
  isSignedIn: boolean;
}): AnswerAttemptView[] {
  const latestAttemptNo = latest?.attemptNo ?? 0;
  const missingEarlierAttempt = useMemo(() => {
    for (let attempt = 1; attempt < latestAttemptNo; attempt += 1) {
      if (!records.some((record) => record.attemptNo === attempt)) {
        return true;
      }
    }
    return false;
  }, [latestAttemptNo, records]);

  const [historyAttempts, setHistoryAttempts] = useState<{ sessionId: string; attempts: HistoryAttempt[] } | null>(
    null
  );
  const shouldLoadHistory =
    isSignedIn && Boolean(sessionId) && missingEarlierAttempt && historyAttempts?.sessionId !== sessionId;

  useEffect(() => {
    if (!shouldLoadHistory || !sessionId) {
      return;
    }
    let cancelled = false;
    Promise.resolve()
      .then(() => getAnswerHistory())
      .then((sessions) => {
        if (cancelled) {
          return;
        }
        const session = sessions.find((item) => item.sessionId === sessionId);
        setHistoryAttempts({ sessionId, attempts: session?.attempts ?? [] });
      })
      .catch(() => {
        // 기록을 받지 못하면 그 차수들은 넘길 수 없는 채로 둔다. 다시 시도는 세션이 바뀔 때 한다.
        if (!cancelled) {
          setHistoryAttempts({ sessionId, attempts: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, shouldLoadHistory]);

  return useMemo(() => {
    if (!latest || latestAttemptNo <= 0) {
      return [];
    }
    const byAttempt = new Map<number, AnswerAttemptView>();
    if (historyAttempts && historyAttempts.sessionId === sessionId) {
      for (const attempt of historyAttempts.attempts) {
        byAttempt.set(attempt.attemptNo, attemptViewFromHistory(attempt));
      }
    }
    for (const record of records) {
      byAttempt.set(record.attemptNo, attemptViewFromRecord(record));
    }
    byAttempt.set(latestAttemptNo, latest);
    return [...byAttempt.values()]
      .filter((view) => view.attemptNo >= 1 && view.attemptNo <= latestAttemptNo && trimText(view.answer))
      .sort((left, right) => left.attemptNo - right.attemptNo);
  }, [historyAttempts, latest, latestAttemptNo, records, sessionId]);
}
