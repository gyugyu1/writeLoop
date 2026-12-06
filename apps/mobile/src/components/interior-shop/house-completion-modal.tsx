import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { useReduceMotion } from "@/components/lobby-hud/use-hud-motion";
import PillButton from "@/components/loop-card/pill-button";
import SheetModal from "@/components/sheet-modal";
import { houseLevelSpec } from "@/lib/house-upgrade";
import { houseLevelLabel } from "@/lib/interior-shop";
import { colors, lineWidth, panelShadow, radius, space, type } from "@/theme/loop-card";
import { shopText } from "./shop-parts";

// 집 완공 축하 창: 증축이 끝난 소식(justCompletedLevel)을 한 번 보인다. 새 단계의 이름, 방 크기와 보관함 상한이 얼마나 늘었는지 알린다.
// 확인하거나 닫으면(Android 뒤로 가기 포함) onClose를 부르고, 홈이 acknowledgeCompletion으로 소식을 내린다. 동작 줄이기면 움직임 없이 바로 보인다.

export interface HouseCompletionModalProps {
  visible: boolean;
  /** 완공한 단계(1~4). */
  level: number | null;
  onClose: () => void;
}

export default function HouseCompletionModal({ visible, level, onClose }: HouseCompletionModalProps) {
  const reduceMotion = useReduceMotion();
  const pop = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const shown = visible && level !== null;

  useEffect(() => {
    if (!shown) return;
    if (reduceMotion) {
      pop.setValue(1);
      return;
    }
    pop.setValue(0);
    const animation = Animated.timing(pop, { toValue: 1, duration: 320, easing: Easing.out(Easing.exp), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [shown, reduceMotion, pop]);

  if (level === null) return null;
  const spec = houseLevelSpec(level);
  const before = houseLevelSpec(level - 1);
  const grew = level > 1;

  return (
    <SheetModal transparent animationType={reduceMotion ? "none" : "fade"} visible={visible} onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.scrim} accessibilityViewIsModal testID="house-completion">
        <Animated.View
          style={[styles.dialog, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}
        >
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
            새 집이 완성됐어요!
          </Text>
          <Text style={shopText.title}>{houseLevelLabel(spec)}</Text>
          <View style={styles.gains}>
            <Text testID="completion-room" style={shopText.body}>
              {grew ? `방이 ${before.width}×${before.depth}칸에서 ${spec.width}×${spec.depth}칸으로 넓어졌어요` : `방은 ${spec.width}×${spec.depth}칸이에요`}
            </Text>
            <Text testID="completion-capacity" style={shopText.body}>
              {grew ? `보관함이 ${before.capacity}칸에서 ${spec.capacity}칸으로 늘었어요` : `보관함은 ${spec.capacity}칸이에요`}
            </Text>
          </View>
          <Text style={shopText.soft}>브루노가 말해요. 새 집에서 마음껏 꾸며 봐요!</Text>
          <PillButton label="좋아요" variant="primary" size="large" onPress={onClose} testID="completion-ok" />
        </Animated.View>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center", padding: space.xl },
  dialog: { ...panelShadow, width: "100%", maxWidth: 360, backgroundColor: colors.panel, borderWidth: lineWidth, borderColor: colors.line, borderRadius: radius.panel, padding: space.lg, gap: space.md },
  title: { ...type.mission, color: colors.ink },
  gains: { backgroundColor: colors.sunken, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.xs }
});
