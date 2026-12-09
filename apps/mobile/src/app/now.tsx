import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, AppState, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardFrame } from "@/components/keyboard-frame";
import MobileNavBar, { useMobileNavBottomSpacing } from "@/components/mobile-nav-bar";
import {
  NowCalendarModal,
  NowCoachModal,
  NowComposerCard,
  NowHeaderRow,
  NowHistorySection,
  NowReminderSettingsModal,
  NowReminderSummaryButton,
  NowSaveArea
} from "@/components/now/now-sections";
import {
  type PendingPolishSource,
  mergeSavedNowInEnglishEntry
} from "@/components/now/now-helpers";
import { styles } from "@/components/now/now-styles";
import { useNowCoach } from "@/components/now/use-now-coach";
import { useNowHistoryView } from "@/components/now/use-now-history-view";
import { useNowInstantCoachFeedback } from "@/components/now/use-now-instant-coach-feedback";
import { useNowReminderSettings } from "@/components/now/use-now-reminder-settings";
import { useNowSavedExpressions } from "@/components/now/use-now-saved-expressions";
import { useNowYesterdayReflection } from "@/components/now/use-now-yesterday-reflection";
import {
  getNowInEnglishSummary,
  isUnchangedNowInEnglishRevision,
  type NowInEnglishEntry,
  saveNowInEnglishEntry
} from "@/lib/now-in-english";
import { parseReflectionDate } from "@/lib/notification-routes";
import { useReflectionArrival } from "@/lib/now-in-english/arrival-context";
import { useIsFocused } from "@react-navigation/native";
import { getSessionStorageOwner, type SessionStorageOwner } from "@/lib/storage-owner";
import { useSession } from "@/lib/session";

export default function NowInEnglishScreen() {
  const { currentUser } = useSession();
  const owner = getSessionStorageOwner(currentUser?.id);
  return (
    <SignInGate returnPath={buildReturnPath("/now", useLocalSearchParams<Record<string, string>>())}>
      {owner && <NowInEnglishScreenContent key={`${owner.userId}:${owner.generation}`} owner={owner} />}
    </SignInGate>
  );
}

