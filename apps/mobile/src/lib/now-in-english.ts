import { currentConfirmedOwner, currentOwner, isCurrentOwner, type SessionStorageOwner } from "./storage-owner";
import type {
  LoopPointsReward,
  NowInEnglishCoachFeedbackResponse,
  ReviewContext,
  SavedExpressionPractice
} from "./types";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createNowInEnglishEntry,
  getNowInEnglishEntries,
  syncNowInEnglishEntries
} from "./api";

import { toDateKey } from "./notification-time";
import { recordNowEntry, clearReflectionDate, clearAccountReflections } from "./notification-scheduler";
export { NOW_IN_ENGLISH_NOTIFICATION_BODY, REFLECTION_NOTIFICATION_FEATURE } from "./notification-time";
export type { NowInEnglishQuietHours, NowInEnglishIntervalHours, NowInEnglishScheduleMode, NowInEnglishReminderSettings } from "./notification-time";

const ENTRIES_KEY = "writeloop:now-in-english:entries:v1";
const ENTRIES_OWNER_KEY = "writeloop:now-in-english:entries-owner:v1";
const PENDING_SYNC_ENTRY_IDS_KEY = "writeloop:now-in-english:pending-sync-entry-ids:v1";
const AI_REFLECTIONS_KEY = "writeloop:now-in-english:ai-reflections:v1";
const MAX_STORED_ENTRIES = 120;
const MAX_STORED_AI_REFLECTIONS = 30;
const MAX_ENTRY_LENGTH = 500;
export type NowInEnglishEntry = {
  id: string;
  text: string;
  polishedFromEntryId?: string | null;
  polishedFromText?: string | null;
  createdAt: string;
  dateKey: string;
  /** 서버에 새로 저장했을 때의 룹 적립 결과(저장 응답에만 있고 기기에는 기억하지 않는다). */
  loopPoints?: LoopPointsReward | null;
  /** 이번 저장에서 직접 써낸 저장 표현(저장 응답에만 있고 기기에는 기억하지 않는다). */
  savedExpressionPractice?: SavedExpressionPractice | null;
  /** 이 문장이 받은 즉시 코치 피드백. 문장이 바뀌면 버린다. */
  coachFeedback?: NowInEnglishCoachFeedbackResponse | null;
};

export type NowInEnglishAiReflectionExpression = {
  expression: string;
  meaningKo: string;
  usageTip: string;
  example: string;
};

export type NowInEnglishAiReflection = {
  dateKey: string;
  entryCount: number;
  entrySignature: string;
  headlineKo: string;
  summaryKo: string;
  highlightsKo: string[];
  patternKo: string;
  gentleCorrectionKo: string;
  nextActionKo: string;
  nextActionExampleEn: string;
  expressions: NowInEnglishAiReflectionExpression[];
  closingKo: string;
  createdAt: string;
};

export type NowInEnglishSummary = {
  entries: NowInEnglishEntry[];
  todayEntries: NowInEnglishEntry[];
  todayCount: number;
};

export function getNowInEnglishDateKey(value = new Date()) {
  return toDateKey(value);
}

export function getNowInEnglishRelativeDateKey(offsetDays: number) {
  return toDateKey(new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000));
}

export function formatNowInEnglishDateLabel(dateKey: string) {
  const todayKey = getNowInEnglishDateKey();
  const yesterdayKey = getNowInEnglishRelativeDateKey(-1);
  if (dateKey === todayKey) {
    return "오늘";
  }
  if (dateKey === yesterdayKey) {
    return "어제";
  }

  const date = new Date(`${dateKey}T00:00:00+09:00`);
  if (Number.isNaN(date.getTime())) {
    return dateKey;
  }

  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
    timeZone: "Asia/Seoul"
  }).format(date);
}

