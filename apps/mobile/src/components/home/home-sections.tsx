import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { ActivityIndicator, Image, Modal, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import ChevronIcon from "@/components/loop-card/chevron-icon";
import MonthStampCalendar from "@/components/loop-card/month-stamp-calendar";
import PillButton from "@/components/loop-card/pill-button";
import { difficultyDeck } from "@/lib/difficulty";
import { colors, CONTROL_MAX_FONT_SCALE } from "@/theme/loop-card";
import { NOW_IN_ENGLISH_NOTIFICATION_BODY } from "@/lib/now-in-english";
import { useReflectionArrival } from "@/lib/now-in-english/arrival-context";
import { useReportArrival } from "@/lib/report-arrival";
import { getVisibleTopicLabel } from "@/lib/topic-label";
import { WEEKDAY_LABELS } from "./home-helpers";
import type { HomeScreenValues } from "./home-screen-values";
import { styles } from "./home-styles";

// 오늘 쓰기 점 셋. 서버의 todayCompletedModes에 있으면 채운다.
const TODAY_MODES = [
  { mode: "QUESTION", label: "문답" },
  { mode: "DIARY", label: "일기" },
  { mode: "NOW", label: "지금 영어로" }
] as const;

type HomeStatusPanelProps = Pick<
  HomeScreenValues,
  | "handleOpenCalendar"
  | "handleResumeLoop"
  | "historyRoute"
  | "homeStatusMascot"
  | "incompleteLoop"
  | "incompleteLoopCopy"
  | "incompleteLoopInlineNote"
  | "statusError"
  | "statusMetaLines"
  | "streakBadgeLabel"
  | "todayCompletedModes"
  | "weekChips"
>;
type NowInEnglishSectionContentProps = Pick<
  HomeScreenValues,
  | "handleOpenNowInEnglish"
  | "handleOpenNowInEnglishRecords"
  | "handleOpenNowInEnglishReminder"
  | "nowInEnglishReminderEnabled"
  | "nowInEnglishTodayCount"
> & { showNewReflection: boolean };
type QuestionSectionHeaderProps = Pick<HomeScreenValues, "setIsGuideOpen">;
type FeaturedRecommendationContentProps = Pick<
  HomeScreenValues,
  | "featuredDifficultyMeta"
  | "featuredRecommendationError"
  | "featuredRecommendationItem"
  | "featuredRecommendationPrompt"
  | "handleStartFeaturedPrompt"
  | "isFeaturedRecommendationLoading"
  | "isFeaturedRecommendationTranslationVisible"
  | "setIsFeaturedRecommendationTranslationVisible"
>;
type DifficultySectionContentProps = Pick<HomeScreenValues, "handleStart">;
type HomeDiarySectionContentProps = Pick<
  HomeScreenValues,
  | "canGoToNextDiaryMonth"
  | "diaryCalendarError"
  | "diaryMonthLabel"
  | "diaryOverviewRoute"
  | "handleChangeDiaryMonth"
  | "handleOpenDiaryDate"
  | "handleWriteTodayDiary"
  | "homeDiaryCalendar"
  | "isDiaryCalendarLoading"
  | "hasTodayDiaryEntry"
  | "todayDiaryButtonLabel"
>;
type MonthCalendarModalProps = Pick<
  HomeScreenValues,
  | "calendarError"
  | "calendarFooterLabel"
  | "calendarSummaryText"
  | "canGoToNextCalendarMonth"
  | "diaryEntryDateKeys"
  | "handleChangeCalendarMonth"
  | "handleCloseCalendar"
  | "handleOpenCalendarDate"
  | "isCalendarLoading"
  | "isCalendarOpen"
  | "monthCalendar"
  | "nowInEnglishDateKeys"
>;

// 구역 머리: 빨간 도장 점 + 제목, 오른쪽에 작은 알약
function SectionHeading({ title, rightAccessory }: { title: string; rightAccessory?: ReactNode }) {
  return (
    <View style={styles.sectionHeading}>
      <View style={styles.sectionHeadingTitleRow}>
        <View style={styles.sectionStamp} />
        <Text style={styles.sectionHeadingText} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {rightAccessory}
    </View>
  );
}

// 세션 확인 중 표시
export function HomeLoadingState() {
  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.screen}>
        <View style={styles.homeLoadingState}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </View>
    </SafeAreaView>
  );
}

function ArrivalChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.homeArrivalChip, pressed && styles.homeArrivalChipPressed]}
      onPress={onPress}
    >
      <View style={styles.homeArrivalDot} />
      <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.feedbackEntryButtonText}>{label}</Text>
    </Pressable>
  );
}

/** 리포트는 하단 탭과 같은 교체 이동으로 가고, 새 주간 리포트 상세를 바로 연다(openLatest) */
function openLatestReport() {
  if (router.canDismiss()) {
    router.dismissAll();
  }
  router.replace({ pathname: "/report", params: { openLatest: "1" } });
}

export function HomeUtilityRow() {
  const { unread, yesterday } = useReflectionArrival();
  const { hasReportArrival } = useReportArrival();

  return (
    <View style={styles.homeUtilityRow}>
      {unread || hasReportArrival ? (
        <View style={styles.homeArrivalChips}>
          {unread ? (
            // 회고는 홈 아래 '지금 영어로' 화면(탭이 아닌 쌓이는 화면)이라 뒤로 가기가 홈으로 오도록 push한다
            <ArrivalChip
              label="회고 도착"
              onPress={() => router.push(yesterday ? { pathname: "/now", params: { date: yesterday } } : "/now")}
            />
          ) : null}
          {hasReportArrival ? <ArrivalChip label="리포트 도착" onPress={openLatestReport} /> : null}
        </View>
      ) : null}
      {/* 도착 칩에 시선이 가도록 의견 보내기는 글자 없는 48×48 아이콘 버튼으로 둔다 */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="라이트루프에 의견 보내기"
        testID="home-feedback-entry"
        onPress={() =>
          router.push({
            pathname: "/support-feedback",
            params: { source: "home" }
          } as never)
        }
        style={({ pressed }) => [styles.feedbackEntryButton, pressed && styles.feedbackEntryButtonPressed]}
      >
        <SymbolView
          name={{ ios: "bubble.left", android: "chat_bubble", web: "chat_bubble" }}
          size={18}
          weight="semibold"
          tintColor={colors.ink}
        />
      </Pressable>
    </View>
  );
}

// 학습 일지 카드: 마스코트·연속 배지·통계, 요일 줄, 이어 쓰기 줄
export function HomeStatusPanel({
  handleOpenCalendar,
  handleResumeLoop,
  historyRoute,
  homeStatusMascot,
  incompleteLoop,
  incompleteLoopCopy,
  incompleteLoopInlineNote,
  statusError,
  statusMetaLines,
  streakBadgeLabel,
  todayCompletedModes,
  weekChips
}: HomeStatusPanelProps) {
  return (
    <View style={styles.statusPanel}>
      <Pressable
        accessibilityRole="button"
        style={styles.statusPanelMain}
        onPress={() => router.push(historyRoute)}
      >
      <View style={styles.statusLead}>
        <View style={styles.statusIconCircle}>
          <Image source={homeStatusMascot.source} style={styles.statusMascotImage} />
        </View>
        <View style={styles.statusCopy}>
          <View style={styles.statusTopRow}>
            <Text style={styles.statusTitle}>학습 일지</Text>
          </View>
          <View style={styles.statusBadgeRow}>
            <View style={styles.statusBadge}>
              <Text style={styles.statusBadgeText}>{streakBadgeLabel}</Text>
            </View>
            {todayCompletedModes ? (
              <View style={styles.todayModeRow}>
                {TODAY_MODES.map(({ mode, label }) => {
                  const done = todayCompletedModes.includes(mode);
                  return (
                    <View key={mode} style={styles.todayMode} accessibilityLabel={`오늘 ${label} ${done ? "완료" : "미완료"}`}>
                      <View style={[styles.todayModeDot, done && styles.todayModeDotDone]} />
                      <Text style={styles.todayModeLabel}>{label}</Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
          <View style={styles.statusMetaGroup}>
            {statusMetaLines.map((line) => (
              <Text key={line} style={styles.statusMeta}>
                {line}
              </Text>
            ))}
          </View>
          {statusError ? <Text style={styles.statusError}>{statusError}</Text> : null}
        </View>
      </View>

      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="이번 주 학습 달력 열기"
        style={styles.weekRowButton}
        onPress={handleOpenCalendar}
      >
      <View style={styles.weekRow}>
        {weekChips.map((chip) => (
          <View
            key={chip.key}
            style={[
              styles.weekChip,
              chip.isCompleted && styles.weekChipDone,
              chip.isToday && styles.weekChipToday
            ]}
          >
            <Text
              style={[
                styles.weekChipText,
                chip.isCompleted && styles.weekChipTextDone,
                chip.isToday && styles.weekChipTextToday
              ]}
            >
              {chip.label}
            </Text>
          </View>
        ))}
      </View>
      </Pressable>

    {incompleteLoop && incompleteLoopCopy ? (
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.statusResumeSection, pressed && styles.statusResumeSectionPressed]}
        onPress={handleResumeLoop}
      >
        <View style={styles.statusResumeCopy}>
          <Text style={styles.resumeActionText}>{incompleteLoopCopy.ctaLabel}</Text>
          <Text style={styles.resumeMeta}>{incompleteLoopInlineNote}</Text>
        </View>
        <ChevronIcon direction="right" size={16} color={colors.accentInk} />
      </Pressable>
    ) : null}
    </View>
  );
}

// 지금 영어로 섹션 안쪽(바깥 View는 튜토리얼 측정 대상이라 화면에 남는다)
export function NowInEnglishSectionContent({
  showNewReflection,
  handleOpenNowInEnglish,
  handleOpenNowInEnglishRecords,
  handleOpenNowInEnglishReminder,
  nowInEnglishReminderEnabled,
  nowInEnglishTodayCount
}: NowInEnglishSectionContentProps) {
  return (
    <>
      <SectionHeading
        title="지금 영어로"
        rightAccessory={showNewReflection && (
          <View style={styles.statusBadge}>
            <Text style={styles.statusBadgeText}>새 회고</Text>
          </View>
        )}
      />
      <View style={styles.nowEnglishHero}>
        <Text style={styles.nowEnglishBody}>{NOW_IN_ENGLISH_NOTIFICATION_BODY}</Text>
        <View style={styles.nowEnglishStatsRow}>
          {/* 정적 통계는 테두리 없는 가라앉은 면, 눌러서 여는 칸은 선·화살표·눌림 바탕으로 구별한다 */}
          <View style={[styles.nowEnglishStatPill, styles.nowEnglishStatStatic]}>
            <Text style={styles.nowEnglishStatNumber}>{nowInEnglishTodayCount}</Text>
            <Text style={styles.nowEnglishStatLabel}>오늘 남긴 조각</Text>
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.nowEnglishStatPill,
              styles.nowEnglishStatAction,
              pressed && styles.nowEnglishStatActionPressed
            ]}
            accessibilityRole="button"
            accessibilityLabel="반복 알림 설정 열기"
            onPress={handleOpenNowInEnglishReminder}
          >
            <View style={styles.nowEnglishStatCopy}>
              <Text style={styles.nowEnglishStatNumber}>{nowInEnglishReminderEnabled === null ? "—" : nowInEnglishReminderEnabled ? "ON" : "OFF"}</Text>
              <Text style={styles.nowEnglishStatLabel}>반복 알림</Text>
            </View>
            <ChevronIcon direction="right" size={16} color={colors.inkSoft} />
          </Pressable>
        </View>
        <View style={styles.nowEnglishActionRow}>
          <PillButton
            label="지금 쓰기"
            variant="primary"
            style={styles.actionButton}
            onPress={handleOpenNowInEnglish}
          />
          <PillButton label="기록 보기" style={styles.actionButton} onPress={handleOpenNowInEnglishRecords} />
        </View>
      </View>
    </>
  );
}

// 질문 답하기 머리와 가이드 보기
export function QuestionSectionHeader({
  setIsGuideOpen
}: QuestionSectionHeaderProps) {
  return (
    <View style={styles.difficultySectionHeader}>
      <SectionHeading
        title="질문 답하기"
        rightAccessory={
          <Pressable
            accessibilityRole="button"
            style={styles.guideButton}
            onPress={() => setIsGuideOpen(true)}
          >
            <Text style={styles.guideButtonText}>가이드 보기</Text>
          </Pressable>
        }
      />
    </View>
  );
}

// 오늘의 추천 질문 안쪽(바깥 View는 튜토리얼 측정 대상)
export function FeaturedRecommendationContent({
  featuredDifficultyMeta,
  featuredRecommendationError,
  featuredRecommendationItem,
  featuredRecommendationPrompt,
  handleStartFeaturedPrompt,
  isFeaturedRecommendationLoading,
  isFeaturedRecommendationTranslationVisible,
  setIsFeaturedRecommendationTranslationVisible
}: FeaturedRecommendationContentProps) {
  return (
    <>
      <View style={styles.featuredRecommendationHeader}>
        <Text style={styles.featuredRecommendationLabel}>오늘의 추천 질문</Text>
        <View
          style={[
            styles.featuredRecommendationDifficultyBadge,
            {
              backgroundColor: featuredDifficultyMeta.tint,
              borderColor: featuredDifficultyMeta.accent
            }
          ]}
        >
          <Text
            style={[
              styles.featuredRecommendationDifficultyText,
              { color: featuredDifficultyMeta.accent }
            ]}
          >
            {featuredDifficultyMeta.title}
          </Text>
        </View>
      </View>

      {isFeaturedRecommendationLoading ? (
        <View style={styles.featuredRecommendationLoadingCard}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : featuredRecommendationPrompt ? (
        <Pressable
          accessibilityRole="button"
          style={styles.featuredRecommendationCard}
          onPress={handleStartFeaturedPrompt}
        >
            <Text style={styles.featuredRecommendationQuestion}>
              {featuredRecommendationPrompt.questionEn}
            </Text>
            {isFeaturedRecommendationTranslationVisible ? (
              <Text style={styles.featuredRecommendationTranslation}>
                {featuredRecommendationPrompt.questionKo}
              </Text>
            ) : null}
            {featuredRecommendationItem?.reasonText ? (
              <Text style={styles.featuredRecommendationReason}>
                {featuredRecommendationItem.reasonText}
              </Text>
            ) : null}
            <View style={styles.featuredRecommendationFooter}>
              <Text style={styles.featuredRecommendationMeta}>
                {getVisibleTopicLabel(featuredRecommendationPrompt.topic)}
              </Text>
              <View style={styles.featuredRecommendationActions}>
                <Pressable
                  accessibilityRole="button"
                  style={styles.featuredRecommendationTranslationButton}
                  onPress={(event) => {
                    event.stopPropagation();
                    setIsFeaturedRecommendationTranslationVisible((current) => !current);
                  }}
                >
                  <Text style={styles.featuredRecommendationTranslationButtonText}>
                    {isFeaturedRecommendationTranslationVisible ? "해석 숨기기" : "해석 보기"}
                  </Text>
                </Pressable>
              </View>
            </View>
        </Pressable>
      ) : (
        <View style={styles.featuredRecommendationFallbackCard}>
          <Text style={styles.featuredRecommendationFallbackText}>
            {featuredRecommendationError || "오늘의 추천 질문을 준비하고 있어요."}
          </Text>
        </View>
      )}
    </>
  );
}

// 난이도별 질문 안쪽(바깥 View는 튜토리얼 측정 대상)
export function DifficultySectionContent({
  handleStart
}: DifficultySectionContentProps) {
  return (
    <>
      <Text style={styles.difficultyChoiceTitle}>난이도별 질문</Text>
      <View style={styles.stageSection}>
        {difficultyDeck.map((item) => {
          return (
            <Pressable
              key={item.difficulty}
              accessibilityRole="button"
              style={styles.difficultyCard}
              onPress={() => handleStart(item.difficulty)}
            >
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardDescription}>{item.subtitle}</Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

// 영어일기 섹션과 달력 안쪽(바깥 View는 튜토리얼 측정 대상)
export function HomeDiarySectionContent({
  canGoToNextDiaryMonth,
  diaryCalendarError,
  diaryMonthLabel,
  diaryOverviewRoute,
  handleChangeDiaryMonth,
  handleOpenDiaryDate,
  handleWriteTodayDiary,
  homeDiaryCalendar,
  isDiaryCalendarLoading,
  hasTodayDiaryEntry,
  todayDiaryButtonLabel
}: HomeDiarySectionContentProps) {
  return (
    <>
      <SectionHeading
        title="영어일기"
        rightAccessory={
          <Pressable
            accessibilityRole="button"
            style={styles.homeDiaryOverviewButton}
            onPress={() => router.push(diaryOverviewRoute)}
          >
            <Text style={styles.homeDiaryOverviewButtonText}>전체 보기</Text>
          </Pressable>
        }
      />

      <View style={styles.homeDiaryCalendarPanel}>
        <MonthStampCalendar
          monthLabel={diaryMonthLabel}
          cells={homeDiaryCalendar.map((cell) => ({
            key: cell.key,
            day: cell.dayNumber,
            isCurrentMonth: cell.isCurrentMonth,
            isToday: cell.isToday,
            hasEntries: cell.hasEntries,
            isFuture: cell.isFuture
          }))}
          onPressCell={(cell) => {
            const source = homeDiaryCalendar.find((candidate) => candidate.key === cell.key);
            if (source) {
              handleOpenDiaryDate(source);
            }
          }}
          onPrevMonth={() => handleChangeDiaryMonth(-1)}
          onNextMonth={() => handleChangeDiaryMonth(1)}
          canGoNext={canGoToNextDiaryMonth}
          disableFuture
          isLoading={isDiaryCalendarLoading}
          error={diaryCalendarError || null}
          cellAccessibilityLabel={(cell) => `${cell.key} 영어일기 보기`}
        />

        <PillButton
          label={todayDiaryButtonLabel}
          variant={hasTodayDiaryEntry ? "secondary" : "primary"}
          onPress={handleWriteTodayDiary}
        />
      </View>
    </>
  );
}

// 월 달력 창
export function MonthCalendarModal({
  calendarError,
  calendarFooterLabel,
  calendarSummaryText,
  canGoToNextCalendarMonth,
  diaryEntryDateKeys,
  handleChangeCalendarMonth,
  handleCloseCalendar,
  handleOpenCalendarDate,
  isCalendarLoading,
  isCalendarOpen,
  monthCalendar,
  nowInEnglishDateKeys
}: MonthCalendarModalProps) {
  return (
    <Modal
      visible={isCalendarOpen}
      transparent
      animationType="fade"
      onRequestClose={handleCloseCalendar}
    >
      <View style={styles.calendarModalOverlay}>
        <Pressable style={styles.calendarModalBackdrop} onPress={handleCloseCalendar} />
        <ModalSafeAreaView
          style={styles.calendarModalFrame}
          minimumBottomInset={24}
          minimumTopInset={24}
        >
          <View style={styles.calendarModalCard}>
            <View style={styles.calendarModalHeader}>
              <View style={styles.calendarModalHeaderCopy}>
                <View style={styles.calendarMonthNavRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="이전 달"
                    style={styles.calendarMonthNavButton}
                    onPress={() => handleChangeCalendarMonth(-1)}
                  >
                    <Text style={styles.calendarMonthNavButtonText}>{"<"}</Text>
                  </Pressable>
                  <Text style={styles.calendarModalTitle}>{monthCalendar.monthLabel}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="다음 달"
                    style={[
                      styles.calendarMonthNavButton,
                      !canGoToNextCalendarMonth && styles.calendarMonthNavButtonDisabled
                    ]}
                    onPress={() => handleChangeCalendarMonth(1)}
                    disabled={!canGoToNextCalendarMonth}
                  >
                    <Text
                      style={[
                        styles.calendarMonthNavButtonText,
                        !canGoToNextCalendarMonth && styles.calendarMonthNavButtonTextDisabled
                      ]}
                    >
                      {">"}
                    </Text>
                  </Pressable>
                </View>
                <Text style={styles.calendarModalSubtitle}>{calendarSummaryText}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                style={styles.calendarModalCloseButton}
                onPress={handleCloseCalendar}
              >
                <Text style={styles.calendarModalCloseText}>닫기</Text>
              </Pressable>
            </View>

            {isCalendarLoading ? (
              <View style={styles.calendarLoadingRow}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : null}
            {calendarError ? <Text style={styles.calendarErrorText}>{calendarError}</Text> : null}

            <View style={styles.calendarWeekHeader}>
              {WEEKDAY_LABELS.map((label) => (
                <Text key={label} style={styles.calendarWeekLabel}>
                  {label}
                </Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {monthCalendar.cells.map((cell) => {
                const hasWritingActivity = cell.isCompleted;
                const hasDiaryActivity = diaryEntryDateKeys.has(cell.key);
                const hasNowInEnglishActivity = nowInEnglishDateKeys.has(cell.key);
                const activityLabel = [
                  hasWritingActivity ? "작문 완료" : null,
                  hasDiaryActivity ? "일기 작성" : null
                ]
                  .filter(Boolean)
                  .join(", ");
                const completeActivityLabel = [activityLabel, hasNowInEnglishActivity ? "지금 영어로 작성" : null]
                  .filter(Boolean)
                  .join(", ");

                return (
                  <View key={cell.key} style={styles.calendarCellWrap}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${cell.dayNumber}일${completeActivityLabel ? `, ${completeActivityLabel}` : ""}`}
                      onPress={() =>
                        handleOpenCalendarDate(
                          cell.key,
                          hasWritingActivity,
                          hasDiaryActivity,
                          hasNowInEnglishActivity
                        )
                      }
                      style={[
                        styles.calendarCell,
                        hasDiaryActivity && !hasWritingActivity && styles.calendarCellDiaryOnly,
                        cell.isCompleted && styles.calendarCellCompleted,
                        cell.isToday && styles.calendarCellToday,
                        !cell.isCurrentMonth && styles.calendarCellOutside
                      ]}
                    >
                      <Text
                        style={[
                          styles.calendarCellText,
                          hasDiaryActivity && !hasWritingActivity && styles.calendarCellTextDiaryOnly,
                          cell.isCompleted && styles.calendarCellTextCompleted,
                          cell.isToday && styles.calendarCellTextToday,
                          !cell.isCurrentMonth && styles.calendarCellTextOutside
                        ]}
                      >
                        {cell.dayNumber}
                      </Text>
                      {hasWritingActivity || hasDiaryActivity || hasNowInEnglishActivity ? (
                        <View style={styles.calendarActivityMarkers} pointerEvents="none">
                          <View style={styles.calendarActivityDotSlot}>
                            {hasWritingActivity ? (
                              <View style={[styles.calendarActivityDot, styles.calendarActivityDotWriting]} />
                            ) : null}
                          </View>
                          <View style={styles.calendarActivityDotSlot}>
                            {hasDiaryActivity ? (
                              <View style={[styles.calendarActivityDot, styles.calendarActivityDotDiary]} />
                            ) : null}
                          </View>
                          <View style={styles.calendarActivityDotSlot}>
                            {hasNowInEnglishActivity ? (
                              <View style={[styles.calendarActivityDot, styles.calendarActivityDotNow]} />
                            ) : null}
                          </View>
                        </View>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </View>

            <View style={styles.calendarActivityLegend}>
              <View style={styles.calendarActivityLegendItem}>
                <View style={[styles.calendarActivityDot, styles.calendarActivityDotWriting]} />
                <Text style={styles.calendarActivityLegendText}>작문</Text>
              </View>
              <View style={styles.calendarActivityLegendItem}>
                <View style={[styles.calendarActivityDot, styles.calendarActivityDotDiary]} />
                <Text style={styles.calendarActivityLegendText}>일기</Text>
              </View>
              <View style={styles.calendarActivityLegendItem}>
                <View style={[styles.calendarActivityDot, styles.calendarActivityDotNow]} />
                <Text style={styles.calendarActivityLegendText}>지금 영어로</Text>
              </View>
            </View>

            <Text style={styles.calendarFooterMeta}>{calendarFooterLabel}</Text>
          </View>
        </ModalSafeAreaView>
      </View>
    </Modal>
  );
}
