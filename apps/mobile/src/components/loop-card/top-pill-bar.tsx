import type { ComponentProps } from "react";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const CLOSE_ICON: SymbolName = { ios: "xmark", android: "close", web: "close" };
const BACK_ICON: SymbolName = { ios: "chevron.left", android: "arrow_back", web: "arrow_back" };

type TopPillBarProps = {
  title: string;
  /** close: 흐름을 닫고 로비로. back: 앞 화면으로 */
  leading: "close" | "back";
  onPressLeading: () => void;
  /** 오른쪽 룹 잔액. 모르면(게스트, 불러오는 중) 숨긴다 */
  balance?: number | null;
};

/** 로비 위 알약 줄과 같은 모양의 화면 머리 */
export default function TopPillBar({ title, leading, onPressLeading, balance }: TopPillBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + space.sm }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={leading === "close" ? "닫기" : "뒤로 가기"}
        onPress={onPressLeading}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      >
        <SymbolView
          name={leading === "close" ? CLOSE_ICON : BACK_ICON}
          size={20}
          weight="bold"
          tintColor={colors.ink}
        />
      </Pressable>
      <View style={styles.pill}>
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {typeof balance === "number" ? (
        <View style={[styles.pill, styles.balance]} accessible accessibilityLabel={`가진 룹 ${balance}`}>
          <Text style={styles.balanceText}>{balance.toLocaleString("ko-KR")}룹</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm + 2,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm
  },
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
  pressed: { transform: [{ scale: 0.96 }] },
  pill: {
    minHeight: minTouch,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    justifyContent: "center",
    flexShrink: 1
  },
  title: { ...type.title, color: colors.ink },
  balance: { marginLeft: "auto", borderColor: colors.accent, flexShrink: 0 },
  balanceText: { ...type.title, color: colors.accentInk }
});
