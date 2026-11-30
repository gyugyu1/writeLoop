import { useState } from "react";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { filterSuggestedRefinementExpressions } from "@/lib/refinement-recommendations";
import type { FeedbackCoachMove, VisibleFeedbackSnapshot } from "@/lib/types";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 그때 화면에 보였던 피드백(스냅샷)을 다시 그린다. 기록 화면과 다시쓰기 화면의 "이전 피드백"이 함께 쓴다.
// 다시 쓰는 중(hideLanguageFixAnswers)에는 문장 교정 미션의 고친 표현과 고친 문장을 눌러야 보이게 가린다. 기록 화면은 다 보인다.
// 추천 표현은 실제 피드백 화면과 같은 규칙으로 고른다(숨김 표시, 자리표시자, 이미 쓴 표현 제외).
type VisiblePracticeFeedbackContentProps = {
  snapshot?: VisibleFeedbackSnapshot | null;
  learnerAnswer?: string | null;
  hideLanguageFixAnswers?: boolean;
};

const LANGUAGE_FIX_INSTRUCTION =
  "이유를 보고 표시된 곳을 직접 고쳐 보세요. 막히면 고친 표현을 눌러 확인해요.";

type Phrase = {
  phrase: string;
  meaningKo: string;
};

function trimText(value?: string | null) {
  return value?.trim() ?? "";
}

function toPhrases(phrases: FeedbackCoachMove["suggestedPhrases"]): Phrase[] {
  return (phrases ?? [])
    .map((phrase) =>
      typeof phrase === "string"
        ? { phrase: phrase.trim(), meaningKo: "" }
        : { phrase: trimText(phrase?.phrase), meaningKo: trimText(phrase?.meaningKo) }
    )
    .filter((phrase) => phrase.phrase !== "");
}

