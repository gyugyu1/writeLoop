import { memo, useEffect, useState } from "react";
import { Image, View, type StyleProp, type ViewStyle } from "react-native";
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
  /** true면 마지막 장 뒤에 첫 장부터 계속 반복한다(불꽃). 기본은 한 번 재생하고 첫 장에서 쉰다(얼굴). */
  loop?: boolean;
}

/**
 * 원래 프레임 간격으로 재생한다. 그림은 지금 장 하나만 마운트하고 다음 장을 넘길 때만 타이머를 예약한다.
 * loop가 꺼져 있으면 한 번 재생하고 첫 장에서 쉬며(타이머 없음), 켜져 있으면 playing인 동안 계속 반복한다.
 */
function FlipBook({ frames, width, height, playing, style, testID, resizeMode = "contain", loop = false }: FlipBookProps) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    if (!playing || frames.length < 2) return;
    let current = 0;
    let timer: ReturnType<typeof setTimeout>;
    function advance() {
      current += 1;
      if (current === frames.length) {
        setIndex(0);
        if (!loop) return;
        current = 0;
        timer = setTimeout(advance, frames[0].ms);
        return;
      }
      setIndex(current);
      timer = setTimeout(advance, frames[current].ms);
    }
    timer = setTimeout(advance, frames[0].ms);
    return () => clearTimeout(timer);
  }, [frames, playing, loop]);

  const frame = frames[playing ? index : 0] ?? frames[0];
  return (
    <View pointerEvents="none" style={[{ width, height }, style]} testID={testID}>
      {frame && <Image accessible={false} source={frame.source} fadeDuration={0} resizeMode={resizeMode} style={{ width, height }} />}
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
