import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Animated, Easing, type ViewProps } from "react-native";
import type { Store } from "./types";

type Edge = "top" | "right" | "bottom";
const HudMotion = createContext<{ hidden: boolean; opacity: Animated.Value; reduceMotion: boolean } | null>(null);

/** 모든 가장자리가 같은 시간에 움직이고, 활동 전환은 HUD를 구독한 요소만 다시 그린다. */
export function ActivityHudProvider({ activity, enabled, reduceMotion, children }: {
  activity: Store<boolean>; enabled: boolean; reduceMotion: boolean; children: ReactNode;
}) {
  const [hidden, setHidden] = useState(false);
  // 로딩·편집 경계에서 이전 HUD의 네이티브 노드와 새 HUD를 분리한다.
  const opacity = useMemo(() => new Animated.Value(enabled && activity.get() ? 0 : 1), [activity, enabled]);
  useLayoutEffect(() => {
    const initiallyHidden = enabled && activity.get();
    setHidden(initiallyHidden);
    opacity.setValue(initiallyHidden ? 0 : 1);
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let motion: Animated.CompositeAnimation | undefined;
    let targetHidden = initiallyHidden;
    const animate = (hide: boolean) => {
      if (hide === targetHidden) return;
      targetHidden = hide;
      motion?.stop();
      setHidden(hide);
      motion = Animated.timing(opacity, {
        toValue: hide ? 0 : 1,
        duration: hide ? 200 : 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false
      });
      motion.start();
    };
    const unsubscribe = activity.subscribe(() => {
      clearTimeout(timer);
      if (activity.get()) animate(true);
      else timer = setTimeout(() => animate(false), 400);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
      motion?.stop();
    };
  }, [activity, enabled, opacity]);
  const value = useMemo(() => ({ hidden, opacity, reduceMotion }), [hidden, opacity, reduceMotion]);
  return <HudMotion.Provider value={value}>{children}</HudMotion.Provider>;
}

export function useActivityHudHidden() {
  return useContext(HudMotion)!.hidden;
}

export function HudEdge({ edge, style, pointerEvents = "box-none", ...props }: ViewProps & { edge: Edge }) {
  const { hidden, opacity, reduceMotion } = useContext(HudMotion)!;
  const motion = useMemo(() => {
    if (reduceMotion) return { opacity };
    const offset = opacity.interpolate({ inputRange: [0, 1], outputRange: [edge === "top" ? -20 : 20, 0] });
    return { opacity, transform: edge === "right" ? [{ translateX: offset }] : [{ translateY: offset }] };
  }, [opacity, reduceMotion, edge]);
  return (
    <Animated.View
      {...props}
      pointerEvents={hidden ? "none" : pointerEvents}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      style={[style, motion]}
    />
  );
}
