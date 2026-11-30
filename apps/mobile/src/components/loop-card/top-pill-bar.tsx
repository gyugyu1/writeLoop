import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import RoundIconButton, { BACK_ICON, CLOSE_ICON } from "./round-icon-button";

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
      <RoundIconButton
        icon={leading === "close" ? CLOSE_ICON : BACK_ICON}
        accessibilityLabel={leading === "close" ? "닫기" : "뒤로 가기"}
        onPress={onPressLeading}
      />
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
  // 룹 알약은 다른 알약과 같은 진갈색 선·잉크다. 주황은 지금 할 미션과 그 주 버튼에만 쓴다
  balance: { marginLeft: "auto", flexShrink: 0 },
  balanceText: { ...type.title, color: colors.ink }
});
