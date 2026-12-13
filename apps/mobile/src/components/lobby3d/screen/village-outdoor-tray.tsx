import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { OUTDOOR_PROP_CATALOG, type OutdoorPropId } from "@/lib/lobby3d/outdoor-prop-catalog";
import {
  OUTDOOR_EDIT_CATEGORIES,
  outdoorEditCategoryOf,
  outdoorInventoryOf,
  type OutdoorEditCategory,
  type OutdoorPocketCounts
} from "@/lib/lobby3d/village-outdoor-edit";
import { fontFamilyFor } from "@/theme/fonts";
import { ACCENT, LINE, OUTDOOR_POCKET_SHOP_HINT } from "./constants";

// 마을 소지품 UI(동물의 숲 방식): 소지품 시트(분류 칩·소품 카드 ×N), 꺼내 든 소품의 확인 막대, 놓인 소품의 작은 동작 막대.

const CATEGORY_LABEL: Record<Exclude<OutdoorEditCategory, "all">, string> = Object.fromEntries(
  OUTDOOR_EDIT_CATEGORIES.filter((c) => c.id !== "all").map((c) => [c.id, c.label])
) as Record<Exclude<OutdoorEditCategory, "all">, string>;

/** 소지품 시트: 분류 칩과 소품 카드(이름 + ×남은 개수, 0개는 흐리게 막는다). */
export function VillagePocketSheet({
  counts,
  placedCount,
  limit,
  bottomInset,
  shopHint = false,
  onPick,
  onClose
}: {
  counts: OutdoorPocketCounts;
  placedCount: number;
  limit: number;
  bottomInset: number;
  /** 가진 소품이 없는 로그인 계정에 어디서 구하는지 알린다. */
  shopHint?: boolean;
  onPick: (part: OutdoorPropId) => void;
  onClose: () => void;
}) {
  const [category, setCategory] = useState<OutdoorEditCategory>("all");
  const items = useMemo(() => outdoorInventoryOf(category), [category]);

  return (
    <View accessibilityLabel="소지품" testID="outdoor-pocket-sheet" style={[styles.sheet, { paddingBottom: bottomInset + 12 }]}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>소지품</Text>
        <Text style={styles.subtitle}>
          마을 소품 {placedCount}/{limit}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="소지품 닫기" testID="outdoor-pocket-close" style={styles.pill} onPress={onClose}>
          <Text style={styles.pillText}>닫기</Text>
        </Pressable>
      </View>

      {shopHint ? (
        <Text testID="outdoor-pocket-shop-hint" style={styles.hint}>
          {OUTDOOR_POCKET_SHOP_HINT}
        </Text>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {OUTDOOR_EDIT_CATEGORIES.map((chip) => {
          const active = chip.id === category;
          return (
            <Pressable
              key={chip.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              testID={`outdoor-category-${chip.id}`}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setCategory(chip.id)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{chip.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cardRow}>
        {items.map((part) => {
          const meta = OUTDOOR_PROP_CATALOG[part];
          const count = counts[part] ?? 0;
          const empty = count <= 0;
          const groupLabel = CATEGORY_LABEL[outdoorEditCategoryOf(part)];
          return (
            <Pressable
              key={part}
              accessibilityRole="button"
              accessibilityLabel={`${meta.labelKo} ${count}개, ${groupLabel}`}
              accessibilityState={{ disabled: empty }}
              disabled={empty}
              testID={`outdoor-prop-${part}`}
              style={[styles.card, empty && styles.cardEmpty]}
              onPress={() => onPick(part)}
            >
              <View style={styles.cardBadge}>
                <Text style={styles.cardBadgeText}>{groupLabel}</Text>
              </View>
              <Text style={styles.cardName} numberOfLines={2}>
                {meta.labelKo}
              </Text>
              <Text testID={`outdoor-count-${part}`} style={styles.cardCount}>
                ×{count}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** 꺼내 든 소품의 확인 막대: [이름] · ↻ 방향 · ✓ 여기에 놓기 · 취소. */
export function VillageHoldBar({
  part,
  valid,
  bottomInset,
  onRotate,
  onConfirm,
  onCancel
}: {
  part: OutdoorPropId;
  valid: boolean;
  bottomInset: number;
  onRotate: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <View testID="outdoor-hold-bar" style={[styles.bar, { marginBottom: bottomInset + 12 }]}>
      <Text style={styles.barName} numberOfLines={1}>
        {OUTDOOR_PROP_CATALOG[part].labelKo}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="방향" testID="outdoor-rotate-button" style={styles.pill} onPress={onRotate}>
        <Text style={styles.pillText}>↻ 방향</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="여기에 놓기"
        accessibilityState={{ disabled: !valid }}
        testID="outdoor-confirm-button"
        style={[styles.pill, styles.confirmPill, !valid && styles.pillDim]}
        onPress={onConfirm}
      >
        <Text style={[styles.pillText, styles.confirmText]}>✓ 여기에 놓기</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="취소" testID="outdoor-cancel-button" style={styles.pill} onPress={onCancel}>
        <Text style={styles.pillText}>취소</Text>
      </Pressable>
    </View>
  );
}

/** 놓인 내 소품의 작은 동작 막대: [이름] · ↻ 돌리기 · 🎒 줍기 · 닫기. */
export function VillagePropActionBar({
  part,
  bottomInset,
  onRotate,
  onPickUp,
  onClose
}: {
  part: OutdoorPropId;
  bottomInset: number;
  onRotate: () => void;
  onPickUp: () => void;
  onClose: () => void;
}) {
  return (
    <View testID="outdoor-action-bar" style={[styles.bar, { marginBottom: bottomInset + 12 }]}>
      <Text style={styles.barName} numberOfLines={1}>
        {OUTDOOR_PROP_CATALOG[part].labelKo}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="돌리기" testID="outdoor-prop-rotate-button" style={styles.pill} onPress={onRotate}>
        <Text style={styles.pillText}>↻ 돌리기</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="줍기" testID="outdoor-pickup-button" style={styles.pill} onPress={onPickUp}>
        <Text style={styles.pillText}>🎒 줍기</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="닫기" testID="outdoor-action-close" style={styles.pill} onPress={onClose}>
        <Text style={styles.pillText}>닫기</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingTop: 12,
    paddingHorizontal: 12,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    gap: 8
  },
  hint: {
    fontSize: 13,
    fontFamily: fontFamilyFor("600"),
    color: "#8A5A3B"
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  title: {
    fontSize: 16,
    fontFamily: fontFamilyFor("700"),
    color: "#2B1810"
  },
  subtitle: {
    flex: 1,
    fontSize: 12,
    fontFamily: fontFamilyFor("600"),
    color: "#6B4C36"
  },
  bar: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 6,
    marginHorizontal: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF"
  },
  barName: {
    maxWidth: 120,
    fontSize: 13.5,
    fontFamily: fontFamilyFor("700"),
    color: "#2B1810"
  },
  pill: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center"
  },
  confirmPill: {
    backgroundColor: ACCENT
  },
  pillDim: {
    opacity: 0.45
  },
  pillText: {
    fontSize: 12.5,
    fontFamily: fontFamilyFor("700"),
    color: "#2B1810"
  },
  confirmText: {
    color: "#FFFFFF"
  },
  chipRow: {
    gap: 6
  },
  chip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "#D8C6B6",
    backgroundColor: "#FAF4EE",
    justifyContent: "center",
    alignItems: "center"
  },
  chipActive: {
    borderColor: LINE,
    backgroundColor: "#FFE8CF"
  },
  chipText: {
    fontSize: 12.5,
    fontFamily: fontFamilyFor("600"),
    color: "#6B4C36"
  },
  chipTextActive: {
    fontFamily: fontFamilyFor("700"),
    color: "#2B1810"
  },
  cardRow: {
    gap: 8
  },
  card: {
    width: 84,
    minHeight: 84,
    paddingHorizontal: 6,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFF7EE",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4
  },
  cardEmpty: {
    opacity: 0.4
  },
  cardBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#F3E1CC"
  },
  cardBadgeText: {
    fontSize: 10.5,
    fontFamily: fontFamilyFor("700"),
    color: "#7A4216"
  },
  cardName: {
    fontSize: 12,
    lineHeight: 15,
    fontFamily: fontFamilyFor("700"),
    color: "#2B1810",
    textAlign: "center"
  },
  cardCount: {
    fontSize: 12,
    fontFamily: fontFamilyFor("700"),
    color: "#7A4216"
  }
});
