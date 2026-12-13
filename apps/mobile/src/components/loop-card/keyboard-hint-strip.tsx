import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";
import { CONTROL_MAX_FONT_SCALE, colors, radius, space, type } from "@/theme/loop-card";
import { ScrollFadeEdge, useHorizontalOverflow } from "./scroll-fade-edge";

export type KeyboardHintItem = { phrase: string; meaningKo?: string | null; isSentence?: boolean };

export type KeyboardHintTab<Id extends string = string> = {
  id: Id;
  label: string;
  items: readonly KeyboardHintItem[];
  note?: string | null;
};

function StripChips({ items, note }: { items: readonly KeyboardHintItem[]; note?: string | null }) {
  const overflow = useHorizontalOverflow();
  const [selectedPhrase, setSelectedPhrase] = useState<string | null>(null);
  const selectedItem = items.find((item) => item.phrase === selectedPhrase && item.meaningKo?.trim());
  const selectedMeaning = selectedItem?.meaningKo?.trim();
  if (selectedPhrase !== null && !selectedItem) setSelectedPhrase(null);

  return (
    <>
      <View>
        <ScrollView
          testID="keyboard-phrase-scroll"
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={stripStyles.row}
          onLayout={overflow.onLayout}
          onContentSizeChange={overflow.onContentSizeChange}
          onScroll={overflow.onScroll}
          scrollEventThrottle={32}
        >
          {items.map((item, index) => {
            const isSelected = item === selectedItem;
            const meaning = item.meaningKo?.trim() ?? "";
            const chipProps = {
              testID: "keyboard-phrase-chip",
              accessible: true,
              accessibilityLabel: meaning ? `${item.phrase}, ${meaning}` : item.phrase,
              // 첫 문장과 문장 틀은 옆으로 밀어 끝까지 읽는다
              style: [
                stripStyles.chip,
                item.isSentence ? null : stripStyles.chipClipped,
                isSelected ? stripStyles.chipSelected : null
              ]
            };
            const key = `${item.phrase}-${index}`;
            const text = <Text style={stripStyles.chipText} numberOfLines={1}>{item.phrase}</Text>;
            return meaning ? (
              <Pressable
                key={key}
                {...chipProps}
                accessibilityRole="button"
                accessibilityState={{ expanded: isSelected }}
                accessibilityHint="한국어 뜻을 봐요"
                hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                onPress={() => setSelectedPhrase(isSelected ? null : item.phrase)}
              >
                {text}
              </Pressable>
            ) : (
              <View key={key} {...chipProps}>{text}</View>
            );
          })}
          {note ? <Text style={stripStyles.note}>{note}</Text> : null}
        </ScrollView>
        {/* 오른쪽에 더 있으면 끝이 흐려져 옆으로 밀 수 있음을 보인다(바탕 colors.ground = #F4E7D0) */}
        <ScrollFadeEdge visible={overflow.hasMoreRight} rgb={[244, 231, 208]} />
      </View>
      {selectedMeaning ? (
        <Text testID="keyboard-phrase-meaning" style={stripStyles.meaning} numberOfLines={2} ellipsizeMode="tail">
          {selectedMeaning}
        </Text>
      ) : null}
    </>
  );
}

export function KeyboardHintStrip<Id extends string>({
  tabs,
  selection,
  onShowTab
}: {
  tabs: readonly KeyboardHintTab<Id>[];
  selection?: { selected: Id; onSelect: (id: Id) => void };
  /** 지금 보이는 탭을 알린다. 그릴 때마다 불러, 보는 중에 기록이 초기화돼도 다시 남는다 */
  onShowTab?: (id: Id) => void;
}) {
  const [localTab, setLocalTab] = useState<Id | null>(null);
  const preferredTab = selection?.selected ?? localTab;
  const selected = tabs.find((tab) => tab.id === preferredTab) ?? tabs[0];
  useEffect(() => {
    if (selected) onShowTab?.(selected.id);
  });
  if (!selected) return null;

  return (
    <View testID="keyboard-phrase-strip" style={stripStyles.strip}>
      {tabs.length === 1 ? (
        <Text style={[stripStyles.headerLabel, stripStyles.sectionTitle]} accessibilityRole="header">
          {selected.label}
        </Text>
      ) : (
        <View style={stripStyles.tabs} accessibilityRole="tablist">
          {tabs.map(({ id, label }) => {
            const isSelected = id === selected.id;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                onPress={() => (selection?.onSelect ?? setLocalTab)(id)}
                style={stripStyles.tab}
              >
                <View style={[stripStyles.tabPill, isSelected ? stripStyles.tabSelected : null]}>
                  <Text
                    maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                    style={[stripStyles.tabText, isSelected ? stripStyles.tabTextSelected : null]}
                  >
                    {label}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      {/* 탭을 바꾸면 줄을 새로 그려 처음부터 보이고, 끝 흐림도 새로 잰다 */}
      <StripChips key={selected.id} items={selected.items} note={selected.note} />
    </View>
  );
}

// 탭은 알약을 작게 그리되 누르는 영역은 44를 지킨다
const stripStyles = StyleSheet.create({
  strip: { backgroundColor: colors.ground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.sunken },
  headerLabel: { ...type.label, flex: 1, color: colors.inkSoft },
  sectionTitle: { flex: 0, paddingHorizontal: space.lg, paddingVertical: space.xs },
  tabs: { flexDirection: "row", gap: space.xs, paddingHorizontal: space.lg },
  tab: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  tabPill: { minHeight: 28, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.pill },
  tabSelected: { backgroundColor: colors.ink },
  tabTextSelected: { color: colors.panel, fontFamily: fontFamilyFor("700") },
  tabText: { ...type.caption, color: colors.inkSoft },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.xs },
  chip: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: space.md,
    borderRadius: radius.fieldLine,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
    backgroundColor: colors.sunken
  },
  chipClipped: { maxWidth: 260 },
  chipSelected: { backgroundColor: colors.panel, borderColor: colors.line },
  chipText: { ...type.label, color: colors.ink },
  meaning: { ...type.caption, color: colors.inkSoft, paddingHorizontal: space.lg, paddingBottom: space.xs },
  note: { ...type.caption, minHeight: 32, textAlignVertical: "center", color: colors.inkSoft }
});
