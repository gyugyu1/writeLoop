import type { SessionStorageOwner } from "../storage-owner";
import { getCurrentUser, getNowInEnglishEntries, syncNowInEnglishEntries } from "../api";
import { cancelReflectionNotice } from "./reflection-notifications";
import { getNowInEnglishDateKey } from "./time";
import { isCurrentOwner, mergeEntries, readEntryCache, writeEntryCache } from "./storage";

export async function readEntriesWithServerSync(owner: SessionStorageOwner) {
  const { entries, pendingIds } = await readEntryCache(owner);
  if (!isCurrentOwner(owner)) return [];
  try {
    const user = await getCurrentUser();
    if (user?.id !== owner.userId || !isCurrentOwner(owner)) return [];
    const serverEntries = await getNowInEnglishEntries();
    if (!isCurrentOwner(owner)) return [];
    const pending = entries.filter((entry) => pendingIds.includes(entry.id));
    const synced = pending.length ? await syncNowInEnglishEntries(pending) : [];
    if (!isCurrentOwner(owner)) return [];
    const acknowledged = new Set(synced.map((entry) => entry.id));
    const remaining = pending.filter((entry) => !acknowledged.has(entry.id));
    const todayKey = getNowInEnglishDateKey();
    // 서버에서 지운 오늘 글은 캐시에서 되살리지 않는다. 미전송 글은 남긴다.
    const merged = mergeEntries(remaining, synced, serverEntries, entries.filter(entry => entry.dateKey !== todayKey));
    await writeEntryCache(owner, merged, remaining.map((entry) => entry.id));
    if (isCurrentOwner(owner) && !merged.some(entry => entry.dateKey === todayKey)) {
      void cancelReflectionNotice(owner.userId, todayKey);
    }
    return merged;
  } catch {
    return isCurrentOwner(owner) ? entries : [];
  }
}
