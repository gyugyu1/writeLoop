import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, FlatList, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MobileNavBar, { useMobileNavBottomSpacing } from "@/components/mobile-nav-bar";
import MobileScreenHeader from "@/components/mobile-screen-header";
import {
  type RecordsBoard,
  RecordsContentTabRow,
  RecordsErrorMessages,
  RecordsLoadingState,
  RecordsLoginCard,
  RecordsMonthCalendarModal,
  RecordsProfileCard,
  buildDiaryBoard,
  buildHistoryBoard,
  buildNowBoard,
  buildSavedExpressionsBoard
} from "@/components/records/records-sections";
import { HistorySessionDetailModal } from "@/components/records/records-detail-modal";
import {
  type RecordsContentTab,
  INITIAL_VISIBLE_DATE_GROUPS,
  getLatestAttempt,
  getLatestSessionTimestamp,
  formatHistoryDateKey,
  normalizeRecordsContentTab,
  getVisibleSavedExpressionTags,
  isEligibleTagPracticeExpression,
  collectTagPracticeExpressions,
  trimSavedExpressionLookupValue,
  resolveSavedExpressionPracticeTarget,
  buildHistoryFeedbackState
} from "@/components/records/records-helpers";
import { styles } from "@/components/records/records-styles";
import { useNowEnglishRecords } from "@/components/records/use-now-english-records";
import { useRecordsData } from "@/components/records/use-records-data";
import { useRecordsDiary } from "@/components/records/use-records-diary";
import { useRecordsDateScroll } from "@/components/records/use-records-date-scroll";
import { useRecordsMonthCalendar } from "@/components/records/use-records-month-calendar";
import { useSavedExpressionFilters } from "@/components/records/use-saved-expression-filters";
import { deleteSavedExpression } from "@/lib/api";
import { savePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { useReportArrival } from "@/lib/report-arrival";
import { useSession } from "@/lib/session";
import type { DiaryEntry, HistorySession, SavedExpression } from "@/lib/types";

// 첫 그리기에 담는 행 수. 고른 날짜가 더 아래면 그 행까지 늘린다(스크롤하려면 위치를 알아야 한다).
const INITIAL_RENDERED_ROWS = 20;

export default function RecordsScreen() {
  const params = useLocalSearchParams<{ date?: string; tab?: string }>();
  if (params.tab === "report") return <Redirect href="/report" />;
  return <RecordsContent date={params.date} tab={params.tab} />;
}

function RecordsContent({ date, tab }: { date?: string; tab?: string }) {
  const requestedDateKey = typeof date === "string" ? date : "";
  const requestedTab = normalizeRecordsContentTab(tab);
  const highlightedDateKey = /^\d{4}-\d{2}-\d{2}$/.test(requestedDateKey) ? requestedDateKey : "";
  const { currentUser, isHydrating, refreshSession } = useSession();
  const { report } = useReportArrival();
  const navBottomSpacing = useMobileNavBottomSpacing(28);
  const [activeTab, setActiveTab] = useState<RecordsContentTab>(requestedTab);
  const [deletingSavedExpressionIds, setDeletingSavedExpressionIds] = useState<Record<number, boolean>>({});
  const [savedExpressionSearchQuery, setSavedExpressionSearchQuery] = useState("");
  const [selectedSavedExpressionTag, setSelectedSavedExpressionTag] = useState<string | null>(null);
  const [selectedSavedExpressionTagAnchorId, setSelectedSavedExpressionTagAnchorId] = useState<number | null>(
    null
  );
  const [openSavedExpressionPrompts, setOpenSavedExpressionPrompts] = useState<Record<number, boolean>>(
    {}
  );
  const [openDates, setOpenDates] = useState<Record<string, boolean>>({});
  const [showAllDateGroups, setShowAllDateGroups] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState(highlightedDateKey);
  const [selectedSession, setSelectedSession] = useState<HistorySession | null>(null);

  useEffect(() => {
    setActiveTab(requestedTab);
  }, [requestedTab]);

  const {
    invalidateNowEnglishRecords,
    isNowEnglishLoading,
    loadNowEnglishRecords,
    nowEnglishEntries,
    nowEnglishError,
    nowEnglishRecordGroups
  } = useNowEnglishRecords(currentUser?.id ?? null, activeTab === "now");

  const {
    diaryEntries,
    diaryError,
    hasMoreDiary,
    isDiaryLoading,
    isLoadingMoreDiary,
    loadDiaryEntries,
    loadMoreDiaryEntries,
    todayDiaryEntry
  } = useRecordsDiary(currentUser?.id ?? null);

  const {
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
    getPhraseSave,
    savedExpressionError,
    savedExpressions,
    setSavedExpressions,
    todayStatus
  } = useRecordsData({
    activeTab,
    currentUser,
    invalidateNowEnglishRecords,
    isSessionModalOpen: selectedSession !== null,
    loadDiaryEntries,
    loadNowEnglishRecords,
    refreshSession,
    setSavedExpressionSearchQuery,
    setSelectedSavedExpressionTag,
    setSelectedSavedExpressionTagAnchorId,
    setSelectedSession,
    setShowAllDateGroups
  });

  const groupedHistoryEntries = useMemo(() => {
    const grouped = history.reduce<Record<string, HistorySession[]>>((accumulator, session) => {
      const dateKey = formatHistoryDateKey(getLatestSessionTimestamp(session));
      accumulator[dateKey] = [...(accumulator[dateKey] ?? []), session];
      return accumulator;
    }, {});

    return Object.keys(grouped)
      .sort((left, right) => right.localeCompare(left))
      .map((dateKey) => ({
        dateKey,
        sessions: [...grouped[dateKey]].sort((left, right) =>
          getLatestSessionTimestamp(right).localeCompare(getLatestSessionTimestamp(left))
        )
      }));
  }, [history]);

  const visibleGroupedHistoryEntries = useMemo(() => {
    if (
      showAllDateGroups ||
      groupedHistoryEntries.length <= INITIAL_VISIBLE_DATE_GROUPS
    ) {
      return groupedHistoryEntries;
    }

    const highlightedIndex = selectedDateKey
      ? groupedHistoryEntries.findIndex((entry) => entry.dateKey === selectedDateKey)
      : -1;
    const visibleCount =
      highlightedIndex >= 0
        ? Math.max(INITIAL_VISIBLE_DATE_GROUPS, highlightedIndex + 1)
        : INITIAL_VISIBLE_DATE_GROUPS;

    return groupedHistoryEntries.slice(0, visibleCount);
  }, [groupedHistoryEntries, selectedDateKey, showAllDateGroups]);

  const hiddenDateGroupCount = Math.max(
    groupedHistoryEntries.length - visibleGroupedHistoryEntries.length,
    0
  );
  const {
    canGoToNextCalendarMonth,
    canGoToPreviousCalendarMonth,
    handleCloseCalendar,
    handleOpenCalendar,
    handleSelectCalendarDate,
    isCalendarOpen,
    monthCalendar,
    setCalendarMonthCursor
  } = useRecordsMonthCalendar({
    groupedHistoryEntries,
    selectedDateKey,
    setOpenDates,
    setSelectedDateKey
  });

  useEffect(() => {
    setSelectedDateKey(highlightedDateKey);
  }, [highlightedDateKey]);

  const {
    handleResetSavedExpressionControls,
    handleSelectSavedExpressionTag,
    normalizedSavedExpressionSearch,
    savedExpressionSectionMeta,
    savedExpressionTagOptions,
    selectedSavedExpressionTagLabel,
    visibleSavedExpressions
  } = useSavedExpressionFilters({
    hasMoreSavedExpressions,
    savedExpressionSearchQuery,
    savedExpressions,
    selectedSavedExpressionTag,
    setSavedExpressionSearchQuery,
    setSelectedSavedExpressionTag,
    setSelectedSavedExpressionTagAnchorId
  });

  useEffect(() => {
    setOpenDates((current) => {
      const next: Record<string, boolean> = {};
      let changed = Object.keys(current).length !== groupedHistoryEntries.length;
      const hasHighlightedDate = selectedDateKey
        ? groupedHistoryEntries.some((entry) => entry.dateKey === selectedDateKey)
        : false;

      groupedHistoryEntries.forEach(({ dateKey }, index) => {
        const nextValue =
          dateKey === selectedDateKey
            ? true
            : current[dateKey] ?? (hasHighlightedDate ? false : index === 0);
        next[dateKey] = nextValue;
        if (current[dateKey] !== nextValue) {
          changed = true;
        }
      });

      return changed ? next : current;
    });
  }, [groupedHistoryEntries, selectedDateKey]);

  const renderedDateKeys = useMemo(
    () =>
      activeTab === "history" && currentUser && !isHistoryLoading
        ? visibleGroupedHistoryEntries.map((entry) => entry.dateKey)
        : [],
    [activeTab, currentUser, isHistoryLoading, visibleGroupedHistoryEntries]
  );

  const { CellRenderer, handleDateGroupLayout, listRef } = useRecordsDateScroll<RecordsBoard["rows"][number]>({
    groupedHistoryEntries,
    openDates,
    renderedDateKeys,
    selectedDateKey
  });

  function handleOpenDiaryEntry(entry: DiaryEntry) {
    router.push({ pathname: "/diary/[entryId]", params: { entryId: entry.entryId } });
  }

  function handleOpenDiaryCalendar() {
    router.push("/diary" as never);
  }

  // 오늘 일기가 이미 있으면 그 일기를 열고(완료면 보기, 임시저장이면 이어 쓰기), 없으면 새로 쓴다.
  function handleWriteTodayDiary() {
    if (todayDiaryEntry) {
      handleOpenDiaryEntry(todayDiaryEntry);
      return;
    }
    router.push("/diary/write" as never);
  }

  function handleOpenSession(session: HistorySession) {
    setSelectedSession(session);
  }

  function handleCloseSessionModal() {
    setSelectedSession(null);
  }

  function handleResumeSession(session: HistorySession) {
    const latestAttempt = getLatestAttempt(session);
    if (!latestAttempt?.visibleFeedback || session.status === "COMPLETED") {
      return;
    }

    const nextState = buildHistoryFeedbackState(session, latestAttempt);
    savePracticeFeedbackState(nextState);
    setSelectedSession(null);
    router.push({
      pathname: "/practice/feedback",
      params: {
        difficulty: session.difficulty,
        promptId: session.promptId
      }
    });
  }

  function handleDeleteSavedExpression(savedExpression: SavedExpression) {
    Alert.alert(
      "저장한 표현을 삭제할까요?",
      "삭제하면 이 표현은 저장 목록에서 사라져요.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "삭제",
          style: "destructive",
          onPress: () => void confirmDeleteSavedExpression(savedExpression.id)
        }
      ]
    );
  }

  async function confirmDeleteSavedExpression(savedExpressionId: number) {
    try {
      setDeletingSavedExpressionIds((current) => ({ ...current, [savedExpressionId]: true }));
      await deleteSavedExpression(savedExpressionId);
      setSavedExpressions((current) => current.filter((item) => item.id !== savedExpressionId));
      setOpenSavedExpressionPrompts((current) => {
        const next = { ...current };
        delete next[savedExpressionId];
        return next;
      });
    } catch (caughtError) {
      Alert.alert(
        "삭제에 실패했어요",
        caughtError instanceof Error ? caughtError.message : "잠시 후 다시 시도해 주세요."
      );
    } finally {
      setDeletingSavedExpressionIds((current) => {
        const next = { ...current };
        delete next[savedExpressionId];
        return next;
      });
    }
  }

  function toggleSavedExpressionPrompt(savedExpressionId: number) {
    setOpenSavedExpressionPrompts((current) => ({
      ...current,
      [savedExpressionId]: !current[savedExpressionId]
    }));
  }

  const findHistorySessionForSavedExpression = useCallback((savedExpression: SavedExpression) => {
    const promptId = trimSavedExpressionLookupValue(savedExpression.promptId);
    const promptQuestionEn = trimSavedExpressionLookupValue(savedExpression.promptQuestionEn);
    const promptQuestionKo = trimSavedExpressionLookupValue(savedExpression.promptQuestionKo);
    const promptTopic = trimSavedExpressionLookupValue(savedExpression.promptTopic);

    const matches = history.filter((session) => {
      if (promptId && session.promptId === promptId) {
        return true;
      }
      if (promptQuestionEn && session.questionEn.trim() === promptQuestionEn) {
        return true;
      }
      if (promptQuestionKo && session.questionKo.trim() === promptQuestionKo) {
        return true;
      }
      return Boolean(promptTopic && session.topic.trim() === promptTopic);
    });

    if (matches.length === 0) {
      return null;
    }

    return [...matches].sort((left, right) =>
      getLatestSessionTimestamp(right).localeCompare(getLatestSessionTimestamp(left))
    )[0];
  }, [history]);

  function handleOpenSavedExpressionHistory(savedExpression: SavedExpression) {
    const targetSession = findHistorySessionForSavedExpression(savedExpression);
    if (!targetSession) {
      Alert.alert("기록을 찾지 못했어요", "이 질문의 작문 기록을 아직 찾지 못했어요.");
      return;
    }

    const dateKey = formatHistoryDateKey(getLatestSessionTimestamp(targetSession));
    setActiveTab("history");
    setShowAllDateGroups(true);
    setSelectedDateKey(dateKey);
    setOpenDates((current) => ({
      ...current,
      [dateKey]: true
    }));
    setSelectedSession(targetSession);
  }

  function handlePracticeSavedExpression(savedExpression: SavedExpression) {
    const linkedSession = findHistorySessionForSavedExpression(savedExpression);
    const practiceTarget = resolveSavedExpressionPracticeTarget(savedExpression, linkedSession);
    const expression = savedExpression.expression.trim();

    if (!practiceTarget || !expression) {
      Alert.alert(
        "연습을 시작할 수 없어요",
        "이 표현을 다시 써볼 질문 정보를 아직 찾지 못했어요."
      );
      return;
    }

    router.push({
      pathname: "/practice/write",
      params: {
        difficulty: practiceTarget.difficulty,
        promptId: practiceTarget.promptId,
        prefillExpression: expression
      }
    });
  }

  const selectedTagPracticeCandidate = useMemo(() => {
    if (!selectedSavedExpressionTag) {
      return null;
    }

    const anchorSavedExpression =
      selectedSavedExpressionTagAnchorId == null
        ? null
        : visibleSavedExpressions.find((item) => item.id === selectedSavedExpressionTagAnchorId) ?? null;

    const prioritizedSavedExpressions = anchorSavedExpression
      ? [
          anchorSavedExpression,
          ...visibleSavedExpressions.filter((item) => item.id !== anchorSavedExpression.id)
        ]
      : visibleSavedExpressions;

    for (const savedExpression of prioritizedSavedExpressions) {
      if (!getVisibleSavedExpressionTags(savedExpression).includes(selectedSavedExpressionTag)) {
        continue;
      }

      const linkedSession = findHistorySessionForSavedExpression(savedExpression);
      const practiceTarget = resolveSavedExpressionPracticeTarget(savedExpression, linkedSession);
      const expression = savedExpression.expression.trim();
      const expressions = collectTagPracticeExpressions(
        selectedSavedExpressionTag,
        savedExpression,
        visibleSavedExpressions
      );

      if (practiceTarget && expression && isEligibleTagPracticeExpression(expression) && expressions.length > 0) {
        return {
          savedExpression,
          practiceTarget,
          expression: expressions[0] ?? expression,
          expressions
        };
      }
    }

    return null;
  }, [
    findHistorySessionForSavedExpression,
    selectedSavedExpressionTag,
    selectedSavedExpressionTagAnchorId,
    visibleSavedExpressions
  ]);

  function handlePracticeSelectedSavedExpressionTag() {
    if (!selectedSavedExpressionTag) {
      return;
    }

    if (!selectedTagPracticeCandidate) {
      Alert.alert(
        "연습을 시작할 수 없어요",
        "이 태그에 연결된 다시 써보기 표현을 아직 찾지 못했어요."
      );
      return;
    }

    router.push({
      pathname: "/practice/write",
      params: {
        difficulty: selectedTagPracticeCandidate.practiceTarget.difficulty,
        promptId: selectedTagPracticeCandidate.practiceTarget.promptId,
        prefillExpression:
          selectedTagPracticeCandidate.expressions[0] ?? selectedTagPracticeCandidate.expression,
        practiceTag: selectedSavedExpressionTag,
        practiceTagLabel: selectedSavedExpressionTagLabel,
        practiceExpressions: JSON.stringify(selectedTagPracticeCandidate.expressions)
      }
    });
  }

  if (isHydrating) {
    return (
      <RecordsLoadingState />
    );
  }

  const showLoginCard = !currentUser && activeTab !== "now";

  function buildActiveBoard(): RecordsBoard {
    switch (activeTab) {
      case "history":
        return buildHistoryBoard({
          groupedHistoryEntries,
          handleDateGroupLayout,
          handleOpenCalendar,
          handleOpenSession,
          hasMoreHistory,
          hiddenDateGroupCount,
          history,
          isHistoryLoading,
          isLoadingMoreHistory,
          loadMoreHistory,
          openDates,
          setOpenDates,
          setShowAllDateGroups,
          showAllDateGroups,
          todayStatus,
          visibleGroupedHistoryEntries
        });
      case "diary":
        return buildDiaryBoard({
          diaryEntries,
          handleOpenDiaryCalendar,
          handleOpenDiaryEntry,
          handleWriteTodayDiary,
          hasMoreDiary,
          isDiaryLoading,
          isLoadingMoreDiary,
          loadMoreDiaryEntries,
          todayDiaryEntry
        });
      case "now":
        return buildNowBoard({ isNowEnglishLoading, nowEnglishEntries, nowEnglishRecordGroups });
      default:
        return buildSavedExpressionsBoard({
          deletingSavedExpressionIds,
          findHistorySessionForSavedExpression,
          handleDeleteSavedExpression,
          handleOpenSavedExpressionHistory,
          handlePracticeSavedExpression,
          handlePracticeSelectedSavedExpressionTag,
          handleResetSavedExpressionControls,
          handleSelectSavedExpressionTag,
          hasMoreSavedExpressions,
          isLoadingMoreSavedExpressions,
          isSavedExpressionsLoading,
          loadMoreSavedExpressions,
          normalizedSavedExpressionSearch,
          openSavedExpressionPrompts,
          savedExpressionSearchQuery,
          savedExpressionSectionMeta,
          savedExpressionTagOptions,
          savedExpressions,
          selectedSavedExpressionTag,
          selectedSavedExpressionTagLabel,
          selectedTagPracticeCandidate,
          setSavedExpressionSearchQuery,
          toggleSavedExpressionPrompt,
          visibleSavedExpressions
        });
    }
  }

  const board = showLoginCard ? null : buildActiveBoard();
  const rows = board?.rows ?? [];
  const selectedRowIndex = selectedDateKey ? rows.findIndex((row) => row.key === `history:${selectedDateKey}`) : -1;

  // 요소로 넘겨야 다시 그릴 때 검색창이 새로 만들어지지 않는다.
  const listHeader = (
    <>
      <View style={styles.listHeader}>
        <MobileScreenHeader title="기록" />

        {showLoginCard ? (
          <RecordsLoginCard activeTab={activeTab} />
        ) : (
          <>
            <RecordsProfileCard
              currentUser={currentUser}
              handleWriteTodayDiary={handleWriteTodayDiary}
              history={history}
              isDiaryLoading={isDiaryLoading}
              todayDiaryEntry={todayDiaryEntry}
              todayStatus={todayStatus}
            />

            <RecordsContentTabRow activeTab={activeTab} setActiveTab={setActiveTab} />
          </>
        )}
      </View>

      {board ? <View style={[styles.boardHead, styles.boardHeadSpacing]}>{board.head}</View> : null}
    </>
  );

  const listFooter = board ? (
    <>
      <View style={[styles.boardTail, board.tail.length > 0 && styles.boardTailFilled]}>{board.tail}</View>
      <RecordsErrorMessages
        activeTab={activeTab}
        diaryError={diaryError}
        historyError={historyError}
        nowEnglishError={nowEnglishError}
        savedExpressionError={savedExpressionError}
      />
    </>
  ) : null;

  return (
    <>
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.screen}>
          <FlatList
            ref={listRef}
            data={rows}
            keyExtractor={(row) => row.key}
            renderItem={({ item, index }) => (
              <View style={[styles.boardRow, index === 0 && styles.boardRowFirst]}>{item.node}</View>
            )}
            CellRendererComponent={CellRenderer}
            initialNumToRender={Math.max(INITIAL_RENDERED_ROWS, selectedRowIndex + 1)}
            // 켜 두면 안드로이드에서 화면 밖 행의 글자가 비어 보일 수 있다.
            removeClippedSubviews={false}
            contentContainerStyle={[styles.listContent, { paddingBottom: navBottomSpacing }]}
            ListHeaderComponent={listHeader}
            ListFooterComponent={listFooter}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => {
                  void handleRefresh();
                  void report?.reload();
                }}
              />
            }
          />

          <MobileNavBar activeTab="records" />
        </View>
      </SafeAreaView>

      <HistorySessionDetailModal
        getPhraseSave={getPhraseSave}
        onClose={handleCloseSessionModal}
        onResume={handleResumeSession}
        session={selectedSession}
      />

      <RecordsMonthCalendarModal
        canGoToNextCalendarMonth={canGoToNextCalendarMonth}
        canGoToPreviousCalendarMonth={canGoToPreviousCalendarMonth}
        handleCloseCalendar={handleCloseCalendar}
        handleSelectCalendarDate={handleSelectCalendarDate}
        isCalendarOpen={isCalendarOpen}
        monthCalendar={monthCalendar}
        setCalendarMonthCursor={setCalendarMonthCursor}
      />
    </>
  );
}
