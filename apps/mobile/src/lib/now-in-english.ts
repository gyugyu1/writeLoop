import { currentOwner, isCurrentOwner, type SessionStorageOwner } from "./storage-owner";
import type { LoopPointsReward } from "./types";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createNowInEnglishEntry,
  getCurrentUser,
  getNowInEnglishEntries,
  syncNowInEnglishEntries
} from "./api";

import { toDateKey } from "./notification-time";
import type { NowInEnglishReminderSettings } from "./notification-time";
import { recordNowEntry, clearReflectionDate, clearAccountReflections } from "./notification-scheduler";
import { getNowInEnglishSettings } from "./notification-settings";
export * from "./notification-settings";
export { NOW_IN_ENGLISH_NOTIFICATION_BODY, REFLECTION_NOTIFICATION_FEATURE, getNextNowInEnglishReminderAt, formatNowInEnglishQuietHours } from "./notification-time";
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
  settings: NowInEnglishReminderSettings;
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

async function readEntries() {
  const raw = await AsyncStorage.getItem(ENTRIES_KEY);
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isNowInEnglishEntry);
  } catch {
    return [];
  }
}

async function writeEntries(entries: NowInEnglishEntry[]) {
  const nextEntries = entries
    .slice()
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, MAX_STORED_ENTRIES);
  await AsyncStorage.setItem(ENTRIES_KEY, JSON.stringify(nextEntries));
  return nextEntries;
}

async function getCurrentEntryOwnerId() {
  try {
    const user = await getCurrentUser();
    return user ? String(user.id) : null;
  } catch {
    return null;
  }
}

async function readEntriesForOwner(ownerId: string | null) {
  const cachedOwnerId = await AsyncStorage.getItem(ENTRIES_OWNER_KEY);
  if (ownerId) {
    if (cachedOwnerId && cachedOwnerId !== ownerId) {
      return [];
    }
    return readEntries();
  }

  if (cachedOwnerId) {
    return [];
  }

  return readEntries();
}

async function writeEntriesForOwner(entries: NowInEnglishEntry[], ownerId: string | null) {
  const nextEntries = await writeEntries(entries);
  if (ownerId) {
    await AsyncStorage.setItem(ENTRIES_OWNER_KEY, ownerId);
  } else {
    await AsyncStorage.removeItem(ENTRIES_OWNER_KEY);
  }
  return nextEntries;
}

async function readPendingSyncEntryIds() {
  const raw = await AsyncStorage.getItem(PENDING_SYNC_ENTRY_IDS_KEY);
  if (!raw) {
    return new Set<string>();
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return new Set<string>();
    }
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set<string>();
  }
}

async function writePendingSyncEntryIds(entryIds: Set<string>) {
  await AsyncStorage.setItem(PENDING_SYNC_ENTRY_IDS_KEY, JSON.stringify(Array.from(entryIds)));
}

async function addPendingSyncEntryId(entryId: string) {
  const pendingEntryIds = await readPendingSyncEntryIds();
  pendingEntryIds.add(entryId);
  await writePendingSyncEntryIds(pendingEntryIds);
}

async function clearPendingSyncEntryIds() {
  await AsyncStorage.removeItem(PENDING_SYNC_ENTRY_IDS_KEY);
}

function mergeEntries(...entryLists: NowInEnglishEntry[][]) {
  const entriesById = new Map<string, NowInEnglishEntry>();

  entryLists.flat().forEach((entry) => {
    if (isNowInEnglishEntry(entry) && !entriesById.has(entry.id)) {
      entriesById.set(entry.id, entry);
    }
  });

  return Array.from(entriesById.values())
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, MAX_STORED_ENTRIES);
}

async function readEntriesWithServerSync() {
  const owner = currentOwner();
  const ownerId = await getCurrentEntryOwnerId();
  const cachedOwnerId = await AsyncStorage.getItem(ENTRIES_OWNER_KEY);
  const localEntries = await readEntriesForOwner(ownerId);
  if (!ownerId) {
    return localEntries;
  }

  try {
    const serverEntries = await getNowInEnglishEntries();
    const pendingEntryIds = await readPendingSyncEntryIds();
    const entriesToSync = cachedOwnerId
      ? localEntries.filter((entry) => pendingEntryIds.has(entry.id))
      : localEntries;
    const syncedEntries = entriesToSync.length > 0 ? await syncNowInEnglishEntries(entriesToSync) : [];
    if (entriesToSync.length > 0) {
      await clearPendingSyncEntryIds();
    }
    const todayKey = getNowInEnglishDateKey();
    const mergedEntries = mergeEntries(syncedEntries, serverEntries, localEntries.filter(entry => entry.dateKey !== todayKey || pendingEntryIds.has(entry.id)));
    if (owner && isCurrentOwner(owner) && String(owner.userId) === ownerId && !mergedEntries.some(entry => entry.dateKey === todayKey)) {
      await cancelReflectionNotice(owner.userId, todayKey);
    }
    return writeEntriesForOwner(mergedEntries, ownerId);
  } catch {
    return localEntries;
  }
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
  const [entries, settings] = await Promise.all([readEntriesWithServerSync(), getNowInEnglishSettings()]);
  const todayKey = toDateKey(new Date());
  const todayEntries = entries.filter((entry) => entry.dateKey === todayKey);

  return {
    entries,
    todayEntries,
    todayCount: todayEntries.length,
    settings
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
  const ownerId = await getCurrentEntryOwnerId();
  const entries = await readEntriesForOwner(ownerId);
  const createdAt = options.createdAt || now.toISOString();
  const entry: NowInEnglishEntry = {
    id: options.entryId || createEntryId(),
    text: normalizedText,
    polishedFromEntryId: options.polishedFromEntryId || null,
    polishedFromText: polishedFromText || null,
    createdAt,
    dateKey: options.dateKey || toDateKey(new Date(createdAt))
  };

  if (ownerId) {
    try {
      const savedEntry = await createNowInEnglishEntry(entry);
      if (savedEntry) {
        // 룹 적립 결과는 화면에만 넘기고 기기에 기억하는 조각에는 넣지 않는다
        const { loopPoints, ...storedEntry } = savedEntry;
        const serverEntries = await getNowInEnglishEntries();
        await writeEntriesForOwner(mergeEntries([storedEntry], serverEntries, entries), ownerId);
        if (owner && String(owner.userId) === ownerId) await recordNowEntry(owner, storedEntry.dateKey, true).catch(() => {});
        return { ...storedEntry, loopPoints: loopPoints ?? null };
      }
      await addPendingSyncEntryId(entry.id);
    } catch {
      // Keep a local copy and sync it when the API is reachable again.
      await addPendingSyncEntryId(entry.id);
    }
  }

  await writeEntriesForOwner(mergeEntries([entry], entries), ownerId);
  if (owner && (!ownerId || String(owner.userId) === ownerId)) await recordNowEntry(owner, entry.dateKey, true).catch(() => {});
  return entry;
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

export function scheduleReflectionNotice(owner: SessionStorageOwner, dateKey: string) {
  return recordNowEntry(owner, dateKey, false).catch(() => {});
}
