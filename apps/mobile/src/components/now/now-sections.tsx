import CoachFallbackNotice from "@/components/coach/coach-fallback-notice";
import SavedExpressionPracticeNotice from "@/components/saved-expression-review/practice-notice";
import type { SavedExpressionPractice } from "@/lib/types";
import type { Ref } from "react";
import { CONTROL_MAX_FONT_SCALE, colors } from "@/theme/loop-card";
import AppTextInput from "@/components/app-text-input";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type LayoutChangeEvent
} from "react-native";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import {
  EntryTimeline,
  YesterdayReflectionCard,
  InstantCoachFeedbackCard,
  NowExpressionSaveButton
} from "./now-cards";
import {
  HISTORY_FILTERS,
  WEEK_LABELS,
  NOW_IN_ENGLISH_TEXT_LIMIT,
  normalizeExpressionKey,
  getCalendarMonthStart,
  formatCalendarMonthLabel
} from "./now-helpers";
import type { NowScreenValues } from "./now-screen-values";
import { styles } from "./now-styles";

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
  | "handleToggleReflectionExpression"
  | "handleReviseInstantEntry"
  | "handleSave"
  | "instantCoachEntry"
  | "instantCoachFeedback"
  | "instantCoachFeedbackError"
  | "isLoadingInstantCoachFeedback"
  | "savedExpressionIdsByKey"
  | "savingExpressionKeys"
  | "isSaveDisabled"
  | "saveButtonLabel"
  | "statusMessage"
> & {
  hideSaveButton?: boolean;
  onFeedbackCardLayout: (event: LayoutChangeEvent) => void;
  savedExpressionPractice?: SavedExpressionPractice | null;
};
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
  | "retryYesterdayReflection"
  | "savedExpressionIdsByKey"
  | "savingExpressionKeys"
  | "yesterdayAiReflection"
  | "yesterdayAiReflectionError"
  | "yesterdayEntries"
> & {
  todayCount: number;
  unreadYesterday: boolean;
  headlineRef: Ref<View>;
  onHeadlineLayout: () => void;
  /** 위의 즉시 코치 카드에 열려 있는 문장. */
  instantCoachEntryId: string | null;
};
type NowCoachModalProps = Pick<
  NowScreenValues,
  | "appendCoachExpression"
  | "coachHelp"
  | "coachHelpError"
  | "coachQuestion"
  | "coachQuickQuestions"
  | "handleChangeCoachQuestion"
  | "handleRequestCoachHelp"
  | "handleToggleReflectionExpression"
  | "isCoachOpen"
  | "isLoadingCoachHelp"
  | "savedExpressionIdsByKey"
  | "savingExpressionKeys"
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

