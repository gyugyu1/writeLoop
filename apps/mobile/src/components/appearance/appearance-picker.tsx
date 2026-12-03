import ShopBounce from "@/components/lobby3d/shop-bounce";
import { SymbolView } from "expo-symbols";
import { useMemo, useState, type ComponentType } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { ClosetPreviewFocus, ClosetPreviewProps } from "@/components/home/closet-preview";
import { fullBalanceText } from "@/lib/lobby-top-row";
import { NO_WEAR } from "@/lib/lobby3d/wear";
import type { Appearance, AppearanceSlot } from "@/lib/lobby3d/appearance";
import { APPEARANCE_SLOT_LABELS, type AppearanceOption } from "@/lib/lobby3d/appearance-options";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, CONTROL_MAX_FONT_SCALE, lineWidth, minTouch, panelShadow, radius, space, type } from "@/theme/loop-card";

// 외모 고르기 판: 위에 고르는 중인 외모의 3D 미리보기, 그 아래 칸 탭(머리 모양·머리색·눈·코·피부색 가운데 넘겨받은 칸),
// 탭 아래 그 칸의 선택지(부품은 이름 칩, 색은 둥근 색 칸). 처음 고르기와 미용실·메이크업 숍 거울 창이 함께 쓴다.
// 고른 것은 주황이 아니라 진갈색 채움(칩)·선 두 겹(색 칸)과 체크로 알린다(주황은 아래 주 버튼 하나만).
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
  appliedLook?: Appearance | null;
  onBounceComplete?: () => void;
}

const CHECK_ICON = { ios: "checkmark", android: "check", web: "check" } as const;

/** 3D 무대 높이: 화면 높이의 3할 안팎. 작은 폰에서도 아래 선택지가 좁아지지 않게 200~264로 묶는다. */
function stageHeight(windowHeight: number): number {
  return Math.round(Math.min(264, Math.max(200, windowHeight * 0.3)));
}

/** 탭에 맞는 카메라 구도: 머리 모양·눈·코는 얼굴 확대, 머리색·피부색은 머리색과 피부가 함께 보이는 상반신 */
export function previewFocusOf(slot: AppearanceSlot): ClosetPreviewFocus {
  return slot === "hairColor" || slot === "skin" ? "upper" : "face";
}

