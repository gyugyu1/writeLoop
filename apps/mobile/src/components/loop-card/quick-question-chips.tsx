import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

type QuickQuestionChipsProps = {
  questions: string[];
  onPick: (question: string) => void;
  accessibilityHint?: string;
  /** 부모 내용의 좌우 여백. 칩 줄을 그만큼 화면 끝까지 넓혀, 넘길 때 칩이 여백에서 잘리지 않게 한다 */
  inset?: number;
};

/**
 * AI 코치 창의 빠른 질문 칩 한 줄. 가로로 넘긴다.
 * 세로로 쌓으면 추천받은 표현이 첫 화면 아래로 밀려서 한 줄로 줄였다(2026-12-01).
 */
export default function QuickQuestionChips({
  questions,
  onPick,
  accessibilityHint,
  inset = space.lg
}: QuickQuestionChipsProps) {
  return (
    <ScrollView
      testID="quick-question-chips"
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -inset }}
      contentContainerStyle={[styles.row, { paddingHorizontal: inset }]}
    >
      {questions.map((question) => (
        <Pressable
          key={question}
          accessibilityRole="button"
          accessibilityLabel={question}
          accessibilityHint={accessibilityHint}
          onPress={() => onPick(question)}
          style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
        >
          <Text style={styles.text} numberOfLines={1}>
            {question}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm },
  chip: {
    minHeight: minTouch,
    justifyContent: "center",
    borderRadius: radius.chip,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    paddingHorizontal: space.md
  },
  text: { ...type.label, color: colors.ink },
  pressed: { opacity: 0.7 }
});
