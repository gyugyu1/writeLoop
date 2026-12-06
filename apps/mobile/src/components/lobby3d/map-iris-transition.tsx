import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useHudIdleMotion } from "@/components/lobby-hud/use-hud-motion";
import { isMirrorRoom } from "@/lib/lobby3d/resident-interiors";
import { isNeighborHouse } from "@/lib/lobby3d/neighbor-house";
import type { LobbyArea } from "@/lib/lobby3d/engine";
import type { VillageData } from "@/lib/lobby3d/village";
import { fontFamilyFor } from "@/theme/fonts";

/**
 * 맵 이동(방↔마을↔가게) 라룹이 얼굴 조리개 전환.
 * 이동을 시작하면 화면 가장자리에서 중앙으로 라룹이 얼굴 모양 구멍이 오므라들고(IRIS_CLOSE_MS), 새 맵이 준비되면 작은 라룹이 얼굴에서 화면 밖으로 펼쳐진다(IRIS_OPEN_MS).
 * 덮개 색은 시작 화면(`launch-loading.tsx`)과 같은 따뜻한 크림 `#F7F1E8`이고, 오래 기다릴 때만 목적지 문구를 DESIGN.md 잉크 `#2B1810`으로 보이며 점 3개가 은은하게 튄다.
 * 새 패키지 없이 react-native의 Animated(네이티브 드라이버)만 쓴다. 구멍이 뚫린 역마스크 이미지(`map-iris-laroop-mask.png`) 하나를 scale로 키우고 줄이고,
 * 이미지 바깥은 4방향 크림 날개가 같은 진행값에서 보간한 translate로 이미지 테두리 안쪽에 겹쳐 따라가므로 어느 크기에서도 화면 바깥이나 이음새에 틈이 없다.
 * "동작 줄이기"면 조리개 대신 짧은 페이드로 덮고, 문구는 점 없이 정적으로 보인다.
 */
export const IRIS_COVER_COLOR = "#F7F1E8";
export const IRIS_TEXT_COLOR = "#2B1810";
export const IRIS_CLOSE_MS = 270;
export const IRIS_OPEN_MS = 290;
export const IRIS_FADE_MS = 120;
/** 완전히 닫힌 뒤 이만큼 넘게 기다릴 때만 목적지 문구·로더를 보인다(캐시된 빠른 이동에서 번쩍이지 않게). */
export const IRIS_LOADER_DELAY_MS = 200;
export const IRIS_COVER_TEST_ID = "map-iris-cover";
export const IRIS_MASK_TEST_ID = "map-iris-mask";
export const IRIS_SOLID_TEST_ID = "map-iris-solid";
export const IRIS_WING_TEST_IDS = ["map-iris-wing-top", "map-iris-wing-bottom", "map-iris-wing-left", "map-iris-wing-right"] as const;
/** 점 3개가 한 바퀴 튀는 시간(ms). */
export const IRIS_DOTS_CYCLE_MS = 900;
const laroopMask = require("../../../assets/images/map-iris-laroop-mask.png");

/** 역마스크 이미지(1024×1024)에서 중심으로부터 구멍까지 가장 가까운 거리(귀 사이 오목한 곳)의 한 변 대비 비율. */
export const INSC_RADIUS_RATIO = 0.225;
/** 날개 안쪽 끝이 서는 위치(이미지 한 변 대비 반쪽 길이). 불투명 테두리 구간(구멍 최외곽 0.352 ~ 이미지 끝 0.5) 안이라 이음새가 보이지 않는다. */
export const EDGE_HALF_RATIO = 0.46;
/** 화면 모서리 밖까지 열고도 남는 여유 비율. */
const OPEN_MARGIN = 1.06;
/** 가장 작게 닫힌 scale. 이때 구멍은 몇 px이라 크림 채움 판이 덮는다. */
const MIN_SCALE = 0.02;
/** 닫힌 쪽 끝에서 이 진행값부터 크림 채움 판이 나타나 점 하나 남지 않게 한다. */
const SOLID_FROM = 0.96;
/** 날개 두께·길이(이미지 한 변 대비). 화면 한 변의 절반보다 넉넉히 두껍고, 화면 한 변보다 넉넉히 길다. */
const WING_THICKNESS_RATIO = 1;
const WING_LENGTH_RATIO = 2;
/** 진행 0.5의 scale을 열린 scale의 이 비율로 둬, 큰 구간은 빠르게 지나고 얼굴 크기 근처에서 오래 머문다. */
const MID_SCALE_RATIO = 0.3;

