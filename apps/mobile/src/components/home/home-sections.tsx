import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import MonthStampCalendar from "@/components/loop-card/month-stamp-calendar";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { WEEKDAY_LABELS } from "./home-helpers";
import type { HomeScreenValues } from "./home-screen-values";
import { styles } from "./home-styles";
import { fontFamilyFor } from "@/theme/fonts";

type HomeStatusPanelProps = Pick<
  HomeScreenValues,
  | "diaryStreakBadgeLabel"
  | "handleOpenCalendar"
  | "handleResumeLoop"
  | "historyRoute"
  | "homeStatusMascot"
  | "incompleteLoop"
  | "incompleteLoopCopy"
  | "incompleteLoopInlineNote"
  | "statusError"
  | "statusMetaLines"
  | "weekChips"
  | "writingStreakBadgeLabel"
>;
type NowInEnglishSectionContentProps = Pick<
  HomeScreenValues,
  | "handleOpenNowInEnglish"
  | "handleOpenNowInEnglishRecords"
  | "handleOpenNowInEnglishReminder"
  | "nowInEnglishReminderEnabled"
  | "nowInEnglishTodayCount"
>;
type HomeDiarySectionContentProps = Pick<
  HomeScreenValues,
  | "canGoToNextDiaryMonth"
  | "diaryCalendarError"
  | "diaryMonthLabel"
  | "diaryOverviewRoute"
  | "diaryStreakBadgeLabel"
  | "handleChangeDiaryMonth"
  | "handleOpenDiaryDate"
  | "handleWriteTodayDiary"
  | "homeDiaryCalendar"
  | "isDiaryCalendarLoading"
  | "todayDiaryEntry"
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
// 세션 확인 중 표시
export function HomeLoadingState() {
  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.screen}>
        <View style={styles.homeLoadingState}>
          <ActivityIndicator color="#E38B12" />
        </View>
      </View>
    </SafeAreaView>
  );
}

// 머리 줄: 의견 보내기
// 학습 일지 카드: 마스코트·연속 배지·통계, 요일 줄, 이어 쓰기 줄
export function HomeStatusPanel({
  diaryStreakBadgeLabel,
  handleOpenCalendar,
  handleResumeLoop,
  historyRoute,
  homeStatusMascot,
  incompleteLoop,
  incompleteLoopCopy,
  incompleteLoopInlineNote,
  statusError,
  statusMetaLines,
  weekChips,
  writingStreakBadgeLabel
}: HomeStatusPanelProps) {
  return (
    <View style={styles.statusPanel}>
      <Pressable style={styles.statusPanelMain} onPress={() => router.push(historyRoute)}>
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
              <Text style={styles.statusBadgeText}>{writingStreakBadgeLabel}</Text>
            </View>
            <View style={[styles.statusBadge, styles.statusBadgeSecondary]}>
              <Text style={styles.statusBadgeText}>{diaryStreakBadgeLabel}</Text>
            </View>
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

      <Pressable style={styles.weekRowButton} onPress={handleOpenCalendar}>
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
      <Pressable style={styles.statusResumeSection} onPress={handleResumeLoop}>
        <Text style={styles.resumeActionText}>{`${incompleteLoopCopy.ctaLabel} >`}</Text>
        <Text style={styles.resumeMeta}>{incompleteLoopInlineNote}</Text>
      </Pressable>
    ) : null}
    </View>
  );
}

