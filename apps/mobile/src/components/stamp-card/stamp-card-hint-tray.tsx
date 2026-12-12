import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Panel from "@/components/loop-card/panel";
import { ScrollFadeEdge, useHorizontalOverflow } from "@/components/loop-card/scroll-fade-edge";
import type { WritingGuide } from "@/components/practice-write/write-helpers";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import { PhraseChips, type ChipPhrase } from "./stamp-card-inputs";

// 답 칸 아래 힌트 트레이. 써 볼 표현·첫 문장·단어(다시 쓰기는 미션 표현·질문 힌트)를 창을 열지 않고 탭으로 바꿔 본다.
// 직접 써 보는 연습이라 어느 재료도 눌러서 쓰기 칸에 들어가지 않는다. 저장(책갈피)은 코치 미션 표현에만 있다
// (질문 힌트는 저장 API의 출처 종류에 맞는 값이 없어 읽기만 한다).

export type HintTrayTabId = "phrase" | "starter" | "word" | "mission" | "question" | "refine" | "frame";

type HintMode = "answer" | "rewrite" | "refine";

export type HintMaterials = {
  /** 질문의 추천 표현 */
  phrases: ChipPhrase[];
  /** 질문의 추천 단어 */
  words: ChipPhrase[];
  /** 첫 문장 예시(질문에 없으면 난이도 기본 문구) */
  starter: string;
  /** 코치 미션이 넣어 보라고 준 표현 */
  missionPhrases: ChipPhrase[];
  frame?: { text: string; meaningKo?: string | null } | null;
  refinePhrases?: ChipPhrase[];
  isLoading: boolean;
};

const TAB_LABELS: Record<HintTrayTabId, string> = {
  phrase: "표현",
  starter: "첫 문장",
  word: "단어",
  mission: "미션 표현",
  question: "질문 힌트",
  refine: "추천 표현",
  frame: "문장 틀"
};

const HINTS_LOADING_NOTE = "지금 추천 단어와 표현을 준비하고 있어요.";

/** 내용이 있는 탭만 남긴다. 불러오는 동안에는 표현·단어 자리를 지켜 탭이 뒤늦게 생기거나 선택이 튀지 않게 한다 */
function getTabs(mode: HintMode, materials: HintMaterials): HintTrayTabId[] {
  const tabs: HintTrayTabId[] = [];
  if (mode === "refine") {
    if (materials.refinePhrases?.length) tabs.push("refine");
    if (materials.frame?.text) tabs.push("frame");
    return tabs;
  }
  if (mode === "rewrite") {
    if (materials.missionPhrases.length > 0) tabs.push("mission");
    if (materials.frame?.text) tabs.push("frame");
    tabs.push("question");
    return tabs;
  }
  if (materials.isLoading || materials.phrases.length > 0) tabs.push("phrase");
  tabs.push("starter");
  if (materials.isLoading || materials.words.length > 0) tabs.push("word");
  return tabs;
}

/**
 * 칸 아래 트레이와 키보드 위 줄이 같이 쓰는 선택 상태. scope(질문·차수)가 바뀌면 첫 탭으로 돌아가고 작성 팁은 접힌다
 */
export function useHintTray({ scope, mode, materials }: { scope: string; mode: HintMode; materials: HintMaterials }) {
  const [choice, setChoice] = useState<{ scope: string; tab: HintTrayTabId | null; isTipOpen: boolean }>({
    scope,
    tab: null,
    isTipOpen: false
  });
  const current = choice.scope === scope ? choice : { scope, tab: null, isTipOpen: false };
  if (current !== choice) setChoice(current);
  const tabs = getTabs(mode, materials);
  const selected = current.tab && tabs.includes(current.tab) ? current.tab : tabs[0];

  return {
    mode,
    materials,
    tabs,
    selected,
    isTipOpen: current.isTipOpen,
    select: (tab: HintTrayTabId) => setChoice({ ...current, tab }),
    toggleTip: () => setChoice({ ...current, isTipOpen: !current.isTipOpen })
  };
}

export type HintTrayState = ReturnType<typeof useHintTray>;

type SaveProps = {
  onToggleSave: (phrase: ChipPhrase) => void;
  savedExpressionIdsByKey: Record<string, number>;
  savingExpressionKeys: string[];
};

function Starter({ text }: { text: string }) {
  return (
    <View style={styles.starter}>
      <Text style={styles.starterText}>{text}</Text>
    </View>
  );
}

