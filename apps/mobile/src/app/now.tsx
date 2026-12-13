import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, AppState, Keyboard, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardFrame } from "@/components/keyboard-frame";
import BottomBar from "@/components/loop-card/bottom-bar";
import { useKeyboardOpen } from "@/components/loop-card/card-motion";
import { KeyboardHintStrip } from "@/components/loop-card/keyboard-hint-strip";
import PillButton from "@/components/loop-card/pill-button";
import MobileNavBar, { useMobileNavBottomSpacing } from "@/components/mobile-nav-bar";
import {
  NowCalendarModal,
  NowCoachModal,
  NowComposerCard,
  NowHeaderRow,
  NowHistorySection,
  NowSaveArea
} from "@/components/now/now-sections";
import {
  type PendingPolishSource,
  mergeSavedNowInEnglishEntry
} from "@/components/now/now-helpers";
import { styles } from "@/components/now/now-styles";
import { getNowPolishingHints, getNowWritingHints } from "@/components/now/now-writing-hints";
import { useNowCoach } from "@/components/now/use-now-coach";
import { useNowHistoryView } from "@/components/now/use-now-history-view";
import { useNowInstantCoachFeedback } from "@/components/now/use-now-instant-coach-feedback";
import { NowReminderShortcut } from "@/components/now/now-reminder-shortcut";
import { useNowSavedExpressions } from "@/components/now/use-now-saved-expressions";
import { useNowYesterdayReflection } from "@/components/now/use-now-yesterday-reflection";
import { useSavedExpressionReview } from "@/components/saved-expression-review/use-saved-expression-review";
import {
  applyNowInEnglishCoachFeedback,
  getNowInEnglishAiReflection,
  getNowInEnglishRelativeDateKey,
  getNowInEnglishSummary,
  isUnchangedNowInEnglishRevision,
  type NowInEnglishAiReflection,
  type NowInEnglishEntry,
  saveNowInEnglishCoachFeedback,
  saveNowInEnglishEntry
} from "@/lib/now-in-english";
import { trackLearningFunnelEvent, useLearningFunnelEventOnce } from "@/lib/analytics";
import { parseReflectionDate } from "@/lib/notification-routes";
import { useReflectionArrival } from "@/lib/now-in-english/arrival-context";
import { useIsFocused } from "@react-navigation/native";
import { currentConfirmedOwner, getSessionStorageOwner, type SessionStorageOwner } from "@/lib/storage-owner";
import { useSession } from "@/lib/session";
import type { NowInEnglishCoachFeedbackResponse, SavedExpressionPractice } from "@/lib/types";