// 지금 영어로 판 안쪽(바깥 View는 튜토리얼 측정 대상이라 화면에 남는다).
// 라룹이가 지금 무엇을 하는지 묻고, 오늘 남긴 수와 알림 상태를 보인 뒤 '지금 쓰기'로 바로 간다.
export function NowInEnglishSectionContent({
  handleOpenNowInEnglish,
  handleOpenNowInEnglishRecords,
  handleOpenNowInEnglishReminder,
  nowInEnglishReminderEnabled,
  nowInEnglishTodayCount
}: NowInEnglishSectionContentProps) {
  return (
    <View style={sheetStyles.root}>
      <MascotBubble testID="lobby-now-bubble">
        <Text style={sheetStyles.bubbleTitle}>{LOBBY_NOW_TITLE}</Text>
        <Text style={sheetStyles.bubbleBody}>{LOBBY_NOW_BODY}</Text>
      </MascotBubble>

      <Panel tone="flat" style={sheetStyles.statusCard}>
        <View style={sheetStyles.statusRow}>
          <Text style={sheetStyles.statusLabel}>오늘 남긴 조각</Text>
          <Text style={sheetStyles.statusValue} testID="lobby-now-today-count">
            {`${nowInEnglishTodayCount}개`}
          </Text>
        </View>
        <Pressable
          style={({ pressed }) => [sheetStyles.statusRow, sheetStyles.statusRowDivided, pressed && sheetStyles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="알림 설정 열기"
          accessibilityHint="지금 생각나는 대로 알림을 켜고 끄거나 간격을 바꿔요."
          onPress={handleOpenNowInEnglishReminder}
        >
          <Text style={sheetStyles.statusLabel}>알림</Text>
          <View style={sheetStyles.statusValueRow}>
            <View style={[sheetStyles.reminderPill, nowInEnglishReminderEnabled && sheetStyles.reminderPillOn]}>
              <Text style={[sheetStyles.reminderPillText, nowInEnglishReminderEnabled && sheetStyles.reminderPillTextOn]}>
                {nowInEnglishReminderEnabled ? "켜짐" : "꺼짐"}
              </Text>
            </View>
            <SymbolView
              name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
              size={16}
              weight="semibold"
              tintColor={colors.inkSoft}
            />
          </View>
        </Pressable>
      </Panel>

      <PillButton label="지금 쓰기" variant="primary" size="large" onPress={handleOpenNowInEnglish} />
      <PillButton label="기록 보기" onPress={handleOpenNowInEnglishRecords} />
    </View>
  );
}

// 영어일기 판 안쪽(바깥 View는 튜토리얼 측정 대상). 일기를 쓴 날에 도장이 찍힌 이번 달 달력과
// '오늘의 일기 쓰기'(주 버튼), '전체 보기'.
export function HomeDiarySectionContent({
  canGoToNextDiaryMonth,
  diaryCalendarError,
  diaryMonthLabel,
  diaryOverviewRoute,
  diaryStreakBadgeLabel,
  handleChangeDiaryMonth,
  handleOpenDiaryDate,
  handleWriteTodayDiary,
  homeDiaryCalendar,
  isDiaryCalendarLoading,
  todayDiaryEntry
}: HomeDiarySectionContentProps) {
  const cellsByKey = new Map(homeDiaryCalendar.map((cell) => [cell.key, cell]));
  return (
    <View style={sheetStyles.root}>
      <Panel testID="lobby-diary-card" style={sheetStyles.diaryCard}>
        <View style={sheetStyles.streakPill}>
          <Text style={sheetStyles.streakPillText}>{diaryStreakBadgeLabel}</Text>
        </View>
        <MonthStampCalendar
          monthLabel={diaryMonthLabel}
          cells={homeDiaryCalendar.map((cell) => ({ ...cell, day: cell.dayNumber }))}
          onPressCell={(cell) => {
            const original = cellsByKey.get(cell.key);
            if (original) {
              handleOpenDiaryDate(original);
            }
          }}
          onPrevMonth={() => handleChangeDiaryMonth(-1)}
          onNextMonth={() => handleChangeDiaryMonth(1)}
          canGoNext={canGoToNextDiaryMonth}
          disableFuture
          isLoading={isDiaryCalendarLoading}
          error={diaryCalendarError}
          cellAccessibilityLabel={(cell) => `${cell.key} 영어일기 보기`}
        />
      </Panel>

      <PillButton
        label={todayDiaryEntry ? "오늘 일기 이어보기" : "오늘의 일기 쓰기"}
        variant="primary"
        size="large"
        onPress={handleWriteTodayDiary}
      />
      <PillButton label="전체 보기" onPress={() => router.push(diaryOverviewRoute)} />
    </View>
  );
}

const LOBBY_NOW_TITLE = "지금 뭐 하고 있나요?";
const LOBBY_NOW_BODY = "떠오른 생각을 영어 한 줄로 남겨 보세요.";

const sheetStyles = StyleSheet.create({
  root: { gap: space.md },
  bubbleTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  bubbleBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  statusCard: { paddingVertical: space.xs, gap: 0 },
  statusRow: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md
  },
  statusRowDivided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  pressed: { opacity: 0.7 },
  statusLabel: { ...type.label, color: colors.ink },
  statusValue: { ...type.title, color: colors.ink },
  statusValueRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  reminderPill: {
    paddingVertical: 2,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
  },
  reminderPillOn: { borderColor: colors.added, backgroundColor: "#E3F0DD" },
  reminderPillText: { ...type.label, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  reminderPillTextOn: { color: colors.added },
  diaryCard: { gap: space.md, paddingVertical: space.lg },
  streakPill: {
    alignSelf: "flex-start",
    paddingVertical: 2,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.stamp
  },
  streakPillText: { ...type.label, color: colors.stamp, fontFamily: fontFamilyFor("700") }
});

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
                    style={styles.calendarMonthNavButton}
                    onPress={() => handleChangeCalendarMonth(-1)}
                  >
                    <Text style={styles.calendarMonthNavButtonText}>{"<"}</Text>
                  </Pressable>
                  <Text style={styles.calendarModalTitle}>{monthCalendar.monthLabel}</Text>
                  <Pressable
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
              <Pressable style={styles.calendarModalCloseButton} onPress={handleCloseCalendar}>
                <Text style={styles.calendarModalCloseText}>닫기</Text>
              </Pressable>
            </View>

            {isCalendarLoading ? (
              <View style={styles.calendarLoadingRow}>
                <ActivityIndicator color="#E38B12" />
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
                const completeActivityLabel = [activityLabel, hasNowInEnglishActivity ? "지금 생각나는 대로 작성" : null]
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
                <Text style={styles.calendarActivityLegendText}>지금 생각나는 대로</Text>
              </View>
            </View>

            <Text style={styles.calendarFooterMeta}>{calendarFooterLabel}</Text>
          </View>
        </ModalSafeAreaView>
      </View>
    </Modal>
  );
}

// 학습 가이드 창
