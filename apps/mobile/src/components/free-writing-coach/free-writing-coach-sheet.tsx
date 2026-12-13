import { useLayoutEffect, useRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import CoachFallbackNotice from "@/components/coach/coach-fallback-notice";
import SheetModal from "@/components/sheet-modal";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import AppTextInput from "@/components/app-text-input";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import PillButton from "@/components/loop-card/pill-button";
import QuickQuestionChips from "@/components/loop-card/quick-question-chips";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import type { CoachExpression, CoachHelpResponse } from "@/lib/types";
import { colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 영어일기와 ‘지금 생각나는 대로’에서 함께 쓰는 자유 쓰기 AI 코치 창.
// 라룹이 말풍선이 무엇을 물을지 안내하고, 답도 말풍선으로 돌려준다. 주 버튼은 '코치에게 물어보기' 하나다.
// 직접 써 보는 연습이라 코치 표현을 입력칸에 넣는 버튼은 없다(2026-12-03). 표현은 읽고 저장만 한다.

type CoachSaveControls = {
  isSaved: (expression: CoachExpression) => boolean;
  isSaving: (expression: CoachExpression) => boolean;
  onSave: (expression: CoachExpression) => void;
};

type FreeWritingCoachSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** 말풍선 안내. 없으면 말풍선을 그리지 않는다 */
  intro?: string;
  placeholder: string;
  question: string;
  onChangeQuestion: (value: string) => void;
  quickQuestions: string[];
  onPickQuickQuestion: (question: string) => void;
  onAsk: () => void;
  isLoading: boolean;
  /** 묻기 버튼 아래 작은 안내 */
  metaText: string;
  error: string;
  help: CoachHelpResponse | null;
  /** 표현 저장(영어일기만) */
  save?: CoachSaveControls;
};

export default function FreeWritingCoachSheet({
  visible,
  onClose,
  intro,
  placeholder,
  question,
  onChangeQuestion,
  quickQuestions,
  onPickQuickQuestion,
  onAsk,
  isLoading,
  metaText,
  error,
  help,
  save
}: FreeWritingCoachSheetProps) {
  const scroll = useRef<ScrollView>(null);
  const resultY = useRef<number | null>(null);
  const result = help && (help.coachReply || help.expressions.length > 0) ? help : null;
  useLayoutEffect(() => {
    if (!visible || !result) {
      resultY.current = null;
      return;
    }
    Keyboard.dismiss();
    // 같은 자리에 답이 바뀌면 onLayout이 다시 오지 않는다.
    if (resultY.current !== null) scroll.current?.scrollTo({ y: resultY.current, animated: false });
  }, [visible, result]);

  return (
    <SheetModal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeAreaView style={styles.root}>
        <KeyboardAvoidingView
          style={styles.keyboardFrame}
          // Android는 Modal 창이 키보드만큼 줄어들므로(adjustResize) 높이를 다시 줄이지 않는다. 줄이면 키보드를 닫은 뒤 아래가 빈다
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          <View style={[styles.header, sheetHeaderRow]}>
            <SheetCloseButton onPress={onClose} />
            <Text style={styles.title} accessibilityRole="header">
              AI 코치
            </Text>
          </View>

          <ScrollView
            ref={scroll}
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {intro ? (
              <MascotBubble>
                <Text style={styles.intro}>{intro}</Text>
              </MascotBubble>
            ) : null}

            <AppTextInput
              style={styles.input}
              multiline
              textAlignVertical="top"
              accessibilityLabel="코치에게 물어볼 내용"
              placeholder={placeholder}
              placeholderTextColor={colors.inkMute}
              value={question}
              onChangeText={onChangeQuestion}
            />

            <QuickQuestionChips questions={quickQuestions} onPick={onPickQuickQuestion} />

            <PillButton label="코치에게 물어보기" variant="primary" size="large" loading={isLoading} onPress={() => {
              Keyboard.dismiss();
              onAsk();
            }} />

            <Text style={styles.meta}>{metaText}</Text>

            {error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}

            {result ? (
              <View testID="coach-result" style={styles.result} onLayout={({ nativeEvent }) => {
                const y = nativeEvent.layout.y;
                if (visible && resultY.current === null) scroll.current?.scrollTo({ y, animated: false });
                resultY.current = y;
              }}>
                <CoachFallbackNotice help={result} />
                {result.coachReply ? (
                  <MascotBubble testID="coach-reply">
                    <Text style={styles.replyLabel}>코치 답변</Text>
                    <Text style={styles.replyText}>{result.coachReply}</Text>
                  </MascotBubble>
                ) : null}

                {result.expressions.map((expression, index) => {
                  const isSaved = save?.isSaved(expression) ?? false;
                  const isSaving = save?.isSaving(expression) ?? false;
                  return (
                    <View key={`${expression.id}-${index}`} style={styles.expressionCard}>
                      <Text style={styles.expressionText}>{expression.expression}</Text>
                      {expression.meaningKo ? <Text style={styles.expressionMeaning}>{expression.meaningKo}</Text> : null}
                      {expression.usageTip ? <Text style={styles.expressionTip}>{expression.usageTip}</Text> : null}
                      {expression.example ? <Text style={styles.expressionExample}>{expression.example}</Text> : null}
                      {save ? (
                        <View style={styles.expressionActions}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ disabled: isSaved || isSaving, selected: isSaved }}
                            disabled={isSaved || isSaving}
                            onPress={() => save.onSave(expression)}
                            style={[styles.saveButton, isSaved && styles.saveButtonSaved]}
                          >
                            <Text style={[styles.saveButtonText, isSaved && styles.saveButtonTextSaved]}>
                              {isSaving ? "저장 중" : isSaved ? "저장됨" : "저장"}
                            </Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}

          </ScrollView>
        </KeyboardAvoidingView>
      </ModalSafeAreaView>
    </SheetModal>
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
  title: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  scroll: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.lg },
  intro: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  input: {
    ...inputFrame,
    ...type.body,
    color: colors.ink,
    minHeight: 104,
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: space.md
  },
  meta: { ...type.caption, color: colors.inkMute },
  error: { ...type.label, color: colors.removed },
  result: { gap: space.md },
  replyLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  replyText: { ...type.body, color: colors.ink },
  expressionCard: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  expressionText: { ...type.body, color: colors.ink, fontFamily: fontFamilyFor("700") },
  expressionMeaning: { ...type.label, color: colors.inkSoft, fontFamily: fontFamilyFor("500") },
  expressionTip: { ...type.caption, color: colors.inkMute },
  expressionExample: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  expressionActions: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
  saveButton: {
    minHeight: minTouch,
    minWidth: 88,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  saveButtonSaved: { borderColor: colors.added, backgroundColor: colors.addedBg },
  saveButtonText: { ...type.button, color: colors.ink },
  saveButtonTextSaved: { color: colors.added }
});
