import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { colors, lineWidth, minTouch, radius } from "@/theme/loop-card";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

export const SEND_ICON: SymbolName = { ios: "arrow.up", android: "arrow_upward", web: "arrow_upward" };

type Props = {
  /** 화면 읽기 이름(예: 보내기, 다시 보내기). 아이콘만 보이므로 늘 준다 */
  label: string;
  onPress: () => void;
  accessibilityHint?: string;
  disabled?: boolean;
  /** 보내는 중: 화살표 대신 작은 회전 표시를 보이고 누를 수 없다 */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * 입력 칸 옆의 둥근 '보내기' 버튼: 위로 보내는 화살표 아이콘만 둔다(터치 영역 48). 지금 할 일이라 주황 바탕을 쓰고,
 * 막히면(내용 없음·보내는 중) 테두리 없는 가라앉은 바탕으로 바뀐다. 누르면 0.96으로 살짝 눌린다.
 */
export default function SendIconButton({ label, onPress, accessibilityHint, disabled = false, loading = false, style, testID }: Props) {
  const blocked = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [styles.round, blocked && styles.blocked, pressed && !blocked && styles.pressed, style]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.ink} />
      ) : (
        <SymbolView name={SEND_ICON} size={22} weight="bold" tintColor={blocked ? colors.inkMute : colors.onAccent} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: {
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center"
  },
  // 막히면 선을 투명하게 감추고(크기는 그대로) 가라앉은 바탕만 남겨 가볍게 묻는다. 입력이 있을 때만 주황 바탕+진갈색 선이 뚜렷하다
  blocked: { backgroundColor: colors.sunken, borderColor: "transparent" },
  pressed: { transform: [{ scale: 0.96 }] }
});