function createEntryId() {
  return `now-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeEntryText(text: string) {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_ENTRY_LENGTH);
}

export function isUnchangedNowInEnglishRevision(text: string, polishedFromText: string) {
  return normalizeEntryText(text) === normalizeEntryText(polishedFromText);
}

function isNowInEnglishEntry(value: unknown): value is NowInEnglishEntry {
  if (!value || typeof value !== "object") {
    return false;
  }

  const entry = value as Partial<NowInEnglishEntry>;
  return (
    typeof entry.id === "string" &&
    typeof entry.text === "string" &&
    typeof entry.createdAt === "string" &&
    typeof entry.dateKey === "string"
  );
}

function isNowInEnglishAiReflectionExpression(
  value: unknown
): value is NowInEnglishAiReflectionExpression {
  if (!value || typeof value !== "object") {
    return false;
  }

  const expression = value as Partial<NowInEnglishAiReflectionExpression>;
  return (
    typeof expression.expression === "string" &&
    typeof expression.meaningKo === "string" &&
    typeof expression.usageTip === "string" &&
    typeof expression.example === "string"
  );
}

function isNowInEnglishAiReflection(value: unknown): value is NowInEnglishAiReflection {
  if (!value || typeof value !== "object") {
    return false;
  }

  const reflection = value as Partial<NowInEnglishAiReflection>;
  return (
    typeof reflection.dateKey === "string" &&
    typeof reflection.entryCount === "number" &&
    typeof reflection.entrySignature === "string" &&
    typeof reflection.headlineKo === "string" &&
    typeof reflection.summaryKo === "string" &&
    Array.isArray(reflection.highlightsKo) &&
    reflection.highlightsKo.every((item) => typeof item === "string") &&
    typeof reflection.patternKo === "string" &&
    typeof reflection.gentleCorrectionKo === "string" &&
    typeof reflection.nextActionKo === "string" &&
    typeof reflection.nextActionExampleEn === "string" &&
    Array.isArray(reflection.expressions) &&
    reflection.expressions.every(isNowInEnglishAiReflectionExpression) &&
    typeof reflection.closingKo === "string" &&
    typeof reflection.createdAt === "string"
  );
}

const COACH_FEEDBACK_FIELDS = [
  "originalText", "headlineKo", "praiseKo", "suggestionEn", "suggestionTranslationKo",
  "suggestionKo", "nextQuestionKo", "expression", "expressionMeaningKo", "expressionExampleEn"
] as const;

// 캐시의 코치 피드백이 깨졌으면 피드백만 버리고 문장은 살린다.
function dropBrokenCoachFeedback(entry: NowInEnglishEntry): NowInEnglishEntry {
  const feedback = entry.coachFeedback as Partial<Record<string, unknown>> | null | undefined;
  if (feedback === undefined) return entry;
  if (feedback && COACH_FEEDBACK_FIELDS.every(field => typeof feedback[field] === "string")) return entry;
  const { coachFeedback, ...rest } = entry;
  return rest;
}

// 서버 응답에 피드백이 없어도(옛 서버, 저장 전에 받은 목록) 문장이 그대로면 기기에 있던 것을 남긴다.
function keepCoachFeedback(entries: NowInEnglishEntry[], previous: NowInEnglishEntry[]) {
  const byId = new Map(previous.map(entry => [entry.id, entry]));
  return entries.map(entry => {
    const before = byId.get(entry.id);
    return !entry.coachFeedback && before?.coachFeedback &&
      normalizeEntryText(before.text) === normalizeEntryText(entry.text)
      ? { ...entry, coachFeedback: before.coachFeedback }
      : entry;
  });
}

type EntryCache = {
  entries: NowInEnglishEntry[];
  pending: Set<string>;
};

function parseList<T>(raw: string | null, valid: (item: unknown) => item is T): T[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(valid)) {
    throw new Error("지금 영어로 기록을 읽지 못했어요.");
  }
  return parsed;
}

function mergeEntries(pending: Set<string>, ...lists: NowInEnglishEntry[][]) {
  const byId = new Map<string, NowInEnglishEntry>();
  for (const entry of lists.flat()) {
    if (!byId.has(entry.id)) byId.set(entry.id, entry);
  }

  // 전송 전인 글은 일반 캐시의 120건 제한 때문에 사라지면 안 된다.
  let cached = 0;
  return Array.from(byId.values())
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .filter(entry => pending.has(entry.id) || ++cached <= MAX_STORED_ENTRIES);
}

// 기기의 읽기·변경·저장만 직렬화한다. 서버를 기다리는 동안에도 다른 글을 저장할 수 있다.
let cacheQueue: Promise<unknown> = Promise.resolve();

function accessEntryCache(owner: SessionStorageOwner, update?: (cache: EntryCache) => void) {
  const task = cacheQueue.then(async () => {
    // isCurrentOwner는 로그인 세대와 세션 소유자 객체를 함께 확인한다.
    if (!isCurrentOwner(owner)) return null;
    const entriesKey = `${ENTRIES_KEY}:user:${owner.userId}`;
    const pendingKey = `${PENDING_SYNC_ENTRY_IDS_KEY}:user:${owner.userId}`;
    const values = new Map(await AsyncStorage.multiGet([entriesKey, pendingKey, ENTRIES_OWNER_KEY]));
    const isId = (value: unknown): value is string => typeof value === "string";
    const cache: EntryCache = {
      entries: parseList(values.get(entriesKey) ?? null, isNowInEnglishEntry).map(dropBrokenCoachFeedback),
      pending: new Set(parseList(values.get(pendingKey) ?? null, isId))
    };

    // 옛 공용 키에 주인이 없으면 어느 계정에도 귀속시키지 않는다.
    const migrate = values.get(ENTRIES_OWNER_KEY) === String(owner.userId) && currentConfirmedOwner() === owner;
    if (migrate) {
      const legacy = new Map(await AsyncStorage.multiGet([ENTRIES_KEY, PENDING_SYNC_ENTRY_IDS_KEY]));
      const entries = parseList(legacy.get(ENTRIES_KEY) ?? null, isNowInEnglishEntry);
      const ids = new Set(parseList(legacy.get(PENDING_SYNC_ENTRY_IDS_KEY) ?? null, isId));
      for (const entry of entries) {
        if (ids.has(entry.id)) cache.pending.add(entry.id);
      }
      cache.entries = mergeEntries(cache.pending, cache.entries, entries);
    }
    if (!isCurrentOwner(owner)) return null;
    if (update || migrate) {
      update?.(cache);
      await AsyncStorage.multiSet([
        [entriesKey, JSON.stringify(cache.entries)],
        [pendingKey, JSON.stringify([...cache.pending])]
      ]);
      if (migrate && currentConfirmedOwner() === owner) {
        await AsyncStorage.multiRemove([ENTRIES_OWNER_KEY, ENTRIES_KEY, PENDING_SYNC_ENTRY_IDS_KEY]);
      }
    }
    return isCurrentOwner(owner) ? cache : null;
  });
  cacheQueue = task.catch(() => undefined);
  return task;
}

async function readEntriesWithServerSync(owner: SessionStorageOwner) {
  const local = await accessEntryCache(owner);
  if (!local || currentConfirmedOwner() !== owner) return local?.entries ?? [];

  const before = new Map(local.entries.map(entry => [entry.id, entry]));
  const unchanged = (entry: NowInEnglishEntry) => {
    const previous = before.get(entry.id);
    return previous?.text === entry.text && previous.createdAt === entry.createdAt &&
      previous.dateKey === entry.dateKey && previous.polishedFromEntryId === entry.polishedFromEntryId &&
      previous.polishedFromText === entry.polishedFromText;
  };
  const today = getNowInEnglishDateKey();
  let server: NowInEnglishEntry[];
  let sent: NowInEnglishEntry[] = [];
  let synced: NowInEnglishEntry[] = [];
  try {
    server = await getNowInEnglishEntries();
    if (local.pending.size) {
      // 목록을 기다리던 중 다른 요청이 이미 저장했거나 수정한 글은 다시 보내지 않는다.
      const latest = await accessEntryCache(owner);
      if (!latest || currentConfirmedOwner() !== owner) return [];
      sent = latest.entries.filter(entry => latest.pending.has(entry.id) && unchanged(entry));
      // 코치 피드백은 서버가 만들어 저장하므로 올려 보내지 않는다.
      if (sent.length) synced = await syncNowInEnglishEntries(sent.map(({ coachFeedback, ...entry }) => entry));
    }
  } catch {
    // 인증·통신 오류는 서버에서 오늘 기록이 없다고 확인한 경우와 다르다.
    return (await accessEntryCache(owner))?.entries ?? [];
  }

  const result = await accessEntryCache(owner, cache => {
    // 전송 중 저장한 새 글과 같은 ID로 다듬은 글이 이전 응답보다 우선한다.
    const changed = cache.entries.filter(entry => !unchanged(entry));
    const changedIds = new Set(changed.map(entry => entry.id));
    for (const entry of sent) {
      if (!changedIds.has(entry.id)) cache.pending.delete(entry.id);
    }
    const retained = cache.entries.filter(entry => entry.dateKey !== today || local.pending.has(entry.id));
    cache.entries = keepCoachFeedback(
      mergeEntries(cache.pending, changed, synced, server, retained), cache.entries
    );
  });
  if (!result || currentConfirmedOwner() !== owner) return [];
  if (!result.entries.some(entry => entry.dateKey === today)) {
    await cancelReflectionNotice(owner.userId, today);
  }
  return result.entries;
}

async function readAiReflections(cacheKey: string) {
  const raw = await AsyncStorage.getItem(cacheKey);
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isNowInEnglishAiReflection);
  } catch {
    return [];
  }
}

async function writeAiReflections(cacheKey: string, reflections: NowInEnglishAiReflection[]) {
  const nextReflections = reflections
    .slice()
    .sort((left, right) => right.dateKey.localeCompare(left.dateKey))
    .slice(0, MAX_STORED_AI_REFLECTIONS);
  await AsyncStorage.setItem(cacheKey, JSON.stringify(nextReflections));
  return nextReflections;
}

export async function getNowInEnglishSummary(): Promise<NowInEnglishSummary> {
  const owner = currentOwner();
  const loaded = owner ? await readEntriesWithServerSync(owner) : [];
  const entries = owner && isCurrentOwner(owner) ? loaded : [];
  const todayKey = toDateKey(new Date());
  const todayEntries = entries.filter((entry) => entry.dateKey === todayKey);

  return {
    entries,
    todayEntries,
    todayCount: todayEntries.length
  };
}

export async function saveNowInEnglishEntry(
  text: string,
  options: {
    entryId?: string;
    createdAt?: string;
    dateKey?: string;
    polishedFromEntryId?: string | null;
    polishedFromText?: string | null;
    /** 서버에 바로 저장할 때만 보낸다(나중에 동기화하는 항목에는 남기지 않는다) */
    reviewContext?: ReviewContext;
  } = {}
) {
  const normalizedText = normalizeEntryText(text);
  if (!normalizedText) {
    throw new Error("영어 한 줄을 입력해 주세요.");
  }

  const polishedFromText = options.polishedFromText ? normalizeEntryText(options.polishedFromText) : "";
  if (polishedFromText && normalizedText === polishedFromText) {
    throw new Error("바뀐 부분이 없어요.");
  }
  const now = new Date();
  const owner = currentOwner();
  if (!owner) throw new Error("로그인 상태를 확인해 주세요.");
  const createdAt = options.createdAt || now.toISOString();
  const entry: NowInEnglishEntry = {
    id: options.entryId || createEntryId(),
    text: normalizedText,
    polishedFromEntryId: options.polishedFromEntryId || null,
    polishedFromText: polishedFromText || null,
    createdAt,
    dateKey: options.dateKey || toDateKey(new Date(createdAt))
  };

  // 캐시로 복원한 세션도 자기 기기 키를 쓴다. 인증을 마친 세션만 서버로 보낸다.
  const saved = currentConfirmedOwner() === owner
    ? await createNowInEnglishEntry(
        options.reviewContext ? { ...entry, reviewContext: options.reviewContext } : entry
      ).catch(() => null)
    : null;
  const { loopPoints, savedExpressionPractice, ...stored }: NowInEnglishEntry = saved ?? entry;
  const result = await accessEntryCache(owner, cache => {
    if (saved) cache.pending.delete(entry.id);
    else cache.pending.add(entry.id);
    cache.entries = keepCoachFeedback(mergeEntries(cache.pending, [stored], cache.entries), cache.entries);
  });
  if (!result || !isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
  await recordNowEntry(owner, stored.dateKey, true).catch(() => {});
  return saved
    ? { ...stored, loopPoints: loopPoints ?? null, ...(savedExpressionPractice ? { savedExpressionPractice } : {}) }
    : entry;
}

/** 받은 즉시 코치 피드백을 그 계정의 기기 캐시에 남긴다. 그 사이 문장이 바뀌었으면 남기지 않는다. */
export async function saveNowInEnglishCoachFeedback(
  owner: SessionStorageOwner,
  target: Pick<NowInEnglishEntry, "id" | "text">,
  coachFeedback: NowInEnglishCoachFeedbackResponse
) {
  await accessEntryCache(owner, cache => {
    cache.entries = applyNowInEnglishCoachFeedback(cache.entries, target, coachFeedback);
  });
}

export function applyNowInEnglishCoachFeedback(
  entries: NowInEnglishEntry[],
  target: Pick<NowInEnglishEntry, "id" | "text">,
  coachFeedback: NowInEnglishCoachFeedbackResponse
) {
  return entries.map(entry =>
    entry.id === target.id && normalizeEntryText(entry.text) === normalizeEntryText(target.text)
      ? { ...entry, coachFeedback }
      : entry
  );
}

export function buildNowInEnglishEntrySignature(entries: NowInEnglishEntry[]) {
  return entries.map((entry) => `${entry.id}:${entry.createdAt}:${entry.text}`).join("|");
}

export async function getNowInEnglishAiReflection(dateKey: string) {
  const owner = currentOwner();
  const cacheKey = owner ? `${AI_REFLECTIONS_KEY}:user:${owner.userId}` : AI_REFLECTIONS_KEY;
  const reflections = await readAiReflections(cacheKey);
  return reflections.find((reflection) => reflection.dateKey === dateKey) ?? null;
}

export async function saveNowInEnglishAiReflection(reflection: NowInEnglishAiReflection) {
  const owner = currentOwner();
  const cacheKey = owner ? `${AI_REFLECTIONS_KEY}:user:${owner.userId}` : AI_REFLECTIONS_KEY;
  const reflections = await readAiReflections(cacheKey);
  const nextReflections = [
    reflection,
    ...reflections.filter((savedReflection) => savedReflection.dateKey !== reflection.dateKey)
  ];
  await writeAiReflections(cacheKey, nextReflections);
  return reflection;
}

export function formatNowInEnglishTime(isoString: string) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("ko-KR", {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

export function cancelReflectionNotice(userId: number, dateKey?: string) {
  return (dateKey ? clearReflectionDate(userId, dateKey) : clearAccountReflections(userId)).catch(() => {});
}
