import { useEffect, useRef, useState, type ReactNode } from "react";
import CoachFallbackNotice from "@/components/coach/coach-fallback-notice";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { SymbolView } from "expo-symbols";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import SheetModal from "@/components/sheet-modal";
import AppTextInput from "@/components/app-text-input";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import QuickQuestionChips from "@/components/loop-card/quick-question-chips";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import { normalizeExpressionKey } from "@/components/practice-write/write-helpers";
import type { LanguageFixAnswerReveal } from "@/components/practice-feedback/use-language-fix-reveal";
import type { PracticeAttemptRecord } from "@/lib/practice-attempt-history";
import type { PracticeFeedbackState } from "@/lib/practice-feedback-state";
import { buildHistoryFeedback } from "@/lib/practice-history-feedback";
import type { CoachHelpResponse } from "@/lib/types";
import { colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import { AttemptFeedbackDetail } from "./attempt-feedback-detail";

// 도장 카드의 AI 코치, 찍힌 차수 다시 보기 창은 같은 틀을 쓴다.

/** 창 틀: 위에 제목과 닫기, 그 아래 내용. 안드로이드 뒤로 가기(닫기 요청)로도 닫힌다. 일기 날짜 고르기 창도 같은 틀을 쓴다 */
export function SheetFrame({
  visible,
  title,
  onClose,
  children,
  keyboardAware = false
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /**
   * 입력 칸이 있는 창. iOS는 키보드만큼 띄운다. Android는 Modal 창이 키보드만큼 줄어드므로(adjustResize) 높이를 다시 줄이지 않는다.
   * 줄이면(behavior "height") 키보드를 닫은 뒤에도 줄인 높이가 남아 내용이 중간에서 잘리고 아래가 빈다(2026-11-30 실기기)
   */
  keyboardAware?: boolean;
}) {
  const header = (
    <View style={[styles.header, sheetHeaderRow]}>
      <SheetCloseButton onPress={onClose} />
      <Text style={styles.headerTitle} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );

  return (
    <SheetModal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeAreaView style={styles.root}>
        {keyboardAware ? (
          <KeyboardAvoidingView
            style={styles.keyboardFrame}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
          >
            {header}
            {children}
          </KeyboardAvoidingView>
        ) : (
          <>
            {header}
            {children}
          </>
        )}
      </ModalSafeAreaView>
    </SheetModal>
  );
}

// ---------- 찍힌 차수 다시 보기 ----------

export function AttemptSheet({
  record,
  feedbackState,
  hideLanguageFixAnswers,
  limitLanguageCorrections,
  currentAnswerReveal,
  onClose
}: {
  record: PracticeAttemptRecord | null;
  feedbackState: PracticeFeedbackState | null;
  hideLanguageFixAnswers: boolean;
  limitLanguageCorrections: boolean;
  currentAnswerReveal?: LanguageFixAnswerReveal;
  onClose: () => void;
}) {
  if (!record || !feedbackState) {
    return null;
  }

  const attemptState: PracticeFeedbackState = {
    ...feedbackState,
    answer: record.answer,
    feedback: buildHistoryFeedback(record.feedback, {
      attemptNo: record.attemptNo,
      feedbackSummary: record.feedback.summary,
      visibleFeedback: record.feedback.visibleFeedback
    })
  };

  return (
    <SheetFrame visible title={`${record.attemptNo}차 답과 피드백`} onClose={onClose}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AttemptFeedbackDetail
          key={`${record.feedback.sessionId}:${record.attemptNo}`}
          feedbackState={attemptState}
          hideLanguageFixAnswers={hideLanguageFixAnswers}
          limitLanguageCorrections={limitLanguageCorrections}
          currentAnswerReveal={currentAnswerReveal}
        />
      </ScrollView>
    </SheetFrame>
  );
}

// ---------- AI 코치 ----------

type CoachExpression = CoachHelpResponse["expressions"][number];

type CoachSheetProps = {
  coachHelp: CoachHelpResponse | null;
  coachHelpError: string;
  coachQuestion: string;
  coachQuickQuestions: string[];
  handleRequestCoachHelp: (questionOverride?: string) => Promise<void>;
  handleSaveCoachExpression: (expression: CoachExpression) => Promise<void>;
  isCoachOpen: boolean;
  isLoadingCoachHelp: boolean;
  savedCoachExpressionKeys: string[];
  savingCoachExpressionKeys: string[];
  setCoachHelp: (help: CoachHelpResponse | null) => void;
  setCoachHelpError: (message: string) => void;
  setCoachQuestion: (question: string) => void;
  setIsCoachOpen: (open: boolean) => void;
};

/** 저장 버튼. 저장 중·저장됨이면 눌리지 않는다 */
function SaveExpressionButton({
  expression,
  isSaved,
  isSaving,
  onPress
}: {
  expression: string;
  isSaved: boolean;
  isSaving: boolean;
  onPress: () => void;
}) {
  const label = isSaving ? "저장 중" : isSaved ? "저장됨" : "저장";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${expression} ${label}`}
      accessibilityState={{ disabled: isSaved || isSaving, selected: isSaved }}
      disabled={isSaved || isSaving}
      onPress={onPress}
      style={({ pressed }) => [styles.saveButton, isSaved && styles.saveButtonSaved, pressed && styles.pressed]}
    >
      <SymbolView
        name={{
          ios: isSaved ? "bookmark.fill" : "bookmark",
          android: isSaved ? "bookmark" : "bookmark_border",
          web: isSaved ? "bookmark" : "bookmark_border"
        }}
        size={16}
        weight="semibold"
        tintColor={isSaved ? colors.added : colors.inkSoft}
      />
      <Text style={[styles.saveButtonText, isSaved && styles.saveButtonTextSaved]}>{label}</Text>
    </Pressable>
  );
}

/** AI 코치 창: 묻고 싶은 것을 적거나 빠른 질문을 골라 표현을 추천받는다. 직접 써 보는 연습이라 표현은 읽고 참고만 하고(쓰기 칸에 넣는 버튼 없음), 저장만 할 수 있다 */
export function CoachSheet({
  coachHelp,
  coachHelpError,
  coachQuestion,
  coachQuickQuestions,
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
}: CoachSheetProps) {
  const scrollRef = useRef<ScrollView | null>(null);
  const [resultsY, setResultsY] = useState<number | null>(null);
  const scrolledHelpRef = useRef<CoachHelpResponse | null>(null);

  // 답변이 오면 표현 카드가 화면 위쪽에 오게 한 번 올린다(빠른 질문 아래에 가려 스크롤해야 보이던 것)
  useEffect(() => {
    if (!coachHelp?.expressions.length || resultsY == null || scrolledHelpRef.current === coachHelp) {
      return;
    }
    scrolledHelpRef.current = coachHelp;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: Math.max(resultsY - space.md, 0), animated: true });
    });
  }, [coachHelp, resultsY]);

  // 질문을 고치거나 빠른 질문을 고르면 앞 답변과 오류를 지운다
  function changeQuestion(value: string) {
    setCoachQuestion(value);
    setCoachHelp(null);
    setCoachHelpError("");
  }

  return (
    <SheetFrame visible={isCoachOpen} title="AI 코치" onClose={() => setIsCoachOpen(false)} keyboardAware>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {coachHelp?.coachReply ? (
          <MascotBubble testID="coach-bubble">
            <Text style={styles.bubbleLead}>{coachHelp.coachReply}</Text>
          </MascotBubble>
        ) : null}

        <View style={styles.group}>
          <Text style={styles.groupLabel} nativeID="coach-question-label">
            물어볼 것
          </Text>
          <AppTextInput
            accessibilityLabel="물어볼 것"
            style={styles.input}
            multiline
            textAlignVertical="top"
            placeholder='예: "근력을 키우고 싶다"를 어떻게 말해?'
            placeholderTextColor={colors.inkMute}
            value={coachQuestion}
            onChangeText={changeQuestion}
          />
          <QuickQuestionChips
            questions={coachQuickQuestions}
            onPick={changeQuestion}
            accessibilityHint="물어볼 것 칸에 이 질문을 채워요"
          />
        </View>

        <PillButton
          label="표현 추천받기"
          variant="primary"
          size="large"
          onPress={() => void handleRequestCoachHelp()}
          loading={isLoadingCoachHelp}
        />

        {coachHelpError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {coachHelpError}
          </Text>
        ) : null}

        {coachHelp && (coachHelp.expressions.length > 0 || coachHelp.responseSource === "LOCAL_FALLBACK") ? (
          <View testID="coach-expressions" style={styles.expressions} onLayout={(event) => setResultsY(event.nativeEvent.layout.y)}>
            <CoachFallbackNotice help={coachHelp} />
            {coachHelp.expressions.map((expression) => {
              const key = normalizeExpressionKey(expression.expression);
              return (
                <Panel key={expression.id} tone="flat" style={styles.expression}>
                  <Text style={styles.expressionText}>{expression.expression}</Text>
                  {expression.meaningKo ? <Text style={styles.expressionMeaning}>{expression.meaningKo}</Text> : null}
                  {expression.usageTip ? <Text style={styles.expressionTip}>{expression.usageTip}</Text> : null}
                  {expression.example ? <Text style={styles.expressionExample}>{expression.example}</Text> : null}
                  <View style={styles.expressionActions}>
                    <SaveExpressionButton
                      expression={expression.expression}
                      isSaved={savedCoachExpressionKeys.includes(key)}
                      isSaving={savingCoachExpressionKeys.includes(key)}
                      onPress={() => void handleSaveCoachExpression(expression)}
                    />
                  </View>
                </Panel>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </SheetFrame>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ground },
  keyboardFrame: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  },
  headerTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink, flexShrink: 1 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.xxl, gap: space.lg },
  pressed: { opacity: 0.7 },

  // 말풍선 안
  // 창 안의 난이도 팁은 미션이 아니라 안내라 안내 제목 크기
  tipTitle: { ...type.guide, color: colors.ink },
  bubbleBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  bubbleLead: { ...type.body, color: colors.ink },

  // 묶음
  group: { gap: space.sm },
  groupLabel: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  note: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },

  // AI 코치
  input: {
    ...inputFrame,
    ...type.body,
    color: colors.ink,
    minHeight: 96,
    paddingTop: space.md,
    paddingBottom: space.md,
    paddingHorizontal: space.md
  },
  error: { ...type.label, color: colors.removed },
  expressions: { gap: space.md },
  expression: { gap: space.xs },
  expressionText: { ...type.body, fontSize: 17, fontFamily: fontFamilyFor("700"), color: colors.ink },
  expressionMeaning: { ...type.label, color: colors.inkSoft },
  expressionTip: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  // 예문은 기울임 대신 옅은 글자색으로 구별한다(앱 글꼴에 기울임이 없어 Android가 세리프 글꼴로 바꿔 그림)
  expressionExample: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  expressionActions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: space.sm, marginTop: space.sm },
  saveButton: {
    minHeight: minTouch,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs
  },
  saveButtonSaved: { borderColor: colors.added },
  saveButtonText: { ...type.button, color: colors.ink },
  saveButtonTextSaved: { color: colors.added }
});
