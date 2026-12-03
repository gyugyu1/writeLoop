import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { LOBBY_HUD_ART, WOOD } from "./hud-art";

// 로비 오른쪽 세로줄의 둥근 나무 버튼. 아이콘만 그리고 이름은 화면 읽기(accessibilityLabel)로만 준다(2026-11-30 사용자 결정). 누르면 면이 3pt 내려가고, 메뉴가 열린 동안은 active 모양(노란 테두리)이다.

type SymbolName = ComponentProps<typeof SymbolView>["name"];

/** 버튼 그림 크기(pt). 아래 5pt는 입술이다. */
export const HUD_ROUND_WIDTH = 50;
export const HUD_ROUND_HEIGHT = 55;
const FACE = 50;
const PRESS_DROP = 3;
/** 세로줄 한 칸의 높이(세로줄 간격 계산용). 이름 글자가 없어 버튼 그림 높이와 같다 */
export const HUD_ROUND_SLOT_HEIGHT = HUD_ROUND_HEIGHT;

interface HudRoundButtonProps {
  label: string;
  icon: SymbolName;
  active: boolean;
  onPress: () => void;
  testID?: string;
  /** 새 알림 점(우체통의 미개봉 엽서). 이름은 label에 함께 적어 화면 읽기로도 알린다 */
  badge?: boolean;
}

function RoundPlate({ pressed, active }: { pressed: boolean; active: boolean }) {
  const art = active ? LOBBY_HUD_ART.roundActive : pressed ? LOBBY_HUD_ART.roundPressed : LOBBY_HUD_ART.round;
  if (art) return <Image source={art} style={styles.art} />;
  const down = pressed || active;
  return (
    <>
      <View style={[styles.lip, down && styles.lipDown]} />
      <View style={[styles.face, down && { top: PRESS_DROP }]}>
        <View style={styles.faceShine} />
      </View>
      {active ? <View style={[styles.glow, { top: PRESS_DROP - 5 }]} /> : null}
    </>
  );
}

export default function HudRoundButton({ label, icon, active, onPress, testID, badge = false }: HudRoundButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: active }}
      onPress={onPress}
      hitSlop={4}
      style={styles.root}
      testID={testID}
    >
      {({ pressed }) => (
        <View style={styles.plate}>
          <RoundPlate pressed={pressed} active={active} />
          <View pointerEvents="none" style={[styles.iconBox, (pressed || active) && { top: PRESS_DROP }]}>
            <SymbolView name={icon} size={24} weight="bold" tintColor={WOOD.iconOnWood} />
          </View>
          {badge ? <View pointerEvents="none" testID={testID ? `${testID}-badge` : undefined} style={styles.badge} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { width: HUD_ROUND_WIDTH + 6, alignItems: "center" },
  plate: { width: HUD_ROUND_WIDTH, height: HUD_ROUND_HEIGHT },
  art: { position: "absolute", left: 0, top: 0, width: HUD_ROUND_WIDTH, height: HUD_ROUND_HEIGHT },
  lip: {
    position: "absolute",
    left: 0,
    top: 5,
    width: FACE,
    height: FACE,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: WOOD.line,
    backgroundColor: WOOD.lip
  },
  lipDown: { top: 3 },
  face: {
    position: "absolute",
    left: 0,
    top: 0,
    width: FACE,
    height: FACE,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: WOOD.line,
    backgroundColor: WOOD.light,
    overflow: "hidden"
  },
  faceShine: { position: "absolute", left: 0, right: 0, top: 0, height: 4, backgroundColor: "rgba(255, 235, 200, 0.45)" },
  glow: { position: "absolute", left: -5, width: FACE + 10, height: FACE + 10, borderRadius: 18, borderWidth: 3, borderColor: WOOD.glow },
  badge: { position: "absolute", top: -2, right: -2, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: WOOD.line, backgroundColor: "#E5483A" },
  iconBox: { position: "absolute", left: 0, top: 0, width: FACE, height: FACE, alignItems: "center", justifyContent: "center" }
});
