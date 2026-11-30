import { useEffect, useRef, useState, type RefObject } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { isKeyboardOpen, useReduceMotion } from "@/components/loop-card/card-motion";

/** 완료 도장(stamp-row, 320ms)이 자리를 잡은 뒤 동전이 출발한다 */
export const COIN_DELAY_MS = 360;
export const COIN_FLIGHT_MS = 400;
export const COUNT_UP_MS = 320;
const COUNT_STEP_MS = 30;
const COIN = 22;

type Point = { x: number; y: number };

/** 화면(root) 기준 가운데 좌표. 재지 못하면 null */
function measureCenter(target: View | null, root: View | null): Promise<Point | null> {
  return new Promise((resolve) => {
    if (!target || !root || typeof target.measureInWindow !== "function") {
      resolve(null);
      return;
    }
    let done = false;
    const finish = (value: Point | null) => {
      if (!done) {
        done = true;
        resolve(value);
      }
    };
    // 재는 콜백이 오지 않는 환경(시험 등)에서는 날리지 않는다
    setTimeout(() => finish(null), 120);
    root.measureInWindow((rootX, rootY) => {
      target.measureInWindow((x, y, width, height) => {
        if (!width && !height) {
          finish(null);
          return;
        }
        finish({ x: x - rootX + width / 2, y: y - rootY + height / 2 });
      });
    });
  });
}

/**
 * 완료 화면의 룹 적립 연출: 완료 도장 뒤에 동전이 적립 안내(from)에서 위 잔액 알약(to)으로 날아가고, 도착하면 잔액 숫자가 올라간다.
 * 잔액 숫자는 서버가 준 값(balance)으로 끝난다. 시작 숫자(balance - earned)는 연출로만 보인다.
 * 동작 줄이기·키보드가 올라와 있으면 동전 없이 바로 서버 값을 보인다. 적립이 없으면(earned 0) 연출하지 않는다.
 */
export function useLoopRewardMotion({
  balance,
  earned,
  fromRef,
  toRef,
  rootRef
}: {
  balance: number | null;
  earned: number;
  fromRef: RefObject<View | null>;
  toRef: RefObject<View | null>;
  rootRef: RefObject<View | null>;
}) {
  const animate = balance !== null && earned > 0;
  const reduceMotion = useReduceMotion(animate);
  const [shownBalance, setShownBalance] = useState<number | null>(animate ? balance - earned : balance);
  const [flight, setFlight] = useState<{ from: Point; to: Point } | null>(null);

  useEffect(() => {
    if (!animate) {
      setShownBalance(balance);
      return;
    }
    if (reduceMotion === null) {
      return;
    }
    if (reduceMotion || isKeyboardOpen()) {
      setShownBalance(balance);
      return;
    }
    let alive = true;
    let countTimer: ReturnType<typeof setInterval> | null = null;
    const start = balance - earned;
    const launch = setTimeout(() => {
      void Promise.all([
        measureCenter(fromRef.current, rootRef.current),
        measureCenter(toRef.current, rootRef.current)
      ]).then(([from, to]) => {
        if (alive && from && to) setFlight({ from, to });
      });
    }, COIN_DELAY_MS);
    const count = setTimeout(() => {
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
    }, COIN_DELAY_MS + COIN_FLIGHT_MS);
    return () => {
      alive = false;
      clearTimeout(launch);
      clearTimeout(count);
      if (countTimer) clearInterval(countTimer);
      setShownBalance(balance);
    };
  }, [animate, balance, earned, reduceMotion, fromRef, toRef, rootRef]);

  return { shownBalance, flight, clearFlight: () => setFlight(null) };
}

/** 날아가는 룹 동전. 위로 살짝 호를 그리며 작아진다(네이티브 움직임) */
export function LoopCoinFlight({ from, to, onDone }: { from: Point; to: Point; onDone: () => void }) {
  const progress = useRef(new Animated.Value(0)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    // 한 번 날린다
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: COIN_FLIGHT_MS,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true
    });
    animation.start(({ finished }) => {
      if (finished) onDoneRef.current();
    });
    return () => animation.stop();
  }, [progress]);
  const arc = Math.min(from.y, to.y) - 48;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="loop-coin-flight"
      style={[
        styles.coin,
        {
          transform: [
            { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [from.x - COIN / 2, to.x - COIN / 2] }) },
            {
              translateY: progress.interpolate({
                inputRange: [0, 0.45, 1],
                outputRange: [from.y - COIN / 2, arc, to.y - COIN / 2]
              })
            },
            { scale: progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.6, 1.1, 0.7] }) }
          ],
          opacity: progress.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] })
        }
      ]}
    />
  );
}

const styles = StyleSheet.create({
  // 로비 잔액 알약의 동전과 같은 색
  coin: {
    position: "absolute",
    left: 0,
    top: 0,
    width: COIN,
    height: COIN,
    borderRadius: COIN / 2,
    backgroundColor: "#F2A93B",
    borderWidth: 2,
    borderColor: "#D98A1C"
  }
});
