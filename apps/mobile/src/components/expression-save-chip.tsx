import { Pressable, StyleSheet, Text, View } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, minTouch, radius, space, type } from "@/theme/loop-card";

/** 눈에 보이는 칩 높이(글 18 + 위아래 여백·테두리). 모자란 터치 영역은 hitSlop이 채운다 */
const CHIP_HEIGHT = 24;
const SLOP = (minTouch - CHIP_HEIGHT) / 2;
const HIT_SLOP = { top: SLOP, bottom: SLOP, left: SLOP, right: SLOP } as const;

/** 추천 표현 카드 머리 줄 오른쪽의 작은 저장 칩: '저장' → '저장 중…'(다시 못 누름) → '✓ 저장됨'(버튼 아님). */
export function ExpressionSaveChip({ expression, saved, saving, onSave }: {
  expression: string;
  saved: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  if (saved) {
    return (
      <View style={styles.savedBox}>
        <Text accessibilityRole="text" style={styles.text}>✓ 저장됨</Text>
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${expression} 표현 저장`}
      accessibilityState={{ disabled: saving, busy: saving }} disabled={saving} hitSlop={HIT_SLOP}
      style={[styles.chip, saving && styles.busy]} onPress={onSave}>
      <Text style={styles.text}>{saving ? "저장 중…" : "저장"}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: CHIP_HEIGHT, justifyContent: "center", alignItems: "center", borderColor: colors.ink,
    borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: space.sm },
  busy: { opacity: 0.5 },
  savedBox: { minHeight: CHIP_HEIGHT, justifyContent: "center", alignItems: "center" },
  text: { ...type.caption, fontFamily: fontFamilyFor("700"), color: colors.ink }
});
