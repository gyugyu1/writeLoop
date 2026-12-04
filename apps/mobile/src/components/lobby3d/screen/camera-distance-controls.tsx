import { Pressable, Text, View } from "react-native";
import { HudMenuHeading } from "@/components/lobby-hud/hud-menu";
import SimpleSlider from "@/components/lobby3d/simple-slider";
import { VIEW_WIDTH_DEFAULT, VIEW_WIDTH_MAX, VIEW_WIDTH_MIN, clampViewWidth } from "@/lib/lobby3d/engine";
import { resetLobbyViewWidth, saveLobbyViewWidth } from "@/lib/lobby3d/view-storage";
import { type Store, type CameraDistance } from "./types";
import { useStore } from "./store";
import { styles } from "./styles";
import { HUD_ICONS } from "./constants";

export function CameraDistanceControls({ store, onClose }: { store: Store<CameraDistance>; onClose?: () => void }) {
  const { viewWidth } = useStore(store);
  // 슬라이더는 왼쪽이 멀리(넓게 보임), 오른쪽이 가까이다.
  const closeness = VIEW_WIDTH_MAX + VIEW_WIDTH_MIN - viewWidth;
  const percent = Math.round(((closeness - VIEW_WIDTH_MIN) / (VIEW_WIDTH_MAX - VIEW_WIDTH_MIN)) * 100);
  const valueText = `${percent}%`;
  const applyWidth = (next: number) => {
    const current = store.get();
    if (next !== current.viewWidth || current.editViewWidth !== null) {
      store.set({ viewWidth: next, editViewWidth: null });
    }
  };
  const changeDistance = (value: number) => {
    const next = clampViewWidth(VIEW_WIDTH_MAX + VIEW_WIDTH_MIN - value);
    applyWidth(next);
    void saveLobbyViewWidth(next);
  };
  const resetDistance = () => {
    applyWidth(VIEW_WIDTH_DEFAULT);
    void resetLobbyViewWidth();
  };
  const slider = (
    <SimpleSlider
      testID="lobby3d-zoom-slider"
      label="카메라 거리"
      value={closeness}
      min={VIEW_WIDTH_MIN}
      max={VIEW_WIDTH_MAX}
      step={0.1}
      valueText={valueText}
      onChange={changeDistance}
    />
  );

  return onClose ? (
    <>
      <View style={styles.rowBetween}>
        <Text style={styles.popTitle}>카메라 거리</Text>
        <Text style={styles.popValue}>{valueText}</Text>
      </View>
      {slider}
      <View style={styles.rowBetween}>
        <Text style={styles.smallMuted}>멀리</Text>
        <Text style={styles.smallMuted}>가까이</Text>
      </View>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={[styles.popButton, styles.popGhost]} onPress={resetDistance}>
          <Text style={styles.popGhostText}>기본값</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={[styles.popButton, styles.popSolid]} onPress={onClose}>
          <Text style={styles.popSolidText}>닫기</Text>
        </Pressable>
      </View>
    </>
  ) : (
    <>
      <HudMenuHeading icon={HUD_ICONS.camera} label="카메라 거리" value={valueText} />
      <View style={styles.hudSlider}>
        {slider}
        <View style={styles.rowBetween}>
          <Text style={styles.smallMuted}>멀리</Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={resetDistance}>
            <Text style={styles.hudResetText}>기본값</Text>
          </Pressable>
          <Text style={styles.smallMuted}>가까이</Text>
        </View>
      </View>
    </>
  );
}