export type IrisGeometry = {
  /** 이미지(스텐실) 한 변. 화면 긴 변. */
  baseSize: number;
  /** scale 1일 때 날개 안쪽 끝의 이미지 중심으로부터 거리. */
  edgeHalf: number;
  /** 열렸을 때 scale: 귀 사이 가장 오목한 곳까지 화면 모서리 밖으로 열린다. */
  maxScale: number;
  /** 닫혔을 때 scale. */
  minScale: number;
  /** 진행 0.5일 때 scale. */
  midScale: number;
};

/** 화면 크기에서 역마스크 이미지 크기와 scale 범위를 구한다. */
export function irisGeometry(width: number, height: number): IrisGeometry {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const baseSize = Math.max(w, h);
  const maxScale = (Math.hypot(w, h) / 2 / (baseSize * INSC_RADIUS_RATIO)) * OPEN_MARGIN;
  return { baseSize, edgeHalf: baseSize * EDGE_HALF_RATIO, maxScale, minScale: MIN_SCALE, midScale: maxScale * MID_SCALE_RATIO };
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
 * 이징: 닫힘은 out(cubic)이라 큰 구간을 빠르게 지나 라룹이 얼굴 크기에서 감속하며 닫히고, 열림은 in(cubic)이라 작은 라룹이 얼굴에서 시작해 시원하게 펼쳐진다.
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
        else run(iris, 0, IRIS_OPEN_MS, Easing.in(Easing.cubic), done);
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
  if (next === "interiorShop") return "인테리어 공방에 들어가는 중…";
  if (isNeighborHouse(next)) {
    const label = villageData?.places[next]?.label;
    return label ? `${label}에 들어가는 중…` : IRIS_DEFAULT_TEXT;
  }
  return IRIS_DEFAULT_TEXT;
}

const DOT_COUNT = 3;
const DOT_STEP = 0.2;

