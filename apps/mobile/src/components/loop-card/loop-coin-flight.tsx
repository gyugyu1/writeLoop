import { useEffect, useRef, useState, type RefObject } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { isKeyboardOpen, useReduceMotion } from "@/components/loop-card/card-motion";
import { colors, type } from "@/theme/loop-card";

// 완료 화면의 룹 적립 연출(2026-11-30, 2026-12-01 확대 강조·칩 흔들림 더함). 이 연출만 전체 약 1.5초까지 쓴다.
// 완료 도장(stamp-row, 320ms) → 화면 가운데 근처에서 동전이 크게 튀어 오르며 '+N룹'과 잠깐 머묾 → 잔액 칩으로 날아감
// → 닿는 순간 칩이 살짝 흔들리고 → 숫자가 서버 잔액까지 올라간다.
export const COIN_DELAY_MS = 320;
const POP_MS = 280;
const HOLD_MS = 200;
const FLIGHT_MS = 380;
/** 동전이 나타나서 칩에 닿기까지 */
export const COIN_TOTAL_MS = POP_MS + HOLD_MS + FLIGHT_MS;
/** 동전이 칩에 닿는 시각(연출 시작 기준) */
export const COIN_LAND_MS = COIN_DELAY_MS + COIN_TOTAL_MS;
export const CHIP_SHAKE_MS = 260;
export const COUNT_UP_MS = 300;
const COUNT_STEP_MS = 30;
const COIN = 24;
/** 확대 강조 자리: 화면 가운데, 높이의 이 비율 */
const EMPHASIS_Y = 0.42;

type Point = { x: number; y: number };

type Box = { x: number; y: number; width: number; height: number };

/** 화면 기준 칸 자리. 재지 못하면 null */
function measureBox(target: View | null): Promise<Box | null> {
  return new Promise((resolve) => {
    if (!target || typeof target.measureInWindow !== "function") {
      resolve(null);
      return;
    }
    let done = false;
    const finish = (value: Box | null) => {
      if (!done) {
        done = true;
        resolve(value);
      }
    };
    // 재는 콜백이 오지 않는 환경(시험 등)에서는 날리지 않는다
    setTimeout(() => finish(null), 120);
    target.measureInWindow((x, y, width, height) => finish(width || height ? { x, y, width, height } : null));
  });
}

/**
 * 룹 적립 연출 상태(연습 완료 화면, 지금 생각나는 대로 저장 뒤). 잔액 숫자는 서버가 준 값(balance)으로 끝난다. 시작 숫자(balance - earned)는 연출로만 보인다.
 * 칩 흔들림과 숫자 올라가기는 동전이 닿는 시각에 정해 둔 대로 시작한다(동전 자리를 재지 못해 날리지 못해도 숫자는 맞게 끝난다).
 * 동작 줄이기·키보드가 올라와 있으면 동전·흔들림 없이 바로 서버 값을 보인다. 적립이 없으면(earned 0) 연출하지 않는다.
 */
export function useLoopRewardMotion({
  balance,
  earned,
  toRef,
  rootRef,
  startDelayMs = 0
}: {
  balance: number | null;
  earned: number;
  toRef: RefObject<View | null>;
  rootRef: RefObject<View | null>;
  /** 연출 시작을 이만큼 늦춘다(ms). 완료 화면은 화면이 들어오는 전환이 끝난 뒤 도장부터 시작한다 */
  startDelayMs?: number;
}) {
  const animate = balance !== null && earned > 0;
  const reduceMotion = useReduceMotion(animate);
  const [shownBalance, setShownBalance] = useState<number | null>(animate ? balance - earned : balance);
  const [flight, setFlight] = useState<{ from: Point; to: Point } | null>(null);
  const chipHit = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animate) {
      setShownBalance(balance);
      return;
    }
    // 화면에 들어온 뒤 적립이 생겨도(지금 생각나는 대로 저장) 받기 전 잔액에서 시작한다
    setShownBalance(balance - earned);
    if (reduceMotion === null) {
      return;
    }
    if (reduceMotion || isKeyboardOpen()) {
      setShownBalance(balance);
      return;
    }
    let alive = true;
    let countTimer: ReturnType<typeof setInterval> | null = null;
    let shake: Animated.CompositeAnimation | null = null;
    const start = balance - earned;
    const launch = setTimeout(() => {
      void Promise.all([measureBox(rootRef.current), measureBox(toRef.current)]).then(([root, chip]) => {
        if (!alive || !root || !chip) return;
        setFlight({
          from: { x: root.width / 2, y: root.height * EMPHASIS_Y },
          to: { x: chip.x - root.x + chip.width / 2, y: chip.y - root.y + chip.height / 2 }
        });
      });
    }, startDelayMs + COIN_DELAY_MS);
    const land = setTimeout(() => {
      chipHit.setValue(0);
      shake = Animated.timing(chipHit, {
        toValue: 1,
        duration: CHIP_SHAKE_MS,
        easing: Easing.linear,
        useNativeDriver: true
      });
      shake.start();
      const steps = Math.max(1, Math.round(COUNT_UP_MS / COUNT_STEP_MS));
      let step = 0;
      countTimer = setInterval(() => {
        step += 1;
        if (step >= steps) {
          if (countTimer) clearInterval(countTimer);
          countTimer = null;
          setShownBalance(balance);
          return;
        }
        setShownBalance(Math.round(start + (earned * step) / steps));
      }, COUNT_STEP_MS);
    }, startDelayMs + COIN_LAND_MS);
    return () => {
      alive = false;
      clearTimeout(launch);
      clearTimeout(land);
      if (countTimer) clearInterval(countTimer);
      shake?.stop();
      chipHit.setValue(0);
      setShownBalance(balance);
    };
  }, [animate, balance, earned, reduceMotion, toRef, rootRef, chipHit, startDelayMs]);

  // 칩이 동전을 받는 순간: 살짝 눌렸다가 좌우로 흔들리고 제자리로
  const chipStyle = {
    transform: [
      {
        translateX: chipHit.interpolate({
          inputRange: [0, 0.15, 0.35, 0.55, 0.75, 1],
          outputRange: [0, -4, 4, -3, 2, 0]
        })
      },
      { scale: chipHit.interpolate({ inputRange: [0, 0.15, 0.5, 1], outputRange: [1, 0.92, 1.05, 1] }) }
    ]
  };

  return { shownBalance, flight, clearFlight: () => setFlight(null), chipStyle };
}

