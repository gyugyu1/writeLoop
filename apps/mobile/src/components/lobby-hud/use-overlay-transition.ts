import { useLayoutEffect, useState } from "react";
import { Animated, Easing, useAnimatedValue } from "react-native";

/** 닫히는 동안 마지막 내용을 유지하고, 다시 열면 현재 진행률에서 이어 간다. */
export function useOverlayTransition<T>(value: T | null, reduceMotion: boolean, duration = 180) {
  const visible = value !== null;
  const progress = useAnimatedValue(visible && reduceMotion ? 1 : 0);
  const [retained, setRetained] = useState(value);
  useLayoutEffect(() => {
    if (value !== null) setRetained(value);
  }, [value]);
  const present = visible || retained !== null;
  useLayoutEffect(() => {
    if (!present) return;
    const toValue = visible ? 1 : 0;
    if (reduceMotion) {
      progress.setValue(toValue);
      if (!visible) setRetained(null);
      return;
    }
    let active = true;
    const animation = Animated.timing(progress, {
      toValue, duration, easing: visible ? Easing.out(Easing.quad) : Easing.in(Easing.quad),
      useNativeDriver: true, isInteraction: false
    });
    animation.start(({ finished }) => {
      if (active && finished && !visible) setRetained(null);
    });
    return () => {
      active = false;
      animation.stop();
    };
  }, [visible, present, progress, reduceMotion, duration]);
  return { shown: value ?? retained, progress };
}

export function fadeSlide(progress: Animated.Value, distance = 8) {
  return {
    opacity: progress,
    transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }]
  };
}
