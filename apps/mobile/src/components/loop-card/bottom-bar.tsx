import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, space } from "@/theme/loop-card";

/**
 * 화면 아래에 붙는 버튼 줄. 주 버튼은 오른쪽에 길게, 보조 버튼은 왼쪽에 둔다. 아래 여백은 안전 영역(3버튼 내비게이션 띠 등) 위로 space.md를 더 둔다.
 * accessory는 버튼 줄 바로 위의 보조 글자 링크(예: '이 부분 참고하고 완료하기')다. 완료 계열 행동을 아래 한곳에 모은다
 */
export default function BottomBar({ children, accessory }: { children: ReactNode; accessory?: ReactNode }) {
  const insets = useSafeAreaInsets();
  if (!accessory) {
    return <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>{children}</View>;
  }
  return (
    <View style={[styles.stack, { paddingBottom: insets.bottom + space.md }]}>
      {accessory}
      <View style={styles.row}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingTop: space.md,
    paddingHorizontal: space.lg,
    backgroundColor: colors.ground,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.sunken
  },
  stack: {
    paddingTop: space.xs,
    paddingHorizontal: space.lg,
    backgroundColor: colors.ground,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.sunken
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md
  }
});
