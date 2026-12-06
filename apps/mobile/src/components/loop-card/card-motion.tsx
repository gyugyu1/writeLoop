// 도장 카드 화면(과 라룹이 말풍선)의 움직임(2026-11-30). 피드백이 그 자리에 도착했을 때 한 번만 보이는 연출과, 기다리는 동안의 반복 움직임.
// 순서: 도장 찍힘(0) → 말풍선 바뀜 → 위에서부터 차례로 올라옴 → 형광펜·체크. 각 움직임은 0.2~0.4초 안에 끝난다.
// 동작 줄이기면 페이드만 하고, 키보드가 올라와 있으면 움직이지 않고 바로 보인다. 화면에 처음 들어올 때(저장된 피드백)는 연출하지 않는다.
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Keyboard,
  LayoutAnimation,
  Platform,
  UIManager,
  type StyleProp,
  type ViewStyle
} from "react-native";

/** full: 움직임, fade: 동작 줄이기(페이드만), none: 키보드가 올라와 있음(바로 보임) */
export type MotionMode = "full" | "fade" | "none";

/** 피드백 도착 연출 하나. key가 바뀔 때마다 한 번 보인다 */
export type ArrivalMotion = { key: string; mode: MotionMode };

export const FADE_MS = 180;
/** 도장이 거의 자리 잡은 뒤 말풍선이 바뀐다(도장 움직임은 stamp-row, 320ms) */
export const BUBBLE_SWAP_DELAY = 160;
export const BUBBLE_SWAP_MS = 300;
// 말풍선이 바뀌기 시작한 직후(160)부터 칸이 올라온다. 280에서 시작해 도착 순간 말풍선 아래가 약 0.13초 비어 보였다(2026-12-01 2차 촬영)
const RISE_BASE = 200;
const RISE_STEP = 60;
export const RISE_MS = 260;
export const HIGHLIGHT_MS = 320;
export const CHECK_MS = 300;
export const HOP_MS = 320;
/** 연출이 모두 끝난 뒤 도착 표시를 지운다. 이 뒤에 새로 그려지는 칸은 움직이지 않는다 */
export const ARRIVAL_CLEAR_MS = 1600;

/** 위에서 index번째로 올라오는 칸의 시작 시각 */
export function riseDelay(index: number) {
  return RISE_BASE + index * RISE_STEP;
}

/** 키보드가 지금 올라와 있는지 */
export function isKeyboardOpen() {
  return Keyboard.isVisible?.() ?? false;
}

/**
 * 키보드가 내려간 뒤 한 번 부른다(이미 내려가 있으면 바로). 내려간 소식이 오지 않으면 fallbackMs 뒤에 부른다.
 * 돌려준 함수를 부르면 취소한다. Keyboard.dismiss() 바로 뒤에는 isKeyboardOpen()이 아직 참이라 연출이 건너뛰어지므로 이것으로 기다린다
 */
export function afterKeyboardHides(callback: () => void, fallbackMs = 600): () => void {
  if (!isKeyboardOpen()) {
    callback();
    return () => {};
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    subscription.remove();
    clearTimeout(timer);
    callback();
  };
  const subscription = Keyboard.addListener("keyboardDidHide", finish);
  const timer = setTimeout(finish, fallbackMs);
  return () => {
    done = true;
    subscription.remove();
    clearTimeout(timer);
  };
}

/** 지금 보일 움직임의 종류. 동작 줄이기 설정을 아직 모르면 페이드만 한다 */
export function currentMotionMode(reduceMotion: boolean | null): MotionMode {
  if (isKeyboardOpen()) return "none";
  return reduceMotion === false ? "full" : "fade";
}

/** 기기의 동작 줄이기 설정. 읽기 전에는 null, 읽지 못하면 줄인 것으로 본다. enabled가 거짓이면 읽지 않는다 */
export function useReduceMotion(enabled = true) {
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (alive) setReduceMotion(enabled);
      })
      .catch(() => {
        if (alive) setReduceMotion(true);
      });
    const subscription = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (enabled) => {
      if (alive) setReduceMotion(enabled);
    });
    return () => {
      alive = false;
      subscription?.remove();
    };
  }, [enabled]);
  return reduceMotion;
}

// 누를 때마다 쓰는 짧은 움직임(버튼 눌림, 책갈피 팝)용 동작 줄이기 값. 버튼마다 상태를 두면 화면마다 다시 그려지므로
// 앱 전체에서 한 번만 읽어 두고 부를 때 값만 꺼낸다. 아직 읽기 전이거나 읽지 못하면 줄인 것으로 본다
let reduceMotionSnapshot: boolean | null = null;
let reduceMotionWatching = false;

