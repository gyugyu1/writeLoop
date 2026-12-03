import { SymbolView } from "expo-symbols";
import { type ComponentProps, type ReactNode } from "react";
import { Animated, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useOverlayTransition } from "./use-overlay-transition";
import { type } from "@/theme/loop-card";
import { LOBBY_HUD_ART, WOOD } from "./hud-art";

// 둥근 버튼 옆에 뜨는 크림 판(진갈색 테두리, 버튼 쪽 꼬리). 바깥(어두운 막)을 누르면 닫힌다.
// 막과 판을 따로 두어, 로비가 둘 사이에 둥근 버튼 줄을 그려 열린 버튼이 막 위로 보이게 한다.

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const LINE = "#3D1B0F";
const CREAM = "#FFF6E6";
const INK = "#2B1810";
const MUTE = "#76563E";
const SEPARATOR = "#E6D3B8";
/** 판 위 끝에서 꼬리 가운데까지(pt). 둥근 버튼 면의 가운데와 맞춘다. */
const TAIL_Y = 25;

export function HudMenuBackdrop({ onClose }: { onClose: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="메뉴 닫기"
      onPress={onClose}
      style={[StyleSheet.absoluteFill, styles.backdrop]}
      testID="lobby-hud-menu-backdrop"
    />
  );
}

interface HudMenuPanelProps {
  /** 판 이름(화면 읽기용) */
  label: string;
  /** 판 위 끝(화면 위에서, pt). 둥근 버튼 위 끝과 맞춘다 */
  top: number;
  /** 화면 오른쪽에서 판 오른쪽 끝까지(pt). 둥근 버튼 줄 왼쪽에 붙인다 */
  right: number;
  width: number;
  reduceMotion: boolean;
  visible: boolean;
  children: ReactNode;
}

export function HudMenuPanel({ label, top, right, width, reduceMotion, visible, children }: HudMenuPanelProps) {
  const { shown, progress: pop } = useOverlayTransition(visible ? true : null, reduceMotion, 200);
  if (!shown) return null;
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] });
  return (
    <Animated.View
      accessibilityLabel={label}
      pointerEvents={visible ? "auto" : "none"}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      style={[styles.panel, { top, right, width, transform: [{ scale }] }]}
      testID="lobby-hud-menu"
    >
      <View pointerEvents="none" style={styles.tail} />
      {children}
    </Animated.View>
  );
}

function MenuTile({ icon }: { icon: SymbolName }) {
  return (
    <View style={styles.tile}>
      {LOBBY_HUD_ART.menuTile ? <Image source={LOBBY_HUD_ART.menuTile} style={styles.tileArt} /> : <View style={styles.tilePlain} />}
      <SymbolView name={icon} size={18} weight="bold" tintColor={WOOD.iconOnWood} />
    </View>
  );
}

export function HudMenuRow({ icon, label, sub, accessibilityHint, onPress }: { icon: SymbolName; label: string; sub?: string | null; accessibilityHint?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint ?? sub ?? undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <MenuTile icon={icon} />
      <View style={styles.rowText}>
        <Text style={styles.rowLabel} numberOfLines={1}>
          {label}
        </Text>
        {sub ? (
          <Text style={styles.rowSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** 켜기/끄기 한 줄. 누르면 바뀐다(화면 읽기에는 스위치로 읽힌다). */
export function HudMenuSwitchRow({ icon, label, value, onChange }: { icon: SymbolName; label: string; value: boolean; onChange: (next: boolean) => void }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <MenuTile icon={icon} />
      <Text style={[styles.rowLabel, styles.rowText]} numberOfLines={1}>
        {label}
      </Text>
      <View style={[styles.track, value && styles.trackOn]}>
        <Text style={[styles.trackText, value && styles.trackTextOn]}>{value ? "켜짐" : "꺼짐"}</Text>
        <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
      </View>
    </Pressable>
  );
}

export function HudMenuSeparator() {
  return <View style={styles.separator} />;
}

/** 판 안의 작은 머리(아이콘 칸과 이름, 오른쪽 값). 슬라이더 같은 조절을 그 아래에 둔다. */
export function HudMenuHeading({ icon, label, value }: { icon: SymbolName; label: string; value?: string }) {
  return (
    <View style={styles.heading}>
      <MenuTile icon={icon} />
      <Text style={[styles.rowLabel, styles.rowText]} numberOfLines={1}>
        {label}
      </Text>
      {value ? <Text style={styles.headingValue}>{value}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0, 0, 0, 0.38)" },
  panel: {
    position: "absolute",
    padding: 6,
    borderRadius: 18,
    borderWidth: 2.5,
    borderColor: LINE,
    backgroundColor: CREAM,
    shadowColor: "#000000",
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12
  },
  tail: {
    position: "absolute",
    right: -8.5,
    top: TAIL_Y - 7,
    width: 14,
    height: 14,
    backgroundColor: CREAM,
    borderRightWidth: 2.5,
    borderTopWidth: 2.5,
    borderColor: LINE,
    transform: [{ rotate: "45deg" }]
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingHorizontal: 10, borderRadius: 12 },
  rowPressed: { backgroundColor: "#FFE2C2" },
  rowText: { flex: 1, minWidth: 0 },
  rowLabel: { ...type.button, fontSize: 15, lineHeight: 20, color: INK },
  rowSub: { ...type.caption, fontSize: 12, lineHeight: 16, color: MUTE },
  tile: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  tileArt: { position: "absolute", left: 0, top: 0, width: 32, height: 32 },
  tilePlain: { position: "absolute", left: 0, top: 0, width: 32, height: 32, borderRadius: 10, borderWidth: 2, borderColor: LINE, backgroundColor: WOOD.light },
  separator: { height: 1, backgroundColor: SEPARATOR, marginVertical: 4, marginHorizontal: 8 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingHorizontal: 10 },
  headingValue: { ...type.label, color: MUTE },
  track: {
    width: 64,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#E6D3B8",
    justifyContent: "center"
  },
  // 켬은 잉크 채움(주황은 지금 할 일에만. DESIGN.md The One Orange Rule)
  trackOn: { backgroundColor: INK },
  trackText: { ...type.caption, fontSize: 11, lineHeight: 14, color: MUTE, position: "absolute", right: 8 },
  trackTextOn: { color: CREAM, right: undefined, left: 8 },
  knob: { position: "absolute", top: 2, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: LINE, backgroundColor: CREAM },
  knobOn: { right: 2 },
  knobOff: { left: 2 }
});
