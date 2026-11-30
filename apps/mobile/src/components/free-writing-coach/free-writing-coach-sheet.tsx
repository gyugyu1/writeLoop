import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import PillButton from "@/components/loop-card/pill-button";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import type { CoachExpression, CoachHelpResponse } from "@/lib/types";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 영어일기와 지금 영어로가 함께 쓰는 AI 코치 창(자유 쓰기 코치, 질문 id diary-free-writing).
// 라룹이 말풍선이 무엇을 물을지 안내하고, 답도 말풍선으로 돌려준다. 주 버튼은 '코치에게 물어보기' 하나다.

type CoachSaveControls = {
  isSaved: (expression: CoachExpression) => boolean;
  isSaving: (expression: CoachExpression) => boolean;
  onSave: (expression: CoachExpression) => void;
};

type FreeWritingCoachSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** 말풍선 안내 */
  intro: string;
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
  insertLabel: string;
  onInsert: (expression: string) => void;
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
  insertLabel,
  onInsert,
  save
}: FreeWritingCoachSheetProps) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeAreaView style={styles.root}>
        <KeyboardAvoidingView
          style={styles.keyboardFrame}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              AI 코치
            </Text>
            <PillButton label="닫기" onPress={onClose} />
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <MascotBubble>
              <Text style={styles.intro}>{intro}</Text>
            </MascotBubble>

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

            <View style={styles.quickWrap}>
              {quickQuestions.map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  onPress={() => onPickQuickQuestion(item)}
                  style={({ pressed }) => [styles.quickChip, pressed && styles.pressed]}
                >
                  <Text style={styles.quickChipText}>{item}</Text>
                </Pressable>
              ))}
            </View>

            <PillButton label="코치에게 물어보기" variant="primary" size="large" loading={isLoading} onPress={onAsk} />

            <Text style={styles.meta}>{metaText}</Text>

            {error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}

            {help ? (
              <View style={styles.result}>
                <MascotBubble testID="coach-reply">
                  <Text style={styles.replyLabel}>코치 답변</Text>
                  <Text style={styles.replyText}>{help.coachReply}</Text>
                </MascotBubble>

                {help.expressions.map((expression, index) => {
                  const isSaved = save?.isSaved(expression) ?? false;
                  const isSaving = save?.isSaving(expression) ?? false;
                  return (
                    <View key={`${expression.id}-${index}`} style={styles.expressionCard}>
                      <Text style={styles.expressionText}>{expression.expression}</Text>
                      <Text style={styles.expressionMeaning}>{expression.meaningKo}</Text>
                      <Text style={styles.expressionTip}>{expression.usageTip}</Text>
                      <Text style={styles.expressionExample}>{expression.example}</Text>
                      <View style={styles.expressionActions}>
                        <PillButton label={insertLabel} onPress={() => onInsert(expression.expression)} style={styles.insertButton} />
                        {save ? (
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
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}

          </ScrollView>
        </KeyboardAvoidingView>
      </ModalSafeAreaView>
    </Modal>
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
    ...type.body,
    color: colors.ink,
    minHeight: 104,
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: space.md
  },
  quickWrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  quickChip: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    borderRadius: radius.chip,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    maxWidth: "100%"
  },
  quickChipText: { ...type.label, color: colors.ink },
  pressed: { opacity: 0.7 },
  meta: { ...type.caption, color: colors.inkMute },
  error: { ...type.label, color: colors.removed },
  result: { gap: space.md },
  replyLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  replyText: { ...type.body, color: colors.ink },
  expressionCard: {
    borderRadius: radius.field,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  expressionText: { ...type.body, color: colors.ink, fontFamily: fontFamilyFor("700") },
  expressionMeaning: { ...type.label, color: colors.inkSoft, fontFamily: fontFamilyFor("500") },
  expressionTip: { ...type.caption, color: colors.inkMute },
  expressionExample: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  expressionActions: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
  insertButton: { flexGrow: 1 },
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
  saveButtonSaved: { borderColor: colors.added, backgroundColor: "#E3F0DD" },
  saveButtonText: { ...type.button, color: colors.ink },
  saveButtonTextSaved: { color: colors.added }
});