const NAV_CONTENT_GAP = 28;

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
  const params = useLocalSearchParams<{ date?: string }>();
  const linkedDate = parseReflectionDate(params.date);
  const { hasEntries, markSeen, refresh, unread, yesterday } = useReflectionArrival();
  const focused = useIsFocused();
  useEffect(() => { if (focused) refresh(); }, [refresh, focused]);
  const { currentUser } = useSession();
  const confirmed = currentConfirmedOwner() === owner;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isCurrent = useCallback(
    () => mounted.current && getSessionStorageOwner(owner.userId) === owner,
    [owner]
  );
  const navBottomSpacing = useMobileNavBottomSpacing(NAV_CONTENT_GAP);
  const isKeyboardOpen = useKeyboardOpen();
  const scrollViewRef = useRef<ScrollView | null>(null);
  const writeSectionYRef = useRef(0);
  // 저장 직후 AI 코치 카드로 스크롤한다. 키보드가 내려가며 카드 위치가 바뀌므로, 사용자가 화면을 만질 때까지 위치를 따라간다.
  const feedbackCardYRef = useRef<number | null>(null);
  const followFeedbackCardRef = useRef(false);
  const scrollToFeedbackCard = useCallback(() => {
    if (!followFeedbackCardRef.current || feedbackCardYRef.current === null) return;
    scrollViewRef.current?.scrollTo({
      y: Math.max(writeSectionYRef.current + feedbackCardYRef.current - 12, 0),
      animated: true
    });
  }, []);
  const inputRef = useRef<TextInput>(null);
  const [text, setText] = useState("");
  const [entries, setEntries] = useState<NowInEnglishEntry[]>([]);
  const [cachedYesterdayReflection, setCachedYesterdayReflection] = useState<NowInEnglishAiReflection | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [pendingPolishSource, setPendingPolishSource] = useState<PendingPolishSource | null>(null);
  const isPolishingEntry = pendingPolishSource !== null;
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

  useLearningFunnelEventOnce(true, "WRITING_STARTED", "NOW");
  useEffect(() => {
    if (isCoachOpen) trackLearningFunnelEvent("COACH_OPENED", "NOW");
  }, [isCoachOpen]);

  const handleInstantCoachFeedback = useCallback(
    (entry: NowInEnglishEntry, feedback: NowInEnglishCoachFeedbackResponse) => {
      if (getSessionStorageOwner(owner.userId) !== owner) return;
      setEntries((current) => applyNowInEnglishCoachFeedback(current, entry, feedback));
      void saveNowInEnglishCoachFeedback(owner, entry, feedback).catch(() => {});
    },
    [owner]
  );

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
    onFeedback: handleInstantCoachFeedback,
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

  useEffect(() => {
    // 다시 쓰려고 키보드를 열면 입력칸에서 화면을 끌어내리지 않는다.
    if (isKeyboardOpen) followFeedbackCardRef.current = false;
  }, [isKeyboardOpen]);

  const yesterdayHintKey = yesterday || getNowInEnglishRelativeDateKey(-1);

  useEffect(() => {
    let cancelled = false;
    setCachedYesterdayReflection(null);
    if (yesterday) {
      void getNowInEnglishAiReflection(yesterday).then((reflection) => {
        if (!cancelled && isCurrent()) setCachedYesterdayReflection(reflection);
      }).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [isCurrent, yesterday]);

  useEffect(() => {
    if (yesterdayAiReflection?.dateKey === yesterdayHintKey) {
      setCachedYesterdayReflection(yesterdayAiReflection);
    }
  }, [yesterdayAiReflection, yesterdayHintKey]);

  const headlineRef = useRef<View>(null);
  const canRead = useRef(false);
  useLayoutEffect(() => {
    canRead.current = focused && !isCoachOpen && !isCalendarOpen;
    return () => { canRead.current = false; };
  }, [focused, isCoachOpen, isCalendarOpen]);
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
  }, [checkVisibleReflection, focused, isCoachOpen, isCalendarOpen]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        setIsLoading(true);
        const summary = await getNowInEnglishSummary();
        if (cancelled || !isCurrent()) {
          return;
        }
        setEntries(summary.entries);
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
  }, [confirmed, isCurrent]);

  const {
    handleToggleReflectionExpression,
    savedExpressionIdsByKey,
    savingExpressionKeys
  } = useNowSavedExpressions({
    currentUser
  });
  const savedReview = useSavedExpressionReview({ userId: currentUser?.id });
  const [savedExpressionPractice, setSavedExpressionPractice] = useState<SavedExpressionPractice | null>(null);

  async function handleSave() {
    if (!isCurrent()) return;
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
      setSavedExpressionPractice(null);
      const reviewContext = savedReview.getReviewContext();
      let savedEntry: NowInEnglishEntry;
      try {
        savedEntry = await saveNowInEnglishEntry(trimmed, {
          ...(reviewContext ? { reviewContext } : {}),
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
      savedReview.reset();
      setSavedExpressionPractice(savedEntry.savedExpressionPractice ?? null);
      setText("");
      setPendingPolishSource(null);
      setEntries((current) => mergeSavedNowInEnglishEntry(current, savedEntry));
      const savedMessage = polishSource ? "좋아요. 다듬은 문장의 전후를 기록했어요." : "좋아요. 지금 영어로 기록이 하나 쌓였어요.";
      setStatusMessage(savedMessage);
      Keyboard.dismiss();
      followFeedbackCardRef.current = true;
      void loadInstantCoachFeedback(savedEntry);
      // 카드가 이미 떠 있으면 위치가 그대로라 onLayout이 오지 않을 수 있다.
      requestAnimationFrame(scrollToFeedbackCard);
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
      followFeedbackCardRef.current = false;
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

  function handleKeepAndClose() {
    followFeedbackCardRef.current = false;
    feedbackCardYRef.current = null;
    handleKeepInstantEntry();
  }

  function handleCancelPolish() {
    setText("");
    setPendingPolishSource(null);
    setStatusMessage("수정을 취소했어요. 새 문장을 남겨볼까요?");
  }

  const isSaveDisabled = isSaving || isLoading;
  const isLinkedReflection = Boolean(linkedDate && reflectionDateKey === linkedDate);
  const showKeyboardSaveBar = isKeyboardOpen && !isLinkedReflection && !isCoachOpen && !isCalendarOpen;
  const showWritingHints = isKeyboardOpen && !isSaveDisabled && !isCoachOpen && !isCalendarOpen && !isLinkedReflection;
  const hintMode = isPolishingEntry ? "polish" : "write";
  const writingHints = !showWritingHints
    ? []
    : pendingPolishSource
      ? getNowPolishingHints(instantCoachFeedback, pendingPolishSource.text)
      : getNowWritingHints(
        yesterdayAiReflection ?? (cachedYesterdayReflection?.dateKey === yesterdayHintKey ? cachedYesterdayReflection : null),
        new Date()
      );
  const hintTabs = showWritingHints && savedReview.tab ? [...writingHints, savedReview.tab] : writingHints;
  const saveButtonLabel = isSaving
    ? isPolishingEntry
      ? "수정 저장 중..."
      : "저장 중..."
    : isPolishingEntry
      ? "수정 저장하기"
      : "저장하기";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardFrame style={styles.screen} iosOffset={12} tuckBottomInset>
        <ScrollView
          ref={scrollViewRef}
          onScroll={checkVisibleReflection}
          onScrollBeginDrag={() => { followFeedbackCardRef.current = false; }}
          scrollEventThrottle={100}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: isKeyboardOpen ? NAV_CONTENT_GAP : navBottomSpacing }]}
          showsVerticalScrollIndicator={false}
        >
          <NowHeaderRow />

          {isLinkedReflection ? null : (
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
                  handleKeepInstantEntry={handleKeepAndClose}
                  onFeedbackCardLayout={(event) => {
                    feedbackCardYRef.current = event.nativeEvent.layout.y;
                    scrollToFeedbackCard();
                  }}
                  handleRetryInstantCoachFeedback={handleRetryInstantCoachFeedback}
                  handleToggleReflectionExpression={handleToggleReflectionExpression}
                  handleReviseInstantEntry={handleReviseInstantEntry}
                  handleSave={handleSave}
                  hideSaveButton={showKeyboardSaveBar}
                  instantCoachEntry={instantCoachEntry}
                  instantCoachFeedback={instantCoachFeedback}
                  instantCoachFeedbackError={instantCoachFeedbackError}
                  isLoadingInstantCoachFeedback={isLoadingInstantCoachFeedback}
                  savedExpressionIdsByKey={savedExpressionIdsByKey}
                  savingExpressionKeys={savingExpressionKeys}
                  isSaveDisabled={isSaveDisabled}
                  saveButtonLabel={saveButtonLabel}
                  statusMessage={statusMessage}
                  savedExpressionPractice={savedExpressionPractice}
                />
              </View>

              <NowReminderShortcut />
            </>
          )}

          <NowHistorySection
            instantCoachEntryId={isLinkedReflection ? null : instantCoachEntry?.id ?? null}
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
        <KeyboardHintStrip
          key={`${hintMode}:${pendingPolishSource?.entryId ?? ""}:${reflectionDateKey ?? ""}`}
          tabs={hintTabs}
          onShowTab={savedReview.handleShowTab}
        />
        {showKeyboardSaveBar ? (
          <BottomBar>
            <PillButton
              label={saveButtonLabel}
              loadingLabel={saveButtonLabel}
              variant="primary"
              size="large"
              onPress={() => void handleSave()}
              disabled={isSaveDisabled}
              loading={isSaving}
              style={{ flex: 1 }}
            />
          </BottomBar>
        ) : null}
        {isKeyboardOpen ? null : <MobileNavBar activeTab={null} />}
      </KeyboardFrame>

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

