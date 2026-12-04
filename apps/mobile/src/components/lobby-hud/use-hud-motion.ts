import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, useAnimatedValue } from "react-native";

// 화면 시험은 HUD 연출을 끄고, 움직임을 확인하는 시험에서만 켠다.
let idleMotionAllowed = true;

/** 시험용: 로비 버튼의 쉬는 동안 움직임을 켜고 끈다(기본은 켬). */
export function setLobbyHudIdleMotionAllowed(allowed: boolean): void {
  idleMotionAllowed = allowed;
}

/** 설정을 읽기 전에도 동작 줄이기를 적용한다. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    let alive = true;
    Promise.resolve()
      .then(() => AccessibilityInfo.isReduceMotionEnabled())
      .then((enabled) => {
        if (alive) setReduce(Boolean(enabled));
      })
      // 설정을 읽지 못하면 켜진 것으로 보지 않는다(초기값 true로 영영 멈춰 있지 않게).
      .catch(() => {
        if (alive) setReduce(false);
      });
    let subscription: { remove(): void } | null = null;
    try {
      subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled: boolean) => setReduce(Boolean(enabled)));
    } catch {
      subscription = null;
    }
    return () => {
      alive = false;
      subscription?.remove();
    };
  }, []);
  return reduce;
}

/** 앱이 앞에 있는지(뒤로 가면 false). */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => setActive(next !== "background"));
    return () => subscription.remove();
  }, []);
  return active;
}

/** 쉬는 동안 움직임을 돌릴지: 로비가 보이고(paused가 아님) 앱이 앞에 있고 동작 줄이기가 꺼져 있을 때. */
export function useHudIdleMotion(paused: boolean, reduceMotion: boolean): boolean {
  const appActive = useAppActive();
  return idleMotionAllowed && !paused && appActive && !reduceMotion;
}

/** HUD가 보일 때 한 번만 0에서 1까지 진행한다. 가려지면 연출을 취소하고 처음 위치로 돌아간다. */
export function useHudEntryProgress(playing: boolean, duration: number) {
  const progress = useAnimatedValue(0);
  useEffect(() => {
    if (!playing) return;
    const motion = Animated.timing(progress, {
      toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false
    });
    motion.start();
    return () => {
      motion.stop();
      progress.setValue(0);
    };
  }, [playing, progress, duration]);
  return progress;
}
