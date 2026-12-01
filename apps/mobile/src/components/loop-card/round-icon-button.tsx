import { router } from "expo-router";
import { goToLobby } from "@/lib/lobby-navigation";
import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet } from "react-native";
import { colors, lineWidth, minTouch, radius, space } from "@/theme/loop-card";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

export const CLOSE_ICON: SymbolName = { ios: "xmark", android: "close", web: "close" };
export const BACK_ICON: SymbolName = { ios: "chevron.left", android: "arrow_back", web: "arrow_back" };

/** 위 알약 줄의 둥근 크림 버튼(닫기·뒤로 가기). */
export default function RoundIconButton({
  icon,
  accessibilityLabel,
  onPress
}: {
  icon: SymbolName;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
    >
      <SymbolView name={icon} size={20} weight="bold" tintColor={colors.ink} />
    </Pressable>
  );
}

/** 앞 화면이 있으면 돌아가고, 없으면(바로 열었거나 앞 화면을 바꿔 온 경우) 로비로 바꾼다. */
export function goBackOrLobby() {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  goToLobby();
}

/** 탭바가 없어진 뒤 기록·내정보 같은 화면 머리 왼쪽의 '뒤로 가기'(로비로 돌아온다). */
export function BackToLobbyButton() {
  return <RoundIconButton icon={BACK_ICON} accessibilityLabel="뒤로 가기" onPress={goBackOrLobby} />;
}

/**
 * 창(시트)의 닫기. 화면의 위 알약 줄과 같이 왼쪽 위 둥근 × 버튼이다(2026-12-01 화면 점검: 화면은 왼쪽 둥근 ×, 창은 오른쪽 '닫기' 알약으로 달랐다).
 * 창 머리 줄은 sheetHeaderRow처럼 이 버튼을 먼저, 제목을 그 오른쪽에 둔다
 */
export function SheetCloseButton({ onPress }: { onPress: () => void }) {
  return <RoundIconButton icon={CLOSE_ICON} accessibilityLabel="닫기" onPress={onPress} />;
}

/** 창 머리 줄: 왼쪽 닫기 버튼, 그 오른쪽 제목 */
export const sheetHeaderRow = {
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "flex-start",
  gap: space.md
} as const;

const styles = StyleSheet.create({
  round: {
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  pressed: { transform: [{ scale: 0.96 }] }
});
