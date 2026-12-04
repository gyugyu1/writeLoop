import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, minTouch, space } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

export type DialogueChoice = {
  label: string;
  onPress: () => void;
  /** 주 선택지: 노란 알약 하이라이트와 왼쪽 손가락 포인터 */
  primary?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
};

/** 선택지 말풍선이 대화창 위 테두리에 걸치는 높이 */
export const CHOICE_BUBBLE_OVERLAP = 18;
/** 선택지 말풍선 바탕(따뜻한 버터 크림) */
export const CHOICE_BUBBLE_COLOR = "#FCE9A6";
/** 주 선택지 하이라이트 알약(노랑~주황) */
export const CHOICE_HIGHLIGHT_COLOR = "#F7C548";

/**
 * 동물의 숲처럼 대화창 오른쪽 위에 따로 떠서 걸치는 선택지 말풍선. 버터 크림 타원 판에 선택지를 세로로 쌓고,
 * 주 선택지는 노란 알약과 왼쪽 손가락 포인터로 짚는다. 나타날 때 톡 튀어나오고(spring), 동작 줄이기면 바로 보인다.
 * 부르는 쪽이 대화창 바로 위(같은 부모 안, 아래 여백 -CHOICE_BUBBLE_OVERLAP)에 둔다. 부모 밖에 두면 Android에서 눌리지 않는다.
 */
export function DialogueChoiceBubble({ choices, reduceMotion, testID = "dialogue-choice-bubble" }: {
  choices: DialogueChoice[];
  reduceMotion: boolean | null;
  testID?: string;
}) {
  const pop = useRef(new Animated.Value(reduceMotion === false ? 0 : 1)).current;
  useEffect(() => {
    if (reduceMotion !== false) {
      pop.setValue(1);
      return;
    }
    const spring = Animated.spring(pop, { toValue: 1, friction: 5, tension: 160, useNativeDriver: true });
    spring.start();
    return () => spring.stop();
  }, [pop, reduceMotion]);
  if (choices.length === 0) return null;
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  return (
    <Animated.View testID={testID} pointerEvents="box-none"
      style={[styles.slot, { opacity: pop.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }), transform: [{ scale }] }]}>
      <View style={styles.bubble}>
        {choices.map((choice) => (
          <Pressable key={choice.label} accessibilityRole="button" testID={choice.testID}
            accessibilityLabel={choice.accessibilityLabel ?? choice.label} accessibilityHint={choice.accessibilityHint}
            accessibilityState={{ disabled: Boolean(choice.disabled) }} disabled={choice.disabled}
            onPress={choice.onPress}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed, choice.disabled && styles.rowDisabled]}>
            <View testID={choice.primary ? "dialogue-choice-pointer" : undefined} style={[styles.pointer, !choice.primary && styles.pointerHidden]}>
              <View style={styles.pointerFinger} />
              <View style={styles.pointerTip} />
            </View>
            <View style={[styles.label, choice.primary && styles.labelPrimary]}>
              <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} numberOfLines={1}
                style={[styles.text, choice.primary && styles.textPrimary]}>
                {choice.label}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
    </Animated.View>
  );
}

const POINTER_WIDTH = 22;

const styles = StyleSheet.create({
  // 대화창 위 오른쪽에 붙고 아래로 걸친다(대화창보다 위에 그린다)
  slot: { alignSelf: "flex-end", marginRight: space.md, marginBottom: -CHOICE_BUBBLE_OVERLAP, zIndex: 3, elevation: 3, maxWidth: "70%" },
  bubble: {
    backgroundColor: CHOICE_BUBBLE_COLOR,
    borderColor: colors.line,
    borderWidth: lineWidth,
    // 위아래가 둥근 타원형 말풍선
    borderRadius: 40,
    paddingVertical: space.md,
    paddingLeft: space.md,
    paddingRight: space.lg,
    gap: 2
  },
  row: { flexDirection: "row", alignItems: "center", minHeight: minTouch, gap: space.xs },
  rowPressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
  rowDisabled: { opacity: 0.45 },
  // 손가락 포인터: 둥근 손등 + 뾰족한 손끝(오른쪽을 가리킨다)
  pointer: { width: POINTER_WIDTH, height: 16, flexDirection: "row", alignItems: "center" },
  pointerHidden: { opacity: 0 },
  pointerFinger: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.paper, borderWidth: lineWidth, borderColor: colors.line },
  pointerTip: {
    width: 0,
    height: 0,
    marginLeft: -1,
    borderTopWidth: 6,
    borderBottomWidth: 6,
    borderLeftWidth: 10,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: colors.line
  },
  label: { paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: 999, flexShrink: 1 },
  labelPrimary: { backgroundColor: CHOICE_HIGHLIGHT_COLOR },
  text: { fontSize: 16, lineHeight: 22, fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
  textPrimary: { fontFamily: fontFamilyFor("800"), color: colors.ink }
});
