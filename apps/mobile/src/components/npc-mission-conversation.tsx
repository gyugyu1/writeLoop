import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { ExpressionHintToggle } from "@/components/expression-hint-toggle";
import { HOLD_HINT_TEXT, HoldHint, HoldMeaningText, HoldRevealBubble, useHoldReveal } from "@/components/hold-reveal";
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

/** 표현 칩 길게 누르기 지연(ms) */
const CHIP_HOLD_DELAY_MS = 220;
/** 추천 표현 카드 길게 누르기 지연(ms) */
const CARD_HOLD_DELAY_MS = 200;

/** 정규화한 표현 → 한국어 뜻 */
export type NpcExpressionMeanings = Record<string, string>;

/**
 * 답장 쓰기 표현 칩의 한국어 뜻. 서버가 준 칩 뜻(suggestedPhraseHints)을 먼저, 그다음 NPC 턴의 추천 표현 뜻을
 * 최신 턴부터 채운다. 같은 표현은 먼저 채운 뜻을 둔다. 옛 서버 응답(필드 없음)은 안전하게 빈 목록으로 읽는다.
 */
export function npcExpressionMeanings(session: NpcMissionSession): NpcExpressionMeanings {
  const meanings: NpcExpressionMeanings = {};
  const add = (expression: string | null | undefined, meaning: string | null | undefined) => {
    const key = normalizeExpressionKey(expression ?? "");
    const text = meaning?.trim();
    if (key && text && !meanings[key]) meanings[key] = text;
  };
  for (const hint of session.suggestedPhraseHints ?? []) add(hint?.phraseEn, hint?.meaningKo);
  for (const turn of [...(session.turns ?? [])].reverse()) {
    if (turn.speaker === "NPC") add(turn.suggestedExpression?.expression, turn.suggestedExpression?.meaningKo);
  }
  return meanings;
}

/**
 * 접어 둔 '표현 힌트': 타깃·추천 표현을 순수 참고용으로 보여 준다. 보너스·성공 표시는 없다.
 * onPick이 있으면 짧게 눌러 답장 칸에 넣을 수 있고, 한국어 뜻(meanings)이 있는 칩은 꾹 누르는 동안만 뜻을 보여 준다(손을 떼면 사라짐).
 * strip이면 키보드 위 가로 한 줄로 펼친다.
 */
export function NpcExpressionHints({ hints, onPick, disabled = false, strip = false, open, onOpenChange, meanings }: {
  hints: string[];
  onPick?: (expression: string) => void;
  disabled?: boolean;
  strip?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  meanings?: NpcExpressionMeanings;
}) {
  const [holding, setHolding] = useState<string | null>(null);
  const longPressed = useRef(false);
  if (hints.length === 0) return null;
  const meaningOf = (hint: string) => meanings?.[normalizeExpressionKey(hint)] ?? "";
  const anyMeaning = Boolean(onPick) && hints.some((hint) => meaningOf(hint));
  const holdingMeaning = holding ? meaningOf(holding) : "";
  const chips = hints.map((hint) => {
    if (!onPick) {
      return (
        <View key={hint} accessible accessibilityLabel={hint} style={styles.targetChip}>
          <Text style={styles.target}>{hint}</Text>
        </View>
      );
    }
    const hasMeaning = Boolean(meaningOf(hint));
    return (
      <Pressable key={hint} accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
        accessibilityLabel={hint}
        accessibilityHint={hasMeaning ? "누르면 답장 칸에 넣고, 꾹 누르면 한국어 뜻이 보여요" : "누르면 답장 칸에 넣어요"}
        // 뜻이 없는 칩은 꾹 누름을 걸지 않아, 천천히 눌러도 짧게 누른 것처럼 입력창에 들어간다
        delayLongPress={hasMeaning ? CHIP_HOLD_DELAY_MS : undefined}
        style={[styles.targetChip, disabled && styles.chipDisabled]}
        onPressIn={() => { longPressed.current = false; }}
        onLongPress={hasMeaning ? () => {
          // 꾹 누름이면 입력창에 넣지 않고 뜻을 보인다
          longPressed.current = true;
          setHolding(hint);
        } : undefined}
        onPressOut={() => setHolding(null)}
        onPress={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          onPick(hint);
        }}>
        <Text style={styles.target}>{hint}</Text>
      </Pressable>
    );
  });
  const banner = holding && holdingMeaning ? (
    <HoldRevealBubble key={holding} testID="npc-hint-meaning">
      <HoldMeaningText expression={holding} meaning={holdingMeaning} />
    </HoldRevealBubble>
  ) : null;
  return (
    <ExpressionHintToggle open={open} onOpenChange={onOpenChange} testID="npc-expression-hints"
      headerNote={anyMeaning ? HOLD_HINT_TEXT : undefined}>
      {strip ? (
        <>
          {/* 키보드 위 줄은 아래에 붙어 있어 뜻 말풍선을 칩 위에 둬도 칩이 밀리지 않는다 */}
          {banner}
          <ScrollView horizontal testID="npc-phrase-strip" accessibilityLabel="표현 힌트" keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false} contentContainerStyle={styles.targetStrip} style={styles.targetStripScroll}>
            {chips}
          </ScrollView>
        </>
      ) : (
        <>
          <View style={styles.targetList}>{chips}</View>
          {/* 누르고 있는 칩이 밀리지 않도록 뜻 말풍선은 칩 줄 아래에 둔다 */}
          {banner}
        </>
      )}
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

