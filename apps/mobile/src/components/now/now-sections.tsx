import { router } from "expo-router";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { goToLobby } from "@/lib/lobby-navigation";
import { SymbolView } from "expo-symbols";
import type { Ref } from "react";
import { ActivityIndicator, Animated, Modal, Pressable, Switch, Text, View, type StyleProp, type ViewStyle } from "react-native";
import AppTextInput from "@/components/app-text-input";
import FreeWritingCoachSheet from "@/components/free-writing-coach/free-writing-coach-sheet";
import MonthStampCalendar from "@/components/loop-card/month-stamp-calendar";
import BottomBar from "@/components/loop-card/bottom-bar";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import TopPillBar from "@/components/loop-card/top-pill-bar";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import { formatNowInEnglishQuietHours } from "@/lib/now-in-english";
import { CONTROL_MAX_FONT_SCALE, colors } from "@/theme/loop-card";
import {
  EntryTimeline,
  YesterdayReflectionCard,
  InstantCoachFeedbackCard,
  QuietHourStepper,
  ReminderIntervalStepper
} from "./now-cards";
import {
  HISTORY_FILTERS,
  NOW_IN_ENGLISH_TEXT_LIMIT,
  normalizeExpressionKey,
  getScheduleModeBody,
  getCalendarMonthStart,
  formatCalendarMonthLabel
} from "./now-helpers";
import type { NowScreenValues } from "./now-screen-values";
import { styles } from "./now-styles";

// 기능 이름은 로비 팻말·시트·화면 제목·접근성 이름까지 모두 '지금 생각나는 대로'다(2026-11-30 사용자 결정)
export const NOW_SCREEN_TITLE = "지금 생각나는 대로";
export const NOW_HERO_TITLE = "지금 뭐 하고 있나요?";
export const NOW_HERO_BODY = "무슨 생각을 하고 있나요? 영어 한 줄이면 충분해요.";
export const NOW_COACH_HINT = "막히면 AI 코치에게 물어봐요.";

type NowComposerCardProps = Pick<
  NowScreenValues,
  | "handleCancelPolish"
  | "inputRef"
  | "isCoachOpen"
  | "isLoading"
  | "isPolishingEntry"
  | "setIsCoachOpen"
  | "setText"
  | "text"
>;
type NowSaveAreaProps = Pick<
  NowScreenValues,
  | "handleAskCoachAboutInstantEntry"
  | "handleKeepInstantEntry"
  | "handleRetryInstantCoachFeedback"
  | "handleReviseInstantEntry"
  | "handleSave"
  | "instantCoachEntry"
  | "instantCoachFeedback"
  | "instantCoachFeedbackError"
  | "isLoadingInstantCoachFeedback"
  | "isSaveDisabled"
  | "saveButtonLabel"
  | "statusMessage"
  | "savedNotice"
> & {
  /** 방금 저장했고 새 글을 아직 쓰지 않은 상태. 저장 버튼 대신 코치 말풍선과 방금 남긴 문장을 보인다 */
  isJustSaved: boolean;
};
type NowSavedActionsProps = {
  handleWriteAnother: () => void;
  handleOpenRecords: () => void;
};
type NowReminderSummaryButtonProps = Pick<
  NowScreenValues,
  | "isLoading"
  | "isScheduling"
  | "reminderLabel"
  | "remindersEnabled"
  | "setIsReminderSettingsOpen"
>;
type NowHistorySectionProps = Pick<
  NowScreenValues,
  | "emptyTimelineCopy"
  | "entryGroups"
  | "handleOpenCalendar"
  | "handleSelectHistoryFilter"
  | "handleToggleReflectionExpression"
  | "handleWriteTodayFromReflection"
  | "historyFilter"
  | "historyMeta"
  | "historyTitle"
  | "isLoadingYesterdayAiReflection"
  | "reflectionDateKey"
  | "reflectionDateLabel"
  | "savedExpressionIdsByKey"
  | "savingExpressionKeys"
  | "yesterdayAiReflection"
  | "yesterdayAiReflectionError"
  | "yesterdayEntries"
