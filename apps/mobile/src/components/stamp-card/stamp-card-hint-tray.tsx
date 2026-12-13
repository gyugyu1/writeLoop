import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Panel from "@/components/loop-card/panel";
import { KeyboardHintStrip as SharedKeyboardHintStrip, type KeyboardHintItem, type KeyboardHintTab } from "@/components/loop-card/keyboard-hint-strip";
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

function getStripItems(materials: HintMaterials, selected: HintTrayTabId): KeyboardHintItem[] {
  const starter: KeyboardHintItem = { phrase: materials.starter, isSentence: true };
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

export function KeyboardHintStrip({
  tray,
  extraTab,
  onShowTab
}: {
  tray: HintTrayState;
  /** 칸 아래 트레이에는 없고 키보드 위에만 뒤에 붙는 탭(내 표현) */
  extraTab?: KeyboardHintTab | null;
  onShowTab?: (id: string) => void;
}) {
  const { materials, selected } = tray;
  const [isExtraSelected, setIsExtraSelected] = useState(false);
  const tabs: KeyboardHintTab[] = tray.tabs.map((id) => ({
    id,
    label: TAB_LABELS[id],
    items: getStripItems(materials, id),
    note: materials.isLoading && (id === "phrase" || id === "word" || id === "question")
      ? HINTS_LOADING_NOTE
      : null
  }));
  if (extraTab) tabs.push(extraTab);
  return (
    <SharedKeyboardHintStrip
      tabs={tabs}
      selection={{
        selected: extraTab && isExtraSelected ? extraTab.id : selected,
        onSelect: (id) => {
          const isExtra = id === extraTab?.id;
          setIsExtraSelected(isExtra);
          if (!isExtra) tray.select(id as HintTrayTabId);
        }
      }}
      onShowTab={onShowTab}
    />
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
