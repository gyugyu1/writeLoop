import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDiaryEntries } from "@/lib/api";
import { findTodayDiaryEntry, formatSeoulDateKey, sortDiaryEntriesByRecent } from "@/lib/diary-today";
import type { DiaryEntry } from "@/lib/types";

// 기록 화면의 영어일기: 불러오기, 최근 순 정렬, 오늘 일기 찾기. 처음과 로그인 사용자가 바뀔 때 불러온다.
// 로그인 사용자가 바뀌기 전에 보낸 요청의 응답은 버린다. 로그아웃 상태에서는 부르지 않는다.
export function useRecordsDiary(userId: number | string | null) {
  const [rawEntries, setRawEntries] = useState<DiaryEntry[]>([]);
  const [isDiaryLoading, setIsDiaryLoading] = useState(userId !== null);
  const [diaryError, setDiaryError] = useState("");
  const userGenerationRef = useRef(0);
  const userIdRef = useRef(userId);

  const diaryEntries = useMemo(() => sortDiaryEntriesByRecent(rawEntries), [rawEntries]);
  // 날짜가 바뀐 뒤 다시 그릴 때도 맞도록 그릴 때마다 오늘 날짜를 구한다.
  const todayKey = formatSeoulDateKey(new Date());
  const todayDiaryEntry = useMemo(() => findTodayDiaryEntry(rawEntries, todayKey), [rawEntries, todayKey]);

  const loadDiaryEntries = useCallback(async () => {
    const generation = userGenerationRef.current;
    const isCurrent = () => generation === userGenerationRef.current;
    try {
      setIsDiaryLoading(true);
      setDiaryError("");
      const entries = await getDiaryEntries();
      if (!isCurrent()) {
        return;
      }
      setRawEntries(entries);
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

  useEffect(() => {
    if (userIdRef.current !== userId) {
      userIdRef.current = userId;
      userGenerationRef.current += 1;
      // 앞 사용자의 일기는 새 사용자(또는 로그아웃 상태)에게 이어지지 않는다.
      setRawEntries([]);
      setDiaryError("");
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
    isDiaryLoading,
    loadDiaryEntries,
    todayDiaryEntry
  };
}
