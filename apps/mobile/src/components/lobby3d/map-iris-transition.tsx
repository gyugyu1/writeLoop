import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useHudIdleMotion } from "@/components/lobby-hud/use-hud-motion";
import { isMirrorRoom } from "@/lib/lobby3d/resident-interiors";
import { isNeighborHouse } from "@/lib/lobby3d/neighbor-house";
import type { LobbyArea } from "@/lib/lobby3d/engine";
import type { VillageData } from "@/lib/lobby3d/village";
import { fontFamilyFor } from "@/theme/fonts";

/**
 * 맵 이동(방↔마을↔가게) 원형 조리개 전환.
 * 이동을 시작하면 화면 밖에서 중앙으로 둥근 구멍이 닫히고(IRIS_CLOSE_MS), 새 맵이 준비되면 중앙에서 화면 밖으로 열린다(IRIS_OPEN_MS).
 * 덮개 색은 시작 화면(`launch-loading.tsx`)과 같은 따뜻한 크림 `#F7F1E8`이고, 기다리는 동안 가운데에 WriteLoop 로고(`brand-splash.png`)가 작아졌다 커졌다 하며 그 아래 목적지 문구를 DESIGN.md 잉크 `#2B1810`으로 보인다.
 * 새 패키지 없이 react-native의 Animated(네이티브 드라이버)만 쓴다: 지름이 큰 둥근 테두리 판 하나를 scale로 키우고 줄여 구멍을 만든다.
 * "동작 줄이기"면 조리개 대신 짧은 페이드로 덮고, 로고는 움직이지 않는다.
 */
export const IRIS_COVER_COLOR = "#F7F1E8";
export const IRIS_TEXT_COLOR = "#2B1810";
/** 로고가 작아졌다 커지는 범위와 한 방향 시간(ms). */
export const IRIS_LOGO_SCALE_MIN = 0.9;
export const IRIS_LOGO_SCALE_MAX = 1.05;
export const IRIS_LOGO_PULSE_MS = 700;
const brandLogo = require("../../../assets/images/brand-splash.png");
const LOGO_SIZE = 168;
export const IRIS_CLOSE_MS = 240;
export const IRIS_OPEN_MS = 260;
export const IRIS_FADE_MS = 120;
/** 완전히 닫힌 뒤 이만큼 넘게 기다릴 때만 목적지 문구·로더를 보인다(캐시된 빠른 이동에서 번쩍이지 않게). */
export const IRIS_LOADER_DELAY_MS = 200;
export const IRIS_COVER_TEST_ID = "map-iris-cover";

/** 테두리 판의 한 변(px)과 구멍 반지름(px). 구멍 지름은 scale에 비례해 커지고, 바깥 반지름(= 한 변의 절반)은 구멍의 125배다. */
const RING_SIZE = 1000;
const RING_HOLE = 4;
/** 닫힌 쪽 끝에서 구멍이 이 값보다 작아지면 같은 색의 판을 겹쳐 점 하나 남지 않게 한다. */
const SOLID_FROM = 0.985;
/** 화면 모서리까지 닿고도 남는 여유 비율(안티앨리어싱·반올림 틈 방지). */
const MARGIN = 1.04;

export type IrisGeometry = {
  /** 열렸을 때 구멍의 반지름(화면 모서리 밖). */
  openRadius: number;
  /** 닫혔을 때 구멍의 반지름(거의 0). 바깥 테두리가 화면 모서리까지 덮는 크기에서 정한다. */
  closedRadius: number;
  /** progress 0(열림)·1(닫힘)일 때 판의 scale. */
  openScale: number;
  closedScale: number;
};

/** 화면 크기에서 조리개 구멍의 반지름과 판의 scale 범위를 구한다. */
export function irisGeometry(width: number, height: number): IrisGeometry {
  const corner = Math.hypot(Math.max(1, width), Math.max(1, height)) / 2;
  const openRadius = corner * MARGIN;
  const closedScale = (corner * MARGIN) / (RING_SIZE / 2);
  return { openRadius, closedRadius: RING_HOLE * closedScale, openScale: openRadius / RING_HOLE, closedScale };
}

