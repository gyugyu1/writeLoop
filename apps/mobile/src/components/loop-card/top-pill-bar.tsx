import type { Ref } from "react";
import { Animated, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  balanceTextWidth,
  compactBalanceText,
  fittedBalanceText,
  fullBalanceText,
  lobbyTopRowLayout
} from "@/lib/lobby-top-row";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import LoopCoin, { LOOP_COIN } from "./loop-coin";
import RoundIconButton, { BACK_ICON, CLOSE_ICON } from "./round-icon-button";

type TopPillBarProps = {
  title: string;
  /** close: 흐름을 닫고 로비로. back: 앞 화면으로 */
  leading: "close" | "back";
  onPressLeading: () => void;
  /** 오른쪽 룹 잔액. 모르면(게스트, 불러오는 중) 숨긴다 */
  balance?: number | null;
  /** 잔액 알약 자리(룹 동전이 날아갈 곳을 잴 때) */
  balanceRef?: Ref<View>;
  /** 잔액 알약 움직임(동전을 받을 때 흔들림). 주면 알약을 움직이는 칸으로 감싼다 */
  balanceStyle?: Animated.WithAnimatedValue<StyleProp<ViewStyle>>;
};

const BAR_GAP = space.sm + 2;
/** 알약 하나의 글자 밖 폭: 좌우 안쪽 여백과 테두리 */
const PILL_OVERHEAD = space.lg * 2 + lineWidth * 2;

/**
 * 잔액 알약에 쓸 글. 같은 폰의 로비 알약과 같은 글을 보인다(같은 것에 같은 숫자, 8단계 마무리 검토). 로비가 줄인 표기('1.2만룹')면 여기서도 줄이고,
 * 로비가 쉼표 표기여도 이 줄(닫기 단추와 제목 알약 옆)에 자리가 모자라면 줄인다. 글자 폭은 앱 글꼴 Bold 글자 너비로 미리 잰다
 */
export function topBarBalanceText(balance: number, screenWidth: number, title: string) {
  if (lobbyTopRowLayout(screenWidth, balance).balanceText !== fullBalanceText(balance)) {
    return compactBalanceText(balance);
  }
  const titlePill = balanceTextWidth(title, type.title.fontSize) + PILL_OVERHEAD;
  // 잔액 알약 안에는 글 앞에 동전과 그 간격이 있다
  const room = screenWidth - space.lg * 2 - minTouch - BAR_GAP * 2 - titlePill - PILL_OVERHEAD - LOOP_COIN.size - LOOP_COIN.gap - 2;
  return fittedBalanceText(balance, room, type.title.fontSize);
}

/** 로비 위 알약 줄과 같은 모양의 화면 머리 */
export default function TopPillBar({ title, leading, onPressLeading, balance, balanceRef, balanceStyle }: TopPillBarProps) {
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
      {typeof balance !== "number" ? null : balanceStyle ? (
        <Animated.View style={[styles.balance, balanceStyle]} testID="top-bar-balance-chip">
          <BalancePill balance={balance} title={title} pillRef={balanceRef} />
        </Animated.View>
      ) : (
        <BalancePill balance={balance} title={title} style={styles.balance} pillRef={balanceRef} />
      )}
    </View>
  );
}

/**
 * 위 줄의 룹 잔액 알약. 머리 줄 밖에서도(완료 화면의 적립 연출) 같은 모양으로 쓴다.
 * title은 같은 줄 제목 알약의 글(자리 계산용). 제목 알약이 없으면 빈 글
 */
export function BalancePill({
  balance,
  title = "",
  style,
  pillRef,
  testID
}: {
  balance: number;
  title?: string;
  style?: StyleProp<ViewStyle>;
  pillRef?: Ref<View>;
  testID?: string;
}) {
  const { width } = useWindowDimensions();
  return (
    <View
      ref={pillRef}
      style={[styles.pill, styles.balancePill, style]}
      accessible
      accessibilityLabel={`${fullBalanceText(balance)} 있어요`}
      testID={testID}
    >
      <LoopCoin testID="top-bar-balance-coin" />
      <Text style={styles.balanceText} numberOfLines={1}>
        {topBarBalanceText(balance, width, title)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: BAR_GAP,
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
  balance: { marginLeft: "auto" },
  // 로비 잔액 알약과 같이 동전 + 잔액(2026-12-01 화면 점검). 화면 읽기 이름도 로비와 같은 '1,234룹 있어요'
  balancePill: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: LOOP_COIN.gap },
  balanceText: { ...type.title, color: colors.ink }
});
