import { router } from "expo-router";
import { useState, type ComponentProps, type ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import FreeWritingCoachSheet from "@/components/free-writing-coach/free-writing-coach-sheet";
import BottomBar from "@/components/loop-card/bottom-bar";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import StampRow from "@/components/loop-card/stamp-row";
import TopPillBar from "@/components/loop-card/top-pill-bar";
import ProblemReportLink from "@/components/problem-report-link";
import { Fold, LoadingBubble } from "@/components/stamp-card/stamp-card-parts";
import { buildLoginHref } from "@/lib/login-redirect";
import type { DiaryFeedback } from "@/lib/types";
import { CONTROL_MAX_FONT_SCALE, colors, minTouch } from "@/theme/loop-card";
import { MOOD_OPTIONS, normalizeExpressionKey, getDiaryFeedbackHeadline, todayDateKey } from "./diary-entry-helpers";
import DiaryDateField, { formatDiaryDateLabel } from "./diary-date-field";
import { DiaryFeedbackPanel, ScorePill, getDiaryFeedbackSummary, getDiaryMissionText } from "./diary-feedback-panel";
import type { DiaryEntryScreenValues } from "./diary-entry-screen-values";
import { styles } from "./diary-entry-styles";

// AI 코치 버튼은 높이 40이라 위아래로 4씩 더해 터치 영역 48을 맞춘다
const COACH_HIT_SLOP = { top: (minTouch - 40) / 2, bottom: (minTouch - 40) / 2, left: 4, right: 4 } as const;

// 밑줄 글자 버튼은 글자 높이 20 + 위아래 여백으로 48을 채우지만 폭이 좁아, 둘레에 터치 여유를 더한다
const TEXT_ACTION_HIT_SLOP = { top: 4, bottom: 4, left: 8, right: 8 } as const;

export const DIARY_SCREEN_TITLE = "영어일기";
/** 피드백을 기다리는 동안 버튼에 보일 글(2026-12-01 2차 촬영: 회색 버튼에 작은 점 하나뿐이었다) */
export const DIARY_SUBMITTING_LABEL = "피드백 받는 중";
export const DIARY_LOADING_STAGES = [
  { title: "영어일기를 읽고 있어요", message: "문장 흐름과 자연스러운 표현을 함께 확인할게요." }
];

type DiaryReadOnlyContentProps = Pick<
  DiaryEntryScreenValues,
  | "content"
  | "displayMoodTags"
  | "displayTitle"
  | "entryDate"
  | "error"
  | "feedback"
  | "handleToggleDiaryExpression"
  | "isReadOnlyFeedbackOpen"
  | "readOnlyWordCount"
  | "savedExpressionIdsByKey"
  | "savingExpressionKeys"
  | "setIsReadOnlyFeedbackOpen"
>;
type DiaryLoadFailedStateProps = Pick<
  DiaryEntryScreenValues,
  | "error"
  | "handleBackToDiaryList"
  | "handleRetryLoadEntry"
>;
type DiaryDeleteAreaProps = Pick<
  DiaryEntryScreenValues,
  | "handleDeleteEntry"
  | "isDeleting"
>;
type DiaryTopBarProps = Pick<DiaryEntryScreenValues, "handleHeaderBackPress"> &
  Pick<ComponentProps<typeof TopPillBar>, "balance" | "balanceRef" | "balanceStyle"> & {
  /** 새 일기는 흐름을 닫고 로비로(닫기), 기존 일기는 일기 목록으로(뒤로 가기) */
  leading: "close" | "back";
};
type DiaryGuideBubbleProps = Pick<DiaryEntryScreenValues, "feedback" | "step"> & {
  isSubmitting: boolean;
  isTextEmpty: boolean;
  /** 받은 룹 안내(서버 응답으로 만든 문구). 있으면 말풍선 맨 위에 붙는다 */
  loopNotice?: string | null;
};
type DiaryPageCardProps = Pick<
  DiaryEntryScreenValues,
  | "defaultTitle"
  | "entryDate"
  | "handleEntryDateChange"
  | "handleToggleMoodTag"
  | "selectedMoodTags"
  | "setTitle"
  | "title"
>;
type DiaryEditorProps = Pick<
  DiaryEntryScreenValues,
  | "content"
  | "diaryInputRef"
  | "editorYRef"
  | "isCoachOpen"
  | "rewriteText"
  | "setContent"
  | "setIsCoachOpen"
  | "setRewriteText"
  | "step"
  | "wordCount"
> & { editable: boolean };
type DiaryBottomActionsProps = Pick<
  DiaryEntryScreenValues,
  | "canSubmit"
  | "handleCompleteDiary"
  | "handleRequestFeedback"
  | "handleSaveDraft"
  | "handleStartRewrite"
  | "isCompleting"
  | "isSaving"
  | "step"
> & { isSubmitting: boolean };
type DiaryCoachModalProps = Pick<
  DiaryEntryScreenValues,
  | "appendCoachExpression"
  | "coachHelp"
  | "coachHelpError"
  | "coachQuestion"
  | "diaryCoachQuickQuestions"
  | "handleRequestCoachHelp"
  | "handleSaveCoachExpression"
  | "isCoachOpen"
  | "isLoadingCoachHelp"
  | "savedCoachExpressionKeys"
  | "savingCoachExpressionKeys"
  | "setCoachHelp"
  | "setCoachHelpError"
  | "setCoachQuestion"
  | "setIsCoachOpen"
>;

// 불러오는 중 표시
export function DiaryLoadingState() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.safeArea, { paddingTop: insets.top }]}>
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} accessibilityLabel="불러오는 중" />
      </View>
    </View>
  );
}

