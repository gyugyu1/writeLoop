import AsyncStorage from "@react-native-async-storage/async-storage";
import { activeStorageOwnerScopeNow, getSessionStorageOwner, type SessionStorageOwner } from "../storage-owner";
import {
  ENTRIES_KEY,
  ENTRIES_OWNER_KEY,
  MAX_ENTRY_LENGTH,
  MAX_STORED_ENTRIES,
  PENDING_SYNC_ENTRY_IDS_KEY
} from "./constants";
import type { NowInEnglishEntry } from "./types";
import { isNowInEnglishEntry } from "./validators";

export type EntryCache = { entries: NowInEnglishEntry[]; pendingIds: string[] };

export function createEntryId() {
  return `now-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeEntryText(text: string) {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_ENTRY_LENGTH);
}

export function currentOwner() {
  const scope = activeStorageOwnerScopeNow();
  return scope?.startsWith("user:") ? getSessionStorageOwner(Number(scope.slice(5))) : null;
}

export function isCurrentOwner(owner: SessionStorageOwner) {
  return getSessionStorageOwner(owner.userId) === owner;
}

export function entryCacheKey(owner: SessionStorageOwner) {
  return `writeloop:now-in-english:entries:v2:user:${owner.userId}`;
}

// 같은 키의 읽기-변경-쓰기는 호출 순서대로 처리한다. 다른 계정은 앞 계정의 통신을 기다리지 않는다.
const pendingOperations = new Map<string, Promise<unknown>>();
export function inCallOrder<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = pendingOperations.get(key) ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(operation);
  pendingOperations.set(key, result);
  return result.finally(() => {
    if (pendingOperations.get(key) === result) pendingOperations.delete(key);
  });
}

export function parseStoredValue(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function entryCache(entries: unknown, pendingIds: unknown): EntryCache {
  const records = Array.isArray(entries) ? entries.filter(isNowInEnglishEntry) : [];
  const pending = new Set(Array.isArray(pendingIds) ? pendingIds : []);
  return { entries: records, pendingIds: records.filter((entry) => pending.has(entry.id)).map((entry) => entry.id) };
}

export async function readEntryCache(owner: SessionStorageOwner): Promise<EntryCache> {
  const key = entryCacheKey(owner);
  const raw = await AsyncStorage.getItem(key);
  if (raw !== null) {
    const cache = parseStoredValue(raw) as Partial<EntryCache> | null;
    return entryCache(cache?.entries, cache?.pendingIds);
  }

  // 옛 키는 읽기 전용이다. 주인이 확인된 본문과 그 본문에 실제로 있는 대기 ID만 함께 옮긴다.
  const legacyOwner = await AsyncStorage.getItem(ENTRIES_OWNER_KEY);
  if (legacyOwner !== String(owner.userId)) return { entries: [], pendingIds: [] };
  const [entries, pending] = await Promise.all([
    AsyncStorage.getItem(ENTRIES_KEY), AsyncStorage.getItem(PENDING_SYNC_ENTRY_IDS_KEY)
  ]);
  const cache = entryCache(parseStoredValue(entries), parseStoredValue(pending));
  await AsyncStorage.setItem(key, JSON.stringify(cache));
  return cache;
}

export async function writeEntryCache(owner: SessionStorageOwner, entries: NowInEnglishEntry[], pendingIds: string[]) {
  await AsyncStorage.setItem(entryCacheKey(owner), JSON.stringify(entryCache(entries, pendingIds)));
}

export function mergeEntries(...entryLists: NowInEnglishEntry[][]) {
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