> & {
  todayCount: number; unreadYesterday: boolean;
  headlineRef: Ref<View>; onHeadlineLayout: () => void;
};
type NowReminderSettingsModalProps = Pick<
  NowScreenValues,
  | "handleDisableReminder"
  | "handleEnableReminder"
  | "handleUpdateQuietHours"
  | "handleUpdateScheduleMode"
  | "intervalHours"
  | "isReminderSettingsOpen"
  | "isScheduling"
  | "quietHours"
  | "reminderError"
  | "reminderLabel"
  | "remindersEnabled"
  | "scheduleMode"
  | "setIsReminderSettingsOpen"
  | "shiftQuietHour"
  | "shiftReminderInterval"
>;
type NowCoachModalProps = Pick<
  NowScreenValues,
  | "coachHelp"
  | "coachHelpError"
  | "coachQuestion"
  | "coachQuickQuestions"
  | "handleRequestCoachHelp"
  | "isCoachOpen"
  | "isLoadingCoachHelp"
  | "setCoachHelp"
  | "setCoachHelpError"
  | "setCoachQuestion"
  | "setIsCoachOpen"
>;
type NowCalendarModalProps = Pick<
  NowScreenValues,
  | "calendarCells"
  | "calendarMonthCursor"
  | "handleSelectCalendarDate"
  | "isCalendarOpen"
  | "setCalendarMonthCursor"
  | "setIsCalendarOpen"
>;

// 위 알약 줄(뒤로 가기)
// 룹 잔액은 이 화면에서 룹을 받은 뒤에만 보인다(그 전에는 잔액을 모른다). 동전이 날아와 닿으면 알약이 흔들린다
export function NowHeaderRow({
  balance = null,
  balanceRef,
  balanceStyle
}: {
  balance?: number | null;
  balanceRef?: Ref<View>;
  balanceStyle?: Animated.WithAnimatedValue<StyleProp<ViewStyle>>;
} = {}) {
  return (
    <TopPillBar
      title={NOW_SCREEN_TITLE}
      leading="back"
      onPressLeading={() => (router.canGoBack() ? router.back() : goToLobby())}
      balance={balance}
      balanceRef={balanceRef}
      balanceStyle={balance === null ? undefined : balanceStyle}
    />
  );
}

/**
 * 쓰기 칸 아래 글자 수. 다른 쓰기 칸(질문 답하기, 영어일기)과 같이 'N단어'로 보이고(2026-12-01 화면 점검: '0/500'과 '0단어'가 섞여 있었다),
 * 글자 한도(500자)에 가까워지면 남은 글자 수를 붙인다
 */
export function nowInputCounterText(text: string) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const left = NOW_IN_ENGLISH_TEXT_LIMIT - text.length;
  return left <= 50 ? `${words}단어 · ${Math.max(0, left)}자 남음` : `${words}단어`;
}

