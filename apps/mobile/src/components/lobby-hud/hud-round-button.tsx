import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { type } from "@/theme/loop-card";
import { LOBBY_HUD_ART, WOOD } from "./hud-art";

// 로비 오른쪽 세로줄의 둥근 나무 버튼(아래 작은 이름). 누르면 면이 3pt 내려가고, 메뉴가 열린 동안은 active 모양(노란 테두리)이다.

type SymbolName = ComponentProps<typeof SymbolView>["name"];

/** 버튼 그림 크기(pt). 아래 5pt는 입술이다. */
export const HUD_ROUND_WIDTH = 50;
export const HUD_ROUND_HEIGHT = 55;
const FACE = 50;
const PRESS_DROP = 3;
/** 버튼과 아래 이름까지 한 칸의 높이(세로줄 간격 계산용) */
export const HUD_ROUND_SLOT_HEIGHT = HUD_ROUND_HEIGHT + 21;

interface HudRoundButtonProps {
  label: string;
  icon: SymbolName;
  active: boolean;
  onPress: () => void;
  testID?: string;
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

export default function HudRoundButton({ label, icon, active, onPress, testID }: HudRoundButtonProps) {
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
        <>
          <View style={styles.plate}>
            <RoundPlate pressed={pressed} active={active} />
            <View pointerEvents="none" style={[styles.iconBox, (pressed || active) && { top: PRESS_DROP }]}>
              <SymbolView name={icon} size={24} weight="bold" tintColor={WOOD.iconOnWood} />
            </View>
          </View>
          <Text style={styles.label} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { width: HUD_ROUND_WIDTH + 6, alignItems: "center", gap: 5 },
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
  iconBox: { position: "absolute", left: 0, top: 0, width: FACE, height: FACE, alignItems: "center", justifyContent: "center" },
  label: {
    ...type.caption,
    fontSize: 11,
    lineHeight: 14,
    color: WOOD.labelOnWood,
    textShadowColor: "#000000",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3
  }
});
