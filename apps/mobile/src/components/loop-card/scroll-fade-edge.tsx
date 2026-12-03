import { useCallback, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

/**
 * 가로 스크롤 줄의 오른쪽 가장자리 흐림(2026-12-03). 오른쪽에 더 볼 것이 있을 때만 바탕색이 점점 짙어지는 띠를 겹쳐
 * 끝이 잘려 보이게 한다. 새 패키지(그라데이션) 없이 폭이 좁은 띠를 겹쳐 만든다. 눌림은 아래 칩으로 그대로 통과한다.
 * 바탕색(색 값 r, g, b)은 이 띠가 놓인 줄의 바탕과 같아야 한다.
 */
const BAND_ALPHAS = [0.15, 0.35, 0.6, 0.85];
const BAND_WIDTH = 7;
/** 끝까지 읽었다고 볼 남은 거리(dp) */
const END_SLACK = 4;

export function useHorizontalOverflow() {
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [offsetX, setOffsetX] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setViewportWidth(event.nativeEvent.layout.width);
  }, []);
  const onContentSizeChange = useCallback((width: number) => {
    setContentWidth(width);
  }, []);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setOffsetX(event.nativeEvent.contentOffset.x);
  }, []);
  const hasMoreRight = viewportWidth > 0 && contentWidth - viewportWidth - offsetX > END_SLACK;
  return { hasMoreRight, onLayout, onContentSizeChange, onScroll };
}

export function ScrollFadeEdge({ visible, rgb }: { visible: boolean; rgb: [number, number, number] }) {
  if (!visible) {
    return null;
  }
  return (
    <View testID="scroll-fade-edge" pointerEvents="none" style={styles.edge} accessible={false}>
      {BAND_ALPHAS.map((alpha) => (
        <View
          key={alpha}
          style={{ width: BAND_WIDTH, backgroundColor: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})` }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: "absolute", top: 0, right: 0, bottom: 0, flexDirection: "row" }
});
