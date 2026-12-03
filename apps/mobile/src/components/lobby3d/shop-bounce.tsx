import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Animated, Easing, useAnimatedValue, type StyleProp, type ViewStyle } from "react-native";

/** 성공한 동작마다 새 event를 준다. 닫히거나 동작 줄이기를 켜면 즉시 멈춘다. */
export default function ShopBounce({ event, reduceMotion, onComplete, children, style }: {
  event: object | string | number | null | undefined;
  reduceMotion: boolean;
  onComplete?: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useAnimatedValue(1);
  const completed = useRef<unknown>(null);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    if (event == null) {
      completed.current = null;
      return;
    }
    if (event === completed.current) return;
    const finish = () => {
      completed.current = event;
      complete.current?.();
    };
    if (reduceMotion) {
      finish();
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 220, easing: Easing.linear, useNativeDriver: true, isInteraction: false
    });
    let active = true;
    animation.start(() => { if (active) finish(); });
    return () => {
      active = false;
      animation.stop();
      progress.setValue(1);
    };
  }, [event, reduceMotion, progress]);
  const scale = useMemo(() => progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.1, 1] }), [progress]);
  return <Animated.View pointerEvents="box-none" style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>;
}
