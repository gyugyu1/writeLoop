import { Children, useEffect, useRef, type ReactNode } from "react";
import { Image } from "expo-image";
import { Animated, Easing, StyleSheet, View } from "react-native";
import {
  HOP_MS,
  isCardIdleMotionAllowed,
  useKeyboardOpen,
  useReduceMotion,
  type ArrivalMotion
} from "@/components/loop-card/card-motion";
import { colors, lineWidth, radius, space } from "@/theme/loop-card";

const LAROOP_FACE = require("@/assets/images/streak-mascot/streak-default.png");

type MascotBubbleProps = {
  children: ReactNode;
  testID?: string;
  /** 기다리는 동안 얼굴이 갸웃하고 통통 튄다(기다림 말풍선에서만 켠다) */
  waiting?: boolean;
  /** 좋은 소식(지난 미션 해결)에 얼굴이 한 번 폴짝 뛴다. 그 도착 연출이 움직임(full)일 때만 */
  hop?: { motion: ArrivalMotion | null; delay: number } | null;
};

/** 기다리는 동안의 반복 움직임: 갸웃(왼쪽·오른쪽) → 제자리 → 통통 두 번 → 쉼 */
function useWaitingWobble(active: boolean) {
  const reduceMotion = useReduceMotion(active);
  const keyboardOpen = useKeyboardOpen(active);
  const tilt = useRef(new Animated.Value(0)).current;
  const bounce = useRef(new Animated.Value(0)).current;
  const running = active && reduceMotion === false && !keyboardOpen && isCardIdleMotionAllowed();
  useEffect(() => {
    if (!running) {
      tilt.setValue(0);
      bounce.setValue(0);
      return;
    }
    const step = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const loop = Animated.loop(
      Animated.sequence([
        step(tilt, -1, 200),
        step(tilt, 1, 280),
        step(tilt, 0, 200),
        step(bounce, -1, 140),
        step(bounce, 0, 140),
        step(bounce, -1, 140),
        step(bounce, 0, 140),
        Animated.delay(700)
      ])
    );
    loop.start();
    return () => {
      loop.stop();
      tilt.setValue(0);
      bounce.setValue(0);
    };
  }, [running, tilt, bounce]);
  return { tilt, bounce };
}

/** 한 번 폴짝: 위로 뛰었다가 내려앉는다 */
function useHop(hop: MascotBubbleProps["hop"]) {
  const value = useRef(new Animated.Value(0)).current;
  const playedKey = useRef<string | null>(null);
  const motion = hop?.motion ?? null;
  const delay = hop?.delay ?? 0;
  useEffect(() => {
    if (!motion || motion.key === playedKey.current) {
      return;
    }
    playedKey.current = motion.key;
    if (motion.mode !== "full") {
      return;
    }
    const animation = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(value, {
        toValue: 1,
        duration: HOP_MS * 0.45,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true
      }),
      Animated.timing(value, {
        toValue: 0,
        duration: HOP_MS * 0.55,
        easing: Easing.bounce,
        useNativeDriver: true
      })
    ]);
    animation.start();
    return () => {
      animation.stop();
      value.setValue(0);
    };
  }, [motion, delay, value]);
  return value;
}

/**
 * 라룹이 말풍선. 얼굴을 말풍선 왼쪽 위 모서리에 반쯤 걸쳐 두고, 첫 줄(보통 제목)만 얼굴 옆에서 시작한다.
 * 그 아래 내용(설명, 문장 틀 등)은 말풍선 폭을 다 쓴다.
 * 제목이 children 안에 섞여 오므로 따로 받지 않고, 첫 번째 자식을 얼굴 자리만큼 비켜 놓는다.
 */
export default function MascotBubble({ children, testID, waiting = false, hop = null }: MascotBubbleProps) {
  const [lead, ...rest] = Children.toArray(children);
  const { tilt, bounce } = useWaitingWobble(waiting);
  const hopValue = useHop(hop);
  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.bubble}>
        {lead !== undefined ? <View style={styles.lead}>{lead}</View> : null}
        {rest}
      </View>
      {/* 말풍선보다 뒤에 그려 테두리 위에 얼굴이 올라오게 한다 */}
      <Animated.View
        style={[
          styles.face,
          {
            transform: [
              { translateY: Animated.add(bounce, Animated.multiply(hopValue, -2.5)).interpolate({
                  inputRange: [-3.5, 0],
                  outputRange: [-14, 0],
                  extrapolate: "clamp"
                }) },
              { rotate: tilt.interpolate({ inputRange: [-1, 0, 1], outputRange: ["-12deg", "0deg", "10deg"] }) }
            ]
          }
        ]}
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID={testID ? `${testID}-face` : undefined}
      >
        <Image source={LAROOP_FACE} style={styles.faceImage} contentFit="contain" />
      </Animated.View>
    </View>
  );
}

const FACE = 44;
/** 얼굴이 말풍선 바깥(왼쪽·위)으로 나가는 길이. 잘리지 않게 이만큼은 자리를 잡는다 */
const OVERHANG = 10;
const BUBBLE_PADDING_TOP = space.md + 2;
const BUBBLE_PADDING_X = space.lg;
/** 말풍선 안쪽으로 들어온 얼굴 부분(테두리 바깥선 기준) */
const FACE_INSIDE = FACE - OVERHANG;
/** 첫 줄을 얼굴 오른쪽 끝에서 이만큼 띄운다 */
const LEAD_GAP = space.sm;

const styles = StyleSheet.create({
  root: {
    paddingLeft: OVERHANG,
    paddingTop: OVERHANG
  },
  bubble: {
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.field,
    paddingTop: BUBBLE_PADDING_TOP,
    paddingBottom: space.md + 2,
    paddingHorizontal: BUBBLE_PADDING_X,
    gap: space.sm
  },
  // 첫 줄은 얼굴 옆에서 시작한다. 첫 줄이 짧아도 다음 내용이 얼굴 아래로 내려가게 최소 높이를 둔다
  lead: {
    marginLeft: FACE_INSIDE + LEAD_GAP - lineWidth - BUBBLE_PADDING_X,
    minHeight: FACE_INSIDE - lineWidth - BUBBLE_PADDING_TOP + space.xs
  },
  face: {
    position: "absolute",
    left: 0,
    top: 0,
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden"
  },
  faceImage: { width: FACE - 8, height: FACE - 8 }
});
