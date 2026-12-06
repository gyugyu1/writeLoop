import { memo } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { activatedBuffCount, buffPillAccessibilityLabel } from "@/lib/furniture-buffs";
import type { FurnitureBuff } from "@/lib/types/furniture-interactions";
import { fontFamilyFor } from "@/theme/fonts";
import { HUD_MAX_FONT_SCALE } from "./hud-text";

// 내 방 로비 연속 칩 밑 왼쪽, 작은 룹 잔액 알약 아래에 서는 '오늘의 가구 버프' 알약. 오늘 켠 버프 개수(N/4)만 아담하게 보이고,
// 누르면 '오늘의 가구 버프' 시트가 열린다. 크림 알약·2px 진갈색 선·WriteLoop Sans는 잔액 알약과 같다(DESIGN.md 로비 HUD).
// 눈에 보이는 높이는 작지만 누르는 자리는 hitSlop으로 48dp를 채운다.

const LINE = "#3D1B0F";
const INK = "#2B1810";
const FURNITURE_BUFF_PILL_HEIGHT = 30;
// 누르는 자리를 48dp로 채우는 hitSlop(위아래 (48 - 30) / 2, 좌우는 알약 폭이 48보다 넓어 같은 값을 쓴다)
const HIT_SLOP = (48 - FURNITURE_BUFF_PILL_HEIGHT) / 2;

interface FurnitureBuffPillProps {
  buffs: readonly FurnitureBuff[];
  onPress: () => void;
}

function FurnitureBuffPill({ buffs, onPress }: FurnitureBuffPillProps) {
  const count = activatedBuffCount(buffs);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={buffPillAccessibilityLabel(buffs)}
      onPress={onPress}
      hitSlop={HIT_SLOP}
      style={({ pressed }) => [styles.pill, count > 0 && styles.pillOn, pressed && styles.pressed]}
      testID="furniture-buff-pill"
    >
      <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.text} numberOfLines={1}>
        {`가구 버프 ${count}/${buffs.length}`}
      </Text>
    </Pressable>
  );
}

export default memo(FurnitureBuffPill);

const styles = StyleSheet.create({
  pill: {
    height: FURNITURE_BUFF_PILL_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: FURNITURE_BUFF_PILL_HEIGHT / 2,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFF3DC",
    shadowColor: "#000000",
    shadowOpacity: 0.4,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4
  },
  // 하나라도 켜져 있으면 크림이 한 단계 진해진다(색만이 아니라 N/4 숫자로도 구별된다)
  pillOn: { backgroundColor: "#FFE2C2" },
  pressed: { transform: [{ scale: 0.97 }] },
  text: { fontSize: 13, lineHeight: 18, fontFamily: fontFamilyFor("700"), color: INK }
});
