import { Pressable, StyleSheet, Text, View } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, CONTROL_MAX_FONT_SCALE, minTouch, radius, space, type } from "@/theme/loop-card";

// 인테리어 공방 창의 작은 부품들. 판 안의 묶음은 테두리 없는 가라앉은 면(sunken)이고, 상태는 색만이 아니라 글로도 말한다.

/** 상태 표시 알약(누르지 않는다). strong은 잉크 채움. */
export function Badge({ label, strong = false, testID }: { label: string; strong?: boolean; testID?: string }) {
  return (
    <View testID={testID} style={[styles.badge, strong && styles.badgeStrong]}>
      <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.badgeText, strong && styles.badgeTextStrong]}>
        {label}
      </Text>
    </View>
  );
}

/** 여러 중에 하나를 고르는 칸(결제 방식). */
export function RadioRow({
  title,
  description,
  selected,
  disabled = false,
  onPress,
  testID
}: {
  title: string;
  description?: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={description ? `${title}. ${description}` : title}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.radio, selected && styles.radioSelected]}
    >
      <View style={[styles.radioDot, selected && styles.radioDotSelected]}>{selected ? <View style={styles.radioDotInner} /> : null}</View>
      <View style={styles.radioText}>
        <Text style={styles.radioTitle}>{title}</Text>
        {description ? <Text style={styles.radioDescription}>{description}</Text> : null}
      </View>
    </Pressable>
  );
}

/** 금액 빠른 선택 칩(40 이상 높이는 48로 채운다). */
export function AmountChip({
  label,
  accessibilityLabel = label,
  selected = false,
  disabled = false,
  onPress,
  testID
}: {
  label: string;
  accessibilityLabel?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected, disabled && styles.chipDisabled]}
    >
      <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.chipText, selected && styles.chipTextSelected, disabled && styles.chipTextDisabled]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** 판 안 목록 줄 사이의 가는 가름줄. */
export function Divider() {
  return <View style={styles.divider} />;
}

export const shopText = StyleSheet.create({
  title: { ...type.title, color: colors.ink },
  body: { ...type.body, color: colors.ink },
  soft: { ...type.caption, color: colors.inkSoft },
  mute: { ...type.caption, color: colors.inkMute },
  error: { ...type.caption, color: colors.removed }
});

const styles = StyleSheet.create({
  badge: { alignSelf: "flex-start", borderWidth: 1, borderColor: colors.stampEmpty, borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 2, backgroundColor: colors.panel },
  badgeStrong: { backgroundColor: colors.ink, borderColor: colors.ink },
  badgeText: { ...type.caption, color: colors.ink, fontFamily: fontFamilyFor("700") },
  badgeTextStrong: { color: colors.panel },
  radio: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: minTouch, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.field, backgroundColor: colors.sunken, borderWidth: 2, borderColor: "transparent" },
  radioSelected: { borderColor: colors.line, backgroundColor: colors.paper },
  radioDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.stampEmpty, alignItems: "center", justifyContent: "center" },
  radioDotSelected: { borderColor: colors.line },
  radioDotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink },
  radioText: { flex: 1, gap: 2 },
  radioTitle: { ...type.title, color: colors.ink },
  radioDescription: { ...type.caption, color: colors.inkSoft },
  chip: { minWidth: minTouch + 8, minHeight: minTouch, alignItems: "center", justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.chip, borderWidth: 2, borderColor: colors.stampEmpty, backgroundColor: colors.panel },
  chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipDisabled: { opacity: 0.55 },
  chipText: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  chipTextSelected: { color: colors.panel },
  chipTextDisabled: { color: colors.inkMute },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.stampEmpty }
});
