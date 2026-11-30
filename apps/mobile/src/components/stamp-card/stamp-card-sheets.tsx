import { useEffect, useRef, useState, type ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import {
  normalizeExpressionKey,
  type WritingGuide,
  type WritingGuideHintCard
} from "@/components/practice-write/write-helpers";
import type { CoachHelpResponse } from "@/lib/types";
import { colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 도장 카드 화면에서 여는 창 둘: 힌트(작성 가이드)와 AI 코치.
// 찍힌 차수 다시 보기 창과 같은 틀(크림 바탕, 제목과 '닫기' 알약)을 쓰고, 안내는 라룹이 말풍선이 건넨다.

/** 창 틀: 위에 제목과 닫기, 그 아래 내용. 안드로이드 뒤로 가기(닫기 요청)로도 닫힌다 */
function SheetFrame({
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
    <View style={styles.header}>
      <Text style={styles.headerTitle} accessibilityRole="header">
        {title}
      </Text>
      <PillButton label="닫기" onPress={onClose} />
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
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
    </Modal>
  );
}

// ---------- 힌트 ----------

/** 추천 단어·표현 한 묶음. 읽기만 하는 낱말 조각이다(넣기는 도장 카드 화면의 표현 칩이 한다) */
function HintWordGroup({ label, items }: { label: string; items: WritingGuideHintCard[] }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      <View style={styles.words}>
        {items.map((hint) => (
          <View key={hint.id} style={styles.word}>
            <Text style={styles.wordLine}>
              <Text style={styles.wordContent}>{hint.content}</Text>
              {hint.meaningKo ? <Text style={styles.wordMeaning}>{` · ${hint.meaningKo}`}</Text> : null}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

type HintSheetProps = {
  answerGuide: WritingGuide;
  isGuideOpen: boolean;
  isLoadingPromptHints: boolean;
  setIsGuideOpen: (open: boolean) => void;
  vocabularyPhraseHintItems: WritingGuideHintCard[];
  vocabularyWordHintItems: WritingGuideHintCard[];
};

/** 힌트 창: 난이도 팁, 첫 문장 예시, 이 질문의 추천 단어·표현 */
export function HintSheet({
  answerGuide,
  isGuideOpen,
  isLoadingPromptHints,
  setIsGuideOpen,
  vocabularyPhraseHintItems,
  vocabularyWordHintItems
}: HintSheetProps) {
  const hasHints = vocabularyWordHintItems.length > 0 || vocabularyPhraseHintItems.length > 0;

  return (
    <SheetFrame visible={isGuideOpen} title="힌트" onClose={() => setIsGuideOpen(false)}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <MascotBubble>
          <Text style={styles.tipTitle}>{answerGuide.title}</Text>
          {answerGuide.description ? <Text style={styles.bubbleBody}>{answerGuide.description}</Text> : null}
        </MascotBubble>

        <View style={styles.group}>
          <Text style={styles.groupLabel}>첫 문장 예시</Text>
          <View style={styles.starter}>
            <Text style={styles.starterText}>{answerGuide.starter}</Text>
          </View>
        </View>

        {isLoadingPromptHints ? (
          <Text style={styles.note}>지금 추천 단어와 표현을 준비하고 있어요.</Text>
        ) : hasHints ? (
          <>
            <HintWordGroup label="추천 단어" items={vocabularyWordHintItems} />
            <HintWordGroup label="추천 표현" items={vocabularyPhraseHintItems} />
          </>
        ) : (
          <Text style={styles.note}>이 질문에는 아직 추천 단어와 표현이 없어요.</Text>
        )}
      </ScrollView>
    </SheetFrame>
  );
}

// ---------- AI 코치 ----------

const COACH_INTRO = "영어로 어떻게 말할지 막힌 것을 물어보세요.";
const COACH_USAGE_NOTE = "표현을 그대로 붙이지 말고, 내 문장 안에서 자연스럽게 풀어 써 보세요.";

type CoachExpression = CoachHelpResponse["expressions"][number];

type CoachSheetProps = {
  appendCoachExpression: (expression: string) => void;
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

/** AI 코치 창: 묻고 싶은 것을 적거나 빠른 질문을 골라 표현을 추천받고, 표현을 쓰기 칸에 넣거나 저장한다 */
export function CoachSheet({
  appendCoachExpression,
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
    if (!coachHelp || resultsY == null || scrolledHelpRef.current === coachHelp) {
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
        <MascotBubble testID="coach-bubble">
          <Text style={styles.bubbleLead}>{coachHelp ? coachHelp.coachReply : COACH_INTRO}</Text>
          <Text style={styles.bubbleNote}>{COACH_USAGE_NOTE}</Text>
        </MascotBubble>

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
          <View style={styles.quickQuestions}>
            {coachQuickQuestions.map((question) => (
              <Pressable
                key={question}
                accessibilityRole="button"
                accessibilityHint="물어볼 것 칸에 이 질문을 채워요"
                onPress={() => changeQuestion(question)}
                style={({ pressed }) => [styles.quickQuestion, pressed && styles.pressed]}
              >
                <Text style={styles.quickQuestionText}>{question}</Text>
              </Pressable>
            ))}
          </View>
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

        {coachHelp ? (
          <View style={styles.expressions} onLayout={(event) => setResultsY(event.nativeEvent.layout.y)}>
            {coachHelp.expressions.map((expression) => {
              const key = normalizeExpressionKey(expression.expression);
              return (
                <Panel key={expression.id} tone="flat" style={styles.expression}>
                  <Text style={styles.expressionText}>{expression.expression}</Text>
                  <Text style={styles.expressionMeaning}>{expression.meaningKo}</Text>
                  <Text style={styles.expressionTip}>{expression.usageTip}</Text>
                  <Text style={styles.expressionExample}>{expression.example}</Text>
                  <View style={styles.expressionActions}>
                    <PillButton
                      label="문장에 넣기"
                      onPress={() => appendCoachExpression(expression.expression)}
                      accessibilityHint="쓰기 칸 끝에 이 표현을 넣어요"
                      style={styles.insertButton}
                    />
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
  tipTitle: { ...type.mission, color: colors.ink },
  bubbleBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  bubbleLead: { ...type.body, color: colors.ink },
  bubbleNote: { ...type.caption, color: colors.inkMute },

  // 묶음
  group: { gap: space.sm },
  groupLabel: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  note: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },

  // 힌트
  starter: {
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  starterText: { ...type.body, color: colors.ink },
  words: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  word: {
    maxWidth: "100%",
    borderRadius: radius.chip,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    paddingVertical: space.xs + 2,
    paddingHorizontal: space.md
  },
  wordLine: { ...type.label, color: colors.ink },
  wordContent: { fontFamily: fontFamilyFor("700") },
  wordMeaning: { color: colors.inkSoft, fontFamily: fontFamilyFor("500") },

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
  quickQuestions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  quickQuestion: {
    minHeight: 40,
    maxWidth: "100%",
    justifyContent: "center",
    borderRadius: radius.chip,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    paddingVertical: space.xs + 2,
    paddingHorizontal: space.md
  },
  quickQuestionText: { ...type.label, color: colors.ink },
  error: { ...type.label, color: colors.removed },
  expressions: { gap: space.md },
  expression: { gap: space.xs },
  expressionText: { ...type.body, fontSize: 17, fontFamily: fontFamilyFor("700"), color: colors.ink },
  expressionMeaning: { ...type.label, color: colors.inkSoft },
  expressionTip: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  // 예문은 기울임 대신 옅은 글자색으로 구별한다(앱 글꼴에 기울임이 없어 Android가 세리프 글꼴로 바꿔 그림)
  expressionExample: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  expressionActions: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
  insertButton: { flex: 1, paddingHorizontal: space.lg },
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
