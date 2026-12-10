import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState, Keyboard, ScrollView, TextInput, View } from "react-native";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { afterKeyboardHides } from "@/components/loop-card/card-motion";
import { LoopCoinFlight, useLoopRewardMotion } from "@/components/loop-card/loop-coin-flight";
import { playPointsSfx } from "@/lib/audio/sfx";
import { loopPointsNotice, loopPointsTotalEarned } from "@/lib/loop-points";
import { createReviewEvidence } from "@/lib/expression-review";
import { practiceNotice } from "@/lib/saved-expression-practice";
import {
  NowCalendarModal,
  NowCoachModal,
  NowComposerCard,
  NowHeaderRow,
  NowHistorySection,
  NowReminderSettingsModal,
  NowReminderSummaryButton,
  NowSaveArea,
  NowSavedActions
} from "@/components/now/now-sections";
import {
  normalizeExpressionKey,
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
  type NowInEnglishEntry,
  saveNowInEnglishEntry
} from "@/lib/now-in-english";
import { parseReflectionDate } from "@/lib/notification-routes";
import { useReflectionArrival } from "@/lib/now-in-english/arrival-context";
import { useIsFocused } from "@react-navigation/native";
import { useSession } from "@/lib/session";
import { getSessionStorageOwner, type SessionStorageOwner } from "@/lib/storage-owner";
import { useVillageBgmWritingScreen } from "@/lib/audio/use-village-bgm-writing";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";

