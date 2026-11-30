import { useMemo, useState, type ComponentType } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ClosetPreviewProps } from "@/components/home/closet-preview";
import { NO_WEAR } from "@/lib/lobby3d/wear";
import type { Appearance, AppearanceSlot } from "@/lib/lobby3d/appearance";
import { APPEARANCE_SLOT_LABELS, type AppearanceOption } from "@/lib/lobby3d/appearance-options";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

// 외모 고르기 판: 위에 고르는 중인 외모의 3D 미리보기, 그 아래 칸 탭(머리 모양·머리색·눈·코·입·피부색 가운데 넘겨받은 칸),
// 탭 아래 그 칸의 선택지(부품은 이름 칩, 색은 둥근 색 칸). 처음 고르기와 미용실·메이크업 숍 거울 창이 함께 쓴다.
// 특별 모양은 가격을 보이고, 아직 사지 않았으면 '룹' 표시를 단다(사는 일은 판을 쓰는 화면이 맡는다).

/** 미리보기는 3D 모듈을 쓰므로 판을 그릴 때 불러온다(옷장과 같은 방식). */
function loadPreview(): ComponentType<ClosetPreviewProps> | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("@/components/home/closet-preview") as { default: ComponentType<ClosetPreviewProps> }).default;
  } catch (error) {
    console.warn("[appearance] 미리보기를 불러오지 못했습니다", error);
    return null;
  }
}

export interface AppearancePickerProps {
  /** 고르는 중인 외모(미리보기에 입힌다). */
  value: Appearance;
  /** 보일 칸(탭 차례). */
  slots: readonly AppearanceSlot[];
  /** 칸마다 선택지. */
  options: Readonly<Partial<Record<AppearanceSlot, readonly AppearanceOption[]>>>;
  onSelect: (slot: AppearanceSlot, id: string) => void;
  reduceMotion: boolean;
  /** 미리보기를 그리지 않는다(시험·3D를 못 쓰는 환경). */
  hidePreview?: boolean;
}

export default function AppearancePicker({ value, slots, options, onSelect, reduceMotion, hidePreview = false }: AppearancePickerProps) {
  const [tab, setTab] = useState<AppearanceSlot>(slots[0]);
  const Preview = useMemo(() => (hidePreview ? null : loadPreview()), [hidePreview]);
  const shown = options[tab] ?? [];
  const colorSlot = tab === "skin" || tab === "hairColor";

  return (
    <View style={styles.root}>
      <View style={styles.preview} testID="appearance-preview">
        {Preview ? (
          <Preview wear={NO_WEAR} reduceMotion={reduceMotion} appearance={value} accessibilityLabel="고르는 중인 내 모습. 좌우로 끌면 돌아요" />
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
        {slots.map((slot) => {
          const selected = slot === tab;
          return (
            <Pressable
              key={slot}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={APPEARANCE_SLOT_LABELS[slot]}
              onPress={() => setTab(slot)}
              style={[styles.tab, selected && styles.tabOn]}
            >
              <Text style={[styles.tabText, selected && styles.tabTextOn]}>{APPEARANCE_SLOT_LABELS[slot]}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={[styles.options, colorSlot && styles.colorOptions]}>
        {shown.map((option) => {
          const selected = value[tab] === option.id;
          const priceText = option.special && !option.owned && option.price !== null ? `${option.price}룹` : null;
          const label = `${APPEARANCE_SLOT_LABELS[tab]} ${option.label}${priceText ? `, ${priceText}` : option.special ? ", 가진 모양" : ""}`;
          if (colorSlot) {
            return (
              <Pressable
                key={option.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={label}
                onPress={() => onSelect(tab, option.id)}
                style={styles.swatchCell}
              >
                <View style={[styles.swatch, { backgroundColor: option.color }, selected && styles.swatchOn]} />
                <Text style={styles.swatchText} numberOfLines={1}>
                  {option.label}
                </Text>
              </Pressable>
            );
          }
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={label}
              onPress={() => onSelect(tab, option.id)}
              style={[styles.chip, selected && styles.chipOn]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextOn]}>{option.label}</Text>
              {priceText ? <Text style={[styles.price, selected && styles.chipTextOn]}>{priceText}</Text> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  preview: {
    height: 280,
    marginHorizontal: space.lg,
    borderRadius: radius.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    overflow: "hidden",
    backgroundColor: colors.sunken
  },
  tabs: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  tab: {
    minHeight: minTouch - 8,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    justifyContent: "center"
  },
  tabOn: { backgroundColor: colors.line },
  tabText: { ...type.label, color: colors.ink },
  tabTextOn: { color: colors.panel },
  options: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.lg },
  colorOptions: { gap: space.md },
  chip: {
    minHeight: minTouch,
    minWidth: 96,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center"
  },
  chipOn: { backgroundColor: colors.accent },
  chipText: { ...type.label, color: colors.ink },
  chipTextOn: { color: "#FFFFFF" },
  price: { ...type.caption, color: colors.inkSoft },
  swatchCell: { width: 64, alignItems: "center", gap: 4, minHeight: minTouch },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: lineWidth, borderColor: colors.line },
  swatchOn: { borderWidth: 4, borderColor: colors.accent },
  swatchText: { ...type.caption, color: colors.inkSoft }
});
