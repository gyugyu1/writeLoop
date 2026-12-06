import { StyleSheet, View } from "react-native";
import type { HouseStyleSlot } from "@/lib/types/house-upgrade";
import { colors, lineWidth } from "@/theme/loop-card";

// 스타일 견본(작은 네모): 3D 방·마을 집에 칠하는 색과 같은 값을 코드로 그린다. 그림 파일은 쓰지 않는다.
// 외관은 기본 스타일이 모델 원래 색(지붕 빨강·외벽 크림·문 초록)이고, 벽지·바닥재는 방 그림(textures.ts)의 대표 색과 무늬를 따른다.

type Pattern = "stripe" | "dots" | "leaf" | "flower" | "check" | "herringbone" | "plank";

interface SwatchLook {
  base: string;
  accent?: string;
  pattern?: Pattern;
}

const LOOKS: Readonly<Record<string, SwatchLook>> = {
  "roof-basic": { base: "#C8452F" },
  "roof-terracotta": { base: "#B8562E" },
  "roof-sage": { base: "#8FA77E" },
  "roof-slate": { base: "#5E6B7A" },
  "wall-basic": { base: "#F4E7D0" },
  "wall-cream": { base: "#F3E7CF" },
  "wall-cedar": { base: "#B07A4E" },
  "wall-brick": { base: "#A5503E" },
  "door-basic": { base: "#4E8A45" },
  "door-blue": { base: "#4E7DB5" },
  "door-oak": { base: "#A87443" },
  "door-arch": { base: "#6E4A33" },
  "wallpaper-basic": { base: "#F4E6CF", accent: "#E9D5B5", pattern: "stripe" },
  "wallpaper-linen": { base: "#EEE4D2", accent: "#E2D6C0", pattern: "dots" },
  "wallpaper-stripe": { base: "#F3E2C2", accent: "#D8B086", pattern: "stripe" },
  "wallpaper-leaf": { base: "#CDDBBA", accent: "#93B07A", pattern: "leaf" },
  "wallpaper-garden": { base: "#F6E0D6", accent: "#E3958A", pattern: "flower" },
  "floor-basic": { base: "#DC9C62", accent: "#C58853", pattern: "plank" },
  "floor-pine": { base: "#ECC992", accent: "#D9B27A", pattern: "plank" },
  "floor-maple": { base: "#C47B4B", accent: "#AE6A3F", pattern: "plank" },
  "floor-tile": { base: "#F1E6CF", accent: "#9FB68F", pattern: "check" },
  "floor-herringbone": { base: "#C99262", accent: "#A9764C", pattern: "herringbone" }
};

const FALLBACK: SwatchLook = { base: colors.sunken };

const SIZE = 56;

/** 스타일 하나의 견본. 장식이라 화면 읽기에서는 감춘다(이름은 옆 글이 읽는다). */
export default function StyleSwatch({ styleId, slot }: { styleId: string; slot: HouseStyleSlot }) {
  const look = LOOKS[styleId] ?? FALLBACK;
  const accent = look.accent ?? look.base;
  return (
    <View
      testID={`swatch-${styleId}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, slot === "door" && styles.door, { backgroundColor: look.base }]}
    >
      {look.pattern === "stripe" ? (
        <View style={styles.row}>
          {[0, 1, 2, 3].map((index) => (
            <View key={index} style={[styles.stripe, { backgroundColor: index % 2 === 0 ? accent : "transparent" }]} />
          ))}
        </View>
      ) : null}
      {look.pattern === "dots" ? (
        <View style={styles.dotGrid}>
          {Array.from({ length: 9 }, (_, index) => (
            <View key={index} style={[styles.dot, { backgroundColor: accent }]} />
          ))}
        </View>
      ) : null}
      {look.pattern === "leaf" || look.pattern === "flower" ? (
        <View style={styles.dotGrid}>
          {Array.from({ length: 4 }, (_, index) => (
            <View key={index} style={[look.pattern === "leaf" ? styles.leaf : styles.flower, { backgroundColor: accent }]} />
          ))}
        </View>
      ) : null}
      {look.pattern === "check" ? (
        <View style={styles.checkGrid}>
          {Array.from({ length: 16 }, (_, index) => (
            <View key={index} style={[styles.cell, { backgroundColor: (Math.floor(index / 4) + index) % 2 === 0 ? accent : "transparent" }]} />
          ))}
        </View>
      ) : null}
      {look.pattern === "plank" ? (
        <View style={styles.planks}>
          {[0, 1, 2, 3].map((index) => (
            <View key={index} style={[styles.plank, { backgroundColor: accent }]} />
          ))}
        </View>
      ) : null}
      {look.pattern === "herringbone" ? (
        <View style={styles.checkGrid}>
          {Array.from({ length: 16 }, (_, index) => (
            <View key={index} style={[styles.cell, { backgroundColor: (Math.floor(index / 4) + index) % 2 === 0 ? accent : "transparent", transform: [{ rotate: index % 2 === 0 ? "20deg" : "-20deg" }] }]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: SIZE, height: SIZE, borderRadius: 12, borderWidth: lineWidth, borderColor: colors.line, overflow: "hidden" },
  door: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  row: { flex: 1, flexDirection: "row" },
  stripe: { flex: 1 },
  dotGrid: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-around", padding: 4 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  leaf: { width: 14, height: 7, borderRadius: 7, transform: [{ rotate: "-35deg" }] },
  flower: { width: 12, height: 12, borderRadius: 6 },
  checkGrid: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "25%", height: "25%" },
  planks: { flex: 1, justifyContent: "space-around" },
  plank: { height: 2 }
});