// 머리 줄(뒤로 가기)
export function NowHeaderRow() {
  return (
    <View style={styles.headerRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로 가기"
        style={styles.backButton}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      >
        <Text style={styles.backButtonText}>{"<"}</Text>
      </Pressable>
      <Text style={styles.headerTitle}>지금 영어로</Text>
      <View style={styles.headerSpacer} />
    </View>
  );
}

// 불러오는 중 표시와 쓰기 카드(입력칸, AI 코치 열기)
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
    <>
      {isLoading ? (
        <View style={styles.writeHeader}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}

      <View style={styles.composerCard}>
        <Text style={styles.heroTitle}>지금 뭐 하고 있나요? 무슨 생각을 하고 있나요?</Text>
        <View style={styles.composerDivider} />
        {isPolishingEntry ? (
          <View style={styles.polishModeBanner}>
            <View style={styles.polishModeCopy}>
              <Text style={styles.polishModeLabel}>기존 기록 수정 중</Text>
              <Text style={styles.polishModeBody}>저장하면 방금 남긴 문장이 수정되고 전후 비교가 남아요.</Text>
            </View>
            <Pressable accessibilityRole="button" style={styles.polishCancelButton} onPress={handleCancelPolish}>
              <Text style={styles.polishCancelButtonText}>취소</Text>
            </Pressable>
          </View>
        ) : null}
        <AppTextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          maxLength={NOW_IN_ENGLISH_TEXT_LIMIT}
          multiline
          textAlignVertical="top"
          autoCapitalize="sentences"
          autoCorrect
          placeholder="I’m doing something small right now."
          placeholderTextColor={colors.stampEmpty}
          style={styles.input}
        />

        <View style={styles.composerFooter}>
          <Text style={styles.inputCounter}>{text.length}/{NOW_IN_ENGLISH_TEXT_LIMIT}</Text>
          {!isCoachOpen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="AI 코치 열기"
              accessibilityHint="지금 영어로 한 줄 기록을 도와주는 AI 코치를 엽니다."
              onPress={() => setIsCoachOpen(true)}
              style={({ pressed }) => [styles.coachButton, pressed ? styles.pressed : null]}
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
    </>
  );
}

// 상태 문구, 저장 버튼, 바로 코치 피드백 카드
export function NowSaveArea({
  handleAskCoachAboutInstantEntry,
  handleKeepInstantEntry,
  handleRetryInstantCoachFeedback,
  handleToggleReflectionExpression,
  handleReviseInstantEntry,
  handleSave,
  instantCoachEntry,
  instantCoachFeedback,
  instantCoachFeedbackError,
  isLoadingInstantCoachFeedback,
  savedExpressionIdsByKey,
  savingExpressionKeys,
  isSaveDisabled,
  saveButtonLabel,
  statusMessage,
  hideSaveButton,
  onFeedbackCardLayout,
  savedExpressionPractice
}: NowSaveAreaProps) {
  return (
    <>
      {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
      <SavedExpressionPracticeNotice practice={savedExpressionPractice} />

      {hideSaveButton ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isSaveDisabled }}
          style={[styles.primaryButton, isSaveDisabled && styles.buttonDisabled]}
          onPress={() => void handleSave()}
          disabled={isSaveDisabled}
        >
          <Text style={styles.primaryButtonText}>{saveButtonLabel}</Text>
        </Pressable>
      )}

      {instantCoachEntry ? (
        <InstantCoachFeedbackCard
          entry={instantCoachEntry}
          feedback={instantCoachFeedback}
          isLoading={isLoadingInstantCoachFeedback}
          error={instantCoachFeedbackError}
          onAskCoach={() => handleAskCoachAboutInstantEntry(instantCoachEntry.text)}
          onRevise={handleReviseInstantEntry}
          onKeep={handleKeepInstantEntry}
          onRetry={handleRetryInstantCoachFeedback}
          onToggleExpression={(expression) => void handleToggleReflectionExpression(expression)}
          isExpressionSaved={(expression) => Boolean(savedExpressionIdsByKey[normalizeExpressionKey(expression)])}
          isSavingExpression={(expression) => savingExpressionKeys.includes(normalizeExpressionKey(expression))}
          onLayout={onFeedbackCardLayout}
        />
      ) : null}
    </>
  );
}