// 쓰기 판: 큰 질문 하나, 다듬기 표시, 쓰기 칸(글자 수, AI 코치 열기)
export function NowComposerCard({
  handleCancelPolish,
  inputRef,
  isCoachOpen,
  isLoading,
  isPolishingEntry,
  setIsCoachOpen,
  setText,
  text
}: NowComposerCardProps) {
  return (
    <Panel testID="now-composer" style={styles.composerCard}>
      <Text style={styles.heroTitle} accessibilityRole="header">
        {NOW_HERO_TITLE}
      </Text>
      <Text style={styles.heroBody}>{NOW_HERO_BODY}</Text>
      {isLoading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.accent} accessibilityLabel="기록을 불러오는 중" />
        </View>
      ) : null}
      {isPolishingEntry ? (
        <View style={styles.polishModeBanner}>
          <View style={styles.polishModeCopy}>
            <Text style={styles.polishModeLabel}>기존 기록 수정 중</Text>
            <Text style={styles.polishModeBody}>저장하면 방금 남긴 문장이 수정되고 전후 비교가 남아요.</Text>
          </View>
          <PillButton label="취소" onPress={handleCancelPolish} />
        </View>
      ) : null}
      <View style={styles.inputFrame}>
        <AppTextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          maxLength={NOW_IN_ENGLISH_TEXT_LIMIT}
          multiline
          textAlignVertical="top"
          autoCapitalize="sentences"
          autoCorrect
          accessibilityLabel="지금 생각나는 대로 한 줄"
          placeholder="I’m doing something small right now."
          placeholderTextColor={colors.inkMute}
          style={styles.input}
        />
        <View style={styles.inputFooter}>
          <Text style={styles.inputCounter}>{nowInputCounterText(text)}</Text>
          {!isCoachOpen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="AI 코치 열기"
              accessibilityHint="지금 생각나는 대로 한 줄 기록을 도와주는 AI 코치를 엽니다."
              onPress={() => setIsCoachOpen(true)}
              style={({ pressed }) => [styles.coachButton, pressed && styles.pressed]}
            >
              <SymbolView
                name={{ ios: "sparkles", android: "auto_awesome", web: "auto_awesome" }}
                size={16}
                weight="semibold"
                tintColor={colors.ink}
              />
              <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.coachButtonText}>AI 코치</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {/* 글을 넣으면 안내는 감추되 자리는 그대로 둔다. 줄을 빼면 아래 저장 버튼이 올라가 첫 탭이 빗나갔다(2026-12-01 2차 촬영) */}
      <Text
        style={[styles.coachHint, text.trim() ? styles.coachHintHidden : null]}
        accessibilityElementsHidden={Boolean(text.trim())}
        importantForAccessibility={text.trim() ? "no-hide-descendants" : "auto"}
        testID="now-coach-hint"
      >
        {NOW_COACH_HINT}
      </Text>
    </Panel>
  );
}

