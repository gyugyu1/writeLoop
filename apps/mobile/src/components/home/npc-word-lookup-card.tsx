import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { ExpressionSaveChip } from "@/components/expression-save-chip";
import PillButton from "@/components/loop-card/pill-button";
import { ApiError, lookupNpcWord } from "@/lib/api";
import type { NpcWordLookupRequest, NpcWordLookupResponse } from "@/lib/types";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import type { NpcExpressionSaveState } from "./use-npc-saved-expressions";

export const WORD_LOOKUP_LOADING = "뜻을 찾아보는 중…";
export const WORD_LOOKUP_ERROR = "잠시 단어 풀이를 불러오지 못했어요. 다시 눌러 주세요.";

export type NpcWordLookup = {
  request: NpcWordLookupRequest;
  result?: NpcWordLookupResponse;
  /** 있으면 실패한 것이다. result도 error도 없으면 찾는 중이다 */
  error?: string;
};

/** 탭한 단어의 풀이 상태. contextKey(지금 보는 대사·페이지·화면)가 바뀌면 닫고 늦게 온 응답은 버린다 */
export function useNpcWordLookup(contextKey: string) {
  const [lookup, setLookup] = useState<NpcWordLookup | null>(null);
  const latest = useRef(0);
  const open = useCallback((request: NpcWordLookupRequest) => {
    const id = ++latest.current;
    setLookup({ request });
    lookupNpcWord(request).then(
      (result) => { if (id === latest.current) setLookup({ request, result }); },
      (cause) => {
        if (id === latest.current) setLookup({ request, error: cause instanceof ApiError ? cause.message : WORD_LOOKUP_ERROR });
      }
    );
  }, []);
  const close = useCallback(() => {
    latest.current += 1;
    setLookup(null);
  }, []);
  useLayoutEffect(() => close, [contextKey, close]);
  return { lookup, open, close, retry: () => { if (lookup) open(lookup.request); } };
}

type Props = {
  lookup: NpcWordLookup;
  saves: NpcExpressionSaveState;
  /** 로그인하지 않으면 저장 칩을 두지 않는다 */
  canSave: boolean;
  onRetry: () => void;
  onClose: () => void;
};

/** 대화창 바로 위에 뜨는 단어 풀이 카드: 표현·품사·뜻·예문과 '내 표현' 저장 */
export function NpcWordLookupCard({ lookup, saves, canSave, onRetry, onClose }: Props) {
  const { request, result, error } = lookup;
  const key = result ? normalizeExpressionKey(result.expression) : "";
  const saveError = key ? saves.errors[key] : undefined;
  return (
    <View testID="npc-word-card" style={styles.card}>
      <View style={styles.head}>
        <View style={styles.title}>
          <Text accessibilityRole="header" style={styles.expression}>{result?.expression ?? request.word}</Text>
          {result ? <Text style={styles.part}>{result.partOfSpeechKo}</Text> : null}
        </View>
        {result && canSave ? (
          <ExpressionSaveChip expression={result.expression} saved={saves.savedKeys.has(key)} saving={saves.savingKeys.has(key)}
            onSave={() => saves.onSave({
              expression: result.expression, meaningKo: result.meaningKo, exampleEn: result.exampleEn, exampleKo: result.exampleKo
            })} />
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="단어 풀이 닫기" onPress={onClose} hitSlop={CLOSE_HIT_SLOP}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.closeText}>닫기</Text>
        </Pressable>
      </View>
      <ScrollView testID="npc-word-card-scroll" keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator
        style={styles.scroll} contentContainerStyle={styles.content}>
        {result ? (
          <>
            <Text style={styles.meaning}>{result.meaningKo}</Text>
            <View style={styles.example}>
              <Text style={styles.exampleEn}>{result.exampleEn}</Text>
              <Text style={styles.exampleKo}>{result.exampleKo}</Text>
            </View>
            {saveError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{saveError}</Text> : null}
          </>
        ) : error ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
            <PillButton label="다시 시도" onPress={onRetry} />
          </>
        ) : (
          <View style={styles.loading} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colors.inkSoft} />
            <Text style={styles.exampleKo}>{WORD_LOOKUP_LOADING}</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/** 머리 줄 높이. 모자란 터치 영역은 hitSlop이 채운다 */
const HEAD_HEIGHT = 28;
const CLOSE_HIT_SLOP = { top: (minTouch - HEAD_HEIGHT) / 2, bottom: (minTouch - HEAD_HEIGHT) / 2, left: space.sm, right: space.sm };

const styles = StyleSheet.create({
  card: { flexShrink: 1, backgroundColor: colors.paper, borderWidth: lineWidth, borderColor: colors.line, borderRadius: radius.field,
    paddingVertical: space.sm, paddingHorizontal: space.md, gap: space.xs, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: HEAD_HEIGHT },
  title: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space.sm },
  expression: { ...type.guide, color: colors.ink, flexShrink: 1 },
  part: { ...type.caption, color: colors.inkSoft },
  close: { minHeight: HEAD_HEIGHT, justifyContent: "center", paddingHorizontal: space.xs },
  closeText: { ...type.label, color: colors.inkSoft },
  pressed: { opacity: 0.7 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: space.sm },
  meaning: { ...type.body, color: colors.ink },
  example: { gap: 2, backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.sm },
  exampleEn: { ...type.label, color: colors.ink },
  exampleKo: { ...type.caption, color: colors.inkSoft },
  loading: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.xs },
  error: { ...type.label, color: colors.removed }
});
