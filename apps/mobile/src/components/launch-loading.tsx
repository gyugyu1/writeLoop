import { createContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View, useAnimatedValue } from "react-native";
import { currentLaunchMessage, launchLoadingMessageIntervalMs, nextLaunchMessage } from "@/components/launch-loading-messages";
import { useHudIdleMotion, useReduceMotion } from "./lobby-hud/use-hud-motion";
import { fontFamilyFor } from "@/theme/fonts";
import { colors } from "@/theme/loop-card";

// 루트가 네이티브 스플래시를 닫고 파일 로더를 등록한 뒤 3D 화면을 열 수 있다.
export type LobbyStartup = { preloadVillageModels?: () => void };
export const LobbyStartupReady = createContext<LobbyStartup | null>({});

export function afterNextPaint(work: () => void) {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(work);
  });
  return () => cancelAnimationFrame(frame);
}

const logoSize = 292;
const launchCream = "#F7F1E8";
const brandLogo = require("../../assets/images/brand-splash.png");
const trackWidth = 112;
const segmentWidth = 38;

type LaunchLoadingProps = {
  continueMessage?: boolean;
  ready?: boolean;
  onRetry?: () => void;
};

export default function LaunchLoading({ continueMessage = false, ready = false, onRetry }: LaunchLoadingProps) {
  const progress = useAnimatedValue(0);
  const reduceMotion = useReduceMotion();
  const motionEnabled = useHudIdleMotion(false, reduceMotion);
  useEffect(() => {
    if (ready) return;
    if (!motionEnabled) {
      progress.setValue(0);
      return;
    }
    const animation = Animated.loop(Animated.timing(progress, {
      toValue: 1,
      duration: 1500,
      easing: Easing.inOut(Easing.sin),
      isInteraction: false,
      useNativeDriver: true
    }));
    animation.start();
    return () => animation.stop();
  }, [progress, motionEnabled, ready]);

  // 마운트 때 문구 하나를 고르고, 로딩이 이어지면 일정 간격으로 직전과 다른 문구로 바꾼다
  const [message, setMessage] = useState(() => continueMessage ? currentLaunchMessage() : nextLaunchMessage());
  const messageRef = useRef(message);
  const messageOpacity = useAnimatedValue(1);
  useEffect(() => {
    if (ready) return;
    let fade: Animated.CompositeAnimation | undefined;
    let fadeTimer: ReturnType<typeof setTimeout>;
    const fadeTo = (toValue: number, duration: number) => {
      fade?.stop();
      fade = Animated.timing(messageOpacity, { toValue, duration, isInteraction: false, useNativeDriver: true });
      fade.start();
    };
    const fadeBeforeSwap = () => {
      if (!reduceMotion) fadeTimer = setTimeout(() => fadeTo(0, 160), launchLoadingMessageIntervalMs - 160);
    };
    fadeBeforeSwap();
    const timer = setInterval(() => {
      const next = nextLaunchMessage(messageRef.current);
      messageRef.current = next;
      setMessage(next);
      if (!reduceMotion) {
        messageOpacity.setValue(0);
        fadeTo(1, 240);
        fadeBeforeSwap();
      }
    }, launchLoadingMessageIntervalMs);
    return () => {
      clearTimeout(fadeTimer);
      clearInterval(timer);
      fade?.stop();
      messageOpacity.setValue(1);
    };
  }, [messageOpacity, reduceMotion, ready]);

  const translateY = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -3, 0] });
  const translateX = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, trackWidth - segmentWidth, 0]
  });
  return (
    <View style={styles.screen}>
      <View style={styles.logoBox}>
        {motionEnabled ? (
          <Animated.Image source={brandLogo} resizeMode="contain" style={[styles.logo, { transform: [{ translateY }] }]} />
        ) : (
          <Image source={brandLogo} resizeMode="contain" style={styles.logo} />
        )}
        <View accessible accessibilityRole="progressbar" accessibilityLabel="불러오는 중" style={styles.track}>
          <Animated.View style={[styles.segment, { transform: [{ translateX }] }]} />
        </View>
        <Animated.Text numberOfLines={2} style={[styles.message, { opacity: messageOpacity }]}>{message}</Animated.Text>
      </View>
      {onRetry && (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
          <Text style={styles.retryText}>다시 시도</Text>
        </Pressable>
      )}
    </View>
  );
}

/** 첫 방의 준비 완료 신호 뒤에도 크림 화면을 유지한 채 3D 위에서 걷어 낸다. */
export function RoomLaunchCover({ ready, reduceMotion, onRetry }: {
  ready: boolean; reduceMotion: boolean; onRetry?: () => void;
}) {
  const opacity = useAnimatedValue(1);
  const [dismissed, setDismissed] = useState(ready);
  useLayoutEffect(() => {
    if (dismissed || !ready) {
      opacity.setValue(1);
      return;
    }
    if (reduceMotion) {
      setDismissed(true);
      return;
    }
    let active = true;
    const fade = Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true, isInteraction: false });
    fade.start(({ finished }) => { if (active && finished) setDismissed(true); });
    return () => {
      active = false;
      fade.stop();
    };
  }, [dismissed, ready, reduceMotion, opacity]);
  if (ready && dismissed) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity, backgroundColor: launchCream }]}
      pointerEvents={onRetry ? "box-none" : "none"}
      accessibilityElementsHidden={ready}
      importantForAccessibility={ready ? "no-hide-descendants" : "auto"}
      testID="room-launch-cover"
    >
      <LaunchLoading continueMessage ready={ready} onRetry={onRetry} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: launchCream },
  logoBox: { width: logoSize, height: logoSize, alignItems: "center" },
  logo: { width: "100%", height: "100%" },
  track: {
    // 정사각형 원본의 아래 1/4은 투명하다. 보이는 로고 바로 아래에 둔다.
    position: "absolute", top: "75%", marginTop: 18, width: trackWidth, height: 4,
    borderRadius: 2, backgroundColor: colors.sunken, overflow: "hidden"
  },
  // 문구는 로딩바 아래에 절대 위치로 두고 높이를 두 줄 몫으로 고정해, 문구 길이가 바뀌어도 로고·로딩바가 움직이지 않는다
  message: {
    position: "absolute", top: "75%", marginTop: 38, left: 0, right: 0, height: 40,
    textAlign: "center", fontSize: 14, lineHeight: 20, fontFamily: fontFamilyFor("500"), color: colors.inkSoft
  },
  retry: {
    position: "absolute", top: "50%", marginTop: logoSize / 4 + 82, minHeight: 48, justifyContent: "center",
    paddingHorizontal: 20, borderRadius: 24, borderWidth: 2, borderColor: colors.line, backgroundColor: colors.panel
  },
  retryText: { fontFamily: fontFamilyFor("700"), fontSize: 16, color: colors.ink },
  segment: { width: segmentWidth, height: "100%", borderRadius: 2, backgroundColor: colors.inkSoft }
});
