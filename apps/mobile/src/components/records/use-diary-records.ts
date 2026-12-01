import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDiaryEntries } from "@/lib/api";
import { formatNowInEnglishDateLabel } from "@/lib/now-in-english";
import type { DiaryEntry } from "@/lib/types";
import { formatHistoryDateKey } from "./records-helpers";

export type DiaryRecordGroup = { dateKey: string; label: string; entries: DiaryEntry[] };

/** 일기가 속한 날: 일기에 적은 날짜, 없으면 쓴 시각의 서울 날짜 */
export function getDiaryEntryDateKey(entry: DiaryEntry) {
  return entry.entryDate || formatHistoryDateKey(entry.createdAt);
}

/** 날짜별 묶음. 최근 날짜부터, 묶음 안은 늦게 쓴 일기부터 */
export function buildDiaryRecordGroups(entries: DiaryEntry[]): DiaryRecordGroup[] {
  const grouped = new Map<string, DiaryEntry[]>();
  entries.forEach((entry) => {
    const dateKey = getDiaryEntryDateKey(entry);
    grouped.set(dateKey, [...(grouped.get(dateKey) ?? []), entry]);
  });
  return Array.from(grouped.entries())
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([dateKey, groupEntries]) => ({
      dateKey,
      label: formatNowInEnglishDateLabel(dateKey),
      entries: [...groupEntries].sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    }));
}

/**
 * 기록 화면의 일기 탭 목록(2026-12-01 화면 점검 8). 일기 탭을 처음 열 때 불러오고(다른 탭만 보는 사람은 부르지 않는다),
 * 로그인 사용자가 바뀌면 다시 부른다. 바뀌기 전에 보낸 요청의 응답은 버린다.
 */
export function useDiaryRecords(userId: number | string | null, isActive: boolean) {
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [isDiaryLoading, setIsDiaryLoading] = useState(true);
  const [diaryError, setDiaryError] = useState("");
  const [loadedUserId, setLoadedUserId] = useState<number | string | null | undefined>(undefined);
  const userGenerationRef = useRef(0);
  const userIdRef = useRef(userId);

  const diaryRecordGroups = useMemo(() => buildDiaryRecordGroups(diaryEntries), [diaryEntries]);

  const loadDiaryRecords = useCallback(async () => {
    const generation = userGenerationRef.current;
    const isCurrent = () => generation === userGenerationRef.current;
    try {
      setIsDiaryLoading(true);
      setDiaryError("");
      const entries = await getDiaryEntries();
      if (!isCurrent()) {
        return;
      }
      setDiaryEntries(entries);
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      setDiaryError(caughtError instanceof Error ? caughtError.message : "영어일기 기록을 불러오지 못했어요.");
    } finally {
      if (isCurrent()) {
        setIsDiaryLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (userIdRef.current !== userId) {
      userIdRef.current = userId;
      userGenerationRef.current += 1;
      setDiaryEntries([]);
    }
    if (!isActive || userId === null || loadedUserId === userId) {
      return;
    }
    setLoadedUserId(userId);
    void loadDiaryRecords();
  }, [isActive, loadDiaryRecords, loadedUserId, userId]);

  /** 당겨서 새로고침: 일기 탭을 한 번이라도 불렀으면 다시 부른다 */
  const refreshDiaryRecords = useCallback(async () => {
    if (loadedUserId === undefined || userId === null) {
      return;
    }
    await loadDiaryRecords();
  }, [loadDiaryRecords, loadedUserId, userId]);

  return { diaryEntries, diaryError, diaryRecordGroups, isDiaryLoading, refreshDiaryRecords };
}
