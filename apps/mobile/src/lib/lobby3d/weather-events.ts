import { useEffect, useRef } from "react";
import type { LightningFlash } from "./weather";

// 번개 소식을 주고받는 곳. 3D 장면(lobby3d-daylight)이 섬광을 일으킬 때 알리고, 오디오(천둥)·화면이 구독한다.
// 개발 화면의 "번개 바로 치기"는 requestLightningFlash로 다음 프레임의 섬광을 부탁한다(날씨와 관계없이 한 번).

type Listener = (flash: LightningFlash) => void;
const listeners = new Set<Listener>();
let pendingRequest = false;

/** 번개가 칠 때마다 부른다. 구독을 끊는 함수를 돌려준다. */
export function onLightningFlash(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 섬광이 시작될 때 3D 장면이 부른다. 듣는 쪽의 오류는 다른 쪽에 번지지 않게 막는다. */
export function emitLightningFlash(flash: LightningFlash): void {
  for (const listener of [...listeners]) {
    try {
      listener(flash);
    } catch (error) {
      console.warn("[weather] 번개 알림을 처리하지 못했습니다", error);
    }
  }
}

/** 개발 화면: 다음 프레임에 번개를 한 번 친다. */
export function requestLightningFlash(): void {
  pendingRequest = true;
}

/** 3D 장면이 프레임마다 확인한다. 부탁이 있었으면 true를 한 번 돌려주고 지운다. */
export function takeLightningRequest(): boolean {
  const pending = pendingRequest;
  pendingRequest = false;
  return pending;
}

/** 컴포넌트에서 번개 소식을 듣는다(콜백이 바뀌어도 다시 구독하지 않는다). */
export function useLightningFlash(listener: Listener): void {
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(() => onLightningFlash((flash) => latest.current(flash)), []);
}

/** 테스트용 */
export function resetLightningEventsForTest(): void {
  listeners.clear();
  pendingRequest = false;
}
