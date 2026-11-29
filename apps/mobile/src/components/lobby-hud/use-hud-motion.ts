import { useEffect, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";

// 로비 버튼의 쉬는 동안 움직임(불꽃·얼굴 넘기기·칩 빛·팻말 흔들림·말풍선)을 돌릴지.
// 기기에서는 네이티브 쪽에서 돌아 JS를 쓰지 않는다. 시험 환경(jest)은 네이티브 애니메이션이 없어 JS로 흉내 내는데,
// requestAnimationFrame이 setTimeout(0)이라 가짜 시계 1초마다 끝없는 반복이 수백 번씩 다시 그려져 로비 시험이 몇 배 느려진다.
// 그래서 시험 설정(tests/setup/lobby-hud-motion.js)이 이 값을 꺼 두고, 움직임을 보는 시험만 켠다.
let idleMotionAllowed = true;

/** 시험용: 로비 버튼의 쉬는 동안 움직임을 켜고 끈다(기본은 켬). */
export function setLobbyHudIdleMotionAllowed(allowed: boolean): void {
  idleMotionAllowed = allowed;
}

/** 기기의 "동작 줄이기"가 켜져 있는지. 처음에는 꺼짐으로 보고, 읽거나 바뀌면 따른다. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.resolve()
      .then(() => AccessibilityInfo.isReduceMotionEnabled())
      .then((enabled) => {
        if (alive) setReduce(Boolean(enabled));
      })
      .catch(() => undefined);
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
