import AsyncStorage from "@react-native-async-storage/async-storage";
import { currentAuthGeneration, currentAuthSignal } from "./auth-expiry";
import { activeStorageOwnerScopeNow, GUEST_STORAGE_OWNER_SCOPE } from "./storage-owner";
import type { Feedback, PreviousMissionResult } from "./types";

// 도장 카드에서 찍힌 차수를 누르면 그때 쓴 답과 피드백을 다시 본다. 그 차수들의 기록이다.
// 피드백 응답 전체는 커서 기기에 저장하지 않고 앱이 켜져 있는 동안만 둔다(메모리 기록).
// 대신 'N차에 쓴 답' 묶음의 차수 넘기기에 필요한 작은 값(AnswerAttemptView)만 로그인 계정·세션별로 기기(AsyncStorage)에
// 남겨, 앱을 다시 켠 뒤에도 1차부터 지금까지의 답을 오갈 수 있게 한다(기기 기록). 모바일은 로그인해야 쓸 수 있어
// (2026-11-30 사용자 결정) 게스트 기록은 남기지도 읽지도 않는다.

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
type SessionsById = Map<string, PracticeAttemptRecord[]>;
// 전체 피드백은 현재 인증 세대 안에서만 보관한다. 재로그인하면 차수 요약은 계정별 기기 키에서 복원한다.
const memoryByAuthSession = new WeakMap<AbortSignal, Map<string, SessionsById>>();

function attemptOwnerScope() {
  return activeStorageOwnerScopeNow() ?? GUEST_STORAGE_OWNER_SCOPE;
}

/** 같은 계정으로 다시 로그인해도 이전 화면의 비동기 결과를 구분한다. */
export function practiceAccountSessionKey() {
  return `${currentAuthGeneration()}/${attemptOwnerScope()}`;
}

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

  const ownerScope = attemptOwnerScope();
  const authSession = currentAuthSignal();
  const historyByOwner = memoryByAuthSession.get(authSession) ?? new Map<string, SessionsById>();
  memoryByAuthSession.set(authSession, historyByOwner);
  const historyBySession = historyByOwner.get(ownerScope) ?? new Map<string, PracticeAttemptRecord[]>();
  historyByOwner.set(ownerScope, historyBySession);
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

  if (ownerScope !== GUEST_STORAGE_OWNER_SCOPE) {
    void storeAttemptView(ownerScope, sessionId, attemptViewOf(record.attemptNo, record.answer, record.feedback));
  }
}

export function getPracticeAttempts(sessionId: string | null | undefined): PracticeAttemptRecord[] {
  if (!sessionId) {
    return [];
  }
  return memoryByAuthSession.get(currentAuthSignal())?.get(attemptOwnerScope())?.get(sessionId) ?? [];
}

/** 메모리 기록만 비운다(질문을 마치거나 다른 질문으로 갈 때). 기기 기록은 세션별로 남아 상한에서 정리된다 */
export function clearPracticeAttemptHistory() {
  memoryByAuthSession.get(currentAuthSignal())?.delete(attemptOwnerScope());
}

// ---------- 기기 기록 ----------

// 계정마다 따로 둔다: writeloop_practice_attempt_views.user:<id>
const STORED_ATTEMPTS_KEY_PREFIX = "writeloop_practice_attempt_views";
/** 계정 하나가 기기에 남기는 세션 수. 넘치면 가장 오래 손대지 않은 세션부터 지운다 */
export const MAX_STORED_SESSIONS = 10;
/** 계정 하나의 저장 값 글자 수 상한. 넘치면 오래된 세션부터, 세션 하나만 남으면 그 세션의 앞 차수부터 지운다 */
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
    // 다른 계정이 남긴 기록은 쓰지 않는다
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

function storeAttemptView(ownerScope: string, sessionId: string, view: AnswerAttemptView) {
  return enqueue(async () => {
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

/** 기기에 남긴 이 세션의 차수들(차수 순). 없거나 읽지 못했거나 로그인하지 않았으면 빈 목록 */
export async function loadStoredAttemptViews(sessionId: string): Promise<AnswerAttemptView[]> {
  const ownerScope = attemptOwnerScope();
  const accountSession = practiceAccountSessionKey();
  await storeQueue;
  if (ownerScope === GUEST_STORAGE_OWNER_SCOPE || practiceAccountSessionKey() !== accountSession) {
    return [];
  }
  const read = await readStoredSessions(ownerScope);
  if (!read.ok || practiceAccountSessionKey() !== accountSession) return [];
  return read.sessions.find((session) => session.sessionId === sessionId)?.attempts ?? [];
}
