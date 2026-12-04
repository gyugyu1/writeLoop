import type { Ref } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, type TextInput } from "react-native";
import { SymbolView } from "expo-symbols";
import AppTextInput from "@/components/app-text-input";
import { useShake } from "@/components/loop-card/card-motion";
import { ScrollFadeEdge, useHorizontalOverflow } from "@/components/loop-card/scroll-fade-edge";
import { PhraseChip, PhraseChipGroup } from "@/components/loop-card/phrase-chip";
import ProblemReportLink from "@/components/problem-report-link";
import { normalizeExpressionKey } from "@/components/practice-feedback/feedback-helpers";
import { CONTROL_MAX_FONT_SCALE, colors, radius, space, type } from "@/theme/loop-card";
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
          style={styles.input}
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

export type ChipPhrase = { phrase: string; meaningKo?: string | null };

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
  label: string;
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


// ---------- 키보드 위 표현 줄 ----------

/**
 * 키보드가 떠 있는 동안 쓰기 칸 아래의 '써 볼 표현' 칩이 키보드 밑에 가려지므로, 아래 버튼 줄 바로 위에 가로 한 줄로 보여 준다(옆으로 밀어 본다).
 * 직접 써 보는 연습이라 읽기 전용이다. 눌러도 쓰기 칸에 아무것도 들어가지 않고 눌리는 버튼도 아니다.
 * 이 줄이 보이는 동안은 같은 표현의 칸 아래 칩 묶음을 감춰, 한 화면에 같은 표현이 두 번 나오지 않는다.
 */
export function KeyboardPhraseStrip({ phrases }: { phrases: ChipPhrase[] }) {
  const overflow = useHorizontalOverflow();
  if (phrases.length === 0) {
    return null;
  }
  return (
    <View testID="keyboard-phrase-strip" style={stripStyles.strip}>
      <ScrollView
        testID="keyboard-phrase-scroll"
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={stripStyles.row}
        onLayout={overflow.onLayout}
        onContentSizeChange={overflow.onContentSizeChange}
        onScroll={overflow.onScroll}
        scrollEventThrottle={32}
      >
        {phrases.map((phrase, index) => (
          <View
            key={`${phrase.phrase}-${index}`}
            testID="keyboard-phrase-chip"
            accessible
            accessibilityLabel={phrase.meaningKo ? `${phrase.phrase}, ${phrase.meaningKo}` : phrase.phrase}
            style={stripStyles.chip}
          >
            <Text style={stripStyles.chipText} numberOfLines={1}>
              {phrase.phrase}
            </Text>
          </View>
        ))}
      </ScrollView>
      {/* 오른쪽에 더 있으면 끝이 흐려져 옆으로 밀 수 있음을 보인다(바탕 colors.ground = #F4E7D0) */}
      <ScrollFadeEdge visible={overflow.hasMoreRight} rgb={[244, 231, 208]} />
    </View>
  );
}

// 읽기 전용이라 눌리는 칩의 크림 판·갈색 선 대신 가라앉은 면(PhraseChip tag)으로 그리고, 높이도 터치 영역(48)보다 낮다
const stripStyles = StyleSheet.create({
  strip: { backgroundColor: colors.ground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.sunken },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs },
  chip: {
    minHeight: 32,
    maxWidth: 260,
    justifyContent: "center",
    paddingHorizontal: space.md,
    borderRadius: radius.fieldLine,
    backgroundColor: colors.sunken
  },
  chipText: { ...type.label, color: colors.ink }
});