/**
 * 날아가는 룹 동전. 화면 가운데 근처(from)에서 크게 튀어 오르듯 커졌다가 '+N룹'과 잠깐 머문 뒤,
 * 작아지며 위로 호를 그려 잔액 칩(to)으로 들어간다. 모두 네이티브 움직임이다
 */
export function LoopCoinFlight({
  from,
  to,
  earned,
  onDone
}: {
  from: Point;
  to: Point;
  earned: number;
  onDone: () => void;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    // 한 번 날린다
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: COIN_TOTAL_MS,
      easing: Easing.linear,
      useNativeDriver: true
    });
    animation.start(({ finished }) => {
      if (finished) onDoneRef.current();
    });
    return () => animation.stop();
  }, [progress]);

  const pop = POP_MS / COIN_TOTAL_MS;
  const hold = (POP_MS + HOLD_MS) / COIN_TOTAL_MS;
  const mid = hold + (1 - hold) * 0.45;
  const arcTop = Math.min(from.y, to.y) - 40;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="loop-coin-flight"
      style={[
        styles.anchor,
        {
          opacity: progress.interpolate({ inputRange: [0, pop * 0.25, 0.92, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            {
              translateX: progress.interpolate({
                inputRange: [0, hold, mid, 1],
                outputRange: [from.x, from.x, from.x + (to.x - from.x) * 0.55, to.x]
              })
            },
            {
              // 머무는 동안에도 천천히 떠올라, 화면이 멈춘 것처럼 보이지 않게 한다(2026-12-01 2차 촬영: 머묾 200ms 동안 갱신 없음)
              translateY: progress.interpolate({
                inputRange: [0, pop * 0.6, pop, hold, mid, 1],
                outputRange: [from.y + 16, from.y - 14, from.y, from.y - 8, arcTop, to.y]
              })
            }
          ]
        }
      ]}
    >
      <Animated.View
        style={[
          styles.coin,
          {
            transform: [
              {
                scale: progress.interpolate({
                  inputRange: [0, pop * 0.6, pop, hold, 1],
                  outputRange: [0.3, 2.1, 1.8, 1.95, 0.55]
                })
              }
            ]
          }
        ]}
      />
      <Animated.View
        style={[
          styles.labelWrap,
          {
            opacity: progress.interpolate({
              inputRange: [0, pop * 0.5, hold, Math.min(1, hold + 0.06), 1],
              outputRange: [0, 1, 1, 0, 0]
            })
          }
        ]}
      >
        <Text style={styles.label}>{`+${earned}룹`}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const LABEL_WIDTH = 120;

const styles = StyleSheet.create({
  // 이 점이 동전 가운데다. 동전과 글은 이 점을 기준으로 놓는다
  anchor: { position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "visible" },
  // 로비 잔액 알약의 동전과 같은 색
  coin: {
    position: "absolute",
    left: -COIN / 2,
    top: -COIN / 2,
    width: COIN,
    height: COIN,
    borderRadius: COIN / 2,
    backgroundColor: "#F2A93B",
    borderWidth: 2,
    borderColor: "#D98A1C"
  },
  labelWrap: { position: "absolute", left: -LABEL_WIDTH / 2, top: COIN + 6, width: LABEL_WIDTH, alignItems: "center" },
  label: { ...type.title, fontSize: 20, lineHeight: 26, color: colors.accentInk }
});
