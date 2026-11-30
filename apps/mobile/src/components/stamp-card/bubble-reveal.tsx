import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, View, type LayoutChangeEvent } from "react-native";

type RevealPhase = "hidden" | "entering" | "shown" | "leaving";

const ENTER_MS = 320;
const LEAVE_MS = 240;
const FADE_MS = 180;

/** 기기의 동작 줄이기 설정. 읽기 전에는 null, 읽지 못하면 줄인 것으로 본다 */
function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  useEffect(() => {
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
  }, []);
  return reduceMotion;
}

/**
 * 보일 때 자리를 벌리며 나타나고, 숨길 때 자리를 접으며 사라지는 칸. 아래 내용은 벌어지는 높이만큼 자연스럽게 밀려 내려간다.
 * 처음부터 보이는 채로 그려지면 움직이지 않는다. 동작 줄이기면 자리는 바로 잡고 페이드만 한다(사라질 때는 바로).
 *
 * @param collapsedOffset 부모가 자식 사이에 두는 간격(gap). 접힌 동안 이 칸 때문에 간격이 하나 더 생기지 않게 당긴다
 */
export default function BubbleReveal({
  visible,
  collapsedOffset,
  children
}: {
  visible: boolean;
  collapsedOffset: number;
  children: ReactNode;
}) {
  const reduceMotion = useReduceMotion();
  const [phase, setPhase] = useState<RevealPhase>(visible ? "shown" : "hidden");
  const [height, setHeight] = useState<number | null>(null);
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    setPhase((current) => {
      if (visible) return current === "shown" ? "shown" : "entering";
      return current === "hidden" ? "hidden" : "leaving";
    });
  }, [visible]);

  useEffect(() => {
    const settle = (from: RevealPhase, to: RevealPhase) =>
      setPhase((current) => (current === from ? to : current));

    if (phase === "shown") {
      progress.setValue(1);
      return;
    }
    if (phase === "hidden") {
      progress.setValue(0);
      return;
    }
    if (reduceMotion === null) {
      return;
    }
    if (phase === "entering") {
      if (reduceMotion) {
        Animated.timing(progress, { toValue: 1, duration: FADE_MS, useNativeDriver: false }).start(({ finished }) => {
          if (finished) settle("entering", "shown");
        });
        return () => progress.stopAnimation();
      }
      // 내용 높이를 재야 그만큼 벌릴 수 있다
      if (height === null) return;
      Animated.timing(progress, {
        toValue: 1,
        duration: ENTER_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false
      }).start(({ finished }) => {
        if (finished) settle("entering", "shown");
      });
      return () => progress.stopAnimation();
    }
    // leaving
    if (reduceMotion || height === null) {
      progress.setValue(0);
      settle("leaving", "hidden");
      return;
    }
    Animated.timing(progress, {
      toValue: 0,
      duration: LEAVE_MS,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false
    }).start(({ finished }) => {
      if (finished) settle("leaving", "hidden");
    });
    return () => progress.stopAnimation();
  }, [phase, height, reduceMotion, progress]);

  if (phase === "hidden") {
    return null;
  }

  const onContentLayout = (event: LayoutChangeEvent) => {
    const next = Math.ceil(event.nativeEvent.layout.height);
    setHeight((current) => (current === next ? current : next));
  };

  if (phase === "shown") {
    return <View onLayout={onContentLayout}>{children}</View>;
  }

  const fade = {
    opacity: progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0.2, 1] })
  };

  if (reduceMotion === true) {
    // 동작 줄이기: 자리를 바로 잡고 페이드만 한다
    return (
      <Animated.View style={fade} onLayout={onContentLayout}>
        {children}
      </Animated.View>
    );
  }

  // 설정을 아직 읽는 중이면 접힌 채로 기다린다
  const measured = height ?? 0;
  return (
    <Animated.View
      style={{
        overflow: "hidden",
        height: progress.interpolate({ inputRange: [0, 1], outputRange: [0, measured] }),
        marginTop: progress.interpolate({ inputRange: [0, 1], outputRange: [-collapsedOffset, 0] })
      }}
    >
      <Animated.View
        onLayout={onContentLayout}
        style={[
          fade,
          { transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }
        ]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}