// 상태 문구, 저장 버튼(이 화면의 주 버튼), 방금 문장 코치
export function NowSaveArea({
  handleAskCoachAboutInstantEntry,
  handleKeepInstantEntry,
  handleRetryInstantCoachFeedback,
  handleReviseInstantEntry,
  handleSave,
  instantCoachEntry,
  instantCoachFeedback,
  instantCoachFeedbackError,
  isJustSaved,
  isLoadingInstantCoachFeedback,
  isSaveDisabled,
  saveButtonLabel,
  statusMessage,
  savedNotice
}: NowSaveAreaProps) {
  return (
    <>
      {/* 저장을 마치면 초록 체크와 caption 한 줄로 알린다(테두리 카드 없음). 버튼도 '저장 완료'로 바뀐다 */}
      {savedNotice ? (
        <View style={styles.savedNotice} testID="now-saved-notice" accessible accessibilityLiveRegion="polite">
          <SymbolView
            name={{ ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" }}
            size={16}
            weight="semibold"
            tintColor={colors.added}
          />
          <Text style={styles.savedNoticeText}>{savedNotice}</Text>
        </View>
      ) : null}

      {statusMessage ? (
        <Text style={styles.statusText} accessibilityLiveRegion="polite">
          {statusMessage}
        </Text>
      ) : null}

      {/* 저장을 마친 뒤에는 막힌 큰 '저장 완료' 버튼을 두지 않는다. 다음 행동은 아래 고정 줄(한 줄 더 쓰기·기록 보기)에 있다 */}
      {isJustSaved ? null : (
        <PillButton
          label={saveButtonLabel}
          variant="primary"
          size="large"
          disabled={isSaveDisabled}
          onPress={() => void handleSave()}
        />
      )}

      {instantCoachEntry ? (
        <InstantCoachFeedbackCard
          entry={instantCoachEntry}
          feedback={instantCoachFeedback}
          isLoading={isLoadingInstantCoachFeedback}
          error={instantCoachFeedbackError}
          onAskCoach={handleAskCoachAboutInstantEntry}
          onRevise={handleReviseInstantEntry}
          onKeep={handleKeepInstantEntry}
          onRetry={handleRetryInstantCoachFeedback}
        />
      ) : null}
    </>
  );
}

// 저장을 마친 뒤 하단 고정 줄: 한 줄 더 쓰기(주 버튼, 입력 모드로 돌아감) / 기록 보기
export function NowSavedActions({ handleOpenRecords, handleWriteAnother }: NowSavedActionsProps) {
  return (
    <BottomBar>
      <PillButton label="기록 보기" size="large" onPress={handleOpenRecords} />
      <PillButton
        label="한 줄 더 쓰기"
        variant="primary"
        size="large"
        onPress={handleWriteAnother}
        style={styles.savedPrimary}
      />
    </BottomBar>
  );
}

// 알림 요약 줄: 누르면 알림 설정 창
export function NowReminderSummaryButton({
  isLoading,
  isScheduling,
  reminderLabel,
  remindersEnabled,
  setIsReminderSettingsOpen
}: NowReminderSummaryButtonProps) {
  const disabled = isScheduling || isLoading;
  return (
    <Pressable
      style={({ pressed }) => [styles.reminderRow, disabled && styles.buttonDisabled, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel="알림 설정 열기"
      accessibilityState={{ disabled }}
      onPress={() => setIsReminderSettingsOpen(true)}
      disabled={disabled}
    >
      <View style={styles.reminderCopy}>
        <Text style={styles.reminderTitle}>알림 설정</Text>
        <Text style={styles.reminderMeta}>{reminderLabel}</Text>
      </View>
      <StateValue on={remindersEnabled} />
    </Pressable>
  );
}

function StateValue({ on }: { on: boolean }) {
  return (
    <Text style={[styles.stateValue, on && styles.stateValueOn]}>{on ? "켜짐" : "꺼짐"}</Text>
  );
}

// 기록 보기: 제목·개수와 달력 버튼, 보기 탭, 돌아보기, 타임라인
export function NowHistorySection({
  todayCount, unreadYesterday, headlineRef, onHeadlineLayout,
  emptyTimelineCopy,
  entryGroups,
  handleOpenCalendar,
  handleSelectHistoryFilter,
  handleToggleReflectionExpression,
  handleWriteTodayFromReflection,
  historyFilter,
  historyMeta,
  historyTitle,
  isLoadingYesterdayAiReflection,
  reflectionDateKey,
  reflectionDateLabel,
  savedExpressionIdsByKey,
  savingExpressionKeys,
  yesterdayAiReflection,
  yesterdayAiReflectionError,
  yesterdayEntries
}: NowHistorySectionProps) {
  return (
    <View style={styles.listSection}>
      <View style={styles.listHeaderRow} testID="now-history-header">
        <View style={styles.listHeaderCopy}>
          <Text style={styles.sectionTitle}>{historyTitle}</Text>
          <Text style={styles.listMeta}>{historyMeta}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="달력"
          accessibilityHint="날짜를 골라 그날 남긴 한 줄을 봐요."
          style={({ pressed }) => [styles.calendarOpenButton, pressed && styles.pressed]}
          onPress={handleOpenCalendar}
        >
          <SymbolView
            name={{ ios: "calendar", android: "calendar_month", web: "calendar_month" }}
            size={16}
            weight="semibold"
            tintColor={colors.ink}
          />
          <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.calendarOpenButtonText}>달력</Text>
        </Pressable>
      </View>
      <View style={styles.historyTabs} accessibilityRole="tablist">
        {HISTORY_FILTERS.map((filter) => {
          const isActive = historyFilter === filter.key;
          return (
            <Pressable
              key={filter.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              style={[styles.historyTab, isActive && styles.historyTabActive]}
              onPress={() => handleSelectHistoryFilter(filter.key)}
            >
              <Text style={[styles.historyTabText, isActive && styles.historyTabTextActive]}>{filter.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {todayCount > 0 ? (
        <Panel tone="flat">
          <Text style={styles.reflectionBody}>{`오늘 남긴 ${todayCount}줄은 밤 12시 이후 하루 회고로 정리돼요.`}</Text>
        </Panel>
      ) : null}
      {unreadYesterday ? (
        <PillButton label="어제 도착한 회고 보기" onPress={() => handleSelectHistoryFilter("yesterday")} />
      ) : null}
      {reflectionDateKey ? (
        <YesterdayReflectionCard
          headlineRef={headlineRef}
          onHeadlineLayout={onHeadlineLayout}
          entries={yesterdayEntries}
          dateLabel={reflectionDateLabel}
          aiReflection={yesterdayAiReflection}
          isLoadingAiReflection={isLoadingYesterdayAiReflection}
          aiReflectionError={yesterdayAiReflectionError}
          onWriteToday={handleWriteTodayFromReflection}
          onToggleExpression={(expression) => void handleToggleReflectionExpression(expression)}
          isExpressionSaved={(expression) => Boolean(savedExpressionIdsByKey[normalizeExpressionKey(expression)])}
          isSavingExpression={(expression) => savingExpressionKeys.includes(normalizeExpressionKey(expression))}
        />
      ) : null}
      {entryGroups.length > 0 || !reflectionDateKey ? (
        <EntryTimeline groups={entryGroups} emptyTitle={emptyTimelineCopy.title} emptyBody={emptyTimelineCopy.body} />
      ) : null}
    </View>
  );
}

// 알림 설정 창
export function NowReminderSettingsModal({
  handleDisableReminder,
  handleEnableReminder,
  handleUpdateQuietHours,
  handleUpdateScheduleMode,
  intervalHours,
  isReminderSettingsOpen,
  isScheduling,
  quietHours,
  reminderError,
  reminderLabel,
  remindersEnabled,
  scheduleMode,
  setIsReminderSettingsOpen,
  shiftQuietHour,
  shiftReminderInterval
}: NowReminderSettingsModalProps) {
  const close = () => setIsReminderSettingsOpen(false);
  return (
    <Modal visible={isReminderSettingsOpen} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="알림 설정 닫기" style={styles.backdrop} onPress={close} />
        <ModalSafeAreaView style={styles.modalFrame}>
          <Panel style={styles.modalCard} testID="now-reminder-settings">
            <View style={[styles.modalHeader, sheetHeaderRow]}>
              <SheetCloseButton onPress={close} />
              <Text style={styles.modalTitle} accessibilityRole="header">
                언제마다 알려드릴까요?
              </Text>
            </View>

            <Text style={styles.modalBody}>
              지금 하고 있는 일이나 떠오른 생각을 영어로 남길 수 있게 가볍게 알려드릴게요.
            </Text>
            <Text style={styles.modalMeta}>{reminderLabel}</Text>

            <View style={styles.settingBlock}>
              <ReminderIntervalStepper
                intervalHours={intervalHours}
                onDecrease={() => shiftReminderInterval(-1)}
                onIncrease={() => shiftReminderInterval(1)}
                disabled={isScheduling}
              />
            </View>

            <View style={styles.settingBlock}>
              <View style={styles.settingCopy}>
                <Text style={styles.settingTitle}>알림 기준</Text>
                <Text style={styles.settingBody}>{getScheduleModeBody(scheduleMode)}</Text>
              </View>
              <View style={styles.segment}>
                {(
                  [
                    { mode: "HOURLY_ANCHOR", label: "정각 기준" },
                    { mode: "FROM_NOW", label: "지금부터" }
                  ] as const
                ).map((option) => {
                  const active = scheduleMode === option.mode;
                  return (
                    <Pressable
                      key={option.mode}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active, disabled: isScheduling }}
                      style={[styles.segmentOption, active && styles.segmentOptionActive]}
                      onPress={() => void handleUpdateScheduleMode(option.mode)}
                      disabled={isScheduling}
                    >
                      <Text style={[styles.segmentOptionText, active && styles.segmentOptionTextActive]}>
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.settingBlock}>
              <View style={styles.settingRow}>
                <View style={styles.settingCopy}>
                  <Text style={styles.settingTitle}>방해금지 시간</Text>
                  <Text style={styles.settingBody}>
                    {quietHours.enabled
                      ? `${formatNowInEnglishQuietHours(quietHours)}에는 알림을 쉬어요.`
                      : "밤에도 알림을 받을 수 있어요."}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="방해금지 시간"
                  value={quietHours.enabled}
                  onValueChange={(enabled) => void handleUpdateQuietHours({ ...quietHours, enabled })}
                  disabled={isScheduling}
                  trackColor={{ false: colors.disabled, true: colors.accent }}
                  thumbColor={colors.paper}
                  ios_backgroundColor={colors.disabled}
                />
              </View>
              {quietHours.enabled ? (
                <View style={styles.stepperRow}>
                  <QuietHourStepper
                    label="시작"
                    hour={quietHours.startHour}
                    onDecrease={() => shiftQuietHour("start", -1)}
                    onIncrease={() => shiftQuietHour("start", 1)}
                    disabled={isScheduling}
                  />
                  <QuietHourStepper
                    label="종료"
                    hour={quietHours.endHour}
                    onDecrease={() => shiftQuietHour("end", -1)}
                    onIncrease={() => shiftQuietHour("end", 1)}
                    disabled={isScheduling}
                  />
                </View>
              ) : null}
            </View>

            {reminderError ? (
              <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.errorText}>
                {reminderError}
              </Text>
            ) : null}

            <PillButton
              label={remindersEnabled ? "알림 끄기" : "알림 켜기"}
              variant={remindersEnabled ? "secondary" : "primary"}
              size="large"
              disabled={isScheduling}
              onPress={() => void (remindersEnabled ? handleDisableReminder() : handleEnableReminder(intervalHours))}
            />
          </Panel>
        </ModalSafeAreaView>
      </View>
    </Modal>
  );
}

// AI 코치 창
export function NowCoachModal({
  coachHelp,
  coachHelpError,
  coachQuestion,
  coachQuickQuestions,
  handleRequestCoachHelp,
  isCoachOpen,
  isLoadingCoachHelp,
  setCoachHelp,
  setCoachHelpError,
  setCoachQuestion,
  setIsCoachOpen
}: NowCoachModalProps) {
  function changeQuestion(value: string) {
    setCoachQuestion(value);
    setCoachHelp(null);
    setCoachHelpError("");
  }

  return (
    <FreeWritingCoachSheet
      visible={isCoachOpen}
      onClose={() => setIsCoachOpen(false)}
      intro="지금 상황을 영어로 쓰는 걸 도와드릴게요."
      placeholder='예: "퇴근길에 피곤해"를 영어로 어떻게 말해?'
      question={coachQuestion}
      onChangeQuestion={changeQuestion}
      quickQuestions={coachQuickQuestions}
      onPickQuickQuestion={changeQuestion}
      onAsk={() => void handleRequestCoachHelp()}
      isLoading={isLoadingCoachHelp}
      metaText="코치 답변은 힌트예요. 그대로 복사하기보다 지금 내 상황에 맞게 한 줄로 바꿔 보세요."
      error={coachHelpError}
      help={coachHelp}
    />
  );
}

// 월 달력 창
export function NowCalendarModal({
  calendarCells,
  calendarMonthCursor,
  handleSelectCalendarDate,
  isCalendarOpen,
  setCalendarMonthCursor,
  setIsCalendarOpen
}: NowCalendarModalProps) {
  const close = () => setIsCalendarOpen(false);
  const shiftMonth = (direction: -1 | 1) =>
    setCalendarMonthCursor((current) =>
      getCalendarMonthStart(new Date(current.getFullYear(), current.getMonth() + direction, 1, 12))
    );
  return (
    <Modal visible={isCalendarOpen} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="달력 닫기" style={styles.backdrop} onPress={close} />
        <ModalSafeAreaView style={styles.modalFrame}>
          <Panel style={styles.modalCard} testID="now-calendar">
            <MonthStampCalendar
              monthLabel={formatCalendarMonthLabel(calendarMonthCursor)}
              cells={calendarCells}
              onPressCell={(cell) => handleSelectCalendarDate(cell.key)}
              onPrevMonth={() => shiftMonth(-1)}
              onNextMonth={() => shiftMonth(1)}
              cellAccessibilityLabel={(cell) => {
                const found = calendarCells.find((item) => item.key === cell.key);
                return found && found.entryCount > 0 ? `${cell.key}, ${found.entryCount}줄 남김` : cell.key;
              }}
            />
            <Text style={styles.calendarFooterMeta}>날짜를 누르면 그날 남긴 한 줄을 바로 볼 수 있어요.</Text>
            <PillButton label="닫기" onPress={close} />
          </Panel>
        </ModalSafeAreaView>
      </View>
    </Modal>
  );
}