// 기록 보기: 머리와 달력 버튼, 보기 탭, 돌아보기 카드, 타임라인
export function NowHistorySection({
  todayCount, unreadYesterday, headlineRef, onHeadlineLayout,
  instantCoachEntryId,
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
  retryYesterdayReflection,
  savedExpressionIdsByKey,
  savingExpressionKeys,
  yesterdayAiReflection,
  yesterdayAiReflectionError,
  yesterdayEntries
}: NowHistorySectionProps) {
  return (
    <View style={styles.listSection}>
      <View style={styles.listHeaderRow}>
        <View style={styles.listHeaderCopy}>
          <Text style={styles.sectionTitle}>{historyTitle}</Text>
          <Text style={styles.listMeta}>{historyMeta}</Text>
        </View>
        <Pressable accessibilityRole="button" style={styles.calendarOpenButton} onPress={handleOpenCalendar}>
          <Text style={styles.calendarOpenButtonText}>달력</Text>
        </Pressable>
      </View>
      <View style={styles.historyTabs}>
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
              <Text style={[styles.historyTabText, isActive && styles.historyTabTextActive]}>
                {filter.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {todayCount > 0 ? (
        <View style={styles.reflectionCard}>
          <Text style={styles.reflectionBody}>{`오늘 남긴 ${todayCount}줄은 밤 12시 이후 하루 회고로 정리돼요.`}</Text>
        </View>
      ) : null}
      {unreadYesterday ? (
        <Pressable accessibilityRole="button" style={styles.reflectionButton} onPress={() => handleSelectHistoryFilter("yesterday")}>
          <Text style={styles.reflectionButtonText}>어제 도착한 회고 보기</Text>
        </Pressable>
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
          onRetry={retryYesterdayReflection}
          onWriteToday={handleWriteTodayFromReflection}
          onToggleExpression={(expression) => void handleToggleReflectionExpression(expression)}
          isExpressionSaved={(expression) => Boolean(savedExpressionIdsByKey[normalizeExpressionKey(expression)])}
          isSavingExpression={(expression) => savingExpressionKeys.includes(normalizeExpressionKey(expression))}
        />
      ) : null}
      {entryGroups.length > 0 || !reflectionDateKey ? (
        <EntryTimeline
          groups={entryGroups}
          emptyTitle={emptyTimelineCopy.title}
          emptyBody={emptyTimelineCopy.body}
          instantCoachEntryId={instantCoachEntryId}
          onToggleExpression={(expression) => void handleToggleReflectionExpression(expression)}
          isExpressionSaved={(expression) => Boolean(savedExpressionIdsByKey[normalizeExpressionKey(expression)])}
          isSavingExpression={(expression) => savingExpressionKeys.includes(normalizeExpressionKey(expression))}
        />
      ) : null}
    </View>
  );
}

// AI 코치 창
export function NowCoachModal({
  appendCoachExpression,
  coachHelp,
  coachHelpError,
  coachQuestion,
  coachQuickQuestions,
  handleChangeCoachQuestion,
  handleRequestCoachHelp,
  handleToggleReflectionExpression,
  isCoachOpen,
  isLoadingCoachHelp,
  savedExpressionIdsByKey,
  savingExpressionKeys,
  setIsCoachOpen
}: NowCoachModalProps) {
  return (
    <Modal visible={isCoachOpen} animationType="slide" onRequestClose={() => setIsCoachOpen(false)}>
      <ModalSafeAreaView style={styles.coachModalRoot}>
        <KeyboardAvoidingView
          style={styles.coachModalKeyboardFrame}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          <View style={styles.coachModalHeader}>
            <Text style={styles.coachModalTitle}>AI 코치</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="AI 코치 닫기"
              style={styles.coachModalCloseButton}
              onPress={() => setIsCoachOpen(false)}
            >
              <Text style={styles.coachCloseText}>닫기</Text>
            </Pressable>
          </View>

          <View style={styles.coachModalBody}>
            <ScrollView
              style={styles.coachModalScroll}
              contentContainerStyle={styles.coachModalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.coachPanel}>
                <AppTextInput
                  style={styles.coachInput}
                  multiline
                  textAlignVertical="top"
                  placeholder='예: "퇴근길에 피곤해"를 영어로 어떻게 말해?'
                  placeholderTextColor={colors.stampEmpty}
                  value={coachQuestion}
                  onChangeText={handleChangeCoachQuestion}
                />

                <View style={styles.coachQuickActionWrap}>
                  {coachQuickQuestions.map((question) => (
                    <Pressable
                      key={question}
                      style={styles.coachQuickChip}
                      onPress={() => handleChangeCoachQuestion(question)}
                    >
                      <Text style={styles.coachQuickChipText}>{question}</Text>
                    </Pressable>
                  ))}
                </View>

                <Pressable
                  accessibilityRole="button"
                  style={[styles.coachPrimaryButton, isLoadingCoachHelp && styles.buttonDisabled]}
                  onPress={() => void handleRequestCoachHelp()}
                  disabled={isLoadingCoachHelp}
                >
                  {isLoadingCoachHelp ? (
                    <ActivityIndicator color={colors.onAccent} />
                  ) : (
                    <Text style={styles.coachPrimaryButtonText}>코치에게 물어보기</Text>
                  )}
                </Pressable>

                {coachHelpError ? <Text style={styles.coachErrorText}>{coachHelpError}</Text> : null}

                {coachHelp && (coachHelp.coachReply || coachHelp.expressions.length > 0) ? (
                  <View style={styles.coachResultStack}>
                    <CoachFallbackNotice help={coachHelp} />
                    {coachHelp.coachReply ? (
                      <View style={styles.coachReplyCard}>
                        <Text style={styles.coachReplyBadge}>코치 답변</Text>
                        <Text style={styles.coachReplyText}>{coachHelp.coachReply}</Text>
                      </View>
                    ) : null}

                    {coachHelp.expressions.length > 0 ? (
                      <View style={styles.coachExpressionList}>
                        {coachHelp.expressions.map((expression) => {
                          const key = normalizeExpressionKey(expression.expression);
                          return (
                            <View key={expression.id} style={styles.coachExpressionCard}>
                              <View style={styles.reflectionExpressionHeader}>
                                <Text style={styles.coachExpressionText}>{expression.expression}</Text>
                                <NowExpressionSaveButton
                                  expression={expression.expression}
                                  isSaved={Boolean(savedExpressionIdsByKey[key])}
                                  isSaving={savingExpressionKeys.includes(key)}
                                  onToggle={() => void handleToggleReflectionExpression(expression)}
                                />
                              </View>
                              {expression.meaningKo ? <Text style={styles.coachExpressionMeaning}>{expression.meaningKo}</Text> : null}
                              {expression.usageTip ? <Text style={styles.coachExpressionTip}>{expression.usageTip}</Text> : null}
                              {expression.example ? <Text style={styles.coachExpressionExample}>{expression.example}</Text> : null}
                              <Pressable
                                accessibilityRole="button"
                                style={styles.coachExpressionInsertButton}
                                onPress={() => appendCoachExpression(expression.expression)}
                              >
                                <Text style={styles.coachExpressionInsertButtonText}>한 줄에 넣기</Text>
                              </Pressable>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </ModalSafeAreaView>
    </Modal>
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
  return (
    <Modal
      visible={isCalendarOpen}
      transparent
      animationType="fade"
      onRequestClose={() => setIsCalendarOpen(false)}
    >
      <View style={styles.calendarModalOverlay}>
        <Pressable style={styles.calendarModalBackdrop} onPress={() => setIsCalendarOpen(false)} />
        <ModalSafeAreaView style={styles.calendarModalFrame}>
          <View style={styles.calendarModalCard}>
            <View style={styles.calendarModalHeader}>
              <Pressable
                style={styles.monthButton}
                onPress={() =>
                  setCalendarMonthCursor((current) =>
                    getCalendarMonthStart(new Date(current.getFullYear(), current.getMonth() - 1, 1, 12))
                  )
                }
              >
                <Text style={styles.monthButtonText}>{"<"}</Text>
              </Pressable>
              <Text style={styles.monthTitle}>{formatCalendarMonthLabel(calendarMonthCursor)}</Text>
              <Pressable
                style={styles.monthButton}
                onPress={() =>
                  setCalendarMonthCursor((current) =>
                    getCalendarMonthStart(new Date(current.getFullYear(), current.getMonth() + 1, 1, 12))
                  )
                }
              >
                <Text style={styles.monthButtonText}>{">"}</Text>
              </Pressable>
            </View>

            <View style={styles.calendarWeekHeader}>
              {WEEK_LABELS.map((label) => (
                <Text key={label} style={styles.calendarWeekLabel}>
                  {label}
                </Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {calendarCells.map((cell) => (
                <View key={cell.key} style={styles.calendarCellWrap}>
                  <Pressable
                    style={[
                      styles.calendarCell,
                      cell.hasEntries && styles.calendarCellHasEntries,
                      cell.isToday && styles.calendarCellToday,
                      cell.isSelected && styles.calendarCellSelected,
                      !cell.isCurrentMonth && styles.calendarCellOutside
                    ]}
                    onPress={() => handleSelectCalendarDate(cell.key)}
                  >
                    <Text
                      style={[
                        styles.calendarCellText,
                        cell.hasEntries && styles.calendarCellTextHasEntries,
                        cell.isToday && styles.calendarCellTextToday,
                        cell.isSelected && styles.calendarCellTextSelected,
                        !cell.isCurrentMonth && styles.calendarCellTextOutside
                      ]}
                    >
                      {cell.day}
                    </Text>
                    {cell.hasEntries ? <View style={styles.calendarDot} /> : null}
                  </Pressable>
                </View>
              ))}
            </View>

            <Pressable style={styles.calendarCloseButton} onPress={() => setIsCalendarOpen(false)}>
              <Text style={styles.calendarCloseButtonText}>닫기</Text>
            </Pressable>
          </View>
        </ModalSafeAreaView>
      </View>
    </Modal>
  );
}
