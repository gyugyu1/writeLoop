import { useEffect, useRef } from "react";
import * as api from "./api";
import type { LearningFunnelEventType, LearningFunnelMode } from "./types";

/** 익명 학습 이벤트를 기다리지 않고 보낸다. 어떤 실패도 부른 화면으로 올라가지 않는다 */
export function trackLearningFunnelEvent(eventType: LearningFunnelEventType, mode: LearningFunnelMode): void {
  try {
    // @/lib/api를 일부만 대신한 화면 테스트에서는 이 함수가 없을 수 있다
    void api.postLearningFunnelEvent?.(eventType, mode)?.catch(() => {});
  } catch {
    // 무시
  }
}

/** 화면에 들어온 뒤 active가 처음 참이 될 때 한 번만 보낸다 */
export function useLearningFunnelEventOnce(
  active: boolean,
  eventType: LearningFunnelEventType,
  mode: LearningFunnelMode
) {
  const sent = useRef(false);
  useEffect(() => {
    if (!active || sent.current) return;
    sent.current = true;
    trackLearningFunnelEvent(eventType, mode);
  }, [active, eventType, mode]);
}