function NowInEnglishScreenContent({ owner }: { owner: SessionStorageOwner }) {
  const params = useLocalSearchParams<{ reminder?: string; date?: string }>();
  const linkedDate = parseReflectionDate(params.date);
  const { hasEntries, markSeen, refresh, unread, yesterday } = useReflectionArrival();
  const focused = useIsFocused();
  useEffect(() => { if (focused) refresh(); }, [refresh, focused]);
  const { currentUser } = useSession();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isCurrent = useCallback(
    () => mounted.current && getSessionStorageOwner(owner.userId) === owner,
    [owner]
  );
  const navBottomSpacing = useMobileNavBottomSpacing(28);
  const shouldOpenReminderSettings = params.reminder === "open";
  const scrollViewRef = useRef<ScrollView | null>(null);
  const writeSectionYRef = useRef(0);
  const inputRef = useRef<TextInput>(null);
  const [text, setText] = useState("");
  const [entries, setEntries] = useState<NowInEnglishEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [pendingPolishSource, setPendingPolishSource] = useState<PendingPolishSource | null>(null);
  const isPolishingEntry = pendingPolishSource !== null;
  const [isReminderSettingsOpen, setIsReminderSettingsOpen] = useState(false);
  const didOpenReminderSettingsFromParamRef = useRef(false);

  const {
    applyReminderSettings,
    handleDisableReminder,
    handleEnableReminder,
    handleUpdateQuietHours,
    handleUpdateScheduleMode,
    intervalHours,
    isScheduling,
    quietHours,
    reminderLabel,
    remindersEnabled,
    scheduleMode,
    setReminderClockTick,
    shiftQuietHour,
    shiftReminderInterval
  } = useNowReminderSettings({
    setStatusMessage
  });

  const {
    appendCoachExpression,
    coachHelp,
    coachHelpError,
    coachQuestion,
    coachQuickQuestions,
    handleAskCoachAboutInstantEntry,
    handleChangeCoachQuestion,
    handleRequestCoachHelp,
    isCoachOpen,
    isLoadingCoachHelp,
    setIsCoachOpen
  } = useNowCoach({
    setStatusMessage,
    setText,
    text
  });

  const {
    handleKeepInstantEntry,
    handleRetryInstantCoachFeedback,
    instantCoachEntry,
    instantCoachFeedback,
    instantCoachFeedbackError,
    isLoadingInstantCoachFeedback,
    loadInstantCoachFeedback
  } = useNowInstantCoachFeedback({
    isPolishingEntry,
    setPendingPolishSource,
    setStatusMessage,
    setText
  });

  const {
    todayCount,
    viewingToday,
    calendarCells,
    calendarMonthCursor,
    emptyTimelineCopy,
    entryGroups,
    handleOpenCalendar,
    handleSelectCalendarDate,
    handleSelectHistoryFilter,
    handleWriteTodayFromReflection,
    historyFilter,
    historyMeta,
    historyTitle,
    isCalendarOpen,
    reflectionDateKey,
    reflectionDateLabel,
    setCalendarMonthCursor,
    setIsCalendarOpen,
    yesterdayEntries,
    yesterdayEntrySignature
  } = useNowHistoryView({
    entries,
    linkedDate,
    inputRef
  });

  const showReflection = Boolean(reflectionDateKey && (yesterdayEntries.length > 0 ||
    (reflectionDateKey === yesterday && hasEntries) || reflectionDateKey === linkedDate));
  const { isLoadingYesterdayAiReflection, yesterdayAiReflection, yesterdayAiReflectionError, retryYesterdayReflection } =
    useNowYesterdayReflection(
      owner, showReflection && !isLoading ? reflectionDateKey : null, yesterdayEntrySignature, yesterdayEntries.length
    );

  const headlineRef = useRef<View>(null);
  const canRead = useRef(false);
  useLayoutEffect(() => {
    canRead.current = focused && !isCoachOpen && !isCalendarOpen && !isReminderSettingsOpen;
    return () => { canRead.current = false; };
  }, [focused, isCoachOpen, isCalendarOpen, isReminderSettingsOpen]);
  const observedDate = useRef<string | null>(null);
  const checkVisibleReflection = useCallback(() => {
    const date = yesterdayAiReflection?.dateKey;
    if (!canRead.current || !date || date !== yesterday || observedDate.current === date || !isCurrent()) return;
    const headline = headlineRef.current;
    scrollViewRef.current?.getNativeScrollRef()?.measureInWindow((_x, top, _width, height) => {
      headline?.measureInWindow((_left, y, _w, h) => {
        if (height > 0 && h > 0 && y + h > top && y < top + height &&
            canRead.current && headline === headlineRef.current && isCurrent() && AppState.currentState !== "background" &&
            AppState.currentState !== "inactive" && observedDate.current !== date) {
          if (markSeen(date)) observedDate.current = date;
        }
      });
    });
  }, [markSeen, yesterday, isCurrent, yesterdayAiReflection]);
  useEffect(() => {
    checkVisibleReflection();
    const sub = AppState.addEventListener("change", state => { if (state === "active") checkVisibleReflection(); });
    return () => sub.remove();
  }, [checkVisibleReflection, focused, isCoachOpen, isCalendarOpen, isReminderSettingsOpen]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        setIsLoading(true);
        const summary = await getNowInEnglishSummary();
        if (cancelled) {
          return;
        }
        setEntries(summary.entries);
        applyReminderSettings(summary.settings);
      } catch {
        if (!cancelled) {
          setStatusMessage("기록을 불러오지 못했어요. 잠시 후 다시 열어 확인해 주세요.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [applyReminderSettings]);

  const {
    handleToggleReflectionExpression,
    savedExpressionIdsByKey,
    savingExpressionKeys
  } = useNowSavedExpressions({
    currentUser
  });

  useEffect(() => {
    if (!shouldOpenReminderSettings || didOpenReminderSettingsFromParamRef.current || isLoading) {
      return;
    }

    didOpenReminderSettingsFromParamRef.current = true;
    setIsReminderSettingsOpen(true);
  }, [isLoading, shouldOpenReminderSettings]);

  useEffect(() => {
    if (!remindersEnabled) {
      return undefined;
    }

    const timerId = setInterval(() => {
      setReminderClockTick(Date.now());
    }, 60 * 1000);

    return () => clearInterval(timerId);
  }, [remindersEnabled, setReminderClockTick]);

  async function handleSave() {
    const trimmed = text.trim();
    if (!trimmed) {
      Alert.alert("한 줄을 적어볼까요?", "지금 하고 있는 일이나 떠오른 생각을 영어로 짧게 남겨보세요.");
      return;
    }
    const polishSource = pendingPolishSource;
    if (polishSource && isUnchangedNowInEnglishRevision(trimmed, polishSource.text)) {
      setStatusMessage("바뀐 부분이 없어요.");
      return;
    }

    try {
      setIsSaving(true);
      let savedEntry: NowInEnglishEntry;
      try {
        savedEntry = await saveNowInEnglishEntry(trimmed, {
          entryId: polishSource?.entryId ?? undefined,
          createdAt: polishSource?.createdAt ?? undefined,
          dateKey: polishSource?.dateKey ?? undefined,
          polishedFromEntryId: polishSource?.entryId ?? null,
          polishedFromText: polishSource?.text ?? null
        });
      } catch (error) {
        if (!isCurrent()) return;
        Alert.alert("저장하지 못했어요", error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.");
        return;
      }

      if (!isCurrent()) return;
      setText("");
      setPendingPolishSource(null);
      setEntries((current) => mergeSavedNowInEnglishEntry(current, savedEntry));
      const savedMessage = polishSource ? "좋아요. 다듬은 문장의 전후를 기록했어요." : "좋아요. 오늘의 영어 조각이 하나 쌓였어요.";
      setStatusMessage(savedMessage);
      void loadInstantCoachFeedback(savedEntry);
    } finally {
      if (isCurrent()) setIsSaving(false);
    }
  }

  function handleReviseInstantEntry() {
    if (!instantCoachEntry || isSaving) return;
    const entry = instantCoachEntry;

    function startRevision() {
      if (!isCurrent()) return;
      setText(entry.text);
      setPendingPolishSource({
        entryId: entry.id,
        text: entry.text,
        createdAt: entry.createdAt,
        dateKey: entry.dateKey
      });
      setIsCoachOpen(false);
      setStatusMessage("AI 제안을 참고해서 직접 다듬어 보세요.");
      scrollViewRef.current?.scrollTo({
        y: Math.max(writeSectionYRef.current - 8, 0),
        animated: true
      });
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }

    if (text.trim() && text !== entry.text) {
      Alert.alert("쓰던 문장을 바꿀까요?", "수정해보기를 선택하면 입력칸의 문장이 이전에 저장한 문장으로 바뀌어요.", [
        { text: "계속 쓰기", style: "cancel" },
        { text: "수정해보기", onPress: startRevision }
      ]);
      return;
    }
    startRevision();
  }

  function handleCancelPolish() {
    setText("");
    setPendingPolishSource(null);
    setStatusMessage("수정을 취소했어요. 새 영어 조각을 남겨볼까요?");
  }

  const isSaveDisabled = isSaving || isLoading;
  const saveButtonLabel = isSaving
    ? isPolishingEntry
      ? "수정 저장 중..."
      : "저장 중..."
    : isPolishingEntry
      ? "수정 저장하기"
      : "저장하기";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardFrame style={styles.screen} iosOffset={12}>
        <ScrollView
          ref={scrollViewRef}
          onScroll={checkVisibleReflection}
          scrollEventThrottle={100}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: navBottomSpacing }]}
          showsVerticalScrollIndicator={false}
        >
          <NowHeaderRow />

          {linkedDate && reflectionDateKey === linkedDate ? null : (
            <>
              <View
                style={styles.writeSection}
                onLayout={(event) => {
                  writeSectionYRef.current = event.nativeEvent.layout.y;
                }}
              >
                <NowComposerCard
                  handleCancelPolish={handleCancelPolish}
                  inputRef={inputRef}
                  isCoachOpen={isCoachOpen}
                  isLoading={isLoading}
                  isPolishingEntry={isPolishingEntry}
                  setIsCoachOpen={setIsCoachOpen}
                  setText={setText}
                  text={text}
                />

                <NowSaveArea
                  handleAskCoachAboutInstantEntry={handleAskCoachAboutInstantEntry}
                  handleKeepInstantEntry={handleKeepInstantEntry}
                  handleRetryInstantCoachFeedback={handleRetryInstantCoachFeedback}
                  handleReviseInstantEntry={handleReviseInstantEntry}
                  handleSave={handleSave}
                  instantCoachEntry={instantCoachEntry}
                  instantCoachFeedback={instantCoachFeedback}
                  instantCoachFeedbackError={instantCoachFeedbackError}
                  isLoadingInstantCoachFeedback={isLoadingInstantCoachFeedback}
                  isSaveDisabled={isSaveDisabled}
                  saveButtonLabel={saveButtonLabel}
                  statusMessage={statusMessage}
                />
              </View>

              <NowReminderSummaryButton
                isLoading={isLoading}
                isScheduling={isScheduling}
                reminderLabel={reminderLabel}
                remindersEnabled={remindersEnabled}
                setIsReminderSettingsOpen={setIsReminderSettingsOpen}
              />
            </>
          )}

          <NowHistorySection
            headlineRef={headlineRef}
            onHeadlineLayout={checkVisibleReflection}
            todayCount={viewingToday ? todayCount : 0}
            unreadYesterday={viewingToday && unread}
            emptyTimelineCopy={emptyTimelineCopy}
            entryGroups={entryGroups}
            handleOpenCalendar={handleOpenCalendar}
            handleSelectHistoryFilter={handleSelectHistoryFilter}
            handleToggleReflectionExpression={handleToggleReflectionExpression}
            handleWriteTodayFromReflection={handleWriteTodayFromReflection}
            historyFilter={historyFilter}
            historyMeta={historyMeta}
            historyTitle={historyTitle}
            isLoadingYesterdayAiReflection={isLoading || isLoadingYesterdayAiReflection}
            reflectionDateKey={showReflection ? reflectionDateKey : null}
            reflectionDateLabel={reflectionDateLabel}
            retryYesterdayReflection={retryYesterdayReflection}
            savedExpressionIdsByKey={savedExpressionIdsByKey}
            savingExpressionKeys={savingExpressionKeys}
            yesterdayAiReflection={yesterdayAiReflection}
            yesterdayAiReflectionError={yesterdayAiReflectionError}
            yesterdayEntries={yesterdayEntries}
          />
        </ScrollView>
        <MobileNavBar activeTab="home" />
      </KeyboardFrame>

      <NowReminderSettingsModal
        handleDisableReminder={handleDisableReminder}
        handleEnableReminder={handleEnableReminder}
        handleUpdateQuietHours={handleUpdateQuietHours}
        handleUpdateScheduleMode={handleUpdateScheduleMode}
        intervalHours={intervalHours}
        isReminderSettingsOpen={isReminderSettingsOpen}
        isScheduling={isScheduling}
        quietHours={quietHours}
        reminderLabel={reminderLabel}
        remindersEnabled={remindersEnabled}
        scheduleMode={scheduleMode}
        setIsReminderSettingsOpen={setIsReminderSettingsOpen}
        shiftQuietHour={shiftQuietHour}
        shiftReminderInterval={shiftReminderInterval}
      />

      <NowCoachModal
        appendCoachExpression={appendCoachExpression}
        coachHelp={coachHelp}
        coachHelpError={coachHelpError}
        coachQuestion={coachQuestion}
        coachQuickQuestions={coachQuickQuestions}
        handleChangeCoachQuestion={handleChangeCoachQuestion}
        handleRequestCoachHelp={handleRequestCoachHelp}
        handleToggleReflectionExpression={handleToggleReflectionExpression}
        isCoachOpen={isCoachOpen}
        isLoadingCoachHelp={isLoadingCoachHelp}
        savedExpressionIdsByKey={savedExpressionIdsByKey}
        savingExpressionKeys={savingExpressionKeys}
        setIsCoachOpen={setIsCoachOpen}
      />

      <NowCalendarModal
        calendarCells={calendarCells}
        calendarMonthCursor={calendarMonthCursor}
        handleSelectCalendarDate={handleSelectCalendarDate}
        isCalendarOpen={isCalendarOpen}
        setCalendarMonthCursor={setCalendarMonthCursor}
        setIsCalendarOpen={setIsCalendarOpen}
      />
    </SafeAreaView>
  );
}