function PhraseList({ phrases }: { phrases: Phrase[] }) {
  if (phrases.length === 0) {
    return null;
  }
  return (
    <View style={styles.expressionList}>
      {phrases.map((phrase) => (
        <View
          key={phrase.phrase}
          accessible
          accessibilityLabel={phrase.meaningKo ? `${phrase.phrase}, ${phrase.meaningKo}` : phrase.phrase}
          style={styles.expressionChip}
        >
          <Text style={styles.expressionText}>{phrase.phrase}</Text>
          {phrase.meaningKo ? <Text style={styles.expressionMeaning}>{phrase.meaningKo}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function Skeleton({ move }: { move: FeedbackCoachMove }) {
  if (!trimText(move.skeletonEn)) {
    return null;
  }
  return (
    <View style={styles.instruction}>
      <Text style={styles.sectionLabel}>문장 틀</Text>
      <Text style={styles.body}>{move.skeletonEn}</Text>
      {trimText(move.skeletonKo) ? <Text style={styles.expressionMeaning}>{move.skeletonKo}</Text> : null}
    </View>
  );
}

export function VisiblePracticeFeedbackContent({
  snapshot,
  learnerAnswer,
  hideLanguageFixAnswers = false
}: VisiblePracticeFeedbackContentProps) {
  const [isModelAnswerOpen, setIsModelAnswerOpen] = useState(false);
  const [areAllLanguageCorrectionsVisible, setAreAllLanguageCorrectionsVisible] =
    useState(false);
  const [revealedLanguageCorrectionIndexes, setRevealedLanguageCorrectionIndexes] = useState<number[]>([]);
  const [isRevisedSentenceRevealed, setIsRevisedSentenceRevealed] = useState(false);

  if (!snapshot) {
    return (
      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          이전 형식의 피드백이라 당시 화면에 보였던 내용을 정확히 복원할 수 없어요.
        </Text>
      </View>
    );
  }

  const coachMove = snapshot.coachMove;
  const expressions = filterSuggestedRefinementExpressions(snapshot.refinementExpressions, learnerAnswer)
    .map((expression) => ({ phrase: trimText(expression.expression), meaningKo: trimText(expression.meaningKo) }))
    .filter((expression) => expression.phrase !== "");
  const enrichment = snapshot.completion?.enrichment ?? null;
  const hasEnrichment = Boolean(trimText(enrichment?.focus) && trimText(enrichment?.skeletonEn));
  const allLanguageCorrections = coachMove?.languageCorrections ?? [];
  const languageCorrections = areAllLanguageCorrectionsVisible
    ? allLanguageCorrections
    : allLanguageCorrections.slice(0, 4);
  const hiddenLanguageCorrectionCount = Math.max(
    0,
    allLanguageCorrections.length - 4
  );
  const isLanguageFix = trimText(coachMove?.focusType).toUpperCase() === "LANGUAGE_FIX";
  const shouldHideAnswers = hideLanguageFixAnswers && isLanguageFix;

  return (
    <View style={styles.stack}>
      {trimText(snapshot.strength) ? (
        <View style={styles.strengthCard}>
          <Text style={styles.strengthTitle}>잘한 점</Text>
          <Text style={styles.body}>{snapshot.strength}</Text>
        </View>
      ) : null}

      {snapshot.state === "NEEDS_REWRITE" && coachMove ? (
        <View style={styles.coachCard}>
          <Text style={styles.title}>{trimText(coachMove.focus) || "다음에 반영할 한 가지"}</Text>
          {trimText(coachMove.before) || trimText(coachMove.after) ? (
            <View style={styles.swapStack}>
              {trimText(coachMove.before) ? (
                <View style={styles.swapBefore}>
                  <Text style={styles.swapLabel}>지금</Text>
                  <Text style={styles.body}>{coachMove.before}</Text>
                </View>
              ) : null}
              {trimText(coachMove.after) && shouldHideAnswers && !isRevisedSentenceRevealed ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setIsRevisedSentenceRevealed(true)}
                  style={({ pressed }) => [
                    styles.correctionToggle,
                    pressed ? styles.correctionTogglePressed : null
                  ]}
                >
                  <Text style={styles.correctionToggleText}>고친 문장 전체 보기</Text>
                </Pressable>
              ) : trimText(coachMove.after) ? (
                <View style={styles.swapAfter}>
                  <Text style={styles.swapLabel}>
                    {isLanguageFix ? "이번에 고친 문장" : "적용"}
                  </Text>
                  <Text style={styles.body}>{coachMove.after}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {languageCorrections.length > 0 ? (
            <View style={styles.correctionList}>
              {languageCorrections.map((correction, index) => (
                <View
                  key={`${correction.kind}-${correction.before ?? ""}-${index}`}
                  style={styles.correctionItem}
                >
                  <Text style={styles.correctionLabel}>{correction.label}</Text>
                  {!(trimText(correction.before) || trimText(correction.after)) ? null : shouldHideAnswers
                    && trimText(correction.after)
                    && !revealedLanguageCorrectionIndexes.includes(index) ? (
                    <View style={styles.correctionHiddenRow}>
                      {trimText(correction.before) ? (
                        <Text style={styles.correctionSwap}>{`${correction.before} → `}</Text>
                      ) : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${index + 1}번째 교정${trimText(correction.before) ? ` ${trimText(correction.before)}` : ""}의 고친 표현 보기`}
                        hitSlop={(minTouch - 36) / 2}
                        onPress={() =>
                          setRevealedLanguageCorrectionIndexes((current) =>
                            current.includes(index) ? current : [...current, index]
                          )
                        }
                        style={({ pressed }) => [
                          styles.correctionReveal,
                          pressed ? styles.correctionTogglePressed : null
                        ]}
                      >
                        <Text style={styles.correctionToggleText}>고친 표현 보기</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Text style={styles.correctionSwap}>
                      {trimText(correction.before) ? `${correction.before} → ` : ""}
                      {correction.after}
                    </Text>
                  )}
                  <Text style={styles.correctionReason}>{correction.reason}</Text>
                </View>
              ))}
              {hiddenLanguageCorrectionCount > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: areAllLanguageCorrectionsVisible }}
                  onPress={() =>
                    setAreAllLanguageCorrectionsVisible((current) => !current)
                  }
                  style={({ pressed }) => [
                    styles.correctionToggle,
                    pressed ? styles.correctionTogglePressed : null
                  ]}
                >
                  <Text style={styles.correctionToggleText}>
                    {areAllLanguageCorrectionsVisible
                      ? "추가 교정 접기"
                      : `교정 ${hiddenLanguageCorrectionCount}개 더 보기`}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {trimText(coachMove.why) ? <Text style={styles.body}>{coachMove.why}</Text> : null}
          {shouldHideAnswers || trimText(coachMove.instruction) ? (
            <View style={styles.instruction}>
              <Text style={styles.sectionLabel}>다시 쓸 때</Text>
              <Text style={styles.body}>
                {shouldHideAnswers ? LANGUAGE_FIX_INSTRUCTION : coachMove.instruction}
              </Text>
            </View>
          ) : null}
          <Skeleton move={coachMove} />
          <PhraseList phrases={toPhrases(coachMove.suggestedPhrases)} />
        </View>
      ) : null}

      {snapshot.state === "READY_TO_FINISH" ? (
        <View style={styles.readyCard}>
          <View style={styles.readyHeader}>
            <View style={styles.readyStamp} accessible={false} importantForAccessibility="no-hide-descendants">
              <Text style={styles.readyStampText}>완료</Text>
            </View>
            <View style={styles.readyCopy}>
              <Text style={styles.title}>완료할 준비가 됐어요</Text>
              <Text style={styles.headline}>
                {trimText(snapshot.completion?.headline) ||
                  trimText(snapshot.completion?.improvedPoint) ||
                  "이 답으로 질문을 완료할 수 있어요."}
              </Text>
            </View>
          </View>

          <PhraseList phrases={expressions} />

          {trimText(snapshot.modelAnswer) ? (
            <View style={styles.modelAnswer}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: isModelAnswerOpen }}
                onPress={() => setIsModelAnswerOpen((current) => !current)}
                style={styles.modelAnswerToggleRow}
              >
                <Text style={styles.modelAnswerToggle}>
                  {isModelAnswerOpen ? "모범답안 접기" : "모범답안 펼쳐보기"}
                </Text>
                <SymbolView
                  name={
                    isModelAnswerOpen
                      ? { ios: "chevron.up", android: "expand_less", web: "expand_less" }
                      : { ios: "chevron.down", android: "expand_more", web: "expand_more" }
                  }
                  size={18}
                  weight="bold"
                  tintColor={colors.ink}
                />
              </Pressable>
              {isModelAnswerOpen ? (
                <View style={styles.modelAnswerBody}>
                  <Text style={styles.body}>{snapshot.modelAnswer}</Text>
                  {trimText(snapshot.modelAnswerKo) ? (
                    <Text style={styles.translation}>{snapshot.modelAnswerKo}</Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {snapshot.state === "READY_TO_FINISH" && enrichment && hasEnrichment ? (
        <View style={styles.coachCard}>
          <Text style={styles.title}>더 풍부하게 써 보기 · 선택</Text>
          <Text style={styles.focusText}>{enrichment.focus}</Text>
          {trimText(enrichment.why) ? <Text style={styles.body}>{enrichment.why}</Text> : null}
          {trimText(enrichment.instruction) ? (
            <View style={styles.instruction}>
              <Text style={styles.sectionLabel}>다시 쓸 때</Text>
              <Text style={styles.body}>{enrichment.instruction}</Text>
            </View>
          ) : null}
          <Skeleton move={enrichment} />
          <PhraseList phrases={toPhrases(enrichment.suggestedPhrases).slice(0, 4)} />
        </View>
      ) : null}
    </View>
  );
}

// 모양은 도장 카드 화면의 공통 값(src/theme/loop-card.ts)만 쓴다. 지난 차수를 다시 보는 곳이라 주황(지금 할 일)은 쓰지 않는다.
// 큰 제목은 두지 않는다: 판 제목은 17pt 굵게, 칸 이름은 13pt 라벨, 본문은 16pt.
const styles = StyleSheet.create({
  stack: {
    gap: space.md
  },
  notice: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  noticeText: {
    ...type.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.inkSoft
  },
  strengthCard: {
    gap: space.xs,
    borderRadius: radius.field,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  strengthTitle: {
    ...type.caption,
    color: colors.added,
    fontFamily: fontFamilyFor("700")
  },
  coachCard: {
    gap: space.md,
    borderRadius: radius.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.lg
  },
  readyCard: {
    gap: space.md,
    borderRadius: radius.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.lg
  },
  readyHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md
  },
  // 완료 칸과 같은 잉크로 찍은 작은 도장. 이 차수에서 완료할 수 있었다는 표시
  readyStamp: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.stamp,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "-12deg" }]
  },
  readyStampText: {
    fontSize: 11,
    lineHeight: 14,
    color: colors.panel,
    fontFamily: fontFamilyFor("700")
  },
  readyCopy: {
    flex: 1,
    gap: 2
  },
  sectionLabel: {
    ...type.caption,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("700")
  },
  title: {
    ...type.title,
    fontSize: 17,
    lineHeight: 24,
    color: colors.ink
  },
  headline: {
    ...type.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.inkSoft
  },
  focusText: {
    ...type.body,
    color: colors.ink,
    fontFamily: fontFamilyFor("700")
  },
  body: {
    ...type.body,
    color: colors.ink
  },
  swapStack: {
    gap: space.sm
  },
  swapBefore: {
    gap: space.xs,
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  swapAfter: {
    gap: space.xs,
    borderRadius: radius.field,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  swapLabel: {
    ...type.caption,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("700")
  },
  correctionList: {
    gap: space.sm
  },
  correctionItem: {
    gap: space.xs,
    borderRadius: radius.field,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  correctionLabel: {
    ...type.caption,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("700")
  },
  correctionSwap: {
    ...type.body,
    color: colors.ink,
    fontFamily: fontFamilyFor("700")
  },
  correctionReason: {
    ...type.caption,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSoft
  },
  correctionToggle: {
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: space.xl
  },
  correctionTogglePressed: {
    transform: [{ scale: 0.97 }]
  },
  correctionHiddenRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.sm
  },
  correctionReveal: {
    minHeight: 36,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: space.md
  },
  correctionToggleText: {
    ...type.button,
    fontSize: 15,
    color: colors.ink
  },
  instruction: {
    gap: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty,
    paddingTop: space.md
  },
  expressionList: {
    gap: space.sm
  },
  expressionChip: {
    gap: 2,
    borderRadius: radius.chip,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2
  },
  expressionText: {
    ...type.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
    fontFamily: fontFamilyFor("700")
  },
  expressionMeaning: {
    ...type.caption,
    color: colors.inkMute
  },
  modelAnswer: {
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty,
    paddingTop: space.xs
  },
  modelAnswerToggleRow: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm
  },
  modelAnswerToggle: {
    ...type.label,
    fontSize: 15,
    color: colors.ink,
    fontFamily: fontFamilyFor("700")
  },
  modelAnswerBody: {
    gap: space.sm
  },
  translation: {
    ...type.caption,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkMute
  }
});
