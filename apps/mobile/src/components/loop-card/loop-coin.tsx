import { StyleSheet, View } from "react-native";

// 룹 동전 하나. 로비 잔액 알약, 2D 화면 위 줄의 잔액 알약, 홈쇼핑 가격이 같은 모양을 쓴다(2026-12-01 화면 점검: 2D 알약에는 동전이 없었다).
export const LOOP_COIN = { size: 13, gap: 4 } as const;

export default function LoopCoin({ size = LOOP_COIN.size, testID }: { size?: number; testID?: string }) {
  return <View style={[styles.coin, { width: size, height: size, borderRadius: size / 2 }]} testID={testID} />;
}

const styles = StyleSheet.create({
  coin: { backgroundColor: "#F2A93B", borderWidth: 2, borderColor: "#D98A1C" }
});
