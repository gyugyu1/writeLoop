import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { buildSavedExpressionIdMap, normalizeExpressionKey } from "@/components/practice-feedback/feedback-helpers";
import { useExpressionBookmarkActions } from "@/components/practice-feedback/use-feedback-saved-expressions";
import { HISTORY_PAGE_SIZE, SAVED_EXPRESSION_PAGE_SIZE, type RecordsContentTab } from "./records-helpers";
import { getAnswerHistory, getSavedExpressions, getTodayWritingStatus } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { HistorySession, SaveExpressionRequest, SavedExpression, TodayWritingStatus } from "@/lib/types";

// 기록 화면의 작문 기록·저장 표현 불러오기: 오늘 상태, 첫 페이지와 이전 기록 더 보기, 저장 표현 페이지,
// 로그인 사용자가 바뀔 때 비우기(E3), 당겨서 새로고침. 검색·태그·상세 모달 상태는 화면에 있어 setter를 받는다.
// 각 목록은 쓰는 탭(또는 상세 모달)을 처음 열 때 부른다. 새로고침은 지금 탭의 것만 다시 받고 나머지는 다음에 열 때 받는다.
// 로그인 사용자(id)가 바뀌기 전에 보낸 요청과, 새로고침 전에 시작한 더 보기 요청의 응답은 버린다.
export function useRecordsData({
  activeTab,
  currentUser,
  invalidateNowEnglishRecords,
  isSessionModalOpen,
  loadDiaryEntries,
  loadNowEnglishRecords,
  refreshSession,
  setSavedExpressionSearchQuery,
  setSelectedSavedExpressionTag,
  setSelectedSavedExpressionTagAnchorId,
  setSelectedSession,
  setShowAllDateGroups
}: {
  activeTab: RecordsContentTab;
  currentUser: ReturnType<typeof useSession>["currentUser"];
  invalidateNowEnglishRecords: () => void;
  isSessionModalOpen: boolean;
  loadDiaryEntries: () => Promise<void>;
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
  // 아직 부르지 않은 목록도 "불러오는 중"으로 시작해, 탭을 처음 열 때 빈 상태가 잠깐 보이지 않게 한다.
  const [isSavedExpressionsLoading, setIsSavedExpressionsLoading] = useState(true);
  const [hasMoreSavedExpressions, setHasMoreSavedExpressions] = useState(false);
  const [isLoadingMoreSavedExpressions, setIsLoadingMoreSavedExpressions] = useState(false);
  const [savedExpressionError, setSavedExpressionError] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [historyError, setHistoryError] = useState("");

  // 로그인 사용자가 바뀔 때마다 1씩 늘린다. 요청을 보낼 때의 값과 응답이 올 때의 값이 다르면 그 응답을 버린다.
  const userGenerationRef = useRef(0);
  const userIdRef = useRef(userId);
  // 더 보기 요청마다, 그리고 새로고침이 시작될 때 1씩 늘린다.
  const moreHistoryRequestRef = useRef(0);

  // 지금 사용자에게 이미 부른 것. 표현은 첫 페이지("page")와 전체("all", 상세 모달의 저장 여부 확인용)를 구분한다.
  const historyRequestedRef = useRef(false);
  const todayRequestedRef = useRef(false);
  const savedRequestedRef = useRef<"none" | "page" | "all">("none");
  const savedCompleteRef = useRef(false);
  const savedCursorRef = useRef<number | null>(null);
  const savedRequestRef = useRef(0);
  const loadingMoreSavedRef = useRef(false);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const savedRevision = useRef(0);
  const savedIds = useMemo(() => buildSavedExpressionIdMap(savedExpressions), [savedExpressions]);
  const bookmarks = useExpressionBookmarkActions(userId, savedIds, (saved) => {
    savedRevision.current += 1;
    setSavedExpressions((items) => [saved, ...items.filter((item) => item.id !== saved.id)]);
  }, (id) => {
    savedRevision.current += 1;
    setSavedExpressions((items) => items.filter((item) => item.id !== id));
  });

  function getPhraseSave(request: SaveExpressionRequest) {
    const key = normalizeExpressionKey(request.expression);
    return {
      isSaved: Boolean(savedIds[key]),
      isSaving: isSavedExpressionsLoading || bookmarks.savingExpressionKeys.includes(key),
      onToggle: () => { void bookmarks.toggle(request); }
    };
  }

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

  const loadTodayStatus = useCallback(async () => {
    const generation = userGenerationRef.current;
    const status = await getTodayWritingStatus().catch(() => null);
    if (generation === userGenerationRef.current && status) {
      setTodayStatus(status);
    }
  }, []);

  // all이 참이면 전체(상세 모달), 아니면 첫 페이지(내 표현 탭)를 받아 목록을 바꾼다.
  const loadSavedExpressions = useCallback(async (all: boolean) => {
    const revision = savedRevision.current;
    const generation = userGenerationRef.current;
    const request = ++savedRequestRef.current;
    const isCurrent = () => generation === userGenerationRef.current && request === savedRequestRef.current;
    savedRequestedRef.current = all ? "all" : "page";
    loadingMoreSavedRef.current = false;
    setIsLoadingMoreSavedExpressions(false);
    try {
      setIsSavedExpressionsLoading(true);
      setSavedExpressionError("");
      const response = await (all ? getSavedExpressions() : getSavedExpressions({ limit: SAVED_EXPRESSION_PAGE_SIZE }));
      if (!isCurrent()) {
        return;
      }
      if (savedRevision.current === revision) {
        const hasMore = !all && response.length >= SAVED_EXPRESSION_PAGE_SIZE;
        savedCursorRef.current = response[response.length - 1]?.id ?? null;
        savedCompleteRef.current = !hasMore;
        setSavedExpressions(response);
        setHasMoreSavedExpressions(hasMore);
      }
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

  const loadMoreSavedExpressions = useCallback(async () => {
    const beforeId = savedCursorRef.current;
    if (beforeId === null || loadingMoreSavedRef.current) {
      return;
    }
    const generation = userGenerationRef.current;
    const request = savedRequestRef.current;
    const isCurrent = () => generation === userGenerationRef.current && request === savedRequestRef.current;
    loadingMoreSavedRef.current = true;
    try {
      setIsLoadingMoreSavedExpressions(true);
      setSavedExpressionError("");
      const nextPage = await getSavedExpressions({ limit: SAVED_EXPRESSION_PAGE_SIZE, beforeId });
      if (!isCurrent()) {
        return;
      }
      const nextCursor = nextPage[nextPage.length - 1]?.id ?? null;
      // 커서가 나아가지 않으면(페이징을 모르는 서버) 같은 목록을 되풀이해 받지 않는다.
      const hasMore = nextPage.length >= SAVED_EXPRESSION_PAGE_SIZE && nextCursor !== beforeId;
      savedCursorRef.current = nextCursor;
      savedCompleteRef.current = !hasMore;
      setSavedExpressions((current) => {
        const knownIds = new Set(current.map((item) => item.id));
        return [...current, ...nextPage.filter((item) => !knownIds.has(item.id))];
      });
      setHasMoreSavedExpressions(hasMore);
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      setSavedExpressionError(
        caughtError instanceof Error ? caughtError.message : "저장한 표현을 불러오지 못했어요."
      );
    } finally {
      if (isCurrent()) {
        loadingMoreSavedRef.current = false;
        setIsLoadingMoreSavedExpressions(false);
      }
    }
  }, []);

  const resetSavedPaging = useCallback(() => {
    savedRequestRef.current += 1;
    savedRequestedRef.current = "none";
    savedCompleteRef.current = false;
    savedCursorRef.current = null;
    loadingMoreSavedRef.current = false;
    setHasMoreSavedExpressions(false);
    setIsLoadingMoreSavedExpressions(false);
  }, []);

  // 내 표현 탭은 '질문 히스토리로 가기'와 다시 써보기에 작문 기록이 필요하다.
  const needsHistory = activeTab === "history" || activeTab === "expressions";
  const needsSavedPage = activeTab === "expressions";

  useEffect(() => {
    if (userIdRef.current !== userId) {
      userIdRef.current = userId;
      userGenerationRef.current += 1;
      // 앞 사용자의 기록·표현·더 보기 상태는 새 사용자(또는 로그아웃 상태)에게 이어지지 않는다.
      moreHistoryRequestRef.current += 1;
      historyRequestedRef.current = false;
      todayRequestedRef.current = false;
      resetSavedPaging();
      setTodayStatus(null);
      setHistory([]);
      setHasMoreHistory(false);
      setIsLoadingMoreHistory(false);
      setIsHistoryLoading(true);
      setShowAllDateGroups(false);
      setHistoryError("");
      setSavedExpressions([]);
      setIsSavedExpressionsLoading(true);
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

    if (needsHistory && !historyRequestedRef.current) {
      historyRequestedRef.current = true;
      todayRequestedRef.current = true;
      void loadHistory();
    } else if (!todayRequestedRef.current) {
      // 프로필 카드의 오늘 상태는 어느 탭에서 열어도 필요하다.
      todayRequestedRef.current = true;
      void loadTodayStatus();
    }

    if (isSessionModalOpen && savedRequestedRef.current !== "all" && !savedCompleteRef.current) {
      void loadSavedExpressions(true);
    } else if (needsSavedPage && savedRequestedRef.current === "none") {
      void loadSavedExpressions(false);
    }
  }, [
    userId,
    needsHistory,
    needsSavedPage,
    isSessionModalOpen,
    loadHistory,
    loadTodayStatus,
    loadSavedExpressions,
    resetSavedPaging,
    setSavedExpressionSearchQuery,
    setSelectedSavedExpressionTag,
    setSelectedSavedExpressionTagAnchorId,
    setSelectedSession,
    setShowAllDateGroups
  ]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    // 새로고침 전에 시작한 더 보기 응답은 새 목록에 붙이지 않는다.
    moreHistoryRequestRef.current += 1;
    setIsLoadingMoreHistory(false);
    const startUserId = userIdRef.current;
    const sessionRefresh = refreshSession();
    let reloadNow: Promise<void> | undefined;
    if (activeTabRef.current === "now") {
      reloadNow = loadNowEnglishRecords();
    } else {
      invalidateNowEnglishRecords();
    }
    const [user] = await Promise.all([sessionRefresh, reloadNow, loadDiaryEntries()]);
    // 사용자가 바뀌었으면 로그인 사용자 효과가 새 사용자 기준으로 다시 불러온다.
    if (user && user.id === startUserId) {
      const tab = activeTabRef.current;
      const reloads: Promise<void>[] = [];
      if (tab === "history" || tab === "expressions") {
        historyRequestedRef.current = true;
        reloads.push(loadHistory());
      } else {
        historyRequestedRef.current = false;
        reloads.push(loadTodayStatus());
      }
      if (tab === "expressions") {
        reloads.push(loadSavedExpressions(false));
      } else {
        resetSavedPaging();
      }
      await Promise.all(reloads);
    } else if (!user) {
      resetSavedPaging();
      setSavedExpressions([]);
      setIsSavedExpressionsLoading(false);
    }
    setIsRefreshing(false);
  }, [
    invalidateNowEnglishRecords,
    loadDiaryEntries,
    loadHistory,
    loadNowEnglishRecords,
    loadSavedExpressions,
    loadTodayStatus,
    refreshSession,
    resetSavedPaging
  ]);

  return {
    getPhraseSave,
    handleRefresh,
    hasMoreHistory,
    hasMoreSavedExpressions,
    history,
    historyError,
    isHistoryLoading,
    isLoadingMoreHistory,
    isLoadingMoreSavedExpressions,
    isRefreshing,
    isSavedExpressionsLoading,
    loadMoreHistory,
    loadMoreSavedExpressions,
    savedExpressionError,
    savedExpressions,
    setSavedExpressions,
    todayStatus
  };
}
