import { Pressable, StyleSheet, Text } from "react-native";
import { COMPACT_CHIP_HEIGHT, compactChipHitSlop, compactChipStyles } from "@/components/compact-chip";
import { CONTROL_MAX_FONT_SCALE, colors, radius, space } from "@/theme/loop-card";

type Props = {
  label: string;
  open: boolean;
  onPress: () => void;
};

/**
 * 답장 쓰기 툴바의 '✦ 라룹이 찬스 / 라룹이 힌트' 칩. '표현 힌트' 칩과 높이(30)·글자 위계를 맞춘 연살구 알약이고,
 * 펼친 동안은 가라앉은 바탕으로 바뀐다. 눌림 영역은 hitSlop으로 48을 지킨다.
 */
export function NpcLaroopChip({ label, open, onPress }: Props) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
      hitSlop={compactChipHitSlop} onPress={onPress}
      style={({ pressed }) => [styles.chip, open && styles.chipOpen, pressed && compactChipStyles.pressed]}>
      <Text accessibilityElementsHidden importantForAccessibility="no" maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
        style={[compactChipStyles.mark, styles.spark]}>✦</Text>
      {/* 글자는 잉크로 둔다: 옅은 주황 바탕 위 accentInk는 대비 4.5에 못 미친다 */}
      <Text numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={compactChipStyles.text}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 진갈색 선 없는 연살구 바탕(보조 도우미). 높이·여백은 테두리 칩과 같다
  chip: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: COMPACT_CHIP_HEIGHT, maxWidth: "100%",
    paddingHorizontal: space.sm + 2, borderRadius: radius.pill, backgroundColor: colors.highlight },
  chipOpen: { backgroundColor: colors.sunken },
  spark: { color: colors.accentInk }
});