/** 질문 힌트 탭: 첫 문장·표현·단어를 한 번에 짧게 */
function QuestionHints({ materials }: { materials: HintMaterials }) {
  return (
    <>
      <View style={styles.group}>
        <Text style={styles.groupLabel}>{TAB_LABELS.starter}</Text>
        <Starter text={materials.starter} />
      </View>
      {materials.isLoading ? (
        <Text style={styles.note}>{HINTS_LOADING_NOTE}</Text>
      ) : (
        <>
          <PhraseChips label={TAB_LABELS.phrase} phrases={materials.phrases} />
          <PhraseChips label={TAB_LABELS.word} phrases={materials.words} />
        </>
      )}
    </>
  );
}

/** 답 칸 아래 도장 카드 한 칸: 위에 알약 탭(첫 작성은 오른쪽에 작성 팁 '?'), 아래에 고른 탭의 재료 */
export function HintTray({ tray, guide, ...save }: { tray: HintTrayState; guide: WritingGuide } & SaveProps) {
  const { materials, selected } = tray;

  function renderBody() {
    if (selected === "mission") {
      return <PhraseChips phrases={materials.missionPhrases} {...save} />;
    }
    if (selected === "question") {
      return <QuestionHints materials={materials} />;
    }
    if (selected === "starter") {
      return <Starter text={materials.starter} />;
    }
    if (materials.isLoading) {
      return <Text style={styles.note}>{HINTS_LOADING_NOTE}</Text>;
    }
    return <PhraseChips phrases={selected === "phrase" ? materials.phrases : materials.words} />;
  }

  return (
    <Panel tone="flat" testID="hint-tray">
      <View style={styles.header}>
        {tray.tabs.length === 1 ? (
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {TAB_LABELS[selected]}
          </Text>
        ) : (
          <View style={styles.tabs} accessibilityRole="tablist">
            {tray.tabs.map((id) => {
              const isSelected = id === selected;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => tray.select(id)}
                  style={[styles.tab, isSelected ? styles.tabSelected : null]}
                >
                  <Text
                    maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                    style={[styles.tabText, isSelected ? styles.tabTextSelected : null]}
                  >
                    {TAB_LABELS[id]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {tray.mode === "answer" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="작성 팁"
            accessibilityState={{ expanded: tray.isTipOpen }}
            onPress={tray.toggleTip}
            style={({ pressed }) => [styles.tipButton, pressed ? styles.pressed : null]}
          >
            <View style={[styles.tipMark, tray.isTipOpen ? styles.tabSelected : null]}>
              <Text
                maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[styles.tipMarkText, tray.isTipOpen ? styles.tabTextSelected : null]}
              >
                ?
              </Text>
            </View>
          </Pressable>
        ) : null}
      </View>
      {tray.mode === "answer" && tray.isTipOpen ? (
        <View style={styles.tip} testID="writing-tip">
          <Text style={styles.tipTitle}>{guide.title}</Text>
          {guide.description ? <Text style={styles.note}>{guide.description}</Text> : null}
        </View>
      ) : null}
      {renderBody()}
    </Panel>
  );
}

// ---------- 키보드 위 힌트 줄 ----------

type StripItem = { phrase: string; meaningKo?: string | null; isSentence?: boolean };

function getStripItems(materials: HintMaterials, selected: HintTrayTabId): StripItem[] {
  const starter: StripItem = { phrase: materials.starter, isSentence: true };
  switch (selected) {
    case "mission":
      return materials.missionPhrases;
    case "refine":
      return materials.refinePhrases ?? [];
    case "frame":
      return materials.frame
        ? [{ phrase: materials.frame.text, meaningKo: materials.frame.meaningKo, isSentence: true }]
        : [];
    case "starter":
      return [starter];
    case "phrase":
      return materials.phrases;
    case "word":
      return materials.words;
    case "question":
      return [starter, ...materials.phrases, ...materials.words];
  }
}

function StripChips({ items, note }: { items: StripItem[]; note: string | null }) {
  const overflow = useHorizontalOverflow();
  return (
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
        {items.map((item, index) => (
          <View
            key={`${item.phrase}-${index}`}
            testID="keyboard-phrase-chip"
            accessible
            accessibilityLabel={item.meaningKo ? `${item.phrase}, ${item.meaningKo}` : item.phrase}
            // 첫 문장과 문장 틀은 옆으로 밀어 끝까지 읽는다
            style={[stripStyles.chip, item.isSentence ? null : stripStyles.chipClipped]}
          >
            <Text style={stripStyles.chipText} numberOfLines={1}>
              {item.phrase}
            </Text>
          </View>
        ))}
        {note ? <Text style={stripStyles.note}>{note}</Text> : null}
      </ScrollView>
      {/* 오른쪽에 더 있으면 끝이 흐려져 옆으로 밀 수 있음을 보인다(바탕 colors.ground = #F4E7D0) */}
      <ScrollFadeEdge visible={overflow.hasMoreRight} rgb={[244, 231, 208]} />
    </View>
  );
}

/**
 * 키보드가 떠 있는 동안에는 칸 아래 트레이가 키보드 밑에 가려지므로, 아래 버튼 줄 바로 위에 작은 탭 줄과 재료 가로 한 줄로 보여 준다.
 * 재료는 읽기 전용이다. 이 줄이 보이는 동안은 칸 아래 트레이를 감춰, 한 화면에 같은 표현이 두 번 나오지 않는다.
 */
export function KeyboardHintStrip({ tray }: { tray: HintTrayState }) {
  const { materials, selected } = tray;
  if (tray.tabs.length === 0) return null;
  const isWaiting = materials.isLoading && (selected === "phrase" || selected === "word" || selected === "question");
  return (
    <View testID="keyboard-phrase-strip" style={stripStyles.strip}>
      {tray.tabs.length === 1 ? (
        <Text style={[styles.sectionTitle, stripStyles.sectionTitle]} accessibilityRole="header">
          {TAB_LABELS[selected]}
        </Text>
      ) : (
        <View style={stripStyles.tabs} accessibilityRole="tablist">
          {tray.tabs.map((id) => {
            const isSelected = id === selected;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                onPress={() => tray.select(id)}
                style={stripStyles.tab}
              >
                <View style={[stripStyles.tabPill, isSelected ? styles.tabSelected : null]}>
                  <Text
                    maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                    style={[stripStyles.tabText, isSelected ? styles.tabTextSelected : null]}
                  >
                    {TAB_LABELS[id]}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      {/* 탭을 바꾸면 줄을 새로 그려 처음부터 보이고, 끝 흐림도 새로 잰다 */}
      <StripChips key={selected} items={getStripItems(materials, selected)} note={isWaiting ? HINTS_LOADING_NOTE : null} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space.xs },
  sectionTitle: { ...type.label, flex: 1, color: colors.inkSoft },
  tabs: { flex: 1, flexDirection: "row", borderRadius: radius.pill, backgroundColor: colors.sunken },
  tab: {
    flex: 1,
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xs,
    borderRadius: radius.pill
  },
  tabSelected: { backgroundColor: colors.ink },
  tabText: { ...type.label, textAlign: "center", color: colors.inkSoft },
  tabTextSelected: { color: colors.panel, fontFamily: fontFamilyFor("700") },
  tipButton: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
  tipMark: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center"
  },
  tipMarkText: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  tip: { gap: 2 },
  tipTitle: { ...type.label, color: colors.ink },
  note: { ...type.caption, color: colors.inkSoft },
  group: { gap: space.sm },
  // 표현 칩 묶음 이름(PhraseChipGroup)과 같은 모양
  groupLabel: { ...type.label, color: colors.inkSoft },
  starter: {
    borderRadius: radius.fieldLine,
    backgroundColor: colors.sunken,
    paddingVertical: space.sm,
    paddingHorizontal: space.md
  },
  starterText: { ...type.body, color: colors.ink },
  pressed: { opacity: 0.7 }
});

// 읽기 전용 재료는 눌리는 칩의 크림 판·갈색 선 대신 가라앉은 면(PhraseChip tag)으로 낮게 그린다.
// 탭은 알약을 작게 그리되 누르는 영역은 44를 지킨다
const stripStyles = StyleSheet.create({
  strip: { backgroundColor: colors.ground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.sunken },
  sectionTitle: { flex: 0, paddingHorizontal: space.lg, paddingVertical: space.xs },
  tabs: { flexDirection: "row", gap: space.xs, paddingHorizontal: space.lg },
  tab: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  tabPill: { minHeight: 28, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.pill },
  tabText: { ...type.caption, color: colors.inkSoft },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.xs },
  chip: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: space.md,
    borderRadius: radius.fieldLine,
    backgroundColor: colors.sunken
  },
  chipClipped: { maxWidth: 260 },
  chipText: { ...type.label, color: colors.ink },
  note: { ...type.caption, minHeight: 32, textAlignVertical: "center", color: colors.inkSoft }
});
