import type { ReviewContext } from "../types";
import { createReviewEvidence } from "../expression-review";
import { createNowInEnglishEntry, getCurrentUser, getNowInEnglishEntries } from "../api";
import { cancelOrphanedReminderNotifications } from "./notifications";
import { scheduleReflectionNotice } from "./reflection-notifications";
import { migrateReminderScheduleIfNeeded } from "./reminders";
import { getNowInEnglishSettings } from "./settings";
import {
  createEntryId,
  currentOwner,
  entryCacheKey,
  inCallOrder,
  isCurrentOwner,
  mergeEntries,
  normalizeEntryText,
  readEntryCache,
  writeEntryCache
} from "./storage";
import { readEntriesWithServerSync } from "./sync";
import { toDateKey } from "./time";
import type { NowInEnglishEntry, NowInEnglishSummary } from "./types";

export async function getNowInEnglishSummary(): Promise<NowInEnglishSummary> {
  const owner = currentOwner();
  const [loaded, settings] = await Promise.all([
    owner ? inCallOrder(entryCacheKey(owner), () => readEntriesWithServerSync(owner)) : [],
    getNowInEnglishSettings()
  ]);
  const currentSettings = await migrateReminderScheduleIfNeeded(settings);
  if (currentSettings.enabled) {
    await cancelOrphanedReminderNotifications(currentSettings.notificationIds);
  }
  const todayKey = toDateKey(new Date());
  const entries = owner && isCurrentOwner(owner) ? loaded : [];
  const todayEntries = entries.filter((entry) => entry.dateKey === todayKey);

  return {
    entries,
    todayEntries,
    todayCount: todayEntries.length,
    settings: currentSettings
  };
}

export async function saveNowInEnglishEntry(
  text: string,
  options: {
    reviewContext?: ReviewContext;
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
  const now = new Date();
  const owner = currentOwner();
  if (!owner) throw new Error("로그인 정보를 확인해 주세요.");
  const createdAt = options.createdAt || now.toISOString();
  const entry: NowInEnglishEntry = {
    id: options.entryId || createEntryId(),
    text: normalizedText,
    reviewContext: options.reviewContext ?? createReviewEvidence().context(),
    polishedFromEntryId: options.polishedFromEntryId || null,
    polishedFromText: polishedFromText || null,
    createdAt,
    dateKey: options.dateKey || toDateKey(new Date(createdAt))
  };

  return inCallOrder(entryCacheKey(owner), async () => {
    const { entries, pendingIds } = await readEntryCache(owner);
    let savedEntry: NowInEnglishEntry | null = null;
    let serverEntries: NowInEnglishEntry[] = [];
    if (isCurrentOwner(owner)) {
      // 통신 실패면 오프라인 기록을 남기고, 서버가 다른 사용자를 확인했으면 저장을 멈춘다.
      const user = await getCurrentUser().catch(() => undefined);
      if (isCurrentOwner(owner) && user !== undefined) {
        if (user?.id !== owner.userId) throw new Error("로그인 정보를 확인해 주세요.");
        const response = await createNowInEnglishEntry(entry).catch(() => null);
        if (response && isCurrentOwner(owner)) {
          savedEntry = response;
          const latest = await getNowInEnglishEntries().catch(() => []);
          if (isCurrentOwner(owner)) serverEntries = latest;
        }
      }
    }
    const { loopPoints, savedExpressionPractice, ...stored } = savedEntry ?? entry;
    const remaining = pendingIds.filter((id) => id !== entry.id);
    if (!savedEntry) remaining.push(entry.id);
    const pendingEntries = entries.filter((item) => remaining.includes(item.id));
    const merged = mergeEntries([stored], pendingEntries, serverEntries, entries);
    await writeEntryCache(owner, merged, remaining);
    if (isCurrentOwner(owner) && entry.dateKey === toDateKey(new Date())) {
      void scheduleReflectionNotice(owner, entry.dateKey);
    }
    return savedEntry ? { ...stored, loopPoints: loopPoints ?? null, savedExpressionPractice } : entry;
  });
}
