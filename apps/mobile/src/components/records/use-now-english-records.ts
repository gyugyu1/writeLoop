import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildNowEnglishRecordGroups } from "./records-helpers";
import { getNowInEnglishSummary, type NowInEnglishEntry } from "@/lib/now-in-english";
import { currentConfirmedOwner } from "@/lib/storage-owner";

// 기록 화면의 지금 영어로(Now in English) 기록: 불러오기, 날짜별 묶음, 탭을 처음 열 때와 로그인 사용자가 바뀔 때 불러오기(E2).
// 로그인 사용자가 바뀌기 전에 보낸 요청의 응답은 버린다.
export function useNowEnglishRecords(userId: number | string | null, isActive: boolean) {
  const [nowEnglishEntries, setNowEnglishEntries] = useState<NowInEnglishEntry[]>([]);
  const [isNowEnglishLoading, setIsNowEnglishLoading] = useState(true);
  const [nowEnglishError, setNowEnglishError] = useState("");
  const userGenerationRef = useRef(0);
  const userIdRef = useRef(userId);
  const confirmedOwner = currentConfirmedOwner();
  const ownerKey = `${userId}|${confirmedOwner}`;
  const ownerKeyRef = useRef(ownerKey);
  // 지금 소유자의 기록을 이미 불렀는지
  const requestedRef = useRef(false);

  const nowEnglishRecordGroups = useMemo(
    () => buildNowEnglishRecordGroups(nowEnglishEntries),
    [nowEnglishEntries]
  );

  const loadNowEnglishRecords = useCallback(async () => {
    const generation = userGenerationRef.current;
    const isCurrent = () => generation === userGenerationRef.current;
    try {
      setIsNowEnglishLoading(true);
      setNowEnglishError("");
      const summary = await getNowInEnglishSummary();
      if (!isCurrent()) {
        return;
      }
      setNowEnglishEntries(summary.entries);
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      setNowEnglishError(
        caughtError instanceof Error ? caughtError.message : "지금 영어로 기록을 불러오지 못했어요."
      );
    } finally {
      if (isCurrent()) {
        setIsNowEnglishLoading(false);
      }
    }
  }, []);

  // 새로고침 때 다른 탭을 보고 있으면, 다음에 이 탭을 열 때 다시 부른다.
  const invalidateNowEnglishRecords = useCallback(() => {
    requestedRef.current = false;
  }, []);

  useEffect(() => {
    if (userIdRef.current !== userId) {
      userIdRef.current = userId;
      setNowEnglishEntries([]);
    }
    if (ownerKeyRef.current !== ownerKey) {
      ownerKeyRef.current = ownerKey;
      requestedRef.current = false;
      userGenerationRef.current += 1;
      setNowEnglishError("");
      setIsNowEnglishLoading(true);
    }
    if (isActive && !requestedRef.current) {
      requestedRef.current = true;
      void loadNowEnglishRecords();
    }
  }, [isActive, loadNowEnglishRecords, ownerKey, userId]);

  return {
    invalidateNowEnglishRecords,
    isNowEnglishLoading,
    loadNowEnglishRecords,
    nowEnglishEntries,
    nowEnglishError,
    nowEnglishRecordGroups
  };
}
