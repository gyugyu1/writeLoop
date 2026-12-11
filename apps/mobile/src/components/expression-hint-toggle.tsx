import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { compactChipHitSlop, compactChipStyles } from "@/components/compact-chip";
import { CONTROL_MAX_FONT_SCALE, space } from "@/theme/loop-card";

type ChipProps = {
  /** 토글 이름. 기본은 '표현 힌트'(내 답장 아래 메모는 '표현 메모') */
  label?: string;
  open: boolean;
  onPress: () => void;
};

/**
 * '표현 힌트 ▾' 머리 칩. '번역 보기' 칩과 같은 높이 30·1px 선의 얇은 알약이고 눌림 영역은 hitSlop으로 48을 지킨다.
 * 펼칠 내용을 다른 자리(답장 쓰기의 입력 칸 위 전체 너비)에 두는 곳은 이 칩만 따로 쓰고 열림 상태를 직접 쥔다.
 */
export function ExpressionHintChip({ label = "표현 힌트", open, onPress }: ChipProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={open ? `${label} 접기` : `${label} 펼치기`}
      accessibilityState={{ expanded: open }} hitSlop={compactChipHitSlop} onPress={onPress}
      style={({ pressed }) => [compactChipStyles.chip, open && compactChipStyles.chipOn, pressed && compactChipStyles.pressed]}>
      <Text numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={compactChipStyles.text}>{label}</Text>
      <Text accessibilityElementsHidden importantForAccessibility="no" maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
        style={compactChipStyles.mark}>{open ? "▴" : "▾"}</Text>
    </Pressable>
  );
}

type Props = {
  children: ReactNode;
  testID?: string;
  onExpand?: () => void;
  /** 접을 때(안에서 열어 둔 뜻 말풍선 같은 상태를 닫는 데 쓴다) */
  onCollapse?: () => void;
  label?: string;
  /** 예전 호환용(말풍선 안처럼 좁은 곳). 머리 칩이 이제 늘 얇은 알약이라 모양 차이는 없다 */
  compact?: boolean;
};

/**
 * 기본은 접혀 있고, 원할 때만 열고 닫는 가벼운 '표현 힌트' 토글. 표현 참고용이라 보너스·성공 표시 없이 내용만 보여 준다.
 * 이웃 대화 내역의 타깃 표현·표현 메모와 엽서의 추천 표현이 함께 쓴다.
 */
export function ExpressionHintToggle({ children, testID, onExpand, onCollapse, label }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.root} testID={testID}>
      <ExpressionHintChip label={label} open={open} onPress={() => {
        if (open) onCollapse?.();
        else onExpand?.();
        setOpen(!open);
      }} />
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs, alignItems: "flex-start", maxWidth: "100%" },
  body: { gap: space.xs, alignSelf: "stretch" }
});
