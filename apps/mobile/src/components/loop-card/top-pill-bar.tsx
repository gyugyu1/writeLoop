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
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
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

/**
 * 잔액 알약에 쓸 글. 같은 폰의 로비 알약과 같은 글을 보인다(같은 것에 같은 숫자, 8단계 마무리 검토). 로비가 줄인 표기('1.2만룹')면 여기서도 줄이고,
 * 로비가 쉼표 표기여도 이 줄(닫기 단추와 제목 알약 옆)에 자리가 모자라면 줄인다. 글자 폭은 앱 글꼴 Bold 글자 너비로 미리 잰다
 */
export function topBarBalanceText(balance: number, screenWidth: number, title: string) {
  return topBarLayout(balance, screenWidth, title).balanceText;
}

/**
 * 위 줄 글자는 폰 글자 크기를 이 배율까지만 따른다. 줄 하나에 닫기·제목·잔액이 함께 있어 더 키우면 제목이 잘린다(2026-12-01 2차 촬영, 1.3배에서
 * '질문에 ...'). 본문 글자는 막지 않는다
 */
export const TOP_BAR_MAX_FONT_SCALE = CONTROL_MAX_FONT_SCALE;

export type TopBarLayout = {
  /** 잔액 알약 글 */
  balanceText: string;
  /** 두 알약의 좌우 안쪽 여백 */
  pillPadding: number;
  /** 줄 안 간격 */
  gap: number;
  /** 이 줄 글자가 따를 폰 글자 크기 배율의 끝(maxFontSizeMultiplier) */
  maxFontScale: number;
  /** 잔액 글자 크기(제목 글자 크기에 대한 비율) */
  balanceFontRatio: number;
};

/**
 * 위 줄 자리 나누기. 제목 알약은 자르지 않는 것이 먼저다(2026-12-01 2차 촬영: 지금 생각나는 대로에서 잔액이 생기면 '지금 생각나...'로 잘림).
 * 잔액 글은 로비 알약과 같은 규칙(로비가 줄였으면 줄임, 자리가 모자라면 줄임)으로 고르고, 그래도 모자라면 차례로
 * 알약 안쪽 여백·간격을 줄이고 → 잔액 글자를 조금 줄이고 → 이 줄만 폰 글자 확대를 따르지 않는다.
 * 글자 폭은 앱 글꼴 Bold 글자 너비로 미리 잰다. fontScale은 폰 글자 크기
 */
export function topBarLayout(balance: number, screenWidth: number, title: string, fontScale = 1): TopBarLayout {
  const scale = Math.min(Math.max(fontScale, 1), TOP_BAR_MAX_FONT_SCALE);
  const lobbyCompact = lobbyTopRowLayout(screenWidth, balance).balanceText !== fullBalanceText(balance);
  const steps: Omit<TopBarLayout, "balanceText">[] = [
    { pillPadding: space.lg, gap: BAR_GAP, maxFontScale: TOP_BAR_MAX_FONT_SCALE, balanceFontRatio: 1 },
    { pillPadding: space.md, gap: space.xs + 2, maxFontScale: TOP_BAR_MAX_FONT_SCALE, balanceFontRatio: 1 },
    { pillPadding: space.sm, gap: space.xs, maxFontScale: TOP_BAR_MAX_FONT_SCALE, balanceFontRatio: 0.875 },
    { pillPadding: space.sm, gap: space.xs, maxFontScale: 1, balanceFontRatio: 0.875 }
  ];
  for (const step of steps) {
    const fontSize = type.title.fontSize * Math.min(scale, step.maxFontScale);
    const balanceFontSize = fontSize * step.balanceFontRatio;
    const overhead = step.pillPadding * 2 + lineWidth * 2;
    const titlePill = title ? balanceTextWidth(title, fontSize) + overhead + 2 : 0;
    // 잔액 알약 안에는 글 앞에 동전과 그 간격이 있다
    const room =
      screenWidth - space.lg * 2 - minTouch - step.gap * 2 - titlePill - overhead - LOOP_COIN.size - LOOP_COIN.gap - 2;
    const text = lobbyCompact ? compactBalanceText(balance) : fittedBalanceText(balance, room, balanceFontSize);
    if (balanceTextWidth(text, balanceFontSize) <= room) {
      return { balanceText: text, ...step };
    }
  }
  return { balanceText: compactBalanceText(balance), ...steps[steps.length - 1] };
}

/** 로비 위 알약 줄과 같은 모양의 화면 머리 */
export default function TopPillBar({ title, leading, onPressLeading, balance, balanceRef, balanceStyle }: TopPillBarProps) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const layout = typeof balance === "number" ? topBarLayout(balance, width, title, fontScale) : null;
  const pillPadding = layout ? { paddingHorizontal: layout.pillPadding } : null;
  return (
    <View style={[styles.bar, { paddingTop: insets.top + space.sm }, layout ? { gap: layout.gap } : null]}>
      <RoundIconButton
        icon={leading === "close" ? CLOSE_ICON : BACK_ICON}
        accessibilityLabel={leading === "close" ? "닫기" : "뒤로 가기"}
        onPress={onPressLeading}
      />
      <View style={[styles.pill, pillPadding]} testID="top-bar-title-pill">
        <Text
          style={styles.title}
          numberOfLines={1}
          accessibilityRole="header"
          maxFontSizeMultiplier={layout?.maxFontScale ?? TOP_BAR_MAX_FONT_SCALE}
        >
          {title}
        </Text>
      </View>
      {typeof balance !== "number" || !layout ? null : balanceStyle ? (
        <Animated.View style={[styles.balance, balanceStyle]} testID="top-bar-balance-chip">
          <BalancePill balance={balance} layout={layout} style={pillPadding} pillRef={balanceRef} />
        </Animated.View>
      ) : (
        <BalancePill balance={balance} layout={layout} style={[styles.balance, pillPadding]} pillRef={balanceRef} />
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
  layout,
  style,
  pillRef,
  testID
}: {
  balance: number;
  title?: string;
  /** 위 줄이 나눈 자리. 없으면 title로 자리를 계산한다 */
  layout?: TopBarLayout;
  style?: StyleProp<ViewStyle>;
  pillRef?: Ref<View>;
  testID?: string;
}) {
  const { width, fontScale } = useWindowDimensions();
  const shown = layout ?? topBarLayout(balance, width, title, fontScale);
  return (
    <View
      ref={pillRef}
      style={[styles.pill, styles.balancePill, style]}
      accessible
      accessibilityLabel={`${fullBalanceText(balance)} 있어요`}
      testID={testID}
    >
      <LoopCoin testID="top-bar-balance-coin" />
      <Text
        style={[styles.balanceText, { fontSize: type.title.fontSize * shown.balanceFontRatio }]}
        numberOfLines={1}
        maxFontSizeMultiplier={shown.maxFontScale}
      >
        {shown.balanceText}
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