/** 동작 줄이기 설정을 읽어 두기 시작한다(여러 번 불러도 한 번만 읽고 듣는다) */
export function watchReduceMotion() {
  if (reduceMotionWatching) return;
  reduceMotionWatching = true;
  void AccessibilityInfo.isReduceMotionEnabled?.()
    .then((enabled) => {
      reduceMotionSnapshot = enabled;
    })
    .catch(() => {
      reduceMotionSnapshot = true;
    });
  AccessibilityInfo.addEventListener?.("reduceMotionChanged", (enabled) => {
    reduceMotionSnapshot = enabled;
  });
}

/** 시험용: 동작 줄이기 값을 정해 둔다(이후 기기 값으로 덮어쓰지 않는다). null이면 아직 모르는 것으로 돌린다 */
export function setReduceMotionForTest(value: boolean | null) {
  reduceMotionSnapshot = value;
  reduceMotionWatching = true;
}

/** 지금 움직임을 줄여야 하는지. 읽기 전에는 줄인 것으로 본다 */
export function shouldReduceMotionNow() {
  return reduceMotionSnapshot !== false;
}

const TOGGLE_LAYOUT_MS = 240;
let androidLayoutAnimationEnabled = false;

/**
 * 접는 칸·해석 보기처럼 눌러서 내용이 늘거나 줄 때, 바로 뒤에 오는 화면 반영 하나를 네이티브로 부드럽게 움직인다(0.24초).
 * 상태를 바꾸기 바로 전에 부른다. 동작 줄이기(또는 아직 모름)면 부르지 않아 바로 바뀐다.
 * Android 옛 구조에서는 LayoutAnimation을 켜 둬야 해서 한 번 켠다(새 구조에서는 해당 함수가 없어 건너뛴다)
 */
export function animateLayoutChange() {
  if (shouldReduceMotionNow()) return;
  if (Platform.OS === "android" && !androidLayoutAnimationEnabled) {
    androidLayoutAnimationEnabled = true;
    UIManager.setLayoutAnimationEnabledExperimental?.(true);
  }
  LayoutAnimation.configureNext({
    duration: TOGGLE_LAYOUT_MS,
    create: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.opacity },
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    delete: { type: LayoutAnimation.Types.easeIn, property: LayoutAnimation.Properties.opacity }
  });
}

const SHAKE_STEP_MS = 55;

/**
 * 좌우로 한 번 흔들리는 값(translateX). signal이 0보다 크게 바뀔 때마다 한 번 흔든다(약 0.33초, 네이티브).
 * 동작 줄이기(또는 아직 모름)면 흔들지 않는다
 */
