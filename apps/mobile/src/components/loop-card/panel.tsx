import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, lineWidth, panelShadow, radius, space } from "@/theme/loop-card";

type PanelProps = {
  children: ReactNode;
  /** raised: 바탕에서 떠 있는 크림 판(도장 카드). flat: 그림자 없는 판 */
  tone?: "raised" | "flat";
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** 진갈색 테두리를 두른 크림 판. 판 안에 판을 다시 넣지 않는다 */
export default function Panel({ children, tone = "raised", style, testID }: PanelProps) {
  return (
    <View testID={testID} style={[styles.base, tone === "raised" && panelShadow, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.panel,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.lg,
    gap: space.sm
  }
});