function NowInEnglishScreenContent({ owner }: { owner: SessionStorageOwner }) {
  // 마을에서 열었으면 마을 배경음악을 낮춰 이어 간다
  useVillageBgmWritingScreen();
  const params = useLocalSearchParams<{ reminder?: string; date?: string }>();
  const linkedDate = parseReflectionDate(params.date);
  const arrival = useReflectionArrival();
  const focused = useIsFocused();
  useEffect(() => { if (focused) arrival.refresh(); }, [arrival.refresh, focused]);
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
  const shouldOpenReminderSettings = params.reminder === "open";
  const scrollViewRef = useRef<ScrollView | null>(null);
  const writeSectionYRef = useRef(0);
  const inputRef = useRef<TextInput>(null);
  const [text, setText] = useState("");
  const [entries, setEntries] = useState<NowInEnglishEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  // 저장하려다 막혔을 때(빈 한 줄, 저장 실패)의 안내. Alert 대신 입력칸 아래에 보이고, 새로 쓰기 시작하면 지운다
  const [saveError, setSaveError] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  // 이 화면에서 받은 룹 적립(서버 저장 응답의 잔액·적립). 위 알약 줄의 잔액 칩과 동전 연출에만 쓴다(지급은 서버가 이미 했다)
  const [loopReward, setLoopReward] = useState<{ balance: number; earned: number } | null>(null);
  const rootRef = useRef<View>(null);
  const balanceRef = useRef<View>(null);
  const cancelRewardRef = useRef<(() => void) | null>(null);
  const { shownBalance, flight, clearFlight, chipStyle } = useLoopRewardMotion({
    balance: loopReward?.balance ?? null,
    earned: loopReward?.earned ?? 0,
    toRef: balanceRef,
    rootRef
  });
  const [pendingPolishSource, setPendingPolishSource] = useState<PendingPolishSource | null>(null);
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
    reminderError,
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
    coachHelp,
    coachHelpError,
    coachQuestion,
    coachQuickQuestions,
    handleAskCoachAboutInstantEntry,
    handleRequestCoachHelp,
    isCoachOpen,
    isLoadingCoachHelp,
    setCoachHelp,
    setCoachHelpError,
    setCoachQuestion,
    setIsCoachOpen
  } = useNowCoach({ text });

  const {
    handleKeepInstantEntry,
    handleRetryInstantCoachFeedback,
    instantCoachEntry,
    instantCoachFeedback,
    instantCoachFeedbackError,
    isLoadingInstantCoachFeedback,
    loadInstantCoachFeedback
  } = useNowInstantCoachFeedback({
    setPendingPolishSource,
    setStatusMessage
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
    (reflectionDateKey === arrival.yesterday && arrival.hasEntries) || reflectionDateKey === linkedDate));
  const { isLoadingYesterdayAiReflection, yesterdayAiReflection, yesterdayAiReflectionError } =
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
    if (!canRead.current || !date || date !== arrival.yesterday || observedDate.current === date || !isCurrent()) return;
    const headline = headlineRef.current;
    scrollViewRef.current?.getNativeScrollRef()?.measureInWindow((_x, top, _width, height) => {
      headline?.measureInWindow((_left, y, _w, h) => {
        if (height > 0 && h > 0 && y + h > top && y < top + height &&
            canRead.current && headline === headlineRef.current && isCurrent() && AppState.currentState !== "background" &&
            AppState.currentState !== "inactive" && observedDate.current !== date) {
          if (arrival.markSeen(date)) observedDate.current = date;
        }
      });
    });
  }, [arrival.markSeen, arrival.yesterday, isCurrent, yesterdayAiReflection]);
  useEffect(() => {
    checkVisibleReflection();
    const sub = AppState.addEventListener("change", state => { if (state === "active") checkVisibleReflection(); });
    return () => sub.remove();
  }, [checkVisibleReflection, focused, isCoachOpen, isCalendarOpen, isReminderSettingsOpen]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!isCurrent()) return;
      try {
        setIsLoading(true);
        const summary = await getNowInEnglishSummary();
        if (cancelled || !isCurrent()) {
          return;
        }
        setEntries(summary.entries);
        applyReminderSettings(summary.settings);
      } catch {
        if (!cancelled && isCurrent()) {
          setStatusMessage("기록을 불러오지 못했어요. 잠시 후 다시 열어 확인해 주세요.");
        }
      } finally {
        if (!cancelled && isCurrent()) {
          setIsLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [applyReminderSettings, isCurrent]);

  const [reviewEvidence, setReviewEvidence] = useState(createReviewEvidence);
  const {
    handleToggleReflectionExpression,
    savedExpressionIdsByKey,
    savingExpressionKeys
  } = useNowSavedExpressions({
    currentUser,
    isCurrent
  });

  useEffect(() => {
    if (focused && showReflection && yesterdayAiReflection && yesterdayAiReflection.dateKey === reflectionDateKey) {
      reviewEvidence.revealExpressions(yesterdayAiReflection.expressions.map(item => savedExpressionIdsByKey[normalizeExpressionKey(item.expression)]));
    }
  }, [focused, showReflection, reflectionDateKey, yesterdayAiReflection, savedExpressionIdsByKey, reviewEvidence]);

  useEffect(() => {
    if (!shouldOpenReminderSettings || didOpenReminderSettingsFromParamRef.current || isLoading) {
      return;
    }

    didOpenReminderSettingsFromParamRef.current = true;
    setIsReminderSettingsOpen(true);
  }, [isLoading, shouldOpenReminderSettings]);

  // 새 글을 쓰기 시작하면 저장 완료 안내를 지우고 버튼을 '저장하기'로 되돌린다
  useEffect(() => {
    if (text.trim()) {
      setSavedNotice(null);
      setSaveError("");
    }
  }, [text]);

  useEffect(() => () => cancelRewardRef.current?.(), []);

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
    if (!isCurrent()) return;
    const trimmed = text.trim();
    if (!trimmed) {
      setSaveError("한 줄을 적어볼까요? 지금 하고 있는 일이나 떠오른 생각을 영어로 짧게 남겨보세요.");
      return;
    }

    try {
      setIsSaving(true);
      setSaveError("");
      const polishSource = pendingPolishSource;
      let savedEntry: NowInEnglishEntry;
      try {
        savedEntry = await saveNowInEnglishEntry(trimmed, {
          reviewContext: reviewEvidence.context(),
          entryId: polishSource?.entryId ?? undefined,
          createdAt: polishSource?.createdAt ?? undefined,
          dateKey: polishSource?.dateKey ?? undefined,
          polishedFromEntryId: polishSource?.entryId ?? null,
          polishedFromText: polishSource?.text ?? null
        });
      } catch (error) {
        if (!isCurrent()) return;
        setSaveError(error instanceof Error ? error.message : "저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
        return;
      }

      if (!isCurrent()) return;
      setReviewEvidence(createReviewEvidence);
      setText("");
      setPendingPolishSource(null);
      setEntries((current) => mergeSavedNowInEnglishEntry(current, savedEntry));
      // 다 쓴 한 줄이니 키보드를 내려 저장 완료 안내와 AI 코치 말풍선이 보이게 한다
      Keyboard.dismiss();
      // 뒤에 붙는 룹 안내('+10룹 쌓였어요')와 말이 겹치지 않게 '남겼어요'로 쓴다
      const savedMessage = polishSource ? "좋아요. 다듬은 문장의 전후를 기록했어요." : "좋아요. 지금 생각나는 대로 한 줄 남겼어요.";
      const loopNotice = loopPointsNotice(savedEntry.loopPoints);
      playPointsSfx(savedEntry.loopPoints);
      setStatusMessage("");
      const practice = savedEntry.savedExpressionPractice;
      const confirmation = loopNotice ? `${savedMessage} ${loopNotice}` : savedMessage;
      setSavedNotice([confirmation, practiceNotice(practice)].filter(Boolean).join("\n"));
      const reward = savedEntry.loopPoints;
      const balance = practice?.reward?.balance ?? reward?.balance;
      if (balance !== undefined) {
        // 잔액 칩은 룹을 처음 받을 때 나타나고, 그 뒤로는 받은 잔액으로 고친다. 키보드가 내려간 뒤에 날려야 동전 연출이 보인다
        cancelRewardRef.current?.();
        cancelRewardRef.current = afterKeyboardHides(() => {
          cancelRewardRef.current = null;
          if (!isCurrent()) return;
          setLoopReward((current) =>
            practice?.reward || loopPointsTotalEarned(reward) > 0 || current ? { balance, earned: loopPointsTotalEarned(reward) } : current
          );
        });
      }
      void loadInstantCoachFeedback(savedEntry);
    } finally {
      if (isCurrent()) setIsSaving(false);
    }
  }

  function handleReviseInstantEntry() {
    if (!instantCoachEntry) {
      return;
    }

    setText(instantCoachEntry.text);
    setPendingPolishSource({
      entryId: instantCoachEntry.id,
      text: instantCoachEntry.text,
      createdAt: instantCoachEntry.createdAt,
      dateKey: instantCoachEntry.dateKey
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

  function handleCancelPolish() {
    setReviewEvidence(createReviewEvidence);
    setText("");
    setPendingPolishSource(null);
    setStatusMessage("수정을 취소했어요. 새 한 줄을 남겨볼까요?");
  }

  // 저장을 마친 뒤 '한 줄 더 쓰기'를 누르면 입력 모드로 돌아간다(저장 완료 안내를 지우고 쓰기 칸에 초점을 둔다)
  function handleWriteAnother() {
    setSavedNotice(null);
    setStatusMessage("");
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }

  function handleOpenRecords() {
    router.push({ pathname: "/records", params: { tab: "now" } } as Href);
  }

  const isPolishingEntry = pendingPolishSource !== null;
  // 방금 저장했고 새 글을 아직 쓰지 않은 상태: 쓰기 칸과 저장 버튼 대신 저장 완료 줄, 코치 말풍선, 방금 남긴 문장을 첫 화면에 보인다
  const isJustSaved = savedNotice !== null && !isSaving && !isPolishingEntry && !text.trim();
  const isSaveDisabled = isSaving || isLoading;
  const saveButtonLabel = isSaving
    ? isPolishingEntry
      ? "수정 저장 중..."
      : "저장 중..."
    : isPolishingEntry
      ? "수정 저장하기"
      : "저장하기";

  return (
    <View ref={rootRef} style={styles.safeArea}>
      <NowHeaderRow balance={shownBalance} balanceRef={balanceRef} balanceStyle={chipStyle} />
      <KeyboardFrame style={styles.screen} iosOffset={12}>
        <ScrollView
          ref={scrollViewRef}
          onScroll={checkVisibleReflection}
          scrollEventThrottle={100}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {linkedDate && reflectionDateKey === linkedDate ? null : (
            <>
              <View
                style={styles.writeSection}
                onLayout={(event) => {
                  writeSectionYRef.current = event.nativeEvent.layout.y;
                }}
              >
                {isJustSaved ? null : (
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
                )}

                <NowSaveArea
                  handleAskCoachAboutInstantEntry={handleAskCoachAboutInstantEntry}
                  handleKeepInstantEntry={handleKeepInstantEntry}
                  handleRetryInstantCoachFeedback={handleRetryInstantCoachFeedback}
                  handleReviseInstantEntry={handleReviseInstantEntry}
                  handleSave={handleSave}
                  instantCoachEntry={instantCoachEntry}
                  instantCoachFeedback={instantCoachFeedback}
                  instantCoachFeedbackError={instantCoachFeedbackError}
                  isJustSaved={isJustSaved}
                  isLoadingInstantCoachFeedback={isLoadingInstantCoachFeedback}
                  isSaveDisabled={isSaveDisabled}
                  saveButtonLabel={saveButtonLabel}
                  statusMessage={saveError || statusMessage}
                  savedNotice={savedNotice}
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
            unreadYesterday={viewingToday && arrival.unread}
            emptyTimelineCopy={emptyTimelineCopy}
            entryGroups={entryGroups}
            handleOpenCalendar={handleOpenCalendar}
            handleSelectHistoryFilter={handleSelectHistoryFilter}
            handleToggleReflectionExpression={handleToggleReflectionExpression}
            handleWriteTodayFromReflection={handleWriteTodayFromReflection}
            historyFilter={historyFilter}
            historyMeta={historyMeta}
            historyTitle={historyTitle}
            isLoadingYesterdayAiReflection={isLoadingYesterdayAiReflection}
            reflectionDateKey={showReflection ? reflectionDateKey : null}
            reflectionDateLabel={reflectionDateLabel}
            savedExpressionIdsByKey={savedExpressionIdsByKey}
            savingExpressionKeys={savingExpressionKeys}
            yesterdayAiReflection={yesterdayAiReflection}
            yesterdayAiReflectionError={yesterdayAiReflectionError}
            yesterdayEntries={yesterdayEntries}
          />
        </ScrollView>
        {isJustSaved ? <NowSavedActions handleOpenRecords={handleOpenRecords} handleWriteAnother={handleWriteAnother} /> : null}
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
        reminderError={reminderError}
        reminderLabel={reminderLabel}
        remindersEnabled={remindersEnabled}
        scheduleMode={scheduleMode}
        setIsReminderSettingsOpen={setIsReminderSettingsOpen}
        shiftQuietHour={shiftQuietHour}
        shiftReminderInterval={shiftReminderInterval}
      />

      <NowCoachModal
        coachHelp={coachHelp}
        coachHelpError={coachHelpError}
        coachQuestion={coachQuestion}
        coachQuickQuestions={coachQuickQuestions}
        handleRequestCoachHelp={handleRequestCoachHelp}
        isCoachOpen={isCoachOpen}
        isLoadingCoachHelp={isLoadingCoachHelp}
        setCoachHelp={setCoachHelp}
        setCoachHelpError={setCoachHelpError}
        setCoachQuestion={setCoachQuestion}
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

      {/* 룹을 새로 받으면 연습 완료 화면과 같은 동전이 화면 가운데에서 커졌다가 위 잔액 칩으로 날아간다. 창들 위에 그린다 */}
      {flight && loopReward ? (
        <LoopCoinFlight from={flight.from} to={flight.to} earned={loopReward.earned} onDone={clearFlight} />
      ) : null}
    </View>
  );
}

// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function NowInEnglishScreen() {
  const { currentUser } = useSession();
  const owner = getSessionStorageOwner(currentUser?.id);
  return (
    <SignInGate returnPath={buildReturnPath("/now", useLocalSearchParams<Record<string, string>>())}>
      {owner && <NowInEnglishScreenContent key={`${owner.userId}:${owner.generation}`} owner={owner} />}
    </SignInGate>
  );
}