/**
 * NPC 답장 아래 추천 표현 카드: 표현·예문과 원탭 표현 저장.
 * holdToReveal이면 한국어 뜻·예문 번역은 숨겨 두고, 표현 부분을 꾹 누르는 동안만 보여 준다(손을 떼면 사라짐).
 * 표현 저장 버튼은 꾹 누름 영역 밖에 있어 짧게 눌러 저장하는 동작과 겹치지 않는다.
 */
export function NpcSuggestionCard({ suggestion, saves, holdToReveal = false }: {
  suggestion: NonNullable<NpcTurn["suggestedExpression"]>;
  saves?: NpcExpressionSaveState;
  holdToReveal?: boolean;
}) {
  const key = normalizeExpressionKey(suggestion.expression);
  const saved = saves?.savedKeys.has(key) ?? false;
  const saving = saves?.savingKeys.has(key) ?? false;
  const error = saves?.errors[key];
  const hold = useHoldReveal();
  const meaningKo = suggestion.meaningKo?.trim() ?? "";
  const exampleKo = suggestion.exampleKo?.trim() ?? "";
  const hidesKo = holdToReveal && Boolean(meaningKo || exampleKo);
  // 화면 읽기 사용자는 꾹 누르지 않아도 한국어 뜻을 들을 수 있게 라벨에 함께 담는다
  const holdA11yLabel = [suggestion.expression, suggestion.exampleEn, meaningKo, exampleKo].filter(Boolean).join(". ");
  const expressionBlock = (
    <>
      <Text style={styles.suggestionExpression}>{suggestion.expression}</Text>
      {!hidesKo && meaningKo ? <Text style={styles.detail}>{suggestion.meaningKo}</Text> : null}
      {suggestion.exampleEn ? <Text style={styles.example}>{suggestion.exampleEn}</Text> : null}
    </>
  );
  return (
    <View style={styles.suggestion}>
      <View style={styles.suggestionHead}>
        <Text style={styles.suggestionLabel}>추천 표현</Text>
        {hidesKo ? <HoldHint /> : null}
      </View>
      {hidesKo ? (
        <>
          <Pressable testID="npc-suggestion-hold" accessible accessibilityLabel={holdA11yLabel}
            accessibilityHint="꾹 누르면 한국어 뜻이 보여요" delayLongPress={CARD_HOLD_DELAY_MS}
            style={styles.suggestionBody} onPressIn={hold.onPressIn} onLongPress={hold.onLongPress} onPressOut={hold.onPressOut}>
            {expressionBlock}
          </Pressable>
          {hold.visible ? (
            <HoldRevealBubble testID="npc-suggestion-ko">
              {meaningKo ? <Text style={styles.holdMeaning}>{meaningKo}</Text> : null}
              {exampleKo ? <Text style={styles.detail}>{exampleKo}</Text> : null}
            </HoldRevealBubble>
          ) : null}
        </>
      ) : expressionBlock}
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

export function NpcMissionConversation({ session, saves, pending = "", holdToReveal = false }: {
  session: NpcMissionSession;
  saves?: NpcExpressionSaveState;
  pending?: string;
  /** 추천 표현 카드의 한국어를 꾹 눌러 볼 때만 보이게 한다(기록 화면은 기존대로 바로 보인다) */
  holdToReveal?: boolean;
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
            {suggestion ? <NpcSuggestionCard suggestion={suggestion} saves={saves} holdToReveal={holdToReveal} /> : null}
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
  suggestionHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space.sm },
  suggestionBody: { gap: space.xs },
  holdMeaning: { ...type.body, color: colors.ink },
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
