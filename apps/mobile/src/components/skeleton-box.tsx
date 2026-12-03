import { useEffect } from "react";
import { Animated, Easing, useAnimatedValue, type StyleProp, type ViewStyle } from "react-native";
import { colors, radius } from "@/theme/loop-card";
import { useReduceMotion } from "./loop-card/card-motion";

interface SkeletonBoxProps {
  width?: ViewStyle["width"];
  height?: ViewStyle["height"];
  style?: StyleProp<ViewStyle>;
}

export function SkeletonBox({ width = "100%", height = 16, style }: SkeletonBoxProps) {
  const opacity = useAnimatedValue(1);
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (reduceMotion !== false) return;
    const pulse = (toValue: number) => Animated.timing(opacity, {
      toValue, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false
    });
    const animation = Animated.loop(Animated.sequence([pulse(0.5), pulse(1)]));
    animation.start();
    return () => {
      animation.stop();
      opacity.setValue(1);
    };
  }, [opacity, reduceMotion]);
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius.chip, backgroundColor: colors.sunken }, style, { opacity }]}
    />
  );
}