// 로그인 안내
export function DiaryLoginGate() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.safeArea, styles.gateShell, { paddingTop: insets.top }]}>
      <Panel>
        <Text style={styles.gateTitle} accessibilityRole="header">
          로그인이 필요해요
        </Text>
        <Text style={styles.gateBody}>영어일기는 계정에 저장되는 개인 기록이라 로그인 후 사용할 수 있어요.</Text>
        <PillButton
          label="로그인하고 일기 쓰기"
          variant="primary"
          size="large"
          onPress={() => router.push(buildLoginHref("/diary/write"))}
        />
      </Panel>
    </View>
  );
}

// 기존 일기를 불러오지 못했을 때: 오류 문구, 다시 시도, 일기 목록으로. 편집 화면을 보이지 않아
// 불러오지 못한 일기를 빈 내용으로 덮어쓰지 않게 한다.
export function DiaryLoadFailedState({
  error,
  handleBackToDiaryList,
  handleRetryLoadEntry
}: DiaryLoadFailedStateProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.safeArea, styles.gateShell, { paddingTop: insets.top }]}>
      <Panel>
        <Text style={styles.gateTitle} accessibilityRole="header">
          일기를 열지 못했어요
        </Text>
        <Text style={styles.gateBody}>{error}</Text>
        <View style={styles.gateActions}>
          <PillButton label="일기 목록으로" onPress={handleBackToDiaryList} style={styles.gateSecondary} />
          <PillButton label="다시 시도" variant="primary" onPress={handleRetryLoadEntry} style={styles.gatePrimary} />
        </View>
      </Panel>
    </View>
  );
}

// 위 알약 줄
export function DiaryTopBar({ handleHeaderBackPress, leading, ...balanceProps }: DiaryTopBarProps) {
  return <TopPillBar title={DIARY_SCREEN_TITLE} leading={leading} onPressLeading={handleHeaderBackPress} {...balanceProps} />;
}