export function useShake(signal: number) {
  const translateX = useRef(new Animated.Value(0)).current;
  const lastSignal = useRef(signal);
  useEffect(() => {
    watchReduceMotion();
    return () => translateX.stopAnimation();
  }, [translateX]);
  useEffect(() => {
    if (signal === lastSignal.current) return;
    lastSignal.current = signal;
    if (signal <= 0 || shouldReduceMotionNow()) return;
    translateX.stopAnimation();
    translateX.setValue(0);
    const step = (toValue: number) =>
      Animated.timing(translateX, { toValue, duration: SHAKE_STEP_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const animation = Animated.sequence([step(8), step(-8), step(6), step(-6), step(3), step(0)]);
    animation.start();
    return () => {
      animation.stop();
      translateX.setValue(0);
    };
  }, [signal, translateX]);
  return translateX;
}

/** 키보드가 올라와 있는 동안 참. enabled가 거짓이면 듣지 않는다 */
export function useKeyboardOpen(enabled = true) {
  const [open, setOpen] = useState(isKeyboardOpen);
  useEffect(() => {
    if (!enabled) return;
    setOpen(isKeyboardOpen());
    const show = Keyboard.addListener("keyboardDidShow", () => setOpen(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [enabled]);
  return open;
}

// 기다리는 동안의 반복 움직임(라룹이 갸웃). 시험 환경에서는 tests/setup에서 꺼 둔다(끝없는 반복이 가짜 시계를 느리게 함)
let idleMotionAllowed = true;
export function setCardIdleMotionAllowed(allowed: boolean) {
  idleMotionAllowed = allowed;
}
export function isCardIdleMotionAllowed() {
  return idleMotionAllowed;
}

/**
 * 도착 연출 한 번의 진행 값(0→1). motion이 있고 그 key를 아직 안 보였으면 0에서 시작해 delay 뒤 움직인다.
 * full이 아니면 delay 없이 짧게 페이드(fade)하거나 바로 1(none)이다. 연출이 끊기면 1로 둬 내용이 가려진 채 남지 않게 한다.
 */
export function useArrivalProgress(motion: ArrivalMotion | null, delay: number, duration: number) {
  const willPlay = motion !== null && motion.mode !== "none";
  const progress = useRef(new Animated.Value(willPlay ? 0 : 1)).current;
  const playedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!motion || motion.key === playedKey.current) {
      return;
    }
    playedKey.current = motion.key;
    if (motion.mode === "none") {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation =
      motion.mode === "fade"
        ? Animated.timing(progress, { toValue: 1, duration: FADE_MS, useNativeDriver: true })
        : Animated.timing(progress, {
            toValue: 1,
            duration,
            delay,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true
          });
    animation.start();
    return () => {
      animation.stop();
      progress.setValue(1);
    };
  }, [motion, delay, duration, progress]);
  return progress;
}

/**
 * 올라오기 전 칸의 흐린 정도. 0이면 도착 순간 말풍선 아래가 비어 보여, 자리에 흐리게 두었다가 올라오며 또렷해진다(2026-12-01 2차 촬영)
 */
export const RISE_START_OPACITY = 0.3;

/** 피드백이 도착하면 살짝 올라오며 나타나는 칸 */
export function RiseIn({
  motion,
  delay,
  children,
  style
}: {
  motion: ArrivalMotion | null;
  delay: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useArrivalProgress(motion, delay, RISE_MS);
  const moving = motion?.mode === "full";
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [RISE_START_OPACITY, 1] }),
          transform: moving ? [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] : []
        }
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** 기다림 말풍선이 미션으로 바뀔 때: 살짝 눌렸다가 커지며 자리를 잡는다 */
export function BubbleSwap({ motion, children }: { motion: ArrivalMotion | null; children: ReactNode }) {
  const progress = useArrivalProgress(motion, BUBBLE_SWAP_DELAY, BUBBLE_SWAP_MS);
  const moving = motion?.mode === "full";
  return (
    <Animated.View
      style={
        moving
          ? {
              opacity: progress.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.6, 1, 1] }),
              transform: [
                { scaleX: progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1.03, 0.99, 1] }) },
                { scaleY: progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.88, 1.03, 1] }) }
              ]
            }
          : { opacity: progress }
      }
    >
      {children}
    </Animated.View>
  );
}

const SWEEP_STEP_MS = 25;

/**
 * 형광펜 긋기: 표시할 글자 수(total) 중 지금까지 칠한 글자 수. 글자 안 표시는 네이티브로 폭을 움직일 수 없어
 * 앞 글자부터 차례로 칠하는 것으로 근사한다(약 HIGHLIGHT_MS 동안 열두어 번 다시 그림). 연출하지 않으면 전부(Infinity)
 */
export function useHighlighterSweep(total: number, motion: ArrivalMotion | null, delay: number) {
  const willPlay = motion !== null && motion.mode === "full" && total > 0;
  const [drawn, setDrawn] = useState(willPlay ? 0 : Number.POSITIVE_INFINITY);
  const playedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!motion || motion.key === playedKey.current) {
      return;
    }
    playedKey.current = motion.key;
    if (motion.mode !== "full" || total <= 0) {
      setDrawn(Number.POSITIVE_INFINITY);
      return;
    }
    setDrawn(0);
    const steps = Math.max(1, Math.round(HIGHLIGHT_MS / SWEEP_STEP_MS));
    const perStep = Math.max(1, Math.ceil(total / steps));
    let interval: ReturnType<typeof setInterval> | null = null;
    let count = 0;
    const start = setTimeout(() => {
      interval = setInterval(() => {
        count += perStep;
        if (count >= total) {
          if (interval) clearInterval(interval);
          interval = null;
          setDrawn(Number.POSITIVE_INFINITY);
          return;
        }
        setDrawn(count);
      }, SWEEP_STEP_MS);
    }, delay);
    return () => {
      clearTimeout(start);
      if (interval) clearInterval(interval);
      setDrawn(Number.POSITIVE_INFINITY);
    };
  }, [motion, total, delay]);
  return drawn;
}

/** 지난 미션 해결 체크: 작게 기울어 있다가 튀어나오며 그려진다 */
export function CheckDraw({
  motion,
  delay,
  children
}: {
  motion: ArrivalMotion | null;
  delay: number;
  children: ReactNode;
}) {
  const progress = useArrivalProgress(motion, delay, CHECK_MS);
  const moving = motion?.mode === "full";
  return (
    <Animated.View
      testID="previous-mission-check"
      style={
        moving
          ? {
              opacity: progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
              transform: [
                { scale: progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.2, 1.2, 1] }) },
                { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ["-35deg", "0deg"] }) }
              ]
            }
          : { opacity: progress }
      }
    >
      {children}
    </Animated.View>
  );
}
