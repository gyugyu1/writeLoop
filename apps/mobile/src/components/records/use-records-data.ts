import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { HISTORY_PAGE_SIZE } from "./records-helpers";
import { getAnswerHistory, getSavedExpressions, getTodayWritingStatus } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { HistorySession, SavedExpression, TodayWritingStatus } from "@/lib/types";

// 기록 화면의 작문 기록·저장 표현 불러오기: 오늘 상태, 첫 페이지와 이전 기록 더 보기, 저장 표현,
// 로그인 사용자가 바뀔 때 불러오기·비우기(E3), 당겨서 새로고침. 검색·태그·상세 모달 상태는 화면에 있어 setter를 받는다.
// 저장 표현은 저장 표현 탭을 처음 열 때(처음 탭이 저장 표현이면 바로) 사용자마다 한 번 불러온다. 그 뒤 새로고침은 함께 다시 불러온다.
// 로그인 사용자(id)가 바뀌기 전에 보낸 요청과, 새로고침 전에 시작한 더 보기 요청의 응답은 버린다.
export function useRecordsData({
  currentUser,
  isSavedExpressionsTabActive = true,
  loadNowEnglishRecords,
  refreshSession,
  setSavedExpressionSearchQuery,
  setSelectedSavedExpressionTag,
  setSelectedSavedExpressionTagAnchorId,
  setSelectedSession,
  setShowAllDateGroups
}: {
  currentUser: ReturnType<typeof useSession>["currentUser"];
  /** 저장 표현 탭이 열려 있는지. 처음 열릴 때 저장 표현을 불러온다. */
  isSavedExpressionsTabActive?: boolean;
  loadNowEnglishRecords: () => Promise<void>;
  refreshSession: ReturnType<typeof useSession>["refreshSession"];
  setSavedExpressionSearchQuery: Dispatch<SetStateAction<string>>;
  setSelectedSavedExpressionTag: Dispatch<SetStateAction<string | null>>;
  setSelectedSavedExpressionTagAnchorId: Dispatch<SetStateAction<number | null>>;
  setSelectedSession: Dispatch<SetStateAction<HistorySession | null>>;
  setShowAllDateGroups: Dispatch<SetStateAction<boolean>>;
}) {
  const userId = currentUser?.id ?? null;
  const [todayStatus, setTodayStatus] = useState<TodayWritingStatus | null>(null);
  const [history, setHistory] = useState<HistorySession[]>([]);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [isLoadingMoreHistory, setIsLoadingMoreHistory] = useState(false);
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  const [savedExpressions, setSavedExpressions] = useState<SavedExpression[]>([]);
  const [isSavedExpressionsLoading, setIsSavedExpressionsLoading] = useState(false);
  const [savedExpressionError, setSavedExpressionError] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [historyError, setHistoryError] = useState("");

  // 로그인 사용자가 바뀔 때마다 1씩 늘린다. 요청을 보낼 때의 값과 응답이 올 때의 값이 다르면 그 응답을 버린다.
  const userGenerationRef = useRef(0);
  const userIdRef = useRef(userId);
  const isSavedExpressionsTabActiveRef = useRef(isSavedExpressionsTabActive);
  isSavedExpressionsTabActiveRef.current = isSavedExpressionsTabActive;
  // 더 보기 요청마다, 그리고 새로고침이 시작될 때 1씩 늘린다.
  const moreHistoryRequestRef = useRef(0);
  // 저장 표현을 불러오기 시작한 사용자 세대. 현재 세대와 같으면 이 사용자의 저장 표현은 이미 불러온 것이다.
  const savedExpressionsStartedGenerationRef = useRef<number | null>(null);

  const loadHistory = useCallback(async () => {
    const generation = userGenerationRef.current;
    const isCurrent = () => generation === userGenerationRef.current;
    try {
      setIsHistoryLoading(true);
      setHistoryError("");
      const [historyResponse, status] = await Promise.all([
        getAnswerHistory({ limit: HISTORY_PAGE_SIZE }),
        getTodayWritingStatus().catch(() => null)
      ]);
      if (!isCurrent()) {
        return;
      }
      setHistory(historyResponse);
      setHasMoreHistory(historyResponse.length >= HISTORY_PAGE_SIZE);
      if (status) {
        setTodayStatus(status);
      }
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      setHistoryError(
        caughtError instanceof Error ? caughtError.message : "작문 기록을 불러오지 못했어요."
      );
    } finally {
      if (isCurrent()) {
        setIsHistoryLoading(false);
      }
    }
  }, []);

  const oldestCreatedAt = history.reduce<string | null>(
    (oldest, session) => (!oldest || session.createdAt < oldest ? session.createdAt : oldest),
    null
  );

  const loadMoreHistory = useCallback(async () => {
    if (!oldestCreatedAt || isLoadingMoreHistory) {
      return;
    }
    const generation = userGenerationRef.current;
    const request = moreHistoryRequestRef.current + 1;
    moreHistoryRequestRef.current = request;
    const isCurrent = () =>
      generation === userGenerationRef.current && request === moreHistoryRequestRef.current;
    try {
      setIsLoadingMoreHistory(true);
      const nextPage = await getAnswerHistory({ limit: HISTORY_PAGE_SIZE, before: oldestCreatedAt });
      if (!isCurrent()) {
        return;
      }
      setHistory((current) => {
        const knownIds = new Set(current.map((session) => session.sessionId));
        return [...current, ...nextPage.filter((session) => !knownIds.has(session.sessionId))];
      });
      setHasMoreHistory(nextPage.length >= HISTORY_PAGE_SIZE);
      setShowAllDateGroups(true);
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      setHistoryError(
        caughtError instanceof Error ? caughtError.message : "이전 기록을 불러오지 못했어요."
      );
    } finally {
      if (isCurrent()) {
        setIsLoadingMoreHistory(false);
      }
    }
  }, [isLoadingMoreHistory, oldestCreatedAt, setShowAllDateGroups]);

  const loadSavedExpressions = useCallback(async () => {
    const generation = userGenerationRef.current;
    const isCurrent = () => generation === userGenerationRef.current;
    try {
      setIsSavedExpressionsLoading(true);
      setSavedExpressionError("");
      const response = await getSavedExpressions();
      if (!isCurrent()) {
        return;
      }
      setSavedExpressions(response);
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      setSavedExpressionError(
        caughtError instanceof Error ? caughtError.message : "저장한 표현을 불러오지 못했어요."
      );
    } finally {
      if (isCurrent()) {
        setIsSavedExpressionsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (userIdRef.current !== userId) {
      userIdRef.current = userId;
      userGenerationRef.current += 1;
      // 앞 사용자의 기록·표현·더 보기 상태는 새 사용자(또는 로그아웃 상태)에게 이어지지 않는다.
      moreHistoryRequestRef.current += 1;
      setTodayStatus(null);
      setHistory([]);
      setHasMoreHistory(false);
      setIsLoadingMoreHistory(false);
      setShowAllDateGroups(false);
      setHistoryError("");
      setSavedExpressions([]);
      setSavedExpressionError("");
      setSavedExpressionSearchQuery("");
      setSelectedSavedExpressionTag(null);
      setSelectedSavedExpressionTagAnchorId(null);
      setSelectedSession(null);
    }

    if (userId === null) {
      setIsHistoryLoading(false);
      setIsSavedExpressionsLoading(false);
      return;
    }

    void loadHistory();
  }, [
    userId,
    loadHistory,
    setSavedExpressionSearchQuery,
    setSelectedSavedExpressionTag,
    setSelectedSavedExpressionTagAnchorId,
    setSelectedSession,
    setShowAllDateGroups
  ]);

  // 저장 표현 탭을 처음 열 때(사용자마다 한 번) 불러온다. 위 효과가 사용자 변경을 먼저 처리한 뒤 돈다.
  useEffect(() => {
    if (userId === null || !isSavedExpressionsTabActive) {
      return;
    }
    if (savedExpressionsStartedGenerationRef.current === userGenerationRef.current) {
      return;
    }
    savedExpressionsStartedGenerationRef.current = userGenerationRef.current;
    void loadSavedExpressions();
  }, [userId, isSavedExpressionsTabActive, loadSavedExpressions]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    // 새로고침 전에 시작한 더 보기 응답은 새 목록에 붙이지 않는다.
    moreHistoryRequestRef.current += 1;
    setIsLoadingMoreHistory(false);
    const startUserId = userIdRef.current;
    const [user] = await Promise.all([refreshSession(), loadNowEnglishRecords()]);
    // 사용자가 바뀌었으면 로그인 사용자 효과가 새 사용자 기준으로 다시 불러온다.
    if (user && user.id === startUserId) {
      // 저장 표현은 이미 불러온 적이 있을 때만 함께 다시 불러온다(아직이면 탭을 처음 열 때 불러온다).
      const reloadSavedExpressions =
        savedExpressionsStartedGenerationRef.current === userGenerationRef.current ||
        isSavedExpressionsTabActiveRef.current;
      if (reloadSavedExpressions) {
        savedExpressionsStartedGenerationRef.current = userGenerationRef.current;
      }
      await Promise.all([loadHistory(), reloadSavedExpressions ? loadSavedExpressions() : undefined]);
    } else if (!user) {
      setSavedExpressions([]);
    }
    setIsRefreshing(false);
  }, [loadHistory, loadNowEnglishRecords, loadSavedExpressions, refreshSession]);

  return {
    handleRefresh,
    hasMoreHistory,
    history,
    historyError,
    isHistoryLoading,
    isLoadingMoreHistory,
    isRefreshing,
    // 탭을 연 첫 그림에서 빈 목록이 깜박이지 않게, 아직 불러오기 전이면 불러오는 중으로 본다.
    isSavedExpressionsLoading:
      isSavedExpressionsLoading ||
      (userId !== null &&
        isSavedExpressionsTabActive &&
        savedExpressionsStartedGenerationRef.current !== userGenerationRef.current),
    loadMoreHistory,
    savedExpressionError,
    savedExpressions,
    setSavedExpressions,
    todayStatus
  };
}
