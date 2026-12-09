import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, lineWidth, radius, space, type } from "@/theme/loop-card";

// 화면을 막지 않는 가벼운 알림(토스트). 저장 성공·실패처럼 한 줄로 알리면 되는 일에 Alert 대신 쓴다.
// showToast()는 어디서든 부를 수 있고, 루트 레이아웃에 둔 <ToastHost />가 하나만 그린다(새 토스트가 오면 앞 것을 바꾼다).

export const TOAST_DURATION_MS = 1500;
const FADE_MS = 180;
// 아래 고정 줄(주 버튼 56 + 여백) 위에 뜨게 한다
const BOTTOM_OFFSET = 96;

export type ToastKind = "success" | "error";
export type ToastState = { id: number; message: string; kind: ToastKind; durationMs?: number };

let current: ToastState | null = null;
let nextId = 1;
const listeners = new Set<(toast: ToastState | null) => void>();

function publish(next: ToastState | null) {
  current = next;
  listeners.forEach((listener) => listener(next));
}

/** 토스트를 보인다. 같은 때 하나만 보이고, 1.5초 뒤 저절로 사라진다. 오류는 읽을 시간을 위해 조금 더 둔다. 글이 긴 알림은 durationMs로 보이는 시간을 늘린다 */
export function showToast(message: string, kind: ToastKind = "success", durationMs?: number) {
  if (!message) return;
  publish({ id: nextId++, message, kind, durationMs });
}

/** 보이는 토스트를 바로 치운다(시험·화면 전환용) */
export function clearToast() {
  publish(null);
}

function useToastState() {
  const [toast, setToast] = useState<ToastState | null>(current);
  useEffect(() => {
    setToast(current);
    listeners.add(setToast);
    return () => {
      listeners.delete(setToast);
    };
  }, []);
  return toast;
}

// 시트(Modal)는 별도 네이티브 창에 떠서 루트의 호스트를 가린다. 시트 안에 둔 호스트(inModal)가 떠 있는 동안은 루트 호스트가 쉬어 같은 토스트가 두 번 그려지지 않는다.
let modalHostCount = 0;
const modalHostListeners = new Set<(active: boolean) => void>();

function useModalHostActive(enabled: boolean) {
  const [active, setActive] = useState(modalHostCount > 0);
  useEffect(() => {
    if (!enabled) return undefined;
    setActive(modalHostCount > 0);
    modalHostListeners.add(setActive);
    return () => {
      modalHostListeners.delete(setActive);
    };
  }, [enabled]);
  return active;
}

function useRegisterModalHost(enabled: boolean) {
  const registered = useRef(false);
  useLayoutEffect(() => {
    if (!enabled) return undefined;
    registered.current = true;
    modalHostCount += 1;
    modalHostListeners.forEach((listener) => listener(true));
    return () => {
      registered.current = false;
      modalHostCount -= 1;
      modalHostListeners.forEach((listener) => listener(modalHostCount > 0));
    };
  }, [enabled]);
  return registered;
}

/**
 * 토스트를 그리는 곳. 루트 레이아웃에 하나(아래쪽), 시트(Modal) 안에 하나(inModal, 위쪽이면 대화창·키보드를 가리지 않는다)를 둔다.
 */
export function ToastHost({ inModal = false, placement = "bottom" }: { inModal?: boolean; placement?: "bottom" | "top" }) {
  const modalRegistered = useRegisterModalHost(inModal);
  const covered = useModalHostActive(!inModal);
  const active = inModal || !covered;
  const toast = useToastState();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  // 동작 줄이기 설정을 읽는 중에 토스트 움직임이 다시 시작되지 않도록 ref로 읽는다
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const opacity = useRef(new Animated.Value(0)).current;
  // 페이드로 사라지는 동안에도 글이 남아 있도록 보이는 토스트를 따로 기억한다
  const [shown, setShown] = useState<ToastState | null>(null);

  useEffect(() => {
    // 모달 등록·해제 직후에도 그 시점의 호스트만 알림을 시작하거나 끝낸다
    const ownsToast = () => inModal ? modalRegistered.current : modalHostCount === 0;
    if (!active || !toast || !ownsToast()) {
      setShown(null);
      return undefined;
    }
    setShown(toast);
    opacity.setValue(0);
    // 동작 줄이기여도 짧은 페이드는 남긴다(DESIGN.md). 위치는 움직이지 않는다
    const duration = reduceMotionRef.current ? 120 : FADE_MS;
    const sequence = Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration, useNativeDriver: true }),
      Animated.delay(toast.durationMs ?? (toast.kind === "error" ? TOAST_DURATION_MS + 500 : TOAST_DURATION_MS)),
      Animated.timing(opacity, { toValue: 0, duration, useNativeDriver: true })
    ]);
    let stopped = false;
    sequence.start(({ finished }) => {
      if (finished && !stopped && ownsToast() && current?.id === toast.id) publish(null);
    });
    // 호스트가 바뀌면 새 호스트가 현재 알림의 표시 시간을 다시 센다
    return () => {
      stopped = true;
      sequence.stop();
    };
  }, [active, inModal, modalRegistered, toast, opacity]);

  if (!active || !shown) return null;

  const left = insets.left + space.lg;
  const right = insets.right + space.lg;
  const from = placement === "top" ? -8 : 8;
  const translateY = reduceMotion === false ? opacity.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) : 0;
  const vertical = placement === "top" ? { top: Math.max(insets.top, space.lg) + space.md } : { bottom: Math.max(insets.bottom, space.lg) + BOTTOM_OFFSET };
  return (
    <View pointerEvents="none" style={[styles.layer, { left, right, ...vertical }]}>
      <Animated.View
        style={[styles.toast, shown.kind === "error" && styles.toastError, { maxWidth: Math.max(0, Math.min(420, width - left - right)), opacity, transform: [{ translateY }] }]}
        accessible
        accessibilityRole={shown.kind === "error" ? "alert" : "text"}
        accessibilityLiveRegion="polite"
        testID="toast"
      >
        <Text style={[styles.text, shown.kind === "error" && styles.textError]}>{shown.message}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    alignItems: "center",
    zIndex: 4,
    elevation: 4
  },
  toast: {
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  toastError: { borderColor: colors.removed },
  text: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700"), textAlign: "center" },
  textError: { color: colors.removed }
});
