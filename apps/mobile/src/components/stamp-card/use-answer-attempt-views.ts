import { useEffect, useMemo, useRef, useState } from "react";
import { trimText } from "@/components/practice-feedback/feedback-helpers";
import { getAnswerHistorySession } from "@/lib/api";
import {
  attemptViewOf,
  loadStoredAttemptViews,
  practiceAccountSessionKey,
  type AnswerAttemptView,
  type PracticeAttemptRecord
} from "@/lib/practice-attempt-history";
import type { HistoryAttempt } from "@/lib/types";

export type { AnswerAttemptView } from "@/lib/practice-attempt-history";

function attemptViewFromHistory(attempt: HistoryAttempt): AnswerAttemptView {
  return {
    attemptNo: attempt.attemptNo,
    answer: attempt.answerText,
    answerKo: trimText(attempt.visibleFeedback?.answerKo),
    previousMissionResult: attempt.visibleFeedback?.previousMissionResult ?? null,
    strength: trimText(attempt.visibleFeedback?.strength)
  };
}

type Loaded<T> = { sessionId: string; value: T; failed?: boolean };

/**
 * 1차부터 지금(latest)까지 제출한 차수 중 화면에서 넘겨 볼 수 있는 차수를 차수 순으로 준다.
 * 기기 기록(앱을 다시 켜도 남는 작은 값)과 앱이 켜져 있는 동안의 기록을 먼저 쓰고, 둘 다에 없는 차수는
 * 이 세션 하나의 작문 기록을 받아 채운다. 어디에도 없는 차수는 빠진다(다른 차수의 글로 대신하지 않는다).
 * 작문 기록을 받지 못하면 화면에 다시 들어올 때(포커스) 한 번 더 받는다.
 */
export function useAnswerAttemptViews({
  accountSession,
  sessionId,
  latest,
  records,
  isSignedIn,
  isFocused
}: {
  accountSession: string;
  sessionId: string | null | undefined;
  latest: AnswerAttemptView | null;
  records: PracticeAttemptRecord[];
  isSignedIn: boolean;
  isFocused: boolean;
}): AnswerAttemptView[] {
  const latestAttemptNo = latest?.attemptNo ?? 0;
  const [stored, setStored] = useState<Loaded<AnswerAttemptView[]> | null>(null);
  const [history, setHistory] = useState<Loaded<HistoryAttempt[]> | null>(null);
  const storedForSession = stored && stored.sessionId === sessionId ? stored.value : null;

  useEffect(() => {
    if (!sessionId || practiceAccountSessionKey() !== accountSession) {
      return;
    }
    let cancelled = false;
    loadStoredAttemptViews(sessionId)
      .catch(() => [] as AnswerAttemptView[])
      .then((views) => {
        if (!cancelled && practiceAccountSessionKey() === accountSession) {
          setStored({ sessionId, value: views });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accountSession, sessionId]);

  const missingEarlierAttempt = useMemo(() => {
    if (!storedForSession) {
      return false;
    }
    for (let attempt = 1; attempt < latestAttemptNo; attempt += 1) {
      const known =
        records.some((record) => record.attemptNo === attempt) ||
        storedForSession.some((view) => view.attemptNo === attempt);
      if (!known) {
        return true;
      }
    }
    return false;
  }, [latestAttemptNo, records, storedForSession]);

  const shouldLoadHistory =
    isSignedIn && Boolean(sessionId) && missingEarlierAttempt && history?.sessionId !== sessionId;

  useEffect(() => {
    if (!shouldLoadHistory || !sessionId) {
      return;
    }
    let cancelled = false;
    Promise.resolve()
      .then(() => practiceAccountSessionKey() === accountSession ? getAnswerHistorySession(sessionId) : null)
      .then((session) => {
        if (!cancelled && practiceAccountSessionKey() === accountSession) {
          setHistory({ sessionId, value: session?.attempts ?? [] });
        }
      })
      .catch(() => {
        // 받지 못하면 그 차수들은 넘길 수 없는 채로 두고, 화면에 다시 들어올 때 다시 받는다
        if (!cancelled && practiceAccountSessionKey() === accountSession) {
          setHistory({ sessionId, value: [], failed: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accountSession, sessionId, shouldLoadHistory]);

  const wasFocusedRef = useRef(isFocused);
  useEffect(() => {
    if (isFocused && !wasFocusedRef.current) {
      setHistory((current) => (current?.failed ? null : current));
    }
    wasFocusedRef.current = isFocused;
  }, [isFocused]);

  return useMemo(() => {
    if (!latest || latestAttemptNo <= 0) {
      return [];
    }
    const byAttempt = new Map<number, AnswerAttemptView>();
    if (history && history.sessionId === sessionId) {
      for (const attempt of history.value) {
        byAttempt.set(attempt.attemptNo, attemptViewFromHistory(attempt));
      }
    }
    for (const view of storedForSession ?? []) {
      byAttempt.set(view.attemptNo, view);
    }
    for (const record of records) {
      byAttempt.set(record.attemptNo, attemptViewOf(record.attemptNo, record.answer, record.feedback));
    }
    byAttempt.set(latestAttemptNo, latest);
    return [...byAttempt.values()]
      .filter((view) => view.attemptNo >= 1 && view.attemptNo <= latestAttemptNo && trimText(view.answer))
      .sort((left, right) => left.attemptNo - right.attemptNo);
  }, [history, latest, latestAttemptNo, records, sessionId, storedForSession]);
}
