import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { shouldReduceMotionNow, watchReduceMotion } from "@/components/loop-card/card-motion";
import { colors, radius, space, type } from "@/theme/loop-card";

/** 표현을 꾹 누르면 한국어가 보인다는 작은 안내 문구 */
export const HOLD_HINT_TEXT = "꾹 누르면 한국어가 보여요";

const APPEAR_MS = 160;

/**
 * 꾹 누르는 동안만 한국어를 보이는 상태. 꾹 누름이 시작되면 visible, 손을 떼면(onPressOut) 바로 사라진다.
 * 꾹 누른 손을 뗄 때 같이 오는 짧은 탭(onPress)은 consumeLongPress()로 한 번 걸러 낸다.
 */
export function useHoldReveal() {
  const [visible, setVisible] = useState(false);
  const longPressed = useRef(false);
  const onLongPress = useCallback(() => {
    longPressed.current = true;
    setVisible(true);
  }, []);
  const onPressOut = useCallback(() => setVisible(false), []);
  /** 직전 꾹 누름 때문에 따라온 탭이면 true(한 번만). 이때는 탭 동작을 하지 않는다 */
  const consumeLongPress = useCallback(() => {
    const was = longPressed.current;
    longPressed.current = false;
    return was;
  }, []);
  /** 새 누름이 시작될 때 이전 꾹 누름 표시를 지운다 */
  const onPressIn = useCallback(() => {
    longPressed.current = false;
  }, []);
  return { visible, onLongPress, onPressIn, onPressOut, consumeLongPress };
}

/**
 * 꾹 누르는 동안 나타나는 한국어 말풍선. 나타날 때 살짝 떠오르며 커지고(0.16초), 동작 줄이기면 애니메이션 없이 바로 보인다.
 * 보일 내용이 없으면 부르는 쪽에서 그리지 않는다.
 */
export function HoldRevealBubble({ children, testID, style }: { children: ReactNode; testID?: string; style?: object }) {
  const progress = useRef(new Animated.Value(shouldReduceMotionNow() ? 1 : 0)).current;
  useEffect(() => {
    watchReduceMotion();
    if (shouldReduceMotionNow()) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, { toValue: 1, duration: APPEAR_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [progress]);
  return (
    <Animated.View testID={testID} accessibilityLiveRegion="polite" pointerEvents="none"
      style={[styles.bubble, style, {
        opacity: progress,
        transform: [
          { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) },
          { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }
        ]
      }]}>
      {children}
    </Animated.View>
  );
}

/** 안내 문구 한 줄(작은 보조 글씨) */
export function HoldHint({ style }: { style?: object }) {
  return <Text style={[styles.hint, style]}>{HOLD_HINT_TEXT}</Text>;
}

export function HoldMeaningText({ expression, meaning }: { expression?: string; meaning: string }) {
  return (
    <View>
      {expression ? <Text style={styles.expression}>{expression}</Text> : null}
      <Text style={styles.meaning}>{meaning}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { alignSelf: "stretch", backgroundColor: colors.paper, borderColor: colors.line, borderWidth: 1,
    borderRadius: radius.field, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs },
  hint: { ...type.caption, color: colors.inkMute },
  expression: { ...type.caption, color: colors.inkSoft },
  meaning: { ...type.body, color: colors.ink }
});
