import type { Ref } from "react";
import { Animated, Pressable, Text, View, type TextInput } from "react-native";
import { SymbolView } from "expo-symbols";
import AppTextInput from "@/components/app-text-input";
import { useShake } from "@/components/loop-card/card-motion";
import { PhraseChip, PhraseChipGroup } from "@/components/loop-card/phrase-chip";
import ProblemReportLink from "@/components/problem-report-link";
import { normalizeExpressionKey } from "@/components/practice-feedback/feedback-helpers";
import { CONTROL_MAX_FONT_SCALE, colors } from "@/theme/loop-card";
import { styles } from "./stamp-card-styles";

// ---------- 쓰기 칸 ----------

export function AnswerField({
  label,
  value,
  onChangeText,
  placeholder,
  editable,
  wordCount,
  draftBadge,
  isDraftBadgeError,
  showCoachButton,
  onOpenCoach,
  error,
  inputRef,
  shakeSignal = 0,
  fieldRef
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  editable: boolean;
  wordCount: number;
  draftBadge: string;
  isDraftBadgeError: boolean;
  showCoachButton: boolean;
  onOpenCoach: () => void;
  error: string;
  /** 화면이 쓰기 칸에 초점을 줄 때 쓴다(예: '이 질문으로 시작'으로 들어왔을 때) */
  inputRef?: Ref<TextInput>;
  /** 이 값이 커질 때마다 쓰기 칸이 한 번 좌우로 흔들린다(빈 답 제출 오류). 0이면 흔들지 않는다 */
  shakeSignal?: number;
  /** 쓰기 칸 묶음 전체. 오류가 나면 이 칸으로 스크롤할 때 위치를 잰다 */
  fieldRef?: Ref<View>;
}) {
  const shake = useShake(shakeSignal);
  return (
    <View ref={fieldRef} collapsable={false} style={styles.field} testID="answer-field">
      <Text style={styles.fieldLabel} nativeID="answer-field-label">
        {label}
      </Text>
      <Animated.View
        testID="answer-input-frame"
        style={[styles.inputFrame, !editable ? styles.inputFrameLocked : null, { transform: [{ translateX: shake }] }]}
      >
        <AppTextInput
          ref={inputRef}
          testID="answer-input"
          accessibilityLabel={label}
          style={[styles.input, styles.answerInput]}
          multiline
          textAlignVertical="top"
          placeholder={placeholder}
          placeholderTextColor={colors.inkMute}
          value={value}
          onChangeText={onChangeText}
          editable={editable}
        />
        <View style={styles.inputFooter}>
          <View style={styles.inputMeta}>
            {draftBadge ? (
              <Text style={[styles.draftBadge, isDraftBadgeError ? styles.draftBadgeError : null]}>{draftBadge}</Text>
            ) : null}
            <Text style={styles.wordCount}>{wordCount}단어</Text>
          </View>
          {showCoachButton ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="AI 코치 열기"
              accessibilityHint="표현 추천 패널을 엽니다."
              onPress={onOpenCoach}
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
      </Animated.View>
      {error ? (
        <View>
          <Text style={styles.errorText} accessibilityRole="alert">
            {error}
          </Text>
          <ProblemReportLink source="practice_write" errorCode="PRACTICE_SCREEN_ERROR" />
        </View>
      ) : null}
    </View>
  );
}

// ---------- 표현 칩 ----------

export type ChipPhrase = {
  phrase: string;
  meaningKo?: string | null;
  guidanceKo?: string | null;
  exampleEn?: string | null;
};

/** 문장 틀과 빈칸 후보 표현 칩 사이를 가볍게 잇는 구분 기호(버튼처럼 보이지 않게 테두리·배경 없음) */
export function PlusDivider() {
  return (
    <View
      style={styles.plusDivider}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="blank-phrases-divider"
    >
      <View style={styles.plusDividerLine} />
      <Text style={styles.plusDividerSymbol}>+</Text>
      <View style={styles.plusDividerLine} />
    </View>
  );
}

/**
 * 표현 칩 묶음. 칩 모양은 공용 PhraseChip 하나다(DESIGN.md "Chips").
 * 직접 써 보는 연습이라 칩을 눌러도 쓰기 칸에 아무것도 들어가지 않는다. 읽고 참고만 하며, 저장(책갈피)은 칩 오른쪽의 따로 누르는 칸이다.
 * 저장 칸이 없는 칩은 눌리지 않는 읽기 전용 모양(tag)이다
 */
export function PhraseChips({
  label,
  phrases,
  onToggleSave,
  savedExpressionIdsByKey,
  savingExpressionKeys
}: {
  label?: string;
  phrases: ChipPhrase[];
  onToggleSave?: (phrase: ChipPhrase) => void;
  savedExpressionIdsByKey?: Record<string, number>;
  savingExpressionKeys?: string[];
}) {
  if (phrases.length === 0) {
    return null;
  }
  return (
    <PhraseChipGroup label={label}>
      {phrases.map((phrase, index) => {
        const key = normalizeExpressionKey(phrase.phrase);
        return (
          <PhraseChip
            key={`${phrase.phrase}-${index}`}
            phrase={phrase.phrase}
            meaningKo={phrase.meaningKo}
            guidanceKo={phrase.guidanceKo}
            exampleEn={phrase.exampleEn}
            tone={onToggleSave ? "chip" : "tag"}
            save={
              onToggleSave
                ? {
                    isSaved: Boolean(savedExpressionIdsByKey?.[key]),
                    isSaving: Boolean(savingExpressionKeys?.includes(key)),
                    onToggle: () => onToggleSave(phrase)
                  }
                : undefined
            }
          />
        );
      })}
    </PhraseChipGroup>
  );
}
