import { memo } from "react";
import { HUD_MAX_FONT_SCALE } from "./hud-text";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { BALANCE_PILL_SMALL, formatBalance, smallBalancePillWidth } from "@/lib/lobby-top-row";
import { fontFamilyFor } from "@/theme/fonts";
import LoopCoin from "@/components/loop-card/loop-coin";

// 로비 연속 칩 바로 밑 왼쪽의 작은 룹 잔액 알약(연속 칩과 같은 크림 판·진갈색 테두리). 동전 모양은 홈쇼핑의 동전과 같다.
// 누르면 홈쇼핑을 연다(꾸미기 메뉴의 '홈쇼핑'과 같다). onPress가 없으면(방 밖) 누를 수 없고 잔액만 보인다.
// 글은 칩 폭 안에서 보통 전체 금액(text)이고, 화면 읽기 이름은 늘 쉼표 붙인 전체 잔액이다. 폭은 글에 맞춰 잡아 5~6자리 이상이어도 잘리지 않는다.

const LINE = "#3D1B0F";
const INK = "#2B1810";

interface BalancePillProps {
  balance: number;
  /** 보일 글(예: '1,234룹', '123,456룹') */
  text: string;
  /** 없으면 누를 수 없는 잔액 표시만 한다 */
  onPress?: () => void;
}

function BalancePill({ balance, text, onPress }: BalancePillProps) {
  const formatted = formatBalance(balance, useWindowDimensions().width);
  const width = smallBalancePillWidth(text);
  const content = (
    <>
      <LoopCoin size={BALANCE_PILL_SMALL.coin} testID="lobby-balance-coin" />
      <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.text} numberOfLines={1}>
        {text}
      </Text>
    </>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={formatted.accessibilityLabel} style={[styles.pill, { width }]} testID="lobby-balance-pill">
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${formatted.full}, 홈쇼핑 열기`}
      onPress={onPress}
      hitSlop={7}
      style={({ pressed }) => [styles.pill, { width }, pressed && styles.pressed]}
      testID="lobby-balance-pill"
    >
      {content}
    </Pressable>
  );
}

export default memo(BalancePill);

const styles = StyleSheet.create({
  pill: {
    height: BALANCE_PILL_SMALL.height,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: BALANCE_PILL_SMALL.gap,
    paddingHorizontal: BALANCE_PILL_SMALL.paddingHorizontal,
    borderRadius: BALANCE_PILL_SMALL.height / 2,
    borderWidth: BALANCE_PILL_SMALL.border,
    borderColor: LINE,
    backgroundColor: "#FFF3DC",
    shadowColor: "#000000",
    shadowOpacity: 0.4,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4
  },
  pressed: { transform: [{ scale: 0.97 }] },
  text: { fontSize: BALANCE_PILL_SMALL.fontSize, lineHeight: BALANCE_PILL_SMALL.lineHeight, fontFamily: fontFamilyFor("700"), color: INK }
});
