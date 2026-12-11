import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { colors } from "@/theme/loop-card";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

export type ChevronDirection = "right" | "left" | "down" | "up";

const CHEVRONS: Record<ChevronDirection, SymbolName> = {
  right: { ios: "chevron.right", android: "chevron_right", web: "chevron_right" },
  left: { ios: "chevron.left", android: "chevron_left", web: "chevron_left" },
  down: { ios: "chevron.down", android: "expand_more", web: "expand_more" },
  up: { ios: "chevron.up", android: "expand_less", web: "expand_less" }
};

/**
 * 누르면 넘어가거나(오른쪽) 펼치는(아래·위) 줄의 화살표. 키보드 글자('>', '+', '-') 대신 쓴다.
 * 꾸밈이라 스크린리더에서는 숨기고, 뜻은 누르는 칸의 이름·상태(expanded)로 전한다
 */
export default function ChevronIcon({
  direction = "right",
  size = 16,
  color = colors.inkSoft,
  testID
}: {
  direction?: ChevronDirection;
  size?: number;
  color?: string;
  testID?: string;
}) {
  return (
    <SymbolView
      testID={testID}
      name={CHEVRONS[direction]}
      size={size}
      weight="semibold"
      tintColor={color}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
