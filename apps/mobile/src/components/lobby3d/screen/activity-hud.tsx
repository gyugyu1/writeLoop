import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Animated, Easing, type ViewProps } from "react-native";
import type { Store } from "./types";

type Edge = "top" | "right" | "bottom";
export type HudActivity = "idle" | "walking" | "busy";
const HudMotion = createContext<{ hidden: boolean; walking: boolean; opacity: Animated.Value; reduceMotion: boolean } | null>(null);

/** 모든 가장자리가 같은 시간에 움직이고, 활동 전환은 HUD를 구독한 요소만 다시 그린다. */
export function ActivityHudProvider({ activity, enabled, reduceMotion, children }: {
  activity: Store<HudActivity>; enabled: boolean; reduceMotion: boolean; children: ReactNode;
}) {
  const [mode, setMode] = useState<HudActivity>("idle");
  // 로딩·편집 경계에서 이전 HUD의 네이티브 노드와 새 HUD를 분리한다.
  const opacity = useMemo(() => new Animated.Value(enabled && activity.get() !== "idle" ? 0 : 1, { useNativeDriver: true }), [activity, enabled]);
  useLayoutEffect(() => {
    const initial = enabled ? activity.get() : "idle";
    const initiallyHidden = initial !== "idle";
    setMode(initial);
    opacity.setValue(initiallyHidden ? 0 : 1);
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let motion: Animated.CompositeAnimation | undefined;
    let targetHidden = initiallyHidden;
    const animate = (next: HudActivity) => {
      setMode(next);
      const hide = next !== "idle";
      if (hide === targetHidden) return;
      targetHidden = hide;
      motion?.stop();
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
      const next = activity.get();
      if (next !== "idle") animate(next);
      else timer = setTimeout(() => animate("idle"), 400);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
      motion?.stop();
    };
  }, [activity, enabled, opacity]);
  const value = useMemo(() => ({ hidden: mode !== "idle", walking: mode === "walking", opacity, reduceMotion }), [mode, opacity, reduceMotion]);
  return <HudMotion.Provider value={value}>{children}</HudMotion.Provider>;
}

export function useActivityHudHidden() {
  return useContext(HudMotion)!.hidden;
}

export function useHudWalking() {
  return useContext(HudMotion)?.walking ?? false;
}

export function HideWhileWalking({ children }: { children: ReactNode }) {
  return useHudWalking() ? null : children;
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
