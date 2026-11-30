import AsyncStorage from "@react-native-async-storage/async-storage";
import { GUEST_STORAGE_OWNER_SCOPE, getActiveStorageOwnerScope, isGuestStorageOwnerScope } from "./storage-owner";
import type { Feedback, PreviousMissionResult } from "./types";

// 도장 카드에서 찍힌 차수를 누르면 그때 쓴 답과 피드백을 다시 본다. 그 차수들의 기록이다.
// 피드백 응답 전체는 커서 기기에 저장하지 않고 앱이 켜져 있는 동안만 둔다(메모리 기록).
// 대신 'N차에 쓴 답' 묶음의 차수 넘기기에 필요한 작은 값(AnswerAttemptView)만 세션별로 기기(AsyncStorage)에 남겨,
// 앱을 다시 켠 뒤에도 1차부터 지금까지의 답을 오갈 수 있게 한다(기기 기록).

export type PracticeAttemptRecord = {
  attemptNo: number;
  answer: string;
  feedback: Feedback;
};

/** 도장 카드의 'N차에 쓴 답' 묶음이 한 차수에 보이는 것. 기기에 남기는 값이기도 하다 */
export type AnswerAttemptView = {
  attemptNo: number;
  answer: string;
  answerKo: string;
  previousMissionResult: PreviousMissionResult | null;
  strength: string;
};

const MAX_SESSIONS = 5;
const historyBySession = new Map<string, PracticeAttemptRecord[]>();

function firstNonEmpty(...values: (string | null | undefined)[]) {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) {
      return trimmed;
    }
  }
  return "";
}

export function attemptViewOf(attemptNo: number, answer: string, feedback: Feedback): AnswerAttemptView {
  return {
    attemptNo,
    answer,
    answerKo: firstNonEmpty(feedback.answerKo, feedback.visibleFeedback?.answerKo),
    previousMissionResult: feedback.previousMissionResult ?? feedback.visibleFeedback?.previousMissionResult ?? null,
    strength: firstNonEmpty(feedback.visibleFeedback?.strength, feedback.strengths?.[0])
  };
}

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

  void storeAttemptView(sessionId, attemptViewOf(record.attemptNo, record.answer, record.feedback));
}

export function getPracticeAttempts(sessionId: string | null | undefined): PracticeAttemptRecord[] {
  if (!sessionId) {
    return [];
  }
  return historyBySession.get(sessionId) ?? [];
}

/** 메모리 기록만 비운다(질문을 마치거나 다른 질문으로 갈 때). 기기 기록은 세션별로 남아 상한에서 정리된다 */
export function clearPracticeAttemptHistory() {
  historyBySession.clear();
}

// ---------- 기기 기록 ----------

// 주인(게스트, 계정)마다 따로 둔다: writeloop_practice_attempt_views.<주인 범위>
const STORED_ATTEMPTS_KEY_PREFIX = "writeloop_practice_attempt_views";
/** 주인 하나가 기기에 남기는 세션 수. 넘치면 가장 오래 손대지 않은 세션부터 지운다 */
export const MAX_STORED_SESSIONS = 10;
/** 주인 하나의 저장 값 글자 수 상한. 넘치면 오래된 세션부터, 세션 하나만 남으면 그 세션의 앞 차수부터 지운다 */
export const MAX_STORED_CHARS = 64 * 1024;

type StoredSession = { sessionId: string; attempts: AnswerAttemptView[] };
type StoredAttempts = { ownerScope: string; sessions: StoredSession[] };
/** 읽기 결과. 저장소를 읽지 못했으면(ok: false) 그 값을 덮어쓰지 않는다 */
type ReadResult = { ok: true; sessions: StoredSession[] } | { ok: false };

// 읽고 고쳐 쓰는 저장이 서로 겹치지 않게 차례로 한다
let storeQueue: Promise<unknown> = Promise.resolve();
// 저장소를 읽지 못해 아직 쓰지 못한 차수. 주인·세션별로 두고 다음 저장 때 함께 쓴다(앱을 끄면 사라진다)
const pendingViews = new Map<string, Map<string, AnswerAttemptView[]>>();

function storageKey(ownerScope: string) {
  return `${STORED_ATTEMPTS_KEY_PREFIX}.${ownerScope}`;
}

function isAttemptView(value: unknown): value is AnswerAttemptView {
  const item = value as AnswerAttemptView | null;
  return Boolean(item) && typeof item?.attemptNo === "number" && typeof item?.answer === "string";
}

function parseSessions(raw: string, ownerScope: string): StoredSession[] {
  try {
    const parsed = JSON.parse(raw) as StoredAttempts;
    // 다른 계정(또는 게스트)이 남긴 기록은 쓰지 않는다
    if (parsed?.ownerScope !== ownerScope || !Array.isArray(parsed.sessions)) {
      return [];
    }
    return parsed.sessions
      .filter((session) => typeof session?.sessionId === "string" && Array.isArray(session.attempts))
      .map((session) => ({
        sessionId: session.sessionId,
        attempts: session.attempts.filter(isAttemptView).map((item) => ({
          attemptNo: item.attemptNo,
          answer: item.answer,
          answerKo: typeof item.answerKo === "string" ? item.answerKo : "",
          previousMissionResult: item.previousMissionResult ?? null,
          strength: typeof item.strength === "string" ? item.strength : ""
        }))
      }));
  } catch {
    // 깨진 값은 쓸 수 없으니 빈 기록으로 보고 다음 저장에서 새로 쓴다
    return [];
  }
}

