import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { OUTDOOR_PROP_CATALOG, type OutdoorPropId } from "@/lib/lobby3d/outdoor-prop-catalog";
import {
  OUTDOOR_EDIT_CATEGORIES,
  outdoorEditCategoryOf,
  outdoorInventoryOf,
  type OutdoorEditCategory
} from "@/lib/lobby3d/village-outdoor-edit";
import { fontFamilyFor } from "@/theme/fonts";
import { ACCENT, LINE } from "./constants";
import type { OutdoorEditView } from "./use-village-outdoor-edit";

const CATEGORY_LABEL: Record<Exclude<OutdoorEditCategory, "all">, string> = {
  floor: "바닥",
  border: "경계",
  seat: "좌석",
  living: "생활",
  nature: "자연"
};

interface VillageOutdoorTrayProps {
  view: OutdoorEditView;
  bottomInset: number;
  onTakeOut: (part: OutdoorPropId) => void;
  onConfirm: () => void;
  onRotate: () => void;
  onRemove: () => void;
}

/** 마을 야외 꾸미기 하단 보관함 트레이: 분류 칩·가로 소품 카드·선택 소품 액션(✓ 놓기·↻ 돌리기·📦 치우기). */
export function VillageOutdoorTray({
  view,
  bottomInset,
  onTakeOut,
  onConfirm,
  onRotate,
  onRemove
}: VillageOutdoorTrayProps) {
  const [category, setCategory] = useState<OutdoorEditCategory>("all");
  const items = useMemo(() => outdoorInventoryOf(category), [category]);
  const selected = view.selectedId !== null;

  return (
    <View accessibilityLabel="마을 소품 보관함" style={[trayStyles.tray, { paddingBottom: bottomInset + 12 }]}>
      <View style={trayStyles.headerRow}>
        <Text style={trayStyles.title}>
          마을 소품 {view.count}/{view.limit}
        </Text>
        <View style={trayStyles.actions}>
          {selected ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="놓기"
                accessibilityState={{ disabled: !view.selectedValid }}
                testID="outdoor-confirm-button"
                style={[trayStyles.actionPill, trayStyles.confirmPill, !view.selectedValid && trayStyles.actionDisabled]}
                onPress={onConfirm}
              >
                <Text style={[trayStyles.actionText, trayStyles.confirmText]}>✓ 놓기</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="돌리기"
                testID="outdoor-rotate-button"
                style={trayStyles.actionPill}
                onPress={onRotate}
              >
                <Text style={trayStyles.actionText}>↻ 돌리기</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="치우기"
                testID="outdoor-remove-button"
                style={trayStyles.actionPill}
                onPress={onRemove}
              >
                <Text style={trayStyles.actionText}>📦 치우기</Text>
              </Pressable>
            </>
          ) : (
            <View style={trayStyles.actionSpacer} />
          )}
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={trayStyles.chipRow}>
        {OUTDOOR_EDIT_CATEGORIES.map((chip) => {
          const active = chip.id === category;
          return (
            <Pressable
              key={chip.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              testID={`outdoor-category-${chip.id}`}
              style={[trayStyles.chip, active && trayStyles.chipActive]}
              onPress={() => setCategory(chip.id)}
            >
              <Text style={[trayStyles.chipText, active && trayStyles.chipTextActive]}>{chip.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={trayStyles.cardRow}>
        {items.map((part) => {
          const meta = OUTDOOR_PROP_CATALOG[part];
          const groupLabel = CATEGORY_LABEL[outdoorEditCategoryOf(part)];
          return (
            <Pressable
              key={part}
              accessibilityRole="button"
              accessibilityLabel={`${meta.labelKo}, ${groupLabel}`}
              testID={`outdoor-prop-${part}`}
              style={trayStyles.card}
              onPress={() => onTakeOut(part)}
            >
              <View style={trayStyles.cardBadge}>
                <Text style={trayStyles.cardBadgeText}>{groupLabel}</Text>
              </View>
              <Text style={trayStyles.cardName} numberOfLines={2}>
                {meta.labelKo}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const trayStyles = StyleSheet.create({
  tray: {
    paddingTop: 12,
    paddingHorizontal: 12,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    gap: 8
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8
  },
  title: {
    fontSize: 15,
    fontFamily: fontFamilyFor("700"),
    color: "#2B1810"
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  actionSpacer: {
    height: 36
  },
  actionPill: {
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
  actionDisabled: {
    opacity: 0.45
  },
  actionText: {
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
    minHeight: 68,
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
  }
});
