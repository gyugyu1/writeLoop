import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

export const EXPRESSION_HINT_LABEL = "표현 힌트";

type Props = {
  children: ReactNode;
  /** 바깥에서 열림 상태를 쥘 때만 준다. 없으면 이 칸이 스스로 기억한다(기본은 접힘). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  testID?: string;
  /** 머리 줄 옆에 붙는 작은 안내(예: 꾹 누르면 한국어가 보여요) */
  headerNote?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * 기본은 접혀 있고, 원할 때만 열고 닫는 가벼운 '표현 힌트' 토글. 표현 참고용이라 보너스·성공 표시 없이 내용만 보여 준다.
 * 이웃 대화(타깃·추천 표현, 답장 팁)와 엽서의 추천 표현이 함께 쓴다.
 */
export function ExpressionHintToggle({ children, open: controlled, onOpenChange, testID, headerNote, style }: Props) {
  const [inner, setInner] = useState(false);
  const open = controlled ?? inner;
  const toggle = () => {
    setInner(!open);
    onOpenChange?.(!open);
  };
  return (
    <View style={[styles.root, style]} testID={testID}>
      <View style={styles.headRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={open ? `${EXPRESSION_HINT_LABEL} 접기` : `${EXPRESSION_HINT_LABEL} 펼치기`}
          accessibilityState={{ expanded: open }} style={styles.head} onPress={toggle}>
          <Text style={styles.label}>{EXPRESSION_HINT_LABEL}</Text>
          <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.chevron}>{open ? "▴" : "▾"}</Text>
        </Pressable>
        {headerNote ? <Text style={styles.note}>{headerNote}</Text> : null}
      </View>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs, alignItems: "flex-start", maxWidth: "100%" },
  headRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, maxWidth: "100%" },
  note: { ...type.caption, color: colors.inkMute, flexShrink: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch, paddingHorizontal: space.md,
    borderRadius: radius.chip, borderWidth: lineWidth, borderColor: colors.stampEmpty },
  label: { ...type.label, color: colors.inkSoft },
  chevron: { ...type.caption, color: colors.inkSoft },
  body: { gap: space.xs, alignSelf: "stretch" }
});
