import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DIARY_PAGE_SIZE } from "./records-helpers";
import { getDiaryEntries } from "@/lib/api";
import { findTodayDiaryEntry, formatSeoulDateKey, sortDiaryEntriesByRecent } from "@/lib/diary-today";
import type { DiaryEntry } from "@/lib/types";

function diaryCursor(entries: DiaryEntry[]) {
  const last = entries[entries.length - 1];
  return last ? `${last.updatedAt},${last.entryId}` : null;
}

// 기록 화면의 영어일기: 요약 첫 페이지와 더 불러오기, 최근 순 정렬, 오늘 일기 찾기.
// 프로필 카드의 오늘 일기 버튼이 쓰므로 탭과 관계없이 처음과 로그인 사용자가 바뀔 때 첫 페이지를 불러온다.
// 로그인 사용자가 바뀌기 전에 보낸 요청의 응답은 버린다. 로그아웃 상태에서는 부르지 않는다.
export function useRecordsDiary(userId: number | string | null) {
  const [rawEntries, setRawEntries] = useState<DiaryEntry[]>([]);
  const [isDiaryLoading, setIsDiaryLoading] = useState(userId !== null);
  const [diaryError, setDiaryError] = useState("");
  const [hasMoreDiary, setHasMoreDiary] = useState(false);
  const [isLoadingMoreDiary, setIsLoadingMoreDiary] = useState(false);
  // 첫 페이지를 다시 받기 시작할 때마다 늘린다. 그 전에 보낸 더 보기 응답은 버린다.
  const listRequestRef = useRef(0);
  const cursorRef = useRef<string | null>(null);
  const loadingMoreRef = useRef(false);
  const userGenerationRef = useRef(0);
  const userIdRef = useRef(userId);

  const diaryEntries = useMemo(() => sortDiaryEntriesByRecent(rawEntries), [rawEntries]);
  // 날짜가 바뀐 뒤 다시 그릴 때도 맞도록 그릴 때마다 오늘 날짜를 구한다.
  const todayKey = formatSeoulDateKey(new Date());
  const todayDiaryEntry = useMemo(() => findTodayDiaryEntry(rawEntries, todayKey), [rawEntries, todayKey]);

  const loadDiaryEntries = useCallback(async () => {
    const generation = userGenerationRef.current;
    const request = ++listRequestRef.current;
    const isCurrent = () => generation === userGenerationRef.current && request === listRequestRef.current;
    loadingMoreRef.current = false;
    setIsLoadingMoreDiary(false);
    try {
      setIsDiaryLoading(true);
      setDiaryError("");
      const entries = await getDiaryEntries({ limit: DIARY_PAGE_SIZE, summaryOnly: true });
      if (!isCurrent()) {
        return;
      }
      setRawEntries(entries);
      cursorRef.current = diaryCursor(entries);
      setHasMoreDiary(entries.length >= DIARY_PAGE_SIZE);
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      setDiaryError(
        caughtError instanceof Error ? caughtError.message : "영어일기 기록을 불러오지 못했어요."
      );
    } finally {
      if (isCurrent()) {
        setIsDiaryLoading(false);
      }
    }
  }, []);

  const loadMoreDiaryEntries = useCallback(async () => {
    const before = cursorRef.current;
    if (!before || loadingMoreRef.current) {
      return;
    }
    const generation = userGenerationRef.current;
    const request = listRequestRef.current;
    const isCurrent = () => generation === userGenerationRef.current && request === listRequestRef.current;
    loadingMoreRef.current = true;
    try {
      setIsLoadingMoreDiary(true);
      setDiaryError("");
      const nextPage = await getDiaryEntries({ limit: DIARY_PAGE_SIZE, before, summaryOnly: true });
      if (!isCurrent()) {
        return;
      }
      const nextCursor = diaryCursor(nextPage);
      cursorRef.current = nextCursor;
      setRawEntries((current) => {
        const knownIds = new Set(current.map((entry) => entry.entryId));
        return [...current, ...nextPage.filter((entry) => !knownIds.has(entry.entryId))];
      });
      // 커서가 나아가지 않으면(페이징을 모르는 서버) 같은 목록을 되풀이해 받지 않는다.
      setHasMoreDiary(nextPage.length >= DIARY_PAGE_SIZE && nextCursor !== before);
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      setDiaryError(
        caughtError instanceof Error ? caughtError.message : "영어일기 기록을 불러오지 못했어요."
      );
    } finally {
      if (isCurrent()) {
        loadingMoreRef.current = false;
        setIsLoadingMoreDiary(false);
      }
    }
  }, []);

  useEffect(() => {
    if (userIdRef.current !== userId) {
      userIdRef.current = userId;
      userGenerationRef.current += 1;
      // 앞 사용자의 일기는 새 사용자(또는 로그아웃 상태)에게 이어지지 않는다.
      listRequestRef.current += 1;
      cursorRef.current = null;
      loadingMoreRef.current = false;
      setRawEntries([]);
      setDiaryError("");
      setHasMoreDiary(false);
      setIsLoadingMoreDiary(false);
    }

    if (userId === null) {
      setIsDiaryLoading(false);
      return;
    }

    void loadDiaryEntries();
  }, [loadDiaryEntries, userId]);

  return {
    diaryEntries,
    diaryError,
    hasMoreDiary,
    isDiaryLoading,
    isLoadingMoreDiary,
    loadDiaryEntries,
    loadMoreDiaryEntries,
    todayDiaryEntry
  };
}