async function readStoredSessions(ownerScope: string): Promise<ReadResult> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(storageKey(ownerScope));
  } catch {
    return { ok: false };
  }
  return { ok: true, sessions: raw ? parseSessions(raw, ownerScope) : [] };
}

function fitWithinLimits(ownerScope: string, sessions: StoredSession[]): string {
  const kept = sessions.slice(-MAX_STORED_SESSIONS).map((session) => ({ ...session, attempts: [...session.attempts] }));
  let serialized = JSON.stringify({ ownerScope, sessions: kept } satisfies StoredAttempts);
  while (serialized.length > MAX_STORED_CHARS && kept.length > 0) {
    if (kept.length > 1) {
      kept.shift();
    } else if (kept[0].attempts.length > 1) {
      kept[0].attempts.shift();
    } else {
      kept.shift();
    }
    serialized = JSON.stringify({ ownerScope, sessions: kept } satisfies StoredAttempts);
  }
  return serialized;
}

/** 세션의 차수 목록에 views를 합친다(같은 차수는 views가 이긴다). 그 세션을 맨 뒤(가장 최근)로 옮긴다 */
function mergeSession(sessions: StoredSession[], sessionId: string, views: AnswerAttemptView[]): StoredSession[] {
  const byAttempt = new Map<number, AnswerAttemptView>();
  for (const view of sessions.find((session) => session.sessionId === sessionId)?.attempts ?? []) {
    byAttempt.set(view.attemptNo, view);
  }
  for (const view of views) {
    byAttempt.set(view.attemptNo, view);
  }
  const attempts = [...byAttempt.values()].sort((left, right) => left.attemptNo - right.attemptNo);
  return [...sessions.filter((session) => session.sessionId !== sessionId), { sessionId, attempts }];
}

function enqueue(task: () => Promise<void>) {
  const run = storeQueue.then(task);
  storeQueue = run.catch(() => undefined);
  return storeQueue;
}

function addPending(ownerScope: string, sessionId: string, views: AnswerAttemptView[]) {
  const bySession = pendingViews.get(ownerScope) ?? new Map<string, AnswerAttemptView[]>();
  bySession.set(sessionId, [...(bySession.get(sessionId) ?? []), ...views]);
  pendingViews.set(ownerScope, bySession);
}

function storeAttemptView(sessionId: string, view: AnswerAttemptView) {
  return enqueue(async () => {
    const ownerScope = await getActiveStorageOwnerScope();
    addPending(ownerScope, sessionId, [view]);
    const read = await readStoredSessions(ownerScope);
    if (!read.ok) {
      // 읽지 못한 채 쓰면 이미 남긴 차수를 지운다. 이번 차수는 메모리에 두고 다음 저장에서 다시 쓴다
      return;
    }
    let next = read.sessions;
    for (const [pendingSessionId, views] of pendingViews.get(ownerScope) ?? []) {
      next = mergeSession(next, pendingSessionId, views);
    }
    await AsyncStorage.setItem(storageKey(ownerScope), fitWithinLimits(ownerScope, next));
    pendingViews.delete(ownerScope);
  });
}

/**
 * 게스트로 쓰던 이어 쓰기 상태를 로그인 계정이 이어받을 때(practice-feedback-state의 "claim") 그 세션의 차수 기록도
 * 게스트 기록에서 지금 계정 기록으로 옮긴다. 이어받지 않은 다른 게스트 세션은 게스트 기록에 그대로 둔다.
 */
export function claimGuestAttemptSession(sessionId: string | null | undefined) {
  if (!sessionId) {
    return Promise.resolve();
  }
  return enqueue(async () => {
    const ownerScope = await getActiveStorageOwnerScope();
    if (isGuestStorageOwnerScope(ownerScope)) {
      return;
    }
    const guest = await readStoredSessions(GUEST_STORAGE_OWNER_SCOPE);
    const claimed = guest.ok ? guest.sessions.find((session) => session.sessionId === sessionId) : undefined;
    if (!guest.ok || !claimed) {
      return;
    }
    const mine = await readStoredSessions(ownerScope);
    if (!mine.ok) {
      return;
    }
    // 계정에 이미 같은 차수가 있으면 계정 것을 둔다
    const mineAttempts = mine.sessions.find((session) => session.sessionId === sessionId)?.attempts ?? [];
    const merged = mergeSession(mine.sessions, sessionId, [
      ...claimed.attempts.filter((view) => !mineAttempts.some((item) => item.attemptNo === view.attemptNo)),
      ...mineAttempts
    ]);
    // 계정 기록을 먼저 쓰고 게스트 기록에서 뺀다(중간에 멈추면 잃지 않고 두 곳에 겹쳐 남는다)
    await AsyncStorage.setItem(storageKey(ownerScope), fitWithinLimits(ownerScope, merged));
    await AsyncStorage.setItem(
      storageKey(GUEST_STORAGE_OWNER_SCOPE),
      fitWithinLimits(
        GUEST_STORAGE_OWNER_SCOPE,
        guest.sessions.filter((session) => session.sessionId !== sessionId)
      )
    );
  });
}

/** 기기에 남긴 이 세션의 차수들(차수 순). 없거나 읽지 못하면 빈 목록 */
export async function loadStoredAttemptViews(sessionId: string): Promise<AnswerAttemptView[]> {
  await storeQueue;
  const ownerScope = await getActiveStorageOwnerScope();
  const read = await readStoredSessions(ownerScope);
  return read.ok ? (read.sessions.find((session) => session.sessionId === sessionId)?.attempts ?? []) : [];
}
