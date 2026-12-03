import { createContext, useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, StyleSheet, View, useAnimatedValue } from "react-native";
import { launchLoadingMessageIntervalMs, nextLaunchMessage } from "@/components/launch-loading-messages";
import { fontFamilyFor } from "@/theme/fonts";
import { colors } from "@/theme/loop-card";

// 루트가 네이티브 스플래시를 닫고 파일 로더를 등록한 뒤 3D 화면을 열 수 있다.
export const LobbyStartupReady = createContext(true);

export function afterNextPaint(work: () => void) {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(work);
  });
  return () => cancelAnimationFrame(frame);
}

const logoSize = 292;
const trackWidth = 112;
const segmentWidth = 38;

export default function LaunchLoading() {
  const progress = useAnimatedValue(0);
  useEffect(() => {
    const animation = Animated.loop(Animated.timing(progress, {
      toValue: 1,
      duration: 1500,
      easing: Easing.inOut(Easing.sin),
      isInteraction: false,
      useNativeDriver: true
    }));
    animation.start();
    return () => animation.stop();
  }, [progress]);

  // 마운트 때 문구 하나를 고르고, 로딩이 이어지면 일정 간격으로 직전과 다른 문구로 바꾼다
  const [message, setMessage] = useState(() => nextLaunchMessage());
  const messageRef = useRef(message);
  const messageOpacity = useAnimatedValue(1);
  useEffect(() => {
    const timer = setInterval(() => {
      const next = nextLaunchMessage(messageRef.current);
      messageRef.current = next;
      setMessage(next);
      messageOpacity.setValue(0);
      Animated.timing(messageOpacity, { toValue: 1, duration: 240, isInteraction: false, useNativeDriver: true }).start();
    }, launchLoadingMessageIntervalMs);
    return () => clearInterval(timer);
  }, [messageOpacity]);

  const translateX = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, trackWidth - segmentWidth, 0]
  });
  return (
    <View style={styles.screen}>
      <View style={styles.logoBox}>
        <Image source={require("../../assets/images/brand-splash.png")} resizeMode="contain" style={styles.logo} />
        <View accessible accessibilityRole="progressbar" accessibilityLabel="불러오는 중" style={styles.track}>
          <Animated.View style={[styles.segment, { transform: [{ translateX }] }]} />
        </View>
        <Animated.Text numberOfLines={2} style={[styles.message, { opacity: messageOpacity }]}>{message}</Animated.Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F7F1E8" },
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
  segment: { width: segmentWidth, height: "100%", borderRadius: 2, backgroundColor: colors.inkSoft }
});
