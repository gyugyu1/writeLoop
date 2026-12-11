import { useFocusEffect } from "@react-navigation/native";
import { useReflectionArrival } from "@/lib/now-in-english/arrival-context";
import { useReportArrival } from "@/lib/report-arrival";
import { Redirect, router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import HomeFeatureTutorial from "@/components/home-feature-tutorial";
import { HomeGuideModal } from "@/components/home/home-guide-modal";
import MobileNavBar, { useMobileNavBottomSpacing } from "@/components/mobile-nav-bar";
import {
  DifficultySectionContent,
  FeaturedRecommendationContent,
  HomeDiarySectionContent,
  HomeLoadingState,
  HomeStatusPanel,
  HomeUtilityRow,
  MonthCalendarModal,
  NowInEnglishSectionContent,
  QuestionSectionHeader
} from "@/components/home/home-sections";
import { styles } from "@/components/home/home-styles";
import {
  type HomeDiaryCalendarCell,
  parseDateKey,
  getIncompleteLoopCopy,
  getIncompleteLoopInlineTitle,
  formatIncompleteLoopSavedAt,
  getMonthStart,
  isSameMonth,
  formatDiaryMonthLabel,
  calculateDiaryStreakDays,
  buildHomeDiaryMonthCalendar,
  buildWeekChips
} from "@/components/home/home-helpers";
import { useHomeData } from "@/components/home/use-home-data";
import { useHomeMonthCalendar } from "@/components/home/use-home-month-calendar";
import { useHomeTutorial } from "@/components/home/use-home-tutorial";
import { getDiaryEntries, getDiaryEntry, trackDailyPromptClick } from "@/lib/api";
import { findTodayDiaryEntry, formatSeoulDateKey, getTodayDiaryButtonLabel } from "@/lib/diary-today";
import { getDifficultyMeta } from "@/lib/difficulty";
import { buildLoginHref } from "@/lib/login-redirect";
import { formatNowInEnglishCount } from "@/lib/now-in-english-count";
import { useAppOverlayStatus } from "@/lib/app-overlay-status";
import { useSession } from "@/lib/session";
import { useNotificationSettings } from "@/lib/use-notification-settings";
import { getStreakMascotStage } from "@/lib/streak-mascot";
import type { DailyDifficulty, DiaryCalendarDay, DiaryCalendarSummary, DiaryEntry } from "@/lib/types";

// 맨 아래 카드와 탭 사이 간격
const HOME_NAV_GAP = 28;

export default function HomeScreen() {
  const { currentUser, isHydrating, refreshSession } = useSession();
  const { settings, isEnabled } = useNotificationSettings();
  const { unread, refresh } = useReflectionArrival();
  const { report } = useReportArrival();
  const reloadReport = report?.reload;
  useFocusEffect(useCallback(() => {
    refresh();
    void reloadReport?.();
  }, [refresh, reloadReport]));
  const { appUpdateNoticePhase } = useAppOverlayStatus();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const navBottomSpacing = useMobileNavBottomSpacing(HOME_NAV_GAP);
  const {
    diaryCalendarError,
    diaryCalendarSummary,
    featuredRecommendation,
    featuredRecommendationDifficulty,
    featuredRecommendationError,
    featuredRecommendationItem,
    featuredRecommendationPrompt,
    handleRefresh,
    incompleteLoop,
    isDiaryCalendarLoading,
    isFeaturedRecommendationLoading,
    isFeaturedRecommendationTranslationVisible,
    isInitialHomeLoadComplete,
    isRefreshing,
    nowInEnglishSummary,
    setIsFeaturedRecommendationTranslationVisible,
    statusError,
    todayStatus
  } = useHomeData({
    currentUser,
    refreshSession
  });
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [diaryMonthCursor, setDiaryMonthCursor] = useState(() => getMonthStart(new Date()));
  const historyRoute: Href = currentUser ? "/records" : buildLoginHref("/records");
  const diaryOverviewRoute: Href = currentUser ? "/diary" : buildLoginHref("/diary");
  const featuredDifficultyMeta = getDifficultyMeta(
    featuredRecommendation?.difficulty ?? featuredRecommendationDifficulty
  );

  const displayedStreakDays = Math.max(todayStatus?.streakDays ?? 0, todayStatus?.completed ? 1 : 0);
  const homeStatusMascot = useMemo(
    () => getStreakMascotStage(displayedStreakDays),
    [displayedStreakDays]
  );

  const weekChips = useMemo(() => buildWeekChips(todayStatus), [todayStatus]);
  const incompleteLoopCopy = useMemo(
    () => (incompleteLoop ? getIncompleteLoopCopy(incompleteLoop.step) : null),
    [incompleteLoop]
  );
  const incompleteLoopSavedAt = useMemo(
    () => (incompleteLoop ? formatIncompleteLoopSavedAt(incompleteLoop.updatedAt) : ""),
    [incompleteLoop]
  );
  const incompleteLoopInlineNote = useMemo(() => {
    if (!incompleteLoop) {
      return "";
    }

    return [getIncompleteLoopInlineTitle(incompleteLoop.step), incompleteLoopSavedAt]
      .filter(Boolean)
      .join(" · ");
  }, [incompleteLoop, incompleteLoopSavedAt]);
  const diaryTodayKey = formatSeoulDateKey(new Date());
  const diaryDaysByDate = useMemo(() => {
    const grouped = new Map<string, DiaryCalendarSummary["days"][number]>();
    (diaryCalendarSummary?.days ?? []).forEach((day) => {
      grouped.set(day.date, day);
    });

    return grouped;
  }, [diaryCalendarSummary?.days]);
  const diaryEntryDateKeys = useMemo(() => new Set(diaryDaysByDate.keys()), [diaryDaysByDate]);
  const nowInEnglishDateKeys = useMemo(
    () => new Set((nowInEnglishSummary?.entries ?? []).map((entry) => entry.dateKey)),
    [nowInEnglishSummary?.entries]
  );
  const diaryStreakDays = useMemo(
    () => calculateDiaryStreakDays(diaryEntryDateKeys, diaryTodayKey),
    [diaryEntryDateKeys, diaryTodayKey]
  );
  const answerHistoryCount = todayStatus?.totalAnswerSessions ?? 0;
  const writingStreakBadgeLabel =
    displayedStreakDays > 0 ? `작문 ${displayedStreakDays}일 연속` : "작문 대기 중";
  const diaryStreakBadgeLabel =
    diaryStreakDays > 0 ? `일기 ${diaryStreakDays}일 연속` : "일기 대기 중";
  // 학습 일지 한 줄. 영어조각은 서버가 최근 120개까지만 주므로 그 이상이면 '120+'로 보인다(lib/now-in-english-count).
  const statusMetaLines = [
    `질문 ${answerHistoryCount.toLocaleString("ko-KR")} · 일기 ${(diaryCalendarSummary?.totalEntries ?? 0).toLocaleString("ko-KR")} · 영어조각 ${formatNowInEnglishCount(nowInEnglishSummary?.entries.length ?? 0)}`
  ];
  const todayDiaryDay = diaryDaysByDate.get(diaryTodayKey);
  const userId = currentUser?.id;
  const [todayDiaryDetails, setTodayDiaryDetails] = useState<{
    userId: number;
    day: DiaryCalendarDay;
    entry: DiaryEntry | null;
  } | null>(null);
  useEffect(() => {
    if (userId == null || !todayDiaryDay) return;
    let active = true;
    // 달력은 생성 순서로 대표 일기를 고른다. 같은 날 여러 개면 목록과 같이 수정 순서를 쓴다.
    const request = todayDiaryDay.entryCount > 1
      ? getDiaryEntries().then((entries) => findTodayDiaryEntry(entries, diaryTodayKey))
      : getDiaryEntry(todayDiaryDay.entryId);
    void request.then((entry) => {
      if (active) setTodayDiaryDetails({ userId, day: todayDiaryDay, entry });
    }).catch(() => {});
    return () => { active = false; };
  }, [userId, todayDiaryDay, diaryTodayKey]);
  const todayDiaryEntry = todayDiaryDetails?.userId === userId && todayDiaryDetails?.day === todayDiaryDay
    ? todayDiaryDetails?.entry
    : undefined;
  const todayDiaryEntryId = todayDiaryEntry === undefined ? todayDiaryDay?.entryId : todayDiaryEntry?.entryId;
  const todayDiaryButtonLabel = todayDiaryEntry === undefined && todayDiaryEntryId
    ? "오늘 일기 보기"
    : getTodayDiaryButtonLabel(todayDiaryEntry ?? null);
  const nowInEnglishTodayCount = nowInEnglishSummary?.todayCount ?? 0;
  const nowInEnglishReminderEnabled = settings ? isEnabled && settings.now.enabled : null;
  const homeDiaryCalendar = useMemo(
    () => buildHomeDiaryMonthCalendar(diaryMonthCursor, diaryEntryDateKeys, diaryTodayKey),
    [diaryEntryDateKeys, diaryMonthCursor, diaryTodayKey]
  );
  const diaryMonthLabel = useMemo(() => formatDiaryMonthLabel(diaryMonthCursor), [diaryMonthCursor]);
  const canGoToNextDiaryMonth = useMemo(
    () => !isSameMonth(diaryMonthCursor, getMonthStart(parseDateKey(diaryTodayKey))),
    [diaryMonthCursor, diaryTodayKey]
  );
  const incompleteLoopRoute = useMemo<Href | null>(() => {
    if (!incompleteLoop) {
      return null;
    }

    if (incompleteLoop.step === "feedback") {
      return {
        pathname: "/practice/feedback",
        params: {
          difficulty: incompleteLoop.difficulty,
          promptId: incompleteLoop.promptId
        }
      };
    }

    if (incompleteLoop.step === "rewrite") {
      return {
        pathname: "/practice/write",
        params: {
          difficulty: incompleteLoop.difficulty,
          promptId: incompleteLoop.promptId,
          mode: "rewrite",
          resume: "1"
        }
      };
    }

    return {
      pathname: "/practice/write",
      params: {
        difficulty: incompleteLoop.difficulty,
        promptId: incompleteLoop.promptId
      }
    };
  }, [incompleteLoop]);

  const {
    diaryTutorialSectionRef,
    difficultyTutorialSectionRef,
    featuredTutorialSectionRef,
    handleAdvanceHomeTutorial,
    handleCloseHomeTutorial,
    homeScrollOffsetRef,
    homeScrollRef,
    homeScrollViewportRef,
    homeTutorialSpotlight,
    homeTutorialStepIndex,
    isHomeTutorialPositioning,
    isHomeTutorialVisible,
    nowEnglishTutorialSectionRef
  } = useHomeTutorial({
    appUpdateNoticePhase,
    currentUser,
    isCalendarOpen,
    isFeaturedRecommendationLoading,
    isGuideOpen,
    isInitialHomeLoadComplete,
    windowHeight,
    windowWidth
  });

  const {
    calendarError,
    calendarFooterLabel,
    calendarSummaryText,
    canGoToNextCalendarMonth,
    handleChangeCalendarMonth,
    handleCloseCalendar,
    handleOpenCalendar,
    handleOpenCalendarDate,
    isCalendarLoading,
    monthCalendar
  } = useHomeMonthCalendar({
    currentUser,
    diaryDaysByDate,
    isCalendarOpen,
    setIsCalendarOpen,
    todayStatus
  });

  const handleStart = useCallback((difficulty: DailyDifficulty) => {
    router.push({
      pathname: "/practice/[difficulty]",
      params: {
        difficulty
      }
    });
  }, []);

  const handleOpenNowInEnglish = useCallback(() => {
    router.push("/now" as Href);
  }, []);

  const handleOpenNowInEnglishReminder = useCallback(() => {
    router.push("/notification-settings" as Href);
  }, []);

  const handleOpenNowInEnglishRecords = useCallback(() => {
    router.push({
      pathname: "/records",
      params: { tab: "now" }
    } as Href);
  }, []);

  const handleChangeDiaryMonth = useCallback((direction: -1 | 1) => {
    setDiaryMonthCursor((current) =>
      getMonthStart(new Date(current.getFullYear(), current.getMonth() + direction, 1, 12))
    );
  }, []);

  const handleWriteTodayDiary = useCallback(() => {
    if (!currentUser) {
      router.push(buildLoginHref("/diary"));
      return;
    }

    if (todayDiaryEntryId) {
      router.push({
        pathname: "/diary/[entryId]",
        params: { entryId: todayDiaryEntryId }
      });
      return;
    }

    router.push("/diary/write");
  }, [currentUser, todayDiaryEntryId]);

  const handleOpenDiaryDate = useCallback(
    (cell: HomeDiaryCalendarCell) => {
      if (cell.isFuture) {
        return;
      }

      if (cell.isToday) {
        handleWriteTodayDiary();
        return;
      }

      if (!currentUser) {
        router.push(buildLoginHref("/diary"));
        return;
      }

      const diaryDay = diaryDaysByDate.get(cell.key);
      if (diaryDay) {
        router.push({
          pathname: "/diary/[entryId]",
          params: { entryId: diaryDay.entryId }
        } as Href);
        return;
      }

      router.push("/diary");
    },
    [currentUser, diaryDaysByDate, handleWriteTodayDiary]
  );

  const handleResumeLoop = useCallback(() => {
    if (!incompleteLoopRoute) {
      return;
    }

    router.push(incompleteLoopRoute);
  }, [incompleteLoopRoute]);

  const handleStartFeaturedPrompt = useCallback(() => {
    if (!featuredRecommendationPrompt) {
      return;
    }

    void trackDailyPromptClick(featuredRecommendationPrompt.id).catch(() => undefined);
    router.push({
      pathname: "/practice/write",
      params: {
        difficulty: featuredRecommendation?.difficulty ?? featuredRecommendationDifficulty,
        promptId: featuredRecommendationPrompt.id
      }
    });
  }, [
    featuredRecommendation?.difficulty,
    featuredRecommendationDifficulty,
    featuredRecommendationPrompt
  ]);

  if (isHydrating) {
    return <HomeLoadingState />;
  }

  if (!currentUser) {
    return <Redirect href="/login" />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.screen}>
        <View ref={homeScrollViewportRef} collapsable={false} style={styles.homeScrollViewport}>
          <ScrollView
            ref={homeScrollRef}
            contentContainerStyle={[styles.content, { paddingBottom: navBottomSpacing }]}
            onScroll={(event) => {
              homeScrollOffsetRef.current = event.nativeEvent.contentOffset.y;
            }}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => {
                  void handleRefresh();
                  refresh();
                  void reloadReport?.();
                }}
              />
            }
            removeClippedSubviews={false}
            scrollEventThrottle={16}
          >
            <HomeUtilityRow />
            <HomeStatusPanel
              diaryStreakBadgeLabel={diaryStreakBadgeLabel}
              handleOpenCalendar={handleOpenCalendar}
              handleResumeLoop={handleResumeLoop}
              historyRoute={historyRoute}
              homeStatusMascot={homeStatusMascot}
              incompleteLoop={incompleteLoop}
              incompleteLoopCopy={incompleteLoopCopy}
              incompleteLoopInlineNote={incompleteLoopInlineNote}
              statusError={statusError}
              statusMetaLines={statusMetaLines}
              weekChips={weekChips}
              writingStreakBadgeLabel={writingStreakBadgeLabel}
            />

            <View
              ref={nowEnglishTutorialSectionRef}
              collapsable={false}
              style={styles.nowEnglishSection}
            >
              <NowInEnglishSectionContent
                showNewReflection={isInitialHomeLoadComplete && unread}
                handleOpenNowInEnglish={handleOpenNowInEnglish}
                handleOpenNowInEnglishRecords={handleOpenNowInEnglishRecords}
                handleOpenNowInEnglishReminder={handleOpenNowInEnglishReminder}
                nowInEnglishReminderEnabled={nowInEnglishReminderEnabled}
                nowInEnglishTodayCount={nowInEnglishTodayCount}
              />
            </View>

            <View style={styles.sectionDivider} />

            <QuestionSectionHeader
              setIsGuideOpen={setIsGuideOpen}
            />

            <View
              ref={featuredTutorialSectionRef}
              collapsable={false}
              style={styles.featuredRecommendationSection}
            >
              <FeaturedRecommendationContent
                featuredDifficultyMeta={featuredDifficultyMeta}
                featuredRecommendationError={featuredRecommendationError}
                featuredRecommendationItem={featuredRecommendationItem}
                featuredRecommendationPrompt={featuredRecommendationPrompt}
                handleStartFeaturedPrompt={handleStartFeaturedPrompt}
                isFeaturedRecommendationLoading={isFeaturedRecommendationLoading}
                isFeaturedRecommendationTranslationVisible={isFeaturedRecommendationTranslationVisible}
                setIsFeaturedRecommendationTranslationVisible={setIsFeaturedRecommendationTranslationVisible}
              />
            </View>

            <View
              ref={difficultyTutorialSectionRef}
              collapsable={false}
              style={styles.difficultyTutorialSection}
            >
              <DifficultySectionContent
                handleStart={handleStart}
              />
            </View>

            <View style={styles.sectionDivider} />

            <View
              ref={diaryTutorialSectionRef}
              collapsable={false}
              style={styles.homeDiarySection}
            >
              <HomeDiarySectionContent
                canGoToNextDiaryMonth={canGoToNextDiaryMonth}
                diaryCalendarError={diaryCalendarError}
                diaryMonthLabel={diaryMonthLabel}
                diaryOverviewRoute={diaryOverviewRoute}
                handleChangeDiaryMonth={handleChangeDiaryMonth}
                handleOpenDiaryDate={handleOpenDiaryDate}
                handleWriteTodayDiary={handleWriteTodayDiary}
                homeDiaryCalendar={homeDiaryCalendar}
                isDiaryCalendarLoading={isDiaryCalendarLoading}
                hasTodayDiaryEntry={Boolean(todayDiaryEntryId)}
                todayDiaryButtonLabel={todayDiaryButtonLabel}
              />
            </View>
          </ScrollView>
        </View>
        <MobileNavBar activeTab="home" />
      </View>

      <MonthCalendarModal
        calendarError={calendarError}
        calendarFooterLabel={calendarFooterLabel}
        calendarSummaryText={calendarSummaryText}
        canGoToNextCalendarMonth={canGoToNextCalendarMonth}
        diaryEntryDateKeys={diaryEntryDateKeys}
        handleChangeCalendarMonth={handleChangeCalendarMonth}
        handleCloseCalendar={handleCloseCalendar}
        handleOpenCalendarDate={handleOpenCalendarDate}
        isCalendarLoading={isCalendarLoading}
        isCalendarOpen={isCalendarOpen}
        monthCalendar={monthCalendar}
        nowInEnglishDateKeys={nowInEnglishDateKeys}
      />

      <HomeGuideModal
        isGuideOpen={isGuideOpen}
        setIsGuideOpen={setIsGuideOpen}
      />

      <HomeFeatureTutorial
        visible={isHomeTutorialVisible}
        stepIndex={homeTutorialStepIndex}
        spotlight={homeTutorialSpotlight}
        isPositioning={isHomeTutorialPositioning}
        onNext={handleAdvanceHomeTutorial}
        onSkip={handleCloseHomeTutorial}
      />
    </SafeAreaView>
  );
}

