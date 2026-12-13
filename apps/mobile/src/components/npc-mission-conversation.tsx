import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { ExpressionHintToggle } from "@/components/expression-hint-toggle";
import { ExpressionSaveChip } from "@/components/expression-save-chip";
import type { NpcExpressionSaveState } from "@/components/home/use-npc-saved-expressions";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import { NpcGiftCard } from "./npc-gift-card";
import { TranslationToggle } from "@/components/translation-toggle";
import type { NpcMissionSession } from "@/lib/types";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

/**
 * 기록에 남은 연작 이야기의 제목과 지금 상태(이어지는 이야기 / 함께 나눈 이야기). 이어질 이야기 한 줄이 있으면 함께 보인다.
 * Day N/3·완주 배지 같은 진행 표시는 두지 않는다. 연작이 아니면 그리지 않는다.
 */
export function NpcEpisodeNote({ session }: { session: NpcMissionSession }) {
  const episode = session.episode;
  if (!episode) return null;
  const preview = episode.previewKo?.trim();
  return (
    <View style={styles.episode}>
      <Text accessibilityRole="header" style={styles.episodeTitle}>📖 {episode.titleKo}</Text>
      <Text style={styles.episodeState}>{episode.completed ? "함께 나눈 이야기" : "이어지는 이야기"}</Text>
      {preview && session.status === "CLEARED" ? (
        <View accessible style={styles.preview}>
          <Text style={styles.previewLabel}>이어질 이야기</Text>
          <Text style={styles.previewText}>{preview}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** 답장 쓰기에서는 질문 힌트를 먼저 두고, 대화 내역과 기록에서는 목표 표현만 보여 준다. */
export function npcExpressionHints(session: NpcMissionSession, withPhrases = false): string[] {
  const seen = new Set<string>();
  const hints: string[] = [];
  for (const raw of [...(withPhrases ? session.suggestedPhrases ?? [] : []), ...(session.targetExpressions ?? [])]) {
    const hint = raw.trim();
    const key = normalizeExpressionKey(hint);
    if (!hint || seen.has(key)) continue;
    seen.add(key);
    hints.push(hint);
  }
  return hints;
}

/** 정규화한 표현 → 한국어 뜻 */
export type NpcExpressionMeanings = Record<string, string>;

/**
 * 답장 쓰기 표현 칩의 한국어 뜻. 서버가 준 타깃 표현 뜻(targetExpressionMeanings)과 칩 뜻(suggestedPhraseHints)을 먼저,
 * 그다음 NPC 턴의 추천 표현 뜻을 최신 턴부터 채운다. 같은 표현은 먼저 채운 뜻을 둔다. 옛 서버 응답(필드 없음)은 안전하게 빈 목록으로 읽는다.
 */
export function npcExpressionMeanings(session: NpcMissionSession): NpcExpressionMeanings {
  const meanings: NpcExpressionMeanings = Object.create(null);
  const add = (expression: string | null | undefined, meaning: string | null | undefined) => {
    const key = normalizeExpressionKey(expression ?? "");
    const text = meaning?.trim();
    if (key && text && !meanings[key]) meanings[key] = text;
  };
  for (const [expression, meaning] of Object.entries(session.targetExpressionMeanings ?? {})) add(expression, meaning);
  for (const hint of session.suggestedPhraseHints ?? []) add(hint?.phraseEn, hint?.meaningKo);
  for (const turn of [...(session.turns ?? [])].reverse()) {
    if (turn.speaker === "NPC") add(turn.suggestedExpression?.expression, turn.suggestedExpression?.meaningKo);
  }
  return meanings;
}

/** 대화 내역과 기록에서 참고하는 타깃 표현 목록. */
export function NpcExpressionHints({ hints, onExpand }: { hints: string[]; onExpand?: () => void }) {
  if (hints.length === 0) return null;
  return (
    <ExpressionHintToggle testID="npc-expression-hints" onExpand={onExpand}>
      <View style={styles.targetList}>
        {hints.map((hint) => (
          <View key={hint} accessible accessibilityLabel={hint} style={styles.targetChip}>
            <Text style={styles.target}>{hint}</Text>
          </View>
        ))}
      </View>
    </ExpressionHintToggle>
  );
}

/** 뜻을 아직 받지 못한 표현 칩을 눌렀을 때의 안내(칩이 눌러도 아무 반응 없는 죽은 칩으로 보이지 않게 한다) */
export const NPC_HINT_NO_MEANING = "아직 뜻 풀이가 없는 표현이에요";

/**
 * 답장 칸 위에서 표현을 참고하고, 칩을 탭해서 한국어 뜻을 잠시 확인한다. 타깃 표현을 포함한 모든 칩이 같은 방식으로 눌리고,
 * 뜻을 아직 받지 못한 칩은 그 사실을 짧게 안내한다. 눌러도 입력칸에 들어가지 않는다(영어는 직접 쓴다).
 */
export function NpcExpressionHintRail({ hints, savedTargets, meanings, activeHint, onActiveHintChange }: {
  hints: string[];
  savedTargets?: string[];
  meanings: NpcExpressionMeanings;
  activeHint: string | null;
  onActiveHintChange: (hint: string | null) => void;
}) {
  if (hints.length === 0) return null;
  const savedKeys = new Set(savedTargets?.map(normalizeExpressionKey));
  const active = activeHint && hints.includes(activeHint) ? activeHint : null;
  const activeKey = active ? normalizeExpressionKey(active) : "";
  const activeMeaning = meanings[activeKey] ?? null;
  return (
    <View>
      <ScrollView horizontal testID="npc-phrase-strip" accessibilityLabel="표현 힌트" keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false} contentContainerStyle={styles.targetStrip} style={styles.targetStripScroll}>
        {hints.map((hint) => {
          const key = normalizeExpressionKey(hint);
          const meaning = meanings[key] ?? null;
          const expanded = hint === active;
          return (
            <Pressable key={hint} accessibilityRole="button" accessibilityLabel={hint}
              accessibilityHint={expanded ? "한국어 뜻 닫기" : "한국어 뜻 보기"}
              accessibilityState={{ expanded }} accessibilityValue={expanded ? { text: meaning ?? NPC_HINT_NO_MEANING } : undefined}
              pressRetentionOffset={0} style={[styles.railChip, savedKeys.has(key) && styles.savedChip, expanded && styles.railChipOpen]}
              onPress={() => onActiveHintChange(expanded ? null : hint)}>
              <Text numberOfLines={1} style={styles.target}>{hint}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {active ? (
        <View testID="npc-hint-meaning" pointerEvents="none" accessibilityLiveRegion="polite" style={styles.hintBubble}>
          <View style={styles.hintHeader}>
            <Text style={styles.hintExpression}>{active}</Text>
            {savedKeys.has(activeKey) ? <Text style={styles.savedLabel}>저장한 표현</Text> : null}
          </View>
          <Text style={activeMeaning ? styles.hintMeaning : styles.hintMissing}>{activeMeaning ?? NPC_HINT_NO_MEANING}</Text>
        </View>
      ) : null}
    </View>
  );
}

type NpcTurn = NpcMissionSession["turns"][number];

/** 내 답장 아래 '표현 메모' 토글의 이름. 답장 쓰기의 '표현 힌트'(써 볼 표현)와 헷갈리지 않게 따로 둔다 */
export const NPC_TURN_MEMO_LABEL = "표현 메모";

/** 내 답장 아래 표현 메모: 접어 둔 '표현 메모' 안에 부담 없는 한마디로 둔다. */
export function NpcTurnFeedback({ turn }: { turn: NpcTurn }) {
  const tip = turn.tipKo?.trim();
  if (!tip) return null;
  return (
    <ExpressionHintToggle label={NPC_TURN_MEMO_LABEL} compact>
      <Text style={styles.detail}>{tip}</Text>
    </ExpressionHintToggle>
  );
}

/** NPC 답장 아래에 표현, 한국어 뜻, 예문과 저장을 보여 준다. */
export function NpcSuggestionCard({ suggestion, saves }: {
  suggestion: NonNullable<NpcTurn["suggestedExpression"]>;
  saves?: NpcExpressionSaveState;
}) {
  const key = normalizeExpressionKey(suggestion.expression);
  const saved = saves?.savedKeys.has(key) ?? false;
  const saving = saves?.savingKeys.has(key) ?? false;
  const error = saves?.errors[key];
  const meaningKo = suggestion.meaningKo?.trim();
  const exampleKo = suggestion.exampleKo?.trim();
  return (
    <View style={styles.suggestion}>
      <View testID="npc-suggestion-head" style={styles.suggestionHead}>
        <Text style={styles.suggestionLabel}>추천 표현</Text>
        {saves ? <ExpressionSaveChip expression={suggestion.expression} saved={saved} saving={saving}
          onSave={() => saves.onSave(suggestion)} /> : null}
      </View>
      <View style={styles.suggestionGroup}>
        <Text style={styles.suggestionExpression}>{suggestion.expression}</Text>
        {meaningKo ? <Text style={styles.detail}>{meaningKo}</Text> : null}
      </View>
      {suggestion.exampleEn || exampleKo ? (
        <View style={styles.suggestionGroup}>
          {suggestion.exampleEn ? <Text style={styles.example}>{suggestion.exampleEn}</Text> : null}
          {exampleKo ? <Text style={styles.exampleKo}>{exampleKo}</Text> : null}
        </View>
      ) : null}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.saveError}>{error}</Text> : null}
    </View>
  );
}

export function NpcMissionConversation({ session, saves, pending = "" }: {
  session: NpcMissionSession;
  saves?: NpcExpressionSaveState;
  pending?: string;
}) {
  const reduceMotion = useReduceMotion(Boolean(pending));
  return (
    <View style={styles.conversation}>
      {session.turns.map((turn) => {
        const mine = turn.speaker === "USER";
        const suggestion = !mine ? turn.suggestedExpression : null;
        return (
          <View key={turn.turnNo} style={[styles.bubble, mine && styles.mine]}>
            <Text style={styles.label}>{mine ? "나" : session.npcName}</Text>
            <Text style={styles.english}>{turn.messageEn}</Text>
            {!mine ? <TranslationToggle translation={turn.translationKo} /> : null}
            {!mine && turn.neighborGift ? <NpcGiftCard npcName={session.npcName} gift={turn.neighborGift} history /> : null}
            {mine ? <NpcTurnFeedback turn={turn} /> : null}
            {suggestion ? <NpcSuggestionCard suggestion={suggestion} saves={saves} /> : null}
          </View>
        );
      })}
      {pending ? (
        <>
          <View style={[styles.bubble, styles.mine]}>
            <Text style={styles.label}>나</Text>
            <Text style={styles.english}>{pending}</Text>
          </View>
          <View accessible accessibilityLabel={`${session.npcName} 답장 기다리는 중`}
            accessibilityLiveRegion="polite" style={styles.bubble}>
            <Text style={styles.label}>{session.npcName}</Text>
            <View style={styles.waiting}>
              <Text style={styles.english}>…</Text>
              {reduceMotion === false ? <ActivityIndicator size="small" color={colors.inkSoft} /> : null}
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  episode: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.xs },
  episodeTitle: { ...type.title, color: colors.ink, flexShrink: 1 },
  episodeState: { ...type.label, color: colors.inkSoft },
  preview: { backgroundColor: colors.paper, borderRadius: radius.field, padding: space.sm, gap: space.xs },
  previewLabel: { ...type.caption, color: colors.inkSoft },
  previewText: { ...type.body, color: colors.ink },
  targetList: { flexDirection: "row", flexWrap: "wrap", columnGap: space.xs, rowGap: space.xs },
  targetStripScroll: { flexGrow: 0 },
  targetStrip: { columnGap: space.xs, alignItems: "center" },
  targetChip: { paddingVertical: 2, paddingHorizontal: space.sm, maxWidth: "100%", backgroundColor: colors.sunken, borderRadius: radius.chip },
  // 칩 자체가 48dp 이상이므로 hitSlop으로 이웃 칩의 터치 영역을 침범하지 않는다.
  railChip: { minHeight: minTouch, minWidth: minTouch, justifyContent: "center", alignItems: "center",
    paddingVertical: space.xs, paddingHorizontal: space.md, borderRadius: radius.chip, backgroundColor: colors.sunken },
  savedChip: { borderWidth: 1, borderColor: colors.stampEmpty, backgroundColor: colors.panel },
  railChipOpen: { backgroundColor: colors.ground, outlineColor: colors.stampEmpty, outlineWidth: 1, outlineOffset: -1 },
  // 말풍선은 손가락에 가리지 않게 레일 위에 띄우고 입력 칸을 밀지 않는다.
  hintBubble: { position: "absolute", left: 0, right: 0, bottom: "100%", marginBottom: space.xs, zIndex: 1, elevation: 4,
    borderWidth: lineWidth, borderColor: colors.line, borderRadius: radius.field, backgroundColor: colors.panel,
    paddingHorizontal: space.md, paddingVertical: space.sm },
  hintHeader: { flexDirection: "row", alignItems: "baseline", columnGap: space.sm, flexWrap: "wrap" },
  hintExpression: { ...type.caption, color: colors.inkSoft },
  savedLabel: { ...type.caption, color: colors.inkMute },
  hintMeaning: { ...type.body, color: colors.ink },
  hintMissing: { ...type.body, color: colors.inkSoft },
  target: { ...type.label, color: colors.ink },
  conversation: { gap: space.sm },
  waiting: { flexDirection: "row", alignItems: "center", gap: space.sm },
  bubble: { alignSelf: "flex-start", maxWidth: "92%", borderRadius: radius.field, borderTopLeftRadius: space.xs,
    gap: space.xs, padding: space.md, backgroundColor: colors.paper },
  mine: { alignSelf: "flex-end", borderTopLeftRadius: radius.field, borderTopRightRadius: space.xs, backgroundColor: colors.sunken },
  label: { ...type.caption, color: colors.inkSoft },
  english: { ...type.body, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  suggestion: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.sm },
  suggestionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", columnGap: space.sm },
  suggestionGroup: { gap: space.xs },
  suggestionLabel: { ...type.caption, color: colors.inkSoft },
  suggestionExpression: { ...type.title, color: colors.ink },
  example: { ...type.label, color: colors.ink },
  exampleKo: { ...type.caption, color: colors.inkMute },
  saveError: { ...type.caption, color: colors.removed }
});