// 읽기 전용 화면: 완료 도장이 찍힌 일기장(날짜·제목·기분·본문), 접어 둔 피드백, 오류
export function DiaryReadOnlyContent({
  content,
  displayMoodTags,
  displayTitle,
  entryDate,
  error,
  feedback,
  handleToggleDiaryExpression,
  isReadOnlyFeedbackOpen,
  readOnlyWordCount,
  savedExpressionIdsByKey,
  savingExpressionKeys,
  setIsReadOnlyFeedbackOpen
}: DiaryReadOnlyContentProps) {
  return (
    <>
      <Panel testID="diary-read-card" style={styles.readCard}>
        <View style={styles.readTopRow}>
          <View style={styles.readTopCopy}>
            <Text style={styles.readDate}>{entryDate}</Text>
            <Text style={styles.readTitle} accessibilityRole="header">
              {displayTitle}
            </Text>
          </View>
          <StampRow slots={[{ kind: "finish", stamped: true }]} />
        </View>
        {displayMoodTags.length > 0 ? (
          <View style={styles.readMoodRow}>
            {displayMoodTags.map((tag) => (
              <View key={tag} style={styles.readMoodChip}>
                <Text style={styles.readMoodChipText}>{tag}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.readBody}>
          <Text style={styles.readDiaryText}>{content.trim() || "아직 작성된 내용이 없어요."}</Text>
        </View>
        <View style={styles.readFooterRow}>
          <Text style={styles.readFooter}>{`${readOnlyWordCount}단어`}</Text>
          <Text style={styles.readFooter}>작성 완료</Text>
        </View>
      </Panel>

      {feedback ? (
        <Fold
          title="피드백 보기"
          open={isReadOnlyFeedbackOpen}
          onToggle={() => setIsReadOnlyFeedbackOpen((current) => !current)}
          openLabel="피드백 접기"
          closedLabel="피드백 펼치기"
          testID="diary-read-feedback"
        >
          <DiaryFeedbackPanel
            feedback={feedback}
            isFinished
            onSaveDiaryExpression={handleToggleDiaryExpression}
            isDiaryExpressionSaved={(expression) =>
              Boolean(savedExpressionIdsByKey[normalizeExpressionKey(expression)])
            }
            isSavingDiaryExpression={(expression) =>
              savingExpressionKeys.includes(normalizeExpressionKey(expression))
            }
          />
        </Fold>
      ) : null}

      {error ? (
        <View>
          <Text style={styles.errorText}>{error}</Text>
          <ProblemReportLink source="diary_entry" errorCode="DIARY_SCREEN_ERROR" />
        </View>
      ) : null}
    </>
  );
}

// 일기 삭제(읽기 전용과 편집 화면에서 같이 쓴다). 되돌릴 수 없는 동작이라 주 버튼에서 떨어진 글자 버튼이다
export function DiaryDeleteArea({
  handleDeleteEntry,
  isDeleting
}: DiaryDeleteAreaProps) {
  return (
    <View style={styles.deleteArea}>
      <Pressable
        onPress={handleDeleteEntry}
        disabled={isDeleting}
        accessibilityRole="button"
        accessibilityLabel="일기 삭제"
        accessibilityState={{ disabled: isDeleting }}
        style={styles.deleteButton}
      >
        <Text style={[styles.deleteButtonText, isDeleting && styles.deleteButtonTextDisabled]}>
          {isDeleting ? "삭제 중" : "일기 삭제"}
        </Text>
      </Pressable>
    </View>
  );
}

// 라룹이 말풍선: 쓰기 안내, 기다림, 받은 피드백의 제목·요약, 다시 쓰기 미션
export function DiaryGuideBubble({ feedback, step, isSubmitting, isTextEmpty, loopNotice = null }: DiaryGuideBubbleProps) {
  if (isSubmitting) {
    return <LoadingBubble stages={DIARY_LOADING_STAGES} />;
  }

  if (feedback && step === "feedback") {
    const summary = getDiaryFeedbackSummary(feedback);
    return (
      <MascotBubble testID="diary-guide-bubble">
        <View style={styles.bubbleLead}>
          <DiaryLoopNotice notice={loopNotice} />
          <Text style={styles.bubbleTitle} accessibilityRole="header">
            {getDiaryFeedbackHeadline(feedback)}
          </Text>
        </View>
        {summary ? <Text style={styles.bubbleBody}>{summary}</Text> : null}
        <ScorePill score={feedback.score} />
      </MascotBubble>
    );
  }

  if (feedback && step === "rewrite") {
    const missionText = getDiaryMissionText(feedback);
    const starter = feedback.nextDiaryMission?.starterEn?.trim();
    return (
      <MascotBubble testID="diary-guide-bubble">
        <View style={styles.bubbleLead}>
          <DiaryLoopNotice notice={loopNotice} />
          <Text style={styles.bubbleTitle} accessibilityRole="header">
            피드백을 반영해 다시 써 보세요
          </Text>
        </View>
        {missionText ? <Text style={styles.bubbleBody}>{missionText}</Text> : null}
        {starter ? (
          <View style={styles.starterBox}>
            <Text style={styles.starterLabel}>이렇게 시작해 보세요</Text>
            <Text style={styles.starterText}>{starter}</Text>
          </View>
        ) : null}
      </MascotBubble>
    );
  }

  return (
    <MascotBubble testID="diary-guide-bubble">
      <Text style={styles.bubbleTitle} accessibilityRole="header">
        오늘을 영어로 남겨보세요.
      </Text>
      <Text style={styles.bubbleBody}>짧게 써도 괜찮아요. AI가 자연스럽게 다듬어 줄게요.</Text>
      {isTextEmpty ? <Text style={styles.bubbleNote}>막히면 AI 코치에게 물어봐요.</Text> : null}
    </MascotBubble>
  );
}

// 받은 룹(서버 응답의 적립 결과로 만든 문구). 눌리지 않는 안내라 테두리 없는 가라앉은 면 배지로, 말풍선 안 맨 위에 붙는다
export function DiaryLoopNotice({ notice }: { notice: string | null }) {
  if (!notice) {
    return null;
  }
  return (
    <View accessible accessibilityLabel={notice} style={styles.loopNotice}>
      <Text style={styles.loopNoticeText}>{notice}</Text>
    </View>
  );
}

// 일기장 머리: 날짜, 제목, 기분 태그(옆으로 넘기는 한 줄)
export function DiaryPageCard({
  defaultTitle,
  entryDate,
  handleEntryDateChange,
  handleToggleMoodTag,
  selectedMoodTags,
  setTitle,
  title
}: DiaryPageCardProps) {
  return (
    <Panel testID="diary-page-card" style={styles.pageCard}>
      <View style={styles.metaRow}>
        <Text style={styles.metaLabel}>날짜</Text>
        <DiaryDateField value={entryDate} todayKey={todayDateKey()} onChange={handleEntryDateChange} />
      </View>
      <Text style={styles.metaLabel}>제목</Text>
      <AppTextInput
        value={title}
        onChangeText={setTitle}
        style={styles.titleInput}
        accessibilityLabel="제목"
        placeholder={defaultTitle}
        placeholderTextColor={colors.inkMute}
      />
      <Text style={styles.metaLabel}>기분 태그</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.moodScroll}
        contentContainerStyle={styles.moodRow}
        keyboardShouldPersistTaps="handled"
      >
        {MOOD_OPTIONS.map((item) => {
          const selected = selectedMoodTags.includes(item);
          return (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.moodChip, selected && styles.moodChipActive]}
              onPress={() => handleToggleMoodTag(item)}
            >
              <Text style={[styles.moodChipText, selected && styles.moodChipTextActive]}>{item}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </Panel>
  );
}

// 피드백을 받은 뒤의 일기장 머리: 날짜·제목을 한 줄로 접어 두고, 펼치면 날짜·제목·기분 태그를 고칠 수 있다.
// 피드백(좋았던 점 등)이 첫 화면에 바로 보이도록 입력 칸 240dp를 통째로 펼치지 않는다
export function DiaryMetaFold({
  displayTitle,
  entryDate,
  isOpen,
  onToggle,
  children
}: {
  displayTitle: string;
  entryDate: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const summary = `${formatDiaryDateLabel(entryDate, todayDateKey())} · ${displayTitle}`;
  return (
    <View style={styles.metaFold}>
      <Pressable
        testID="diary-meta-toggle"
        accessibilityRole="button"
        accessibilityLabel={`${summary}, 날짜·제목·기분 ${isOpen ? "접기" : "펼치기"}`}
        accessibilityState={{ expanded: isOpen }}
        onPress={onToggle}
        style={({ pressed }) => [styles.metaFoldRow, pressed && styles.pressed]}
      >
        <Text style={styles.metaFoldSummary} numberOfLines={1}>
          {summary}
        </Text>
        <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.metaFoldAction}>
          {isOpen ? "접기" : "펼치기"}
        </Text>
      </Pressable>
      {isOpen ? children : null}
    </View>
  );
}

// 쓰기 칸: 본문(다시 쓰기 단계면 다시 쓴 글), 단어 수, AI 코치 열기
export function DiaryEditor({
  content,
  diaryInputRef,
  editorYRef,
  editable,
  isCoachOpen,
  rewriteText,
  setContent,
  setIsCoachOpen,
  setRewriteText,
  step,
  wordCount
}: DiaryEditorProps) {
  const isRewrite = step === "rewrite";
  const label = isRewrite ? "다시 써보기" : "오늘의 영어일기";
  // 피드백을 읽는 동안(다시 쓰기 전)에는 주황 활성 선을 아래 주 버튼에 양보한다. 칸을 눌러 고치기 시작하면 주황이 된다
  const [isFocused, setIsFocused] = useState(false);
  const isResting = step === "feedback" && !isFocused;
  return (
    <View
      style={styles.editor}
      onLayout={(event) => {
        editorYRef.current = event.nativeEvent.layout.y;
      }}
    >
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputFrame, (!editable || isResting) && styles.inputFrameLocked]}>
        <AppTextInput
          ref={diaryInputRef}
          value={isRewrite ? rewriteText : content}
          onChangeText={isRewrite ? setRewriteText : setContent}
          multiline
          textAlignVertical="top"
          editable={editable}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          accessibilityLabel={label}
          style={styles.diaryInput}
          placeholder={isRewrite ? "피드백을 반영해서 다시 써보세요." : "Today, I..."}
          placeholderTextColor={colors.inkMute}
        />
        <View style={styles.editorFooter}>
          <Text style={styles.wordCount}>{wordCount}단어</Text>
          {!isCoachOpen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="AI 코치 열기"
              accessibilityHint="일기 표현과 문장 아이디어를 물어볼 수 있어요."
              onPress={() => setIsCoachOpen(true)}
              hitSlop={COACH_HIT_SLOP}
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
    </View>
  );
}

// 하단 고정 줄. 쓰기: 임시저장 / AI 피드백 받기. 피드백: 다시 써보기 / 완료하기. 다시 쓰기: 다시 피드백 받기
export function DiaryBottomActions({
  canSubmit,
  handleCompleteDiary,
  handleRequestFeedback,
  handleSaveDraft,
  handleStartRewrite,
  isCompleting,
  isSaving,
  isSubmitting,
  step
}: DiaryBottomActionsProps) {
  if (step === "feedback") {
    return (
      <BottomBar>
        <PillButton label="다시 써보기" size="large" onPress={handleStartRewrite} style={styles.bottomSecondary} />
        <PillButton
          label={isCompleting ? "완료 중" : "완료하기"}
          variant="primary"
          size="large"
          disabled={isCompleting}
          onPress={() => void handleCompleteDiary()}
          style={styles.bottomPrimary}
        />
      </BottomBar>
    );
  }

  if (step === "rewrite") {
    return (
      <BottomBar>
        <PillButton
          label="다시 피드백 받기"
          variant="primary"
          size="large"
          disabled={!canSubmit}
          loading={isSubmitting}
          loadingLabel={DIARY_SUBMITTING_LABEL}
          onPress={() => void handleRequestFeedback("REWRITE")}
          style={styles.bottomPrimary}
        />
      </BottomBar>
    );
  }

  return (
    <BottomBar>
      <PillButton
        label={isSaving ? "저장 중" : "임시저장"}
        size="large"
        disabled={isSaving || isSubmitting}
        onPress={() => void handleSaveDraft()}
        style={styles.bottomSecondary}
      />
      <PillButton
        label="AI 피드백 받기"
        variant="primary"
        size="large"
        disabled={!canSubmit}
        loading={isSubmitting}
        loadingLabel={DIARY_SUBMITTING_LABEL}
        onPress={() => void handleRequestFeedback("INITIAL")}
        style={styles.bottomPrimary}
      />
    </BottomBar>
  );
}

// 피드백 단계의 보조 동작: 고친 본문 임시저장, 쓰던 일기를 두고 새 일기로. 하단 줄(다시 써보기·완료하기)과 겹치지 않게 글자 버튼으로 둔다
export function DiaryFeedbackSideActions({
  handleNewDiary,
  handleSaveDraft,
  isSaving
}: Pick<DiaryEntryScreenValues, "handleNewDiary" | "handleSaveDraft" | "isSaving">) {
  return (
    <View style={styles.textActionRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isSaving }}
        disabled={isSaving}
        onPress={() => void handleSaveDraft()}
        hitSlop={TEXT_ACTION_HIT_SLOP}
        style={styles.textAction}
      >
        <Text style={styles.textActionText}>{isSaving ? "저장 중" : "임시저장"}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={handleNewDiary}
        hitSlop={TEXT_ACTION_HIT_SLOP}
        style={styles.textAction}
      >
        <Text style={styles.textActionText}>새 일기</Text>
      </Pressable>
    </View>
  );
}

// 피드백 패널(작성 화면 안): 말풍선이 이미 보이는 것은 패널에서 뺀다
export function DiaryEditFeedback({
  feedback,
  step,
  handleToggleDiaryExpression,
  savedExpressionIdsByKey,
  savingExpressionKeys
}: Pick<
  DiaryEntryScreenValues,
  "handleToggleDiaryExpression" | "savedExpressionIdsByKey" | "savingExpressionKeys" | "step"
> & { feedback: DiaryFeedback }) {
  return (
    <DiaryFeedbackPanel
      feedback={feedback}
      showHeadline={step !== "feedback"}
      showMission={step !== "rewrite"}
      onSaveDiaryExpression={handleToggleDiaryExpression}
      isDiaryExpressionSaved={(expression) => Boolean(savedExpressionIdsByKey[normalizeExpressionKey(expression)])}
      isSavingDiaryExpression={(expression) => savingExpressionKeys.includes(normalizeExpressionKey(expression))}
    />
  );
}

// AI 코치 창
export function DiaryCoachModal({
  appendCoachExpression,
  coachHelp,
  coachHelpError,
  coachQuestion,
  diaryCoachQuickQuestions,
  handleRequestCoachHelp,
  handleSaveCoachExpression,
  isCoachOpen,
  isLoadingCoachHelp,
  savedCoachExpressionKeys,
  savingCoachExpressionKeys,
  setCoachHelp,
  setCoachHelpError,
  setCoachQuestion,
  setIsCoachOpen
}: DiaryCoachModalProps) {
  function changeQuestion(value: string) {
    setCoachQuestion(value);
    setCoachHelp(null);
    setCoachHelpError("");
  }

  return (
    <FreeWritingCoachSheet
      visible={isCoachOpen}
      onClose={() => setIsCoachOpen(false)}
      intro="일기에 쓰고 싶은 표현이나 막힌 문장을 물어보세요."
      placeholder='예: "아쉬웠다"를 자연스럽게 어떻게 써?'
      question={coachQuestion}
      onChangeQuestion={changeQuestion}
      quickQuestions={diaryCoachQuickQuestions}
      onPickQuickQuestion={changeQuestion}
      onAsk={() => void handleRequestCoachHelp()}
      isLoading={isLoadingCoachHelp}
      metaText="지금 쓴 일기 내용을 참고해서 표현과 문장을 추천해 줄게요."
      error={coachHelpError}
      help={coachHelp}
      insertLabel="일기에 넣기"
      onInsert={appendCoachExpression}
      save={{
        isSaved: (expression) => savedCoachExpressionKeys.includes(normalizeExpressionKey(expression.expression)),
        isSaving: (expression) => savingCoachExpressionKeys.includes(normalizeExpressionKey(expression.expression)),
        onSave: (expression) => void handleSaveCoachExpression(expression)
      }}
    />
  );
}
