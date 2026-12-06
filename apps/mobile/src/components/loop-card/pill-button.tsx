import { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { shouldReduceMotionNow, watchReduceMotion } from "@/components/loop-card/card-motion";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

type PillButtonProps = {
  label: string;
  onPress: () => void;
  /** primary: 지금 할 일(주황). secondary: 크림 판. 화면에 primary는 하나만 둔다 */
  variant?: "primary" | "secondary";
  /** large: 하단 고정 줄의 주 버튼(56). medium: 그 밖(48) */
  size?: "large" | "medium";
  disabled?: boolean;
  loading?: boolean;
  /** 도는 동안 도는 표시 옆에 보일 글(예: '피드백 받는 중'). 없으면 도는 표시만 */
  loadingLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

// 누르면 살짝 눌렸다가(0.97) 떼면 스프링으로 돌아온다. 네이티브로 움직이고, 막힌 버튼과 동작 줄이기에서는 움직이지 않는다
const PRESSED_SCALE = 0.97;
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function PillButton({
  label,
  onPress,
  variant = "secondary",
  size = "medium",
  disabled = false,
  loading = false,
  loadingLabel,
  accessibilityHint,
  style,
  testID
}: PillButtonProps) {
  const blocked = disabled || loading;
  const primary = variant === "primary";
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    watchReduceMotion();
    return () => scale.stopAnimation();
  }, [scale]);
  const animateScale = (toValue: number) => {
    scale.stopAnimation();
    if (shouldReduceMotionNow()) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue,
      speed: toValue < 1 ? 60 : 30,
      bounciness: toValue < 1 ? 0 : 8,
      useNativeDriver: true
    }).start();
  };

  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      onPressIn={blocked ? undefined : () => animateScale(PRESSED_SCALE)}
      onPressOut={blocked ? undefined : () => animateScale(1)}
      style={[
        styles.base,
        size === "large" ? styles.large : styles.medium,
        primary ? styles.primary : styles.secondary,
        blocked && (primary ? styles.primaryDisabled : styles.secondaryDisabled),
        style,
        { transform: [{ scale }] }
      ]}
    >
      {loading && loadingLabel ? (
        // 막힌 버튼(흐린 바탕) 위라 흰 글자 대신 잉크로 쓴다
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.ink} />
          <Text numberOfLines={1} style={styles.loadingText}>
            {loadingLabel}
          </Text>
        </View>
      ) : loading ? (
        <ActivityIndicator color={primary ? colors.onAccent : colors.ink} />
      ) : (
        <Text
          numberOfLines={1}
          style={[
            // 흰 글자는 주황 위에서 큰 글자 대비만 넘으므로 주 버튼 글자는 늘 크게 쓴다
            primary ? styles.primaryText : styles.secondaryText,
            blocked && !primary && styles.secondaryTextDisabled
          ]}
        >
          {label}
        </Text>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  loadingRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  loadingText: { ...type.button, color: colors.ink },
  base: {
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xl
  },
  large: { minHeight: 56 },
  medium: { minHeight: minTouch },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.panel },
  primaryDisabled: { backgroundColor: colors.disabled, borderColor: colors.stampEmpty },
  secondaryDisabled: { borderColor: colors.stampEmpty },
  primaryText: { ...type.buttonLarge, color: colors.onAccent },
  secondaryText: { ...type.button, color: colors.ink },
  secondaryTextDisabled: { color: colors.inkMute }
});
