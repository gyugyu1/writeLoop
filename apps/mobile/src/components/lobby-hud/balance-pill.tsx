import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BALANCE_PILL, balancePillWidth, fullBalanceText } from "@/lib/lobby-top-row";
import { fontFamilyFor } from "@/theme/fonts";

// 로비 맨 윗줄 오른쪽의 룹 잔액 알약(연속 칩과 같은 크림 판·진갈색 테두리). 동전 모양은 홈쇼핑의 동전과 같다.
// 누르면 홈쇼핑을 연다(꾸미기 메뉴의 '홈쇼핑'과 같다). onPress가 없으면(방 밖) 누를 수 없고 잔액만 보인다. 글은 자리에 맞춰 줄인 것(text)이고, 화면 읽기 이름은 늘 쉼표 붙인 전체 잔액이다.

const LINE = "#3D1B0F";
const INK = "#2B1810";

interface BalancePillProps {
  balance: number;
  /** 보일 글(예: '1,234룹', '1.2만룹') */
  text: string;
  /** 글자 크기 비율(자리가 끝내 모자라면 0.8) */
  fontScale?: number;
  /** 없으면 누를 수 없는 잔액 표시만 한다 */
  onPress?: () => void;
}

function BalancePill({ balance, text, fontScale = 1, onPress }: BalancePillProps) {
  const width = balancePillWidth(text, fontScale);
  const content = (
    <>
      <View style={styles.coin} testID="lobby-balance-coin" />
      <Text style={[styles.text, fontScale !== 1 && { fontSize: BALANCE_PILL.fontSize * fontScale, lineHeight: 18 * fontScale }]} numberOfLines={1}>
        {text}
      </Text>
    </>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${fullBalanceText(balance)} 있어요`} style={[styles.pill, { width }]} testID="lobby-balance-pill">
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${fullBalanceText(balance)}, 홈쇼핑 열기`}
      onPress={onPress}
      hitSlop={6}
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
    height: BALANCE_PILL.height,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: BALANCE_PILL.gap,
    paddingHorizontal: BALANCE_PILL.paddingHorizontal,
    borderRadius: BALANCE_PILL.height / 2,
    borderWidth: BALANCE_PILL.border,
    borderColor: LINE,
    backgroundColor: "#FFF3DC",
    shadowColor: "#000000",
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5
  },
  pressed: { transform: [{ scale: 0.97 }] },
  // 홈쇼핑(src/components/home/home-shopping-sheet.tsx)의 동전과 같은 모양
  coin: { width: BALANCE_PILL.coin, height: BALANCE_PILL.coin, borderRadius: 7, backgroundColor: "#F2A93B", borderWidth: 2, borderColor: "#D98A1C" },
  text: { fontSize: BALANCE_PILL.fontSize, lineHeight: 18, fontFamily: fontFamilyFor("700"), color: INK }
});
