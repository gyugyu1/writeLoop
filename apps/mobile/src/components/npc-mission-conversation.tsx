import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { ExpressionHintToggle } from "@/components/expression-hint-toggle";
import type { NpcExpressionSaveState } from "@/components/home/use-npc-saved-expressions";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import { TranslationToggle } from "@/components/translation-toggle";
import type { NpcMissionSession } from "@/lib/types";
import { colors, minTouch, radius, space, type } from "@/theme/loop-card";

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

/** 이 이웃 대화에서 참고할 표현: 타깃 표현을 앞에, 추천 표현(withPhrases)을 뒤에 두고 겹치는 것은 한 번만 낸다. */
export function npcExpressionHints(session: NpcMissionSession, withPhrases = false): string[] {
  const seen = new Set<string>();
  const hints: string[] = [];
  for (const raw of [...(session.targetExpressions ?? []), ...(withPhrases ? session.suggestedPhrases ?? [] : [])]) {
    const hint = raw.trim();
    const key = normalizeExpressionKey(hint);
    if (!hint || seen.has(key)) continue;
    seen.add(key);
    hints.push(hint);
  }
  return hints;
}

/**
 * 접어 둔 '표현 힌트': 타깃·추천 표현을 순수 참고용으로 보여 준다. 보너스·성공 표시는 없다.
 * onPick이 있으면 눌러서 답장 칸에 넣을 수 있고, strip이면 키보드 위 가로 한 줄로 펼친다.
 */
export function NpcExpressionHints({ hints, onPick, disabled = false, strip = false, open, onOpenChange }: {
  hints: string[];
  onPick?: (expression: string) => void;
  disabled?: boolean;
  strip?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  if (hints.length === 0) return null;
  const chips = hints.map((hint) => onPick ? (
    <Pressable key={hint} accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
      accessibilityLabel={hint} accessibilityHint="누르면 답장 칸에 넣어요"
      style={[styles.targetChip, disabled && styles.chipDisabled]} onPress={() => onPick(hint)}>
      <Text style={styles.target}>{hint}</Text>
    </Pressable>
  ) : (
    <View key={hint} accessible accessibilityLabel={hint} style={styles.targetChip}>
      <Text style={styles.target}>{hint}</Text>
    </View>
  ));
  return (
    <ExpressionHintToggle open={open} onOpenChange={onOpenChange} testID="npc-expression-hints">
      {strip ? (
        <ScrollView horizontal testID="npc-phrase-strip" accessibilityLabel="표현 힌트" keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false} contentContainerStyle={styles.targetStrip} style={styles.targetStripScroll}>
          {chips}
        </ScrollView>
      ) : <View style={styles.targetList}>{chips}</View>}
    </ExpressionHintToggle>
  );
}

type NpcTurn = NpcMissionSession["turns"][number];

/** 내 답장 아래 표현 메모: 접어 둔 '표현 힌트' 안에 부담 없는 한마디로 둔다. */
export function NpcTurnFeedback({ turn }: { turn: NpcTurn }) {
  const tip = turn.tipKo?.trim();
  if (!tip) return null;
  return (
    <ExpressionHintToggle>
      <Text style={styles.detail}>{tip}</Text>
    </ExpressionHintToggle>
  );
}

/** NPC 답장 아래 추천 표현 카드: 뜻·예문과 원탭 표현 저장. */
export function NpcSuggestionCard({ suggestion, saves }: {
  suggestion: NonNullable<NpcTurn["suggestedExpression"]>;
  saves?: NpcExpressionSaveState;
}) {
  const key = normalizeExpressionKey(suggestion.expression);
  const saved = saves?.savedKeys.has(key) ?? false;
  const saving = saves?.savingKeys.has(key) ?? false;
  const error = saves?.errors[key];
  return (
    <View style={styles.suggestion}>
      <Text style={styles.suggestionLabel}>추천 표현</Text>
      <Text style={styles.suggestionExpression}>{suggestion.expression}</Text>
      {suggestion.meaningKo ? <Text style={styles.detail}>{suggestion.meaningKo}</Text> : null}
      {suggestion.exampleEn ? <Text style={styles.example}>{suggestion.exampleEn}</Text> : null}
      {saves ? (
        saved ? (
          <View style={styles.savedBox}>
            <Text accessibilityRole="text" style={styles.savedLabel}>✓ 저장됨</Text>
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel={`${suggestion.expression} 표현 저장`}
            accessibilityState={{ disabled: saving, busy: saving }} disabled={saving}
            style={[styles.saveButton, saving && styles.saveButtonBusy]} onPress={() => saves.onSave(suggestion)}>
            <Text style={styles.saveButtonText}>{saving ? "저장 중…" : "표현 저장"}</Text>
          </Pressable>
        )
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
  targetList: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  targetStripScroll: { flexGrow: 0 },
  targetStrip: { gap: space.sm },
  targetChip: { borderColor: colors.stampEmpty, borderWidth: 1, borderRadius: radius.chip, backgroundColor: colors.paper,
    minHeight: minTouch, justifyContent: "center", paddingHorizontal: space.md, maxWidth: "100%" },
  chipDisabled: { backgroundColor: colors.sunken, borderColor: colors.disabled },
  target: { ...type.body, color: colors.ink },
  conversation: { gap: space.sm },
  waiting: { flexDirection: "row", alignItems: "center", gap: space.sm },
  bubble: { alignSelf: "flex-start", maxWidth: "92%", borderRadius: radius.field, borderTopLeftRadius: space.xs,
    gap: space.xs, padding: space.md, backgroundColor: colors.paper },
  mine: { alignSelf: "flex-end", borderTopLeftRadius: radius.field, borderTopRightRadius: space.xs, backgroundColor: colors.sunken },
  label: { ...type.caption, color: colors.inkSoft },
  english: { ...type.body, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  suggestion: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.sm, gap: space.xs, marginTop: space.xs },
  suggestionLabel: { ...type.caption, color: colors.inkSoft },
  suggestionExpression: { ...type.title, color: colors.ink },
  example: { ...type.label, color: colors.ink },
  saveButton: { alignSelf: "flex-start", minHeight: minTouch, justifyContent: "center", borderColor: colors.ink,
    borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: space.md },
  saveButtonBusy: { opacity: 0.5 },
  saveButtonText: { ...type.label, color: colors.ink },
  savedBox: { alignSelf: "flex-start", minHeight: minTouch, justifyContent: "center", alignItems: "center" },
  savedLabel: { ...type.label, color: colors.ink },
  saveError: { ...type.caption, color: colors.removed }
});
