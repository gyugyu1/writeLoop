import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { ExpressionHintToggle } from "@/components/expression-hint-toggle";
import { HOLD_HINT_TEXT, HoldHint, HoldMeaningText, HoldRevealBubble, useHoldReveal } from "@/components/hold-reveal";
import type { NpcExpressionSaveState } from "@/components/home/use-npc-saved-expressions";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import { useHoldScrollLock } from "@/components/npc-hold-scroll-lock";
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
 * 꾹 누름으로 치는 시간(ms). 터치가 시작(onPressIn)된 때부터 직접 재서, Pressable의 onLongPress가 스크롤 칸 안에서
 * 늦거나 취소돼도 이 시간이 지나면 뜻을 보인다. 짧은 탭(보통 100ms 안팎)은 넘지 않는다.
 */
const HOLD_REVEAL_MS = 160;
/** 누른 손가락이 칩·카드 밖으로 이만큼(dp) 벗어나도 누름을 놓친 것으로 치지 않는다(손가락 떨림·스크롤 칸 안 미세 움직임) */
const HOLD_RETENTION = { top: 48, bottom: 48, left: 48, right: 48 } as const;
/** 글만 있는 표현 힌트의 터치 영역을 넓힌다(글 높이 ~20dp + 위아래 14 = 48dp 이상) */
const HINT_HIT_SLOP = { top: 14, bottom: 14, left: 8, right: 8 } as const;

/** 터치 시작 뒤 HOLD_REVEAL_MS가 지나면 fire를 부르는 타이머(손을 떼거나 사라질 때 취소) */
function useHoldTimer(fire: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(fire);
  latest.current = fire;
  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const start = useCallback(() => {
    cancel();
    timer.current = setTimeout(() => {
      timer.current = null;
      latest.current();
    }, HOLD_REVEAL_MS);
  }, [cancel]);
  useEffect(() => cancel, [cancel]);
  return { start, cancel };
}

/** 짧은 탭을 받기만 하고 아무것도 하지 않는다. 입력창에 넣지 않는다(onPress가 없으면 일부 안드로이드 기기에서 눌림 전달이 불안정하다) */
const ignoreTap = () => {};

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
 * 접어 둔 '표현 힌트': 타깃·추천 표현을 순수 참고용 태그(테두리·밑줄 없이 옅은 바탕)로 보여 준다(보너스·성공 표시 없음). 눌러도 답장 칸에 들어가지 않는다 — 보고 직접 쓴다.
 * 한국어 뜻(meanings)이 있는 칩만 꾹 누르는 동안 뜻을 보여 주고(손을 떼면 사라짐), 뜻이 없는 칩은 터치에 반응하지 않는 정적 표시다.
 * 뜻 말풍선은 칩 줄 바로 위에 떠서(칩·키보드 높이를 밀지 않고 손가락에 가리지 않는다) 누르는 동안 또렷이 보인다.
 * 꾹 누르는 동안은 칩 줄·바깥 스크롤이 손가락 떨림을 스크롤로 가로채지 못하게 잠근다.
 * strip이면 키보드 위 가로 한 줄로 펼친다.
 */