/** 목적지 문구와 점 3개 바운스. 오래 기다릴 때만 부드럽게 나타난다. 동작 줄이기면 점 없이 문구만 정적으로 보인다. */
function IrisLoader({ text, reduceMotion }: { text: string; reduceMotion: boolean }) {
  const appear = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const bounce = useRef(new Animated.Value(0)).current;
  const motion = useHudIdleMotion(false, reduceMotion);
  useEffect(() => {
    const animation = Animated.timing(appear, { toValue: 1, duration: reduceMotion ? IRIS_FADE_MS : 180, isInteraction: false, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [appear, reduceMotion]);
  useEffect(() => {
    if (!motion) {
      bounce.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(bounce, { toValue: 1, duration: IRIS_DOTS_CYCLE_MS, easing: Easing.linear, isInteraction: false, useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [bounce, motion]);
  return (
    <Animated.View style={[styles.loader, { opacity: appear }]} accessibilityLiveRegion="polite">
      <Text style={styles.text}>{text}</Text>
      {reduceMotion ? null : (
        <View style={styles.dots} accessible={false}>
          {Array.from({ length: DOT_COUNT }, (_, index) => {
            const start = index * DOT_STEP;
            const translateY = bounce.interpolate({
              inputRange: [0, start, start + DOT_STEP, start + DOT_STEP * 2, 1],
              outputRange: [0, 0, -6, 0, 0],
              extrapolate: "clamp"
            });
            return <Animated.View key={index} testID={`map-iris-dot-${index}`} style={[styles.dot, { transform: [{ translateY }] }]} />;
          })}
        </View>
      )}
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
  const iris = controller.iris;
  const { baseSize, edgeHalf, maxScale, minScale, midScale } = useMemo(() => irisGeometry(size.width, size.height), [size.width, size.height]);
  const halfThickness = (baseSize * WING_THICKNESS_RATIO) / 2;
  const length = baseSize * WING_LENGTH_RATIO;
  const centerX = size.width / 2;
  const centerY = size.height / 2;
  const { scale, outward, inward, solidOpacity } = useMemo(() => {
    const inputRange = [0, 0.5, 1];
    const scales = [maxScale, midScale, minScale];
    // 날개 중심이 이미지 중심에서 떨어진 거리: 안쪽 끝(edgeHalf × scale)에서 두께의 절반 바깥. scale과 같은 진행값에서 보간해 틈이 없다.
    const distances = scales.map((value) => edgeHalf * value + halfThickness);
    return {
      scale: iris.interpolate({ inputRange, outputRange: scales }),
      outward: iris.interpolate({ inputRange, outputRange: distances }),
      inward: iris.interpolate({ inputRange, outputRange: distances.map((value) => -value) }),
      solidOpacity: iris.interpolate({ inputRange: [0, SOLID_FROM, 1], outputRange: [0, 0, 1], extrapolate: "clamp" })
    };
  }, [iris, maxScale, midScale, minScale, edgeHalf, halfThickness]);
  const horizontal = { width: length, height: halfThickness * 2, left: centerX - length / 2, top: centerY - halfThickness };
  const vertical = { width: halfThickness * 2, height: length, left: centerX - halfThickness, top: centerY - length / 2 };
  return (
    <View
      testID={IRIS_COVER_TEST_ID}
      pointerEvents={active ? "auto" : "none"}
      onLayout={onLayout}
      accessibilityElementsHidden={!loadingText}
      importantForAccessibility={loadingText ? "auto" : "no-hide-descendants"}
      style={styles.root}
    >
      <Animated.View testID={IRIS_WING_TEST_IDS[0]} pointerEvents="none" style={[styles.wing, horizontal, { transform: [{ translateY: inward }] }]} />
      <Animated.View testID={IRIS_WING_TEST_IDS[1]} pointerEvents="none" style={[styles.wing, horizontal, { transform: [{ translateY: outward }] }]} />
      <Animated.View testID={IRIS_WING_TEST_IDS[2]} pointerEvents="none" style={[styles.wing, vertical, { transform: [{ translateX: inward }] }]} />
      <Animated.View testID={IRIS_WING_TEST_IDS[3]} pointerEvents="none" style={[styles.wing, vertical, { transform: [{ translateX: outward }] }]} />
      <Animated.Image
        testID={IRIS_MASK_TEST_ID}
        source={laroopMask}
        resizeMode="stretch"
        accessible={false}
        style={[
          styles.mask,
          { width: baseSize, height: baseSize, left: centerX - baseSize / 2, top: centerY - baseSize / 2, transform: [{ scale }] }
        ]}
      />
      <Animated.View testID={IRIS_SOLID_TEST_ID} pointerEvents="none" style={[styles.solid, { opacity: solidOpacity }]} />
      <Animated.View pointerEvents="none" style={[styles.solid, { opacity: controller.fade }]} />
      {loadingText ? <IrisLoader text={loadingText} reduceMotion={reduceMotion} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  wing: { position: "absolute", backgroundColor: IRIS_COVER_COLOR },
  mask: { position: "absolute" },
  solid: { ...StyleSheet.absoluteFillObject, backgroundColor: IRIS_COVER_COLOR },
  loader: { alignItems: "center", gap: 10 },
  text: { fontSize: 14, fontFamily: fontFamilyFor("600"), color: IRIS_TEXT_COLOR },
  dots: { flexDirection: "row", gap: 6, height: 14, alignItems: "flex-end" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: IRIS_TEXT_COLOR, opacity: 0.55 }
});