export default function AppearancePicker({ value, slots, options, onSelect, reduceMotion, hidePreview = false, appliedLook, onBounceComplete }: AppearancePickerProps) {
  const [tab, setTab] = useState<AppearanceSlot>(slots[0]);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  // 칩은 어떤 폭·개수에서도 같은 2열 너비다(홀수 개의 마지막 칩이 늘어나지 않고, 좁은 폭에서 1열로 떨어지지 않게 정확한 값을 준다)
  const chipWidth = Math.floor((windowWidth - space.lg * 2 - space.sm) / 2);
  const Preview = useMemo(() => (hidePreview ? null : loadPreview()), [hidePreview]);
  const shown = options[tab] ?? [];
  const colorSlot = tab === "skin" || tab === "hairColor";

  return (
    <View style={styles.root}>
      <View style={[styles.preview, { height: stageHeight(windowHeight) }]} testID="appearance-preview">
        <ShopBounce event={appliedLook} reduceMotion={reduceMotion} onComplete={onBounceComplete} style={styles.previewBody}>
          {Preview ? <Preview wear={NO_WEAR} reduceMotion={reduceMotion} appearance={value} focus={previewFocusOf(tab)} accessibilityLabel="고르는 중인 내 모습. 좌우로 끌면 돌아요" /> : null}
        </ShopBounce>
      </View>

      {/* 탭 줄은 세로로 늘어나지 않는다(flexGrow·flexShrink 0). 칸이 적으면 알약 틀을 균등하게 채우고, 많으면 옆으로 민다 */}
      <View style={styles.tabsFrame} testID="appearance-tabs-frame">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabs}
          contentContainerStyle={styles.tabsContent}
          accessibilityRole="tablist"
          testID="appearance-tabs"
        >
          {slots.map((slot) => {
            const selected = slot === tab;
            return (
              <Pressable
                key={slot}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={APPEARANCE_SLOT_LABELS[slot]}
                onPress={() => setTab(slot)}
                style={({ pressed }) => [styles.tab, selected && styles.tabOn, pressed && styles.pressed]}
              >
                <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} numberOfLines={1} style={[styles.tabText, selected && styles.tabTextOn]}>
                  {APPEARANCE_SLOT_LABELS[slot]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView style={styles.optionsScroll} contentContainerStyle={[styles.options, colorSlot && styles.colorOptions]} testID="appearance-options">
        {shown.map((option) => {
          const selected = value[tab] === option.id;
          const priceText = option.special && !option.owned && option.price !== null ? fullBalanceText(option.price) : null;
          const label = `${APPEARANCE_SLOT_LABELS[tab]} ${option.label}${priceText ? `, ${priceText}` : option.special ? ", 가진 모양" : ""}`;
          if (colorSlot) {
            return (
              <Pressable
                key={option.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={label}
                onPress={() => onSelect(tab, option.id)}
                style={({ pressed }) => [styles.swatchCell, pressed && styles.pressed]}
              >
                {/* 고른 색: 진갈색 선 + 안쪽 크림 틈(선 두 겹) + 모서리 체크. 안 고른 색도 같은 크기의 투명 고리를 둬 자리가 흔들리지 않는다 */}
                <View style={[styles.swatchRing, selected && styles.swatchRingOn]} testID={selected ? `appearance-swatch-ring-${option.id}` : undefined}>
                  <View style={[styles.swatch, { backgroundColor: option.color }]} />
                  {selected ? (
                    <View style={styles.swatchCheck} testID="appearance-check">
                      <SymbolView name={CHECK_ICON} size={11} weight="heavy" tintColor={colors.panel} />
                    </View>
                  ) : null}
                </View>
                <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.swatchText, selected && styles.swatchTextOn]} numberOfLines={1}>
                  {option.label}
                </Text>
                {priceText ? <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.swatchText}>{priceText}</Text> : null}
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
              style={({ pressed }) => [styles.chip, { width: chipWidth }, selected && styles.chipOn, pressed && styles.pressed]}
            >
              <View style={styles.chipBody}>
                <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.chipText, selected && styles.chipTextOn]} numberOfLines={2}>
                  {option.label}
                </Text>
                {priceText ? (
                  <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.chipNote, styles.price, selected && styles.chipNoteOn]}>
                    {priceText}
                  </Text>
                ) : option.special ? (
                  <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.chipNote, selected && styles.chipNoteOn]}>
                    가진 모양
                  </Text>
                ) : null}
              </View>
              {/* 체크 자리는 늘 같은 너비로 비워 둬 고르고 풀 때 글자가 밀리지 않는다 */}
              <View style={styles.chipMark}>
                {selected ? (
                  <View testID="appearance-check">
                    <SymbolView name={CHECK_ICON} size={16} weight="bold" tintColor={colors.panel} />
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const SWATCH_RING = 52;

const styles = StyleSheet.create({
  previewBody: { flex: 1 },
  root: { flex: 1 },
  // 3D 배경(#F3E2CB)과 어울리는 무대 카드. 아래 선택지가 좁아지지 않도록 높이는 화면에 맞춰 정한다
  preview: {
    marginHorizontal: space.lg,
    borderRadius: radius.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    overflow: "hidden",
    backgroundColor: "#F3E2CB",
    ...panelShadow
  },
  // 크림 알약 틀(질문 판 난이도 탭과 같은 톤). 가로로 미는 안쪽 선택 알약이 둥근 테두리를 넘지 않게 overflow를 자른다
  tabsFrame: {
    flexGrow: 0,
    flexShrink: 0,
    overflow: "hidden",
    marginHorizontal: space.lg,
    marginVertical: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  // 스크롤 뷰는 세로로 늘어나지 않게 flexGrow·flexShrink를 0으로 둔다
  tabs: { flexGrow: 0, flexShrink: 0 },
  // alignItems center: 기본 stretch면 탭이 늘어난 높이를 채우려 위아래로 늘어난다. flexGrow 1: 칸이 적으면 틀 너비를 균등하게 나눠 채운다
  tabsContent: { flexGrow: 1, alignItems: "center", gap: space.xs, padding: space.xs },
  tab: {
    flexGrow: 1,
    minHeight: minTouch,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center"
  },
  tabOn: { backgroundColor: colors.ink },
  tabText: { ...type.label, fontFamily: fontFamilyFor("500"), color: colors.inkSoft },
  tabTextOn: { fontFamily: fontFamilyFor("700"), color: colors.panel },
  pressed: { transform: [{ scale: 0.97 }] },
  optionsScroll: { flex: 1 },
  options: { flexDirection: "row", flexWrap: "wrap", alignItems: "stretch", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.lg },
  // 색 칸은 4열 균등(칸 너비 25%)
  colorOptions: { columnGap: 0, rowGap: space.sm, paddingHorizontal: space.md },
  // 2열 칩(너비는 화면 폭에서 계산해 준다). 높이 기준을 같게 두고(minHeight), 같은 줄 칩은 stretch로 높이가 맞는다
  chip: {
    minHeight: minTouch + 8,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.chip,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.line },
  chipBody: { flex: 1, justifyContent: "center", gap: 2 },
  chipText: { ...type.label, fontFamily: fontFamilyFor("500"), color: colors.ink },
  chipTextOn: { fontFamily: fontFamilyFor("700"), color: colors.panel },
  chipNote: { ...type.caption, color: colors.inkSoft },
  chipNoteOn: { color: colors.panel },
  price: { fontFamily: fontFamilyFor("700"), color: colors.ink },
  chipMark: { width: 16, alignItems: "center", justifyContent: "center" },
  swatchCell: { width: "25%", minHeight: minTouch + 22, alignItems: "center", justifyContent: "flex-start", gap: space.xs, paddingVertical: space.xs },
  swatchRing: {
    width: SWATCH_RING,
    height: SWATCH_RING,
    borderRadius: SWATCH_RING / 2,
    borderWidth: lineWidth,
    borderColor: "transparent",
    padding: 3,
    alignItems: "center",
    justifyContent: "center"
  },
  swatchRingOn: { borderColor: colors.line, backgroundColor: colors.panel },
  swatch: { width: "100%", height: "100%", borderRadius: SWATCH_RING / 2, borderWidth: 1, borderColor: colors.stampEmpty },
  swatchCheck: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.ink,
    borderWidth: 1.5,
    borderColor: colors.panel
  },
  swatchText: { ...type.caption, fontFamily: fontFamilyFor("500"), color: colors.inkSoft, textAlign: "center" },
  swatchTextOn: { fontFamily: fontFamilyFor("700"), color: colors.ink }
});