export function NpcExpressionHints({ hints, strip = false, open, onOpenChange, meanings }: {
  hints: string[];
  strip?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  meanings?: NpcExpressionMeanings;
}) {
  const [holding, setHolding] = useState<string | null>(null);
  const pendingHint = useRef<string | null>(null);
  const timer = useHoldTimer(() => {
    if (pendingHint.current) setHolding(pendingHint.current);
  });
  const meaningOf = (hint: string) => meanings?.[normalizeExpressionKey(hint)] ?? "";
  const holdingMeaning = holding ? meaningOf(holding) : "";
  useHoldScrollLock(Boolean(holdingMeaning));
  if (hints.length === 0) return null;
  const anyMeaning = hints.some((hint) => meaningOf(hint));
  const release = () => {
    timer.cancel();
    pendingHint.current = null;
    setHolding(null);
  };
  const chips = hints.map((hint) => {
    const meaning = meaningOf(hint);
    if (!meaning) {
      return (
        <View key={hint} accessible accessibilityLabel={hint} style={styles.targetChip}>
          <Text style={styles.target}>{hint}</Text>
        </View>
      );
    }
    // 뜻이 있는 칩: 짧은 탭에는 아무 일도 없고(입력 안 함), 꾹 누르는 동안만 뜻 말풍선이 뜬다(눌림 효과·버튼 역할은 두지 않는다).
    // 터치 시작부터 직접 시간을 재고(onPressIn) onLongPress도 함께 받아, 가로·세로 스크롤 칸 안에서도 놓치지 않는다
    return (
      <Pressable key={hint} accessible accessibilityLabel={`${hint}. ${meaning}`}
        accessibilityHint="꾹 누르면 한국어 뜻이 보여요" delayLongPress={HOLD_REVEAL_MS}
        pressRetentionOffset={HOLD_RETENTION} hitSlop={HINT_HIT_SLOP} style={styles.targetChip}
        onPress={ignoreTap}
        onPressIn={() => {
          pendingHint.current = hint;
          timer.start();
        }}
        onLongPress={() => {
          timer.cancel();
          setHolding(hint);
        }}
        onPressOut={release}>
        <Text style={styles.target}>{hint}</Text>
      </Pressable>
    );
  });
  const banner = holding && holdingMeaning ? (
    <HoldRevealBubble key={holding} testID="npc-hint-meaning" style={styles.hintBubble}>
      <HoldMeaningText expression={holding} meaning={holdingMeaning} />
    </HoldRevealBubble>
  ) : null;
  return (
    <ExpressionHintToggle open={open} onOpenChange={onOpenChange} testID="npc-expression-hints"
      headerNote={anyMeaning ? HOLD_HINT_TEXT : undefined}>
      {/* 말풍선은 칩 줄 위에 겹쳐 뜬다: 자리를 차지하지 않아 칩이 밀리지 않고, 누른 손가락 아래가 아니라 위라 가려지지 않는다 */}
      <View style={styles.chipArea}>
        {strip ? (
          <ScrollView horizontal testID="npc-phrase-strip" accessibilityLabel="표현 힌트" keyboardShouldPersistTaps="always"
            nestedScrollEnabled scrollEnabled={!holdingMeaning} showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.targetStrip} style={styles.targetStripScroll}>
            {chips}
          </ScrollView>
        ) : (
          <View style={styles.targetList}>{chips}</View>
        )}
        {banner}
      </View>
    </ExpressionHintToggle>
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
  const holdTimer = useHoldTimer(hold.onLongPress);
  useHoldScrollLock(hold.visible);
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
            accessibilityHint="꾹 누르면 한국어 뜻이 보여요" delayLongPress={HOLD_REVEAL_MS} pressRetentionOffset={HOLD_RETENTION}
            style={styles.suggestionBody} onPress={ignoreTap}
            onPressIn={() => {
              hold.onPressIn();
              holdTimer.start();
            }}
            onLongPress={() => {
              holdTimer.cancel();
              hold.onLongPress();
            }}
            onPressOut={() => {
              holdTimer.cancel();
              hold.onPressOut();
            }}>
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
  targetList: { flexDirection: "row", flexWrap: "wrap", columnGap: space.xs, rowGap: space.xs },
  chipArea: { alignSelf: "stretch" },
  // 뜻 말풍선: 칩 줄 바로 위에 겹쳐 뜬다(자리를 차지하지 않고 손가락에 가려지지 않는다)
  hintBubble: { position: "absolute", left: 0, right: 0, bottom: "100%", marginBottom: space.xs, zIndex: 20, elevation: 8,
    borderWidth: 2, backgroundColor: colors.panel },
  targetStripScroll: { flexGrow: 0 },
  targetStrip: { columnGap: space.xs, alignItems: "center" },
  // 표현 힌트 한 개: 읽기용 태그(옅은 바탕, 테두리·밑줄 없음 — 링크·버튼처럼 보이지 않게). 터치 영역은 hitSlop이 넓힌다
  targetChip: { paddingVertical: 2, paddingHorizontal: space.sm, maxWidth: "100%", backgroundColor: colors.sunken, borderRadius: radius.chip },
  target: { ...type.label, color: colors.ink },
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
