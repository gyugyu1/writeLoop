import type { SessionStorageOwner } from "../storage-owner";
import { getCurrentUser, getNowInEnglishEntries, syncNowInEnglishEntries } from "../api";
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
    const merged = mergeEntries(remaining, synced, serverEntries, entries);
    await writeEntryCache(owner, merged, remaining.map((entry) => entry.id));
    return merged;
  } catch {
    return isCurrentOwner(owner) ? entries : [];
  }
}
