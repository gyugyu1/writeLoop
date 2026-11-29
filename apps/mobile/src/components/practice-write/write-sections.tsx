import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View
} from "react-native";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import { normalizeExpressionKey } from "./write-helpers";
import type { WriteScreenValues } from "./write-screen-values";
import { styles } from "./write-styles";

type GuideModalProps = Pick<
  WriteScreenValues,
  | "answerGuide"
  | "isGuideOpen"
  | "isLoadingPromptHints"
  | "setIsGuideOpen"
  | "vocabularyPhraseHintItems"
  | "vocabularyWordHintItems"
>;
type CoachModalProps = Pick<
  WriteScreenValues,
  | "appendCoachExpression"
  | "coachHelp"
  | "coachHelpError"
  | "coachQuestion"
  | "coachQuickQuestions"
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

// 작성 가이드 창
export function GuideModal({
  answerGuide,
  isGuideOpen,
  isLoadingPromptHints,
  setIsGuideOpen,
  vocabularyPhraseHintItems,
  vocabularyWordHintItems
}: GuideModalProps) {
  return (
    <Modal
      visible={isGuideOpen}
      animationType="slide"
      onRequestClose={() => setIsGuideOpen(false)}
    >
      <ModalSafeAreaView style={styles.guideModalRoot}>
        <View style={styles.guideModalHeader}>
          <View style={styles.guideModalHeaderText}>
            <Text style={styles.guideModalTitle}>작성 가이드</Text>
          </View>
          <Pressable style={styles.coachModalCloseButton} onPress={() => setIsGuideOpen(false)}>
            <Text style={styles.coachCloseText}>닫기</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.guideModalScroll}
          contentContainerStyle={styles.guideModalScrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.guideIntroCard}>
            <Text style={styles.guideIntroLabel}>최고의 팁!</Text>
            <Text style={styles.guideIntroTitle}>{answerGuide.title}</Text>
            {answerGuide.description ? (
              <Text style={styles.guideIntroBody}>{answerGuide.description}</Text>
            ) : null}
          </View>

          <View style={styles.guideHintGroup}>
            <Text style={styles.guideHintGroupTitle}>첫 문장 스타터</Text>
            <View style={styles.guideStarterCard}>
              <Text style={styles.guideStarterText}>{answerGuide.starter}</Text>
            </View>
          </View>

          <View style={styles.guideHintSection}>
            {isLoadingPromptHints ? (
              <Text style={styles.guideHintEmptyText}>지금 추천 단어와 표현을 준비하고 있어요.</Text>
            ) : vocabularyWordHintItems.length > 0 || vocabularyPhraseHintItems.length > 0 ? (
              <View style={styles.guideHintGroups}>
                {vocabularyWordHintItems.length > 0 ? (
                  <View style={styles.guideHintGroup}>
                    <Text style={styles.guideHintGroupTitle}>추천 단어</Text>
                    <View style={styles.guideHintWordCardList}>
                      {vocabularyWordHintItems.map((hint) => (
                        <View key={hint.id} style={styles.guideHintWordCard}>
                          <Text style={styles.guideHintWordLine}>
                            <Text style={styles.guideHintWordContent}>{hint.content}</Text>
                            {hint.meaningKo ? (
                              <Text style={styles.guideHintWordMeaningInline}>{` · ${hint.meaningKo}`}</Text>
                            ) : null}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
                {vocabularyPhraseHintItems.length > 0 ? (
                  <View style={styles.guideHintGroup}>
                    <Text style={styles.guideHintGroupTitle}>추천 표현</Text>
                    <View style={styles.guideHintPhraseCardList}>
                      {vocabularyPhraseHintItems.map((hint) => (
                        <View key={hint.id} style={styles.guideHintPhraseCard}>
                          <Text style={styles.guideHintPhraseLine}>
                            <Text style={styles.guideHintPhraseContent}>{hint.content}</Text>
                            {hint.meaningKo ? (
                              <Text style={styles.guideHintCardMeaningInline}>{` · ${hint.meaningKo}`}</Text>
                            ) : null}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : (
              <Text style={styles.guideHintEmptyText}>이 질문에는 아직 추천 단어와 표현이 없어요.</Text>
            )}
          </View>


        </ScrollView>
      </ModalSafeAreaView>
    </Modal>
  );
}

// AI 코치 창
export function CoachModal({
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
}: CoachModalProps) {
  return (
    <Modal
      visible={isCoachOpen}
      animationType="slide"
      onRequestClose={() => setIsCoachOpen(false)}
    >
      <ModalSafeAreaView style={styles.coachModalRoot}>
        <KeyboardAvoidingView
          style={styles.coachModalKeyboardFrame}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          <View style={styles.coachModalHeader}>
            <View style={styles.coachModalHeaderText}>
              <Text style={styles.coachModalTitle}>표현 추천 받기</Text>
            </View>
            <Pressable style={styles.coachModalCloseButton} onPress={() => setIsCoachOpen(false)}>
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
                <TextInput
                  style={styles.coachInput}
                  multiline
                  textAlignVertical="top"
                  placeholder='예: "근력을 키우고 싶다"를 어떻게 말해?'
                  placeholderTextColor="#AE9A87"
                  value={coachQuestion}
                  onChangeText={(value) => {
                    setCoachQuestion(value);
                    setCoachHelp(null);
                    setCoachHelpError("");
                  }}
                />

                <View style={styles.coachQuickActionWrap}>
                  {coachQuickQuestions.map((question) => (
                    <Pressable
                      key={question}
                      style={styles.coachQuickChip}
                      onPress={() => {
                        setCoachQuestion(question);
                        setCoachHelp(null);
                        setCoachHelpError("");
                      }}
                    >
                      <Text style={styles.coachQuickChipText}>{question}</Text>
                    </Pressable>
                  ))}
                </View>

                <Pressable
                  style={[styles.coachPrimaryButton, isLoadingCoachHelp && styles.disabledButton]}
                  onPress={() => void handleRequestCoachHelp()}
                  disabled={isLoadingCoachHelp}
                >
                  {isLoadingCoachHelp ? (
                    <ActivityIndicator color="#2E2416" />
                  ) : (
                    <Text style={styles.coachPrimaryButtonText}>표현 추천받기</Text>
                  )}
                </Pressable>

                <Text style={styles.coachMetaText}>
                  표현을 그대로 붙이지 말고, 내 문장 안에서 자연스럽게 풀어 써 보세요.
                </Text>

                {coachHelpError ? <Text style={styles.coachErrorText}>{coachHelpError}</Text> : null}

                {coachHelp ? (
                  <View style={styles.coachResultStack}>
                    <View style={styles.coachReplyCard}>
                      <Text style={styles.coachReplyBadge}>코치 답변</Text>
                      <Text style={styles.coachReplyText}>{coachHelp.coachReply}</Text>
                    </View>

                    <View style={styles.coachExpressionList}>
                      {coachHelp.expressions.map((expression) => (
                        <View key={expression.id} style={styles.coachExpressionCard}>
                          <View style={styles.coachExpressionTop}>
                            <Text style={styles.coachExpressionText}>{expression.expression}</Text>
                            <Text style={styles.coachExpressionMeaning}>{expression.meaningKo}</Text>
                          </View>
                          <Text style={styles.coachExpressionTip}>{expression.usageTip}</Text>
                          <Text style={styles.coachExpressionExample}>{expression.example}</Text>
                          <View style={styles.coachExpressionActionRow}>
                            <Pressable
                              style={styles.coachExpressionInsertButton}
                              onPress={() => appendCoachExpression(expression.expression)}
                            >
                              <Text style={styles.coachExpressionInsertButtonText}>문장에 넣기</Text>
                            </Pressable>
                            <Pressable
                              style={[
                                styles.coachExpressionSaveButton,
                                savedCoachExpressionKeys.includes(
                                  normalizeExpressionKey(expression.expression)
                                ) && styles.coachExpressionSaveButtonSaved
                              ]}
                              onPress={() => void handleSaveCoachExpression(expression)}
                              disabled={
                                savedCoachExpressionKeys.includes(
                                  normalizeExpressionKey(expression.expression)
                                ) ||
                                savingCoachExpressionKeys.includes(
                                  normalizeExpressionKey(expression.expression)
                                )
                              }
                            >
                              <Text
                                style={[
                                  styles.coachExpressionSaveButtonText,
                                  savedCoachExpressionKeys.includes(
                                    normalizeExpressionKey(expression.expression)
                                  ) && styles.coachExpressionSaveButtonTextSaved
                                ]}
                              >
                                {savingCoachExpressionKeys.includes(
                                  normalizeExpressionKey(expression.expression)
                                )
                                  ? "저장 중"
                                  : savedCoachExpressionKeys.includes(
                                        normalizeExpressionKey(expression.expression)
                                      )
                                    ? "저장됨"
                                    : "저장"}
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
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
