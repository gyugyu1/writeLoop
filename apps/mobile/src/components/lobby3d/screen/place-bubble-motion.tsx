import { useLayoutEffect, useRef } from "react";
import { Animated, useAnimatedValue } from "react-native";
import { fadeSlide } from "@/components/lobby-hud/use-overlay-transition";
import { styles } from "./styles";

export function PlaceBubbleMotion({ active, reduceMotion, children }: {
  active: boolean; reduceMotion: boolean; children: React.ReactNode;
}) {
  // 방이 준비되기 전에 이미 도착했다면, 덮개가 걷힐 때 해당 안내도 제자리에 보인다.
  const progress = useAnimatedValue(active ? 1 : 0);
  const previous = useRef(active);
  useLayoutEffect(() => {
    const target = active ? 1 : 0;
    const changed = active !== previous.current;
    previous.current = active;
    if (!changed || reduceMotion) {
      progress.setValue(target);
      return;
    }
    const animation = Animated.timing(progress, { toValue: target, duration: 180, useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [active, reduceMotion, progress]);
  return (
    <Animated.View pointerEvents="box-none" style={[styles.bubbleMotion, !reduceMotion && { transform: fadeSlide(progress).transform }]}>
      {children}
    </Animated.View>
  );
}
