import { memo, useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { FlipFrame } from "./streak-art";

interface FlipBookProps {
  frames: readonly FlipFrame[];
  width: number;
  height: number;
  /** false면 첫 장에 멈춘다(동작 줄이기, 화면이 안 보일 때) */
  playing: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** 그림을 칸에 맞추는 방법. 기본은 비율을 지키는 contain, 불꽃처럼 칸 폭에 늘려 맞출 때는 stretch */
  resizeMode?: "contain" | "stretch";
}

/** 넘길 때 장 사이 경계(ms). 앞 장이 사라지고 다음 장이 나타나는 사이를 거의 없게 한다. */
const EDGE_MS = 0.5;

/**
 * 그림 넘기기. 장을 모두 겹쳐 두고 시간 값 하나(네이티브 쪽에서 돈다)로 지금 장만 보이게 한다.
 * 새 네이티브 모듈 없이, 장마다 다시 그리지 않아 3D 로비의 JS 프레임을 쓰지 않는다.
 */
function FlipBook({ frames, width, height, playing, style, testID, resizeMode = "contain" }: FlipBookProps) {
  const time = useRef(new Animated.Value(0)).current;
  const total = useMemo(() => frames.reduce((sum, frame) => sum + frame.ms, 0), [frames]);
  const opacities = useMemo(() => {
    let start = 0;
    return frames.map((frame, index) => {
      const end = start + frame.ms;
      const range =
        frames.length === 1
          ? null
          : index === 0
            ? time.interpolate({ inputRange: [0, end - EDGE_MS, end], outputRange: [1, 1, 0], extrapolate: "clamp" })
            : index === frames.length - 1
              ? time.interpolate({ inputRange: [start - EDGE_MS, start, total], outputRange: [0, 1, 1], extrapolate: "clamp" })
              : time.interpolate({ inputRange: [start - EDGE_MS, start, end - EDGE_MS, end], outputRange: [0, 1, 1, 0], extrapolate: "clamp" });
      start = end;
      return range;
    });
  }, [frames, time, total]);

  useEffect(() => {
    time.setValue(0);
    if (!playing || frames.length < 2) return undefined;
    const loop = Animated.loop(
      Animated.timing(time, { toValue: total, duration: total, easing: Easing.linear, useNativeDriver: true })
    );
    loop.start();
    return () => {
      loop.stop();
      time.setValue(0);
    };
  }, [playing, frames, time, total]);

  return (
    <View pointerEvents="none" style={[{ width, height }, style]} testID={testID}>
      {frames.map((frame, index) => (
        <Animated.Image
          key={index}
          source={frame.source}
          resizeMode={resizeMode}
          style={[StyleSheet.absoluteFill, { width, height, opacity: opacities[index] ?? 1 }]}
        />
      ))}
    </View>
  );
}

export default memo(FlipBook);

/** 한 장짜리 그림(졸린 얼굴처럼 넘기지 않는 것). */
export function StillFrame({ frame, width, height, style }: { frame: FlipFrame["source"]; width: number; height: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" style={[{ width, height }, style]}>
      <Image source={frame} resizeMode="contain" style={{ width, height }} />
    </View>
  );
}
