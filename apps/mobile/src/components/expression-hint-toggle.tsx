import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

const COMPACT_HEIGHT = 32;

type Props = {
  children: ReactNode;
  testID?: string;
  onExpand?: () => void;
  /** 접을 때(안에서 열어 둔 뜻 말풍선 같은 상태를 닫는 데 쓴다) */
  onCollapse?: () => void;
  /** 토글 이름. 기본은 '표현 힌트'(내 답장 아래 메모는 '표현 메모') */
  label?: string;
  /** 말풍선 안처럼 자리가 좁은 곳: 머리를 낮게 두고 눌림 영역은 hitSlop으로 지킨다 */
  compact?: boolean;
};

/**
 * 기본은 접혀 있고, 원할 때만 열고 닫는 가벼운 '표현 힌트' 토글. 표현 참고용이라 보너스·성공 표시 없이 내용만 보여 준다.
 * 이웃 대화 내역의 타깃 표현·표현 메모와 엽서의 추천 표현이 함께 쓴다.
 */
export function ExpressionHintToggle({ children, testID, onExpand, onCollapse, label = "표현 힌트", compact = false }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.root} testID={testID}>
      <Pressable accessibilityRole="button" accessibilityLabel={open ? `${label} 접기` : `${label} 펼치기`}
        accessibilityState={{ expanded: open }} style={[styles.head, compact && styles.headCompact]} onPress={() => {
          if (open) onCollapse?.();
          else onExpand?.();
          setOpen(!open);
        }}
        hitSlop={compact ? { top: (minTouch - COMPACT_HEIGHT) / 2, bottom: (minTouch - COMPACT_HEIGHT) / 2 } : undefined}>
        <Text style={styles.label}>{label}</Text>
        <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.chevron}>{open ? "▴" : "▾"}</Text>
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs, alignItems: "flex-start", maxWidth: "100%" },
  head: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch, paddingHorizontal: space.md,
    borderRadius: radius.chip, borderWidth: lineWidth, borderColor: colors.stampEmpty },
  headCompact: { minHeight: COMPACT_HEIGHT, paddingHorizontal: space.sm },
  label: { ...type.label, color: colors.inkSoft },
  chevron: { ...type.caption, color: colors.inkSoft },
  body: { gap: space.xs, alignSelf: "stretch" }
});