type Mode = "iris" | "fade";

export type IrisController = {
  /** 조리개 진행: 0 열림, 1 닫힘. */
  iris: Animated.Value;
  /** 동작 줄이기 페이드 진행: 0 투명, 1 덮음. */
  fade: Animated.Value;
  /** 닫는다. 끝나면 done. 이미 닫는 중이면 앞 움직임을 멈추고 이어 닫는다. */
  close: (reduceMotion: boolean, done?: () => void) => void;
  /** 연다. 끝나면 done. */
  open: (reduceMotion: boolean, done?: () => void) => void;
  /** 닫힌 채로 둔다(새 맵을 기다리는 동안). */
  hold: (reduceMotion: boolean) => void;
  /** 움직임 없이 바로 연다(끊김 없이 정리할 때). */
  reset: () => void;
};

/**
 * 조리개 진행값과 그 움직임을 다룬다. 움직임은 하나만 돌고(새 close·open·reset이 앞 것을 멈춘다), 화면이 사라지면 멈춘다.
 * 멈춘 움직임의 끝 콜백은 부르지 않는다(Animated가 finished=false로 끝내므로 거른다) — 연속 이동·취소 때 옛 콜백이 새 전환을 건드리지 못한다.
 */
export function useIrisController(): IrisController {
  const iris = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const running = useRef<Animated.CompositeAnimation | null>(null);
  const stop = useCallback(() => {
    running.current?.stop();
    running.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  return useMemo<IrisController>(() => {
    const run = (value: Animated.Value, toValue: number, duration: number, easing: (t: number) => number, done?: () => void) => {
      stop();
      const animation = Animated.timing(value, { toValue, duration, easing, isInteraction: false, useNativeDriver: true });
      running.current = animation;
      animation.start(({ finished }) => {
        if (running.current === animation) running.current = null;
        if (finished) done?.();
      });
    };
    return {
      iris,
      fade,
      close(reduceMotion, done) {
        if (reduceMotion) {
          iris.setValue(0);
          run(fade, 1, IRIS_FADE_MS, Easing.linear, done);
        } else {
          fade.setValue(0);
          run(iris, 1, IRIS_CLOSE_MS, Easing.out(Easing.cubic), done);
        }
      },
      open(reduceMotion, done) {
        const mode: Mode = reduceMotion ? "fade" : "iris";
        // 닫을 때와 다른 방식(그 사이 동작 줄이기가 바뀐 때)이면 남은 쪽을 바로 지운다
        (mode === "fade" ? iris : fade).setValue(0);
        if (mode === "fade") run(fade, 0, IRIS_FADE_MS, Easing.linear, done);
        else run(iris, 0, IRIS_OPEN_MS, Easing.inOut(Easing.cubic), done);
      },
      hold(reduceMotion) {
        stop();
        (reduceMotion ? fade : iris).setValue(1);
        (reduceMotion ? iris : fade).setValue(0);
      },
      reset() {
        stop();
        iris.setValue(0);
        fade.setValue(0);
      }
    };
  }, [iris, fade, stop]);
}

/** 이동 대상에 맞는 문구(닫혀 기다릴 때). 대상을 모르면 기본 문구. */
export const IRIS_DEFAULT_TEXT = "이동하는 중…";
export function travelLoadingTextOf(next: LobbyArea | null | undefined, villageData?: VillageData): string {
  if (!next) return IRIS_DEFAULT_TEXT;
  if (next === "village") return "마을로 나가는 중…";
  if (next === "room") return "내 방으로 돌아가는 중…";
  if (next === "shop") return "가구점에 들어가는 중…";
  if (next === "clothing1" || next === "clothing2") return "옷집에 들어가는 중…";
  if (isMirrorRoom(next)) return next === "hairSalon" ? "미용실에 들어가는 중…" : "메이크업 숍에 들어가는 중…";
  if (isNeighborHouse(next)) {
    const label = villageData?.places[next]?.label;
    return label ? `${label}에 들어가는 중…` : IRIS_DEFAULT_TEXT;
  }
  return IRIS_DEFAULT_TEXT;
}

/** 작아졌다 커지는 WriteLoop 로고와 목적지 문구. 오래 기다릴 때만 부드럽게 나타난다. */
function IrisLoader({ text, reduceMotion }: { text: string; reduceMotion: boolean }) {
  const appear = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const motion = useHudIdleMotion(false, reduceMotion);
  useEffect(() => {
    // 동작 줄이기면 짧은 페이드만(로고는 정적)
    const animation = Animated.timing(appear, { toValue: 1, duration: reduceMotion ? IRIS_FADE_MS : 180, isInteraction: false, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [appear, reduceMotion]);
  useEffect(() => {
    if (!motion) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: IRIS_LOGO_PULSE_MS, easing: Easing.inOut(Easing.sin), isInteraction: false, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: IRIS_LOGO_PULSE_MS, easing: Easing.inOut(Easing.sin), isInteraction: false, useNativeDriver: true })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, motion]);
  const logoScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [IRIS_LOGO_SCALE_MIN, IRIS_LOGO_SCALE_MAX] });
  return (
    <Animated.View style={[styles.loader, { opacity: appear }]} accessibilityLiveRegion="polite">
      <Animated.Image
        testID="map-iris-logo"
        source={brandLogo}
        resizeMode="contain"
        accessible={false}
        style={[styles.logo, motion ? { transform: [{ scale: logoScale }] } : null]}
      />
      <Text style={styles.text}>{text}</Text>
    </Animated.View>
  );
}

type MapIrisTransitionProps = {
  controller: IrisController;
  /** 이동 중인지. 이동 중이면 누르기를 막고(전환 중 터치 차단), 아니면 아래로 통과시킨다. */
  active: boolean;
  /** 닫혀 기다릴 때 보이는 목적지 문구. null이면 로더 없음. */
  loadingText: string | null;
  reduceMotion: boolean;
};

/** 로비 맨 위에 덮이는 조리개. 가려진 뒤에는 로더 문구를 접근성 문구로 읽게 한다. */
export default function MapIrisTransition({ controller, active, loadingText, reduceMotion }: MapIrisTransitionProps) {
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => (current.width === width && current.height === height || width <= 0 || height <= 0 ? current : { width, height }));
  }, []);
  const geometry = useMemo(() => irisGeometry(size.width, size.height), [size.width, size.height]);
  const scale = controller.iris.interpolate({ inputRange: [0, 1], outputRange: [geometry.openScale, geometry.closedScale] });
  const solidOpacity = useMemo(
    () => controller.iris.interpolate({ inputRange: [0, SOLID_FROM, 1], outputRange: [0, 0, 1], extrapolate: "clamp" }),
    [controller.iris]
  );
  return (
    <View
      testID={IRIS_COVER_TEST_ID}
      pointerEvents={active ? "auto" : "none"}
      onLayout={onLayout}
      accessibilityElementsHidden={!loadingText}
      importantForAccessibility={loadingText ? "auto" : "no-hide-descendants"}
      style={styles.root}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          { left: size.width / 2 - RING_SIZE / 2, top: size.height / 2 - RING_SIZE / 2, transform: [{ scale }] }
        ]}
      />
      <Animated.View pointerEvents="none" style={[styles.solid, { opacity: solidOpacity }]} />
      <Animated.View pointerEvents="none" style={[styles.solid, { opacity: controller.fade }]} />
      {loadingText ? <IrisLoader text={loadingText} reduceMotion={reduceMotion} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  ring: {
    position: "absolute",
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_SIZE / 2 - RING_HOLE,
    borderColor: IRIS_COVER_COLOR,
    backgroundColor: "transparent"
  },
  solid: { ...StyleSheet.absoluteFillObject, backgroundColor: IRIS_COVER_COLOR },
  loader: { alignItems: "center" },
  // 정사각형 원본의 아래 1/4은 투명하다. 문구를 보이는 로고 바로 아래에 붙인다.
  logo: { width: LOGO_SIZE, height: LOGO_SIZE, marginBottom: -LOGO_SIZE / 4 + 12 },
  text: { fontSize: 14, fontFamily: fontFamilyFor("600"), color: IRIS_TEXT_COLOR }
});
