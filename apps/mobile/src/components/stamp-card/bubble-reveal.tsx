import { useEffect, useRef, type ReactNode } from "react";
import { Animated, LayoutAnimation } from "react-native";
import { FADE_MS } from "@/components/loop-card/card-motion";

const ENTER_MS = 320;
const LEAVE_MS = 240;

/**
 * 첫 제출의 기다림 말풍선이 나타나거나(enter) 실패해 사라질 때(leave), 그 바뀜이 들어가는 다음 화면 반영을 네이티브로 움직이게 한다.
 * 말풍선 자리는 처음부터 제 높이로 잡히고, 말풍선은 투명에서 나타나며, 아래 내용(답 칸 이하)은 네이티브가 새 자리까지 미끄러뜨린다.
 * 높이를 JS로 재고 움직이던 방식은 제출 순간 JS가 바빠(요청 시작, 상태 갱신, 초안 저장) 끊겨 보였다(2026-12-01 실기기).
 * 상태를 바꾸기 바로 전에 부른다. 동작 줄이기(또는 아직 모름)면 부르지 않는다: 자리는 바로 잡고 말풍선만 페이드한다.
 * 그 다음 한 번의 화면 반영 전체가 움직이므로, 같은 반영에 다른 큰 배치 바뀜이 섞이지 않을 때만 쓴다.
 */
export function animateBubbleReveal(kind: "enter" | "leave", reduceMotion: boolean | null) {
  if (reduceMotion !== false) {
    return;
  }
  const duration = kind === "enter" ? ENTER_MS : LEAVE_MS;
  LayoutAnimation.configureNext({
    duration,
    create: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.opacity },
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    delete: { type: LayoutAnimation.Types.easeIn, property: LayoutAnimation.Properties.opacity }
  });
}

/**
 * 보일 때만 그리는 말풍선 칸. 나타나고 사라지는 움직임은 animateBubbleReveal이 맡는다(네이티브).
 * 동작 줄이기면 자리를 바로 잡고 투명에서 페이드만 한다(네이티브). 처음부터 보이는 채로 그려지면 움직이지 않는다.
 */
export default function BubbleReveal({
  visible,
  reduceMotion,
  children
}: {
  visible: boolean;
  /** 화면이 읽어 둔 동작 줄이기 설정. false가 아니면 페이드만 한다 */
  reduceMotion: boolean | null;
  children: ReactNode;
}) {
  const wasVisible = useRef(visible);
  // 이번 그리기에서 새로 나타나는지. 효과에서 지난 값을 갱신하므로 나타난 첫 그리기에서만 참이다
  const appearing = visible && !wasVisible.current;
  useEffect(() => {
    wasVisible.current = visible;
  }, [visible]);

  if (!visible) {
    return null;
  }
  return <RevealBody fade={appearing && reduceMotion !== false}>{children}</RevealBody>;
}

/** fade면 처음 그려질 때 투명에서 페이드한다. 값은 처음 그릴 때만 본다 */
function RevealBody({ fade, children }: { fade: boolean; children: ReactNode }) {
  const fadeAtMount = useRef(fade).current;
  const opacity = useRef(new Animated.Value(fadeAtMount ? 0 : 1)).current;
  useEffect(() => {
    if (!fadeAtMount) {
      return;
    }
    const animation = Animated.timing(opacity, { toValue: 1, duration: FADE_MS, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [fadeAtMount, opacity]);
  return (
    <Animated.View style={{ opacity }} testID="bubble-reveal">
      {children}
    </Animated.View>
  );
}
