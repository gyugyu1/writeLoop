import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated } from "react-native";
import { MENU_FOR_MARK, type LobbySnapshot, type PlaceId } from "@/lib/lobby3d/engine";
import { placeValues } from "./utils";
import { MENU, OVERLAY_OFFSCREEN_MARGIN, BUBBLE_WIDTH } from "./constants";
import { type SignMenuId } from "./types";
import { createStore } from "./store";

export function useLobbyOverlay({ hidden, screenWidth, screenHeight }: { hidden: boolean; screenWidth: number; screenHeight: number }) {
  // 말풍선 자리와 보임. 화면 전체를 다시 그리는 것은 3D가 바쁠 때 늦어져, 말풍선이 라이트루프를 늦게 따라가거나 걷는 동안에도 남았다.
  // 그래서 자리·보임은 매 프레임 값만 바꾸고(다시 그리지 않음), 글은 바뀔 때만 다시 그린다.
  // 값은 네이티브 애니메이션 쪽에 두어(useNativeDriver) 바꿀 때 화면 구조를 다시 맞추지 않고, 반 픽셀 넘게 바뀔 때만 보낸다.
  // (자바스크립트 쪽 값으로 매 프레임 열 개 넘게 바꾸면 초당 프레임이 절반쯤으로 떨어졌다.)
  const nativeValue = (v: number) => new Animated.Value(v, { useNativeDriver: true });
  const bubbleLeft = useRef(nativeValue(0)).current;
  const bubbleTop = useRef(nativeValue(320)).current;
  const bubbleOpacity = useRef(nativeValue(1)).current;
  // 장소 안내와 아래 메뉴 강조는 스냅숏에 맞춰 네이티브 값만 바꾼다.
  // 손을 떼지 않고 끄는 동안에는 3D 그리기와 누르기 처리가 자바스크립트 일꾼을 차지해 화면 다시 그리기가 밀리므로(손을 떼거나
  // 몇 초 뒤에야 반영됐다), 다시 그리기를 기다리지 않고 바꿀 수 있게 한다.
  const [placeOpacity] = useState(() => placeValues(() => nativeValue(0)));
  const visiblePlace = useRef<PlaceId | null>(null);
  const menuLitOpacity = useRef(
    Object.fromEntries(MENU.map((item) => [item.id, nativeValue(0)])) as Record<SignMenuId, Animated.Value>
  ).current;
  // 화면에 그려 둔 인사·짧은 말 말풍선의 글. 다시 그리기가 밀려 글이 지금 말과 다르면 그 말풍선을 보이지 않는다.
  const renderedLine = useRef("");
  const lastSent = useRef(new Map<Animated.Value, number>()).current;
  // 네이티브 쪽 값은 그림만 옮기고 화면 구조(누르기 자리를 재는 곳)는 그대로 둔다. 말풍선 자리가 멈추면 한 번 다시 그려
  // 말풍선 버튼을 누르는 자리가 실제 자리와 맞게 한다(누른 채 손가락이 살짝 움직여도 눌림이 취소되지 않게).
  // 서 있거나 앉아 있을 때도 머리가 숨 쉬듯 1~2픽셀 오르내리므로, 마지막으로 다시 그린 자리에서 4픽셀 넘게 옮겨졌을 때만 다시 그린다
  // (눌림이 취소되는 여유 20픽셀보다 충분히 작다).
  // 다시 그리는 것은 말풍선 묶음뿐이다(LobbyBubbles가 이 수를 구독한다)
  const settleStore = useRef(createStore(0)).current;
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settledAt = useRef({ left: Number.NaN, top: Number.NaN });
  const petSettledAt = useRef({ left: Number.NaN, top: Number.NaN });
  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    []
  );
  const send = useCallback(
    (value: Animated.Value, next: number, epsilon: number): boolean => {
      const prev = lastSent.get(value);
      if (prev !== undefined && Math.abs(prev - next) <= epsilon) return false;
      lastSent.set(value, next);
      value.setValue(next);
      return true;
    },
    [lastSent]
  );
  const screenWidthRef = useRef(screenWidth);
  screenWidthRef.current = screenWidth;
  // 장소 이름표 자리도 같은 까닭으로 매 프레임 값만 바꾼다(카메라가 움직여도 화면 전체를 다시 그리지 않는다)
  const labelPos = useRef(placeValues(() => ({ left: nativeValue(0), top: nativeValue(0) }))).current;
  // 옷집에서 선택한 상품의 화면 이름표 자리(그 진열대 textAnchor를 따라간다)
  const productLabelPos = useRef({ left: nativeValue(0), top: nativeValue(0), shown: nativeValue(0) }).current;
  // 라룹이 펫 말풍선 자리(펫 머리 위)와 보임(펫이 숨으면 0). 플레이어 말풍선처럼 자리가 멈추면 한 번 다시 그려 버튼 누르는 자리를 맞춘다
  const petAnchor = useRef({ left: nativeValue(0), top: nativeValue(0), shown: nativeValue(0) }).current;
  const screenHeightRef = useRef(screenHeight);
  screenHeightRef.current = screenHeight;
  // 이름표·말풍선이 가려진 때(꾸미기·로딩 중 등)는 값을 바꾸지 않는다. 다시 보일 때 마지막 자리를 한 번에 보낸다
  const overlayHiddenRef = useRef(false);
  overlayHiddenRef.current = hidden;
  // 마지막으로 받은 자리(가려 둔 동안 못 보낸 값을 다시 보일 때 보내려고 기억한다)
  const lastOverlay = useRef<{
    labels: Partial<Record<PlaceId, { x: number; y: number }>>;
    productLabel: { x: number; y: number } | null;
    bubble: { left: number; top: number } | null;
    pet: { left: number; top: number } | null;
  }>({ labels: {}, productLabel: null, bubble: null, pet: null }).current;
  // 지금 말풍선(장소 안내·인사)이 보이는지. 안 보이는 동안은 자리를 보내지 않고 보일 때 한 번에 보낸다
  const bubbleVisibleRef = useRef(false);
  // 자리가 멈추면 한 번 다시 그리는 타이머는 하나뿐이다(플레이어·펫 말풍선이 함께 쓴다)
  const scheduleSettle = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      const bl = lastSent.get(bubbleLeft);
      const bt = lastSent.get(bubbleTop);
      if (bl !== undefined && bt !== undefined) settledAt.current = { left: bl, top: bt };
      const pl = lastSent.get(petAnchor.left);
      const pt = lastSent.get(petAnchor.top);
      if (pl !== undefined && pt !== undefined) petSettledAt.current = { left: pl, top: pt };
      settleStore.set(settleStore.get() + 1);
    }, 150);
  }, [bubbleLeft, bubbleTop, petAnchor, lastSent, settleStore]);
  const pushBubble = useCallback(
    (left: number, top: number) => {
      const movedLeft = send(bubbleLeft, left, 0.5);
      const movedTop = send(bubbleTop, top, 0.5);
      const moved = movedLeft || movedTop;
      const settled = settledAt.current;
      if (moved && !(Math.abs(left - settled.left) <= 4 && Math.abs(top - settled.top) <= 4)) scheduleSettle();
    },
    [bubbleLeft, bubbleTop, send, scheduleSettle]
  );
  const pushPet = useCallback(
    (left: number, top: number) => {
      const movedLeft = send(petAnchor.left, left, 0.5);
      const movedTop = send(petAnchor.top, top, 0.5);
      const moved = movedLeft || movedTop;
      const settled = petSettledAt.current;
      if (moved && !(Math.abs(left - settled.left) <= 4 && Math.abs(top - settled.top) <= 4)) scheduleSettle();
    },
    [petAnchor, send, scheduleSettle]
  );
  // 이름표는 화면 밖(여유 포함)이면 값을 바꾸지 않는다. 다시 화면 안에 들어오면 그때 보낸다
  const pushLabels = useCallback(
    (labels: Partial<Record<PlaceId, { x: number; y: number }>>, productLabel: { x: number; y: number } | null) => {
      const w = screenWidthRef.current;
      const h = screenHeightRef.current;
      const near = (at: { x: number; y: number }) =>
        at.x > -OVERLAY_OFFSCREEN_MARGIN && at.x < w + OVERLAY_OFFSCREEN_MARGIN && at.y > -OVERLAY_OFFSCREEN_MARGIN && at.y < h + OVERLAY_OFFSCREEN_MARGIN;
      for (const id of Object.keys(labels) as PlaceId[]) {
        const at = labels[id];
        if (!at || !near(at)) continue;
        send(labelPos[id].left, at.x, 0.5);
        send(labelPos[id].top, at.y, 0.5);
      }
      if (productLabel && near(productLabel)) {
        send(productLabelPos.left, productLabel.x, 0.5);
        send(productLabelPos.top, productLabel.y, 0.5);
      }
      send(productLabelPos.shown, productLabel ? 1 : 0, 0);
    },
    [labelPos, productLabelPos, send]
  );
  const onOverlayFrame = useCallback(
    (
      bubble: { x: number; y: number },
      labels: Partial<Record<PlaceId, { x: number; y: number }>>,
      productLabel?: { x: number; y: number } | null,
      petBubble?: { x: number; y: number } | null
    ) => {
      const hidden = overlayHiddenRef.current;
      const left = Math.max(8, Math.min(bubble.x - BUBBLE_WIDTH / 2, screenWidthRef.current - BUBBLE_WIDTH - 8));
      const top = Math.max(120, bubble.y);
      lastOverlay.bubble = { left, top };
      if (!hidden && bubbleVisibleRef.current) pushBubble(left, top);
      // 정지 중에는 카메라 캐시가 같은 labels를 다시 주므로 투영 값이 같으면 건너뛴다
      const nextProduct = productLabel ?? null;
      if (labels !== lastOverlay.labels || nextProduct !== lastOverlay.productLabel) {
        lastOverlay.labels = labels;
        lastOverlay.productLabel = nextProduct;
        if (!hidden) pushLabels(labels, nextProduct);
      }
      if (petBubble) {
        const petLeft = Math.max(8 + BUBBLE_WIDTH / 2, Math.min(petBubble.x, screenWidthRef.current - BUBBLE_WIDTH / 2 - 8));
        const petTop = Math.max(120, petBubble.y);
        lastOverlay.pet = { left: petLeft, top: petTop };
        if (!hidden) pushPet(petLeft, petTop);
      } else {
        lastOverlay.pet = null;
      }
      send(petAnchor.shown, petBubble ? 1 : 0, 0);
    },
    [lastOverlay, pushBubble, pushLabels, pushPet, petAnchor, send]
  );
  // 가려져 있다가 다시 보일 때, 가려 둔 동안 못 보낸 이름표·말풍선 자리를 한 번에 보낸다
  const overlayHidden = hidden;
  useLayoutEffect(() => {
    if (overlayHidden) return;
    pushLabels(lastOverlay.labels, lastOverlay.productLabel);
    if (lastOverlay.bubble && bubbleVisibleRef.current) pushBubble(lastOverlay.bubble.left, lastOverlay.bubble.top);
    if (lastOverlay.pet) pushPet(lastOverlay.pet.left, lastOverlay.pet.top);
  }, [overlayHidden, lastOverlay, pushLabels, pushBubble, pushPet]);

  /** 스냅숏대로 장소 안내 말풍선·인사 말풍선·메뉴 강조의 보임을 네이티브 쪽에서 바로 바꾼다. */
  const applyOverlay = useCallback(
    (snap: LobbySnapshot) => {
      const place = snap.place;
      if (place !== visiblePlace.current) {
        if (visiblePlace.current !== null) send(placeOpacity[visiblePlace.current], 0, 0);
        if (place !== null) send(placeOpacity[place], 1, 0);
        visiblePlace.current = place;
      }
      const lineShown = place === null && snap.bubbleText !== "" && snap.bubbleText === renderedLine.current;
      // 새 대사를 그릴 때까지 앞 대사를 가린다. 대사가 끝나면 마지막 글은 퇴장 전환이 거둔다.
      send(bubbleOpacity, !snap.bubbleText || lineShown || place !== null ? 1 : 0, 0);
      // 말풍선이 보이기 시작하면 보이지 않는 동안 못 보낸 자리를 바로 보낸다
      const bubbleVisible = place !== null || lineShown;
      const becameVisible = bubbleVisible && !bubbleVisibleRef.current;
      bubbleVisibleRef.current = bubbleVisible;
      if (becameVisible && lastOverlay.bubble && !overlayHiddenRef.current) pushBubble(lastOverlay.bubble.left, lastOverlay.bubble.top);
      const lit = place ? MENU_FOR_MARK[place] ?? null : null;
      for (const item of MENU) send(menuLitOpacity[item.id], lit === item.id ? 1 : 0, 0);
    },
    [send, placeOpacity, bubbleOpacity, menuLitOpacity, lastOverlay, pushBubble]
  );
  return {
    bubbleLeft,
    bubbleTop,
    bubbleOpacity,
    placeOpacity,
    menuLitOpacity,
    renderedLine,
    settleStore,
    labelPos,
    productLabelPos,
    petAnchor,
    onOverlayFrame,
    applyOverlay
  };
}
