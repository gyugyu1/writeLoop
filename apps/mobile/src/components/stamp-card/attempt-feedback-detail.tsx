import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import Panel from "@/components/loop-card/panel";
import { derivePracticeFeedbackView } from "@/components/practice-feedback/feedback-view";
import { trimText } from "@/components/practice-feedback/feedback-helpers";
import type { LanguageFixAnswerReveal } from "@/components/practice-feedback/use-language-fix-reveal";
import {
  DiffText,
  FixBlock,
  Fold,
  MinorTipsBlock,
  PhraseChips,
  PlusDivider,
  PreviousMissionResultRow,
  RevealAnswerButton,
  StrengthLine
} from "@/components/stamp-card/stamp-card-parts";
import { styles as stampStyles } from "@/components/stamp-card/stamp-card-styles";
import { mergeLanguageReveal } from "@/lib/language-reveal";
import type { PracticeFeedbackState } from "@/lib/practice-feedback-state";
import type { LanguageRevealContext } from "@/lib/types";

// 기록 질문 창과 연습 도장 창에서 읽는 답과 피드백. 표현 칩은 읽기 전용이다.

const HISTORY_LEGACY_NOTICE = "이전 형식의 피드백이라 당시 화면에 보였던 내용을 정확히 복원할 수 없어요.";
const OTHER_PHRASES_LABEL = "다른 표현";
const EXPRESSION_GROUP_LABEL = "써 볼 표현";
const COMPARISON_LABELS = { original: "고칠 문장", revised: "고친 문장" };
const ACTIVE_MISSION_CORRECTION_LIMIT = 4;

export function AttemptFeedbackDetail({
  feedbackState,
  answerHeading,
  hideLanguageFixAnswers = false,
  limitLanguageCorrections = false,
  currentAnswerReveal
}: {
  feedbackState: PracticeFeedbackState;
  answerHeading?: ReactNode;
  hideLanguageFixAnswers?: boolean;
  limitLanguageCorrections?: boolean;
  currentAnswerReveal?: LanguageFixAnswerReveal;
}) {
  const [isOtherOpen, setIsOtherOpen] = useState(false);
  const [areAllFocusVisible, setAreAllFocusVisible] = useState(false);
  const [isModelAnswerOpen, setIsModelAnswerOpen] = useState(false);
  const [isRefineOpen, setIsRefineOpen] = useState(false);
  const [localRevealContext, setLocalRevealContext] = useState<LanguageRevealContext>();

  const { answer, feedback } = feedbackState;
  const snapshot = feedback.visibleFeedback ?? null;
  const view = derivePracticeFeedbackView({
    feedbackState,
    // 현재 미션 도장은 아래에서 예전처럼 첫 네 줄만 먼저 보인다.
    areAllLanguageCorrectionsVisible: true,
    isCompletionRewriteOpen: false,
    isSubmittingRewrite: false
  });
  const isReady = snapshot?.state === "READY_TO_FINISH";
  const isRewrite = Boolean(snapshot) && !isReady && view.shouldShowCoachMoveCard;
  const answerReveal: LanguageFixAnswerReveal | undefined = hideLanguageFixAnswers && view.isLanguageFix
    ? currentAnswerReveal ?? {
        context: localRevealContext,
        onReveal: (reveal) => setLocalRevealContext((current) => mergeLanguageReveal(current, reveal))
      }
    : undefined;

  const shouldLimitCorrections = limitLanguageCorrections && view.isLanguageFix;
  const showAllFocus = !shouldLimitCorrections || areAllFocusVisible;
  const focusCorrections = showAllFocus
    ? view.languageCorrections
    : view.languageCorrections.slice(0, ACTIVE_MISSION_CORRECTION_LIMIT);
  const hiddenFocusCount = shouldLimitCorrections
    ? Math.max(0, view.languageCorrections.length - ACTIVE_MISSION_CORRECTION_LIMIT)
    : 0;

  // 고칠 문장이 이 답 안에 있으면 답 자리에 고칠 곳을 칠하고 바로 아래 고친 문장을 둔다(연습 화면의 다시 쓰기와 같은 표시)
  const coachBefore = trimText(view.coachMove?.before);
  const coachAfter = trimText(view.coachMove?.after);
  const marked =
    isRewrite && view.shouldShowCoachMoveComparison && coachBefore && coachAfter && answer.includes(coachBefore)
      ? { before: answer, after: answer.replace(coachBefore, coachAfter) }
      : null;
  const strength = trimText(snapshot?.strength);
  const answerKo = trimText(snapshot?.answerKo);
  const readyHeadline = pickReadyHeadline(snapshot?.completion?.headline, snapshot?.completion?.improvedPoint);

  const enrichment = view.enrichment;
  const refinementChips = view.completionRefinementPhrases.map((phrase) => ({
    phrase: phrase.phrase,
    meaningKo: phrase.meaningKo,
    guidanceKo: phrase.guidanceKo,
    exampleEn: phrase.exampleEn
  }));
  const hasRefine = view.hasEnrichment || refinementChips.length > 0;

  return (
    <>
      <View style={stampStyles.lastAnswer} testID="history-attempt">
        {answerHeading ?? <Text style={stampStyles.lastAnswerLabel}>{`${feedback.attemptNo}차에 쓴 답`}</Text>}
        {marked ? (
          <View testID="history-attempt-marked">
            <Text style={stampStyles.swapLabel}>{COMPARISON_LABELS.original}</Text>
            <DiffText before={marked.before} after={marked.after} mode="original" showInsertMarks={!view.isLanguageFix} />
          </View>
        ) : (
          <Text style={stampStyles.lastAnswerText}>{answer}</Text>
        )}
        {answerKo ? <Text style={stampStyles.lastAnswerKo}>{answerKo}</Text> : null}
        {marked ? (
          answerReveal && !answerReveal.context?.fullSentenceRevealed ? (
            <RevealAnswerButton onPress={() => answerReveal.onReveal({ fullSentence: true })} />
          ) : (
            <View style={stampStyles.quoteRevised} testID="history-attempt-revised">
              <Text style={stampStyles.swapLabel}>{COMPARISON_LABELS.revised}</Text>
              <DiffText before={marked.before} after={marked.after} mode="revised" />
            </View>
          )
        ) : null}
        {isRewrite ? (
          <FixBlock
            before={coachBefore}
            after={coachAfter}
            showComparison={view.shouldShowCoachMoveComparison && !marked}
            isLanguageFix={view.isLanguageFix}
            answerReveal={answerReveal}
            focusCorrections={focusCorrections}
            hiddenFocusCount={hiddenFocusCount}
            areAllFocusVisible={showAllFocus}
            onToggleAllFocus={() => setAreAllFocusVisible((current) => !current)}
            otherCorrections={view.otherLanguageCorrections}
            isOtherOpen={isOtherOpen}
            onToggleOther={() => setIsOtherOpen((current) => !current)}
            why={trimText(view.coachMove?.why)}
            showWhyLabel={view.shouldShowCorrectionReasonLabel}
            labels={COMPARISON_LABELS}
          />
        ) : null}
        {isReady ? (
          <View style={stampStyles.resultRow} testID="history-attempt-ready">
            <View style={{ flex: 1 }}>
              <Text style={stampStyles.resultLabel}>완료할 준비가 됐어요</Text>
              {readyHeadline ? <Text style={stampStyles.resultText}>{readyHeadline}</Text> : null}
            </View>
          </View>
        ) : null}
        {isReady && view.completionMinorTips.length > 0 ? (
          <MinorTipsBlock tips={view.completionMinorTips} variant="inline" />
        ) : null}
        <PreviousMissionResultRow result={snapshot?.previousMissionResult} />
        {strength ? <StrengthLine strength={strength} /> : null}
        {!snapshot ? <Text style={stampStyles.lastAnswerKo}>{HISTORY_LEGACY_NOTICE}</Text> : null}
      </View>

      {isRewrite ? (
        <Panel tone="flat" style={stampStyles.refinePanel} testID="history-mission">
          <Text style={stampStyles.lastAnswerLabel}>{`${feedback.attemptNo}차 답에 받은 미션`}</Text>
          <Text style={stampStyles.refineTitle}>{view.coachHeadline}</Text>
          {/* 그때 서버가 준 안내 그대로. 연습 화면이 문장 교정 미션에 바꿔 보이는 '직접 고쳐 보세요'는 쓰는 중에만 맞는 말이라 쓰지 않는다 */}
          {trimText(view.coachMove?.instruction) ? (
            <Text style={stampStyles.whyText}>{view.coachMove?.instruction}</Text>
          ) : null}
          {view.coachSkeleton ? (
            <View style={stampStyles.frameBox}>
              <Text style={stampStyles.frameLabel}>문장 틀</Text>
              <Text style={stampStyles.frameText}>{view.coachSkeleton}</Text>
              {view.coachSkeletonKo ? <Text style={stampStyles.frameMeaning}>{view.coachSkeletonKo}</Text> : null}
            </View>
          ) : null}
          <PhraseChips label={EXPRESSION_GROUP_LABEL} phrases={view.coachSuggestedPhrases} />
        </Panel>
      ) : null}

      {isReady && view.modelAnswer ? (
        <Fold
          testID="history-model-answer"
          title="이렇게도 다듬어요"
          open={isModelAnswerOpen}
          onToggle={() => setIsModelAnswerOpen((current) => !current)}
          openLabel="이렇게도 다듬어요 접기"
          closedLabel="이렇게도 다듬어요 펼치기"
        >
          <Text style={stampStyles.modelAnswerEn}>{view.modelAnswer}</Text>
          {view.modelAnswerKo ? <Text style={stampStyles.modelAnswerKo}>{view.modelAnswerKo}</Text> : null}
        </Fold>
      ) : null}

      {isReady && hasRefine ? (
        <Fold
          testID="history-refine"
          title="더 다듬어 보기(선택)"
          open={isRefineOpen}
          onToggle={() => setIsRefineOpen((current) => !current)}
        >
          {view.hasEnrichment && enrichment ? (
            <View style={stampStyles.refinePanel}>
              {trimText(enrichment.why) || trimText(enrichment.instruction) ? (
                <View style={stampStyles.refineGuideGroup}>
                  {trimText(enrichment.why) ? <Text style={stampStyles.refineGuideText}>{enrichment.why}</Text> : null}
                  {trimText(enrichment.instruction) ? (
                    <Text style={stampStyles.refineGuideText}>{enrichment.instruction}</Text>
                  ) : null}
                </View>
              ) : null}
              <View style={stampStyles.refineFrameGroup}>
                <View style={stampStyles.frameBox}>
                  <Text style={stampStyles.frameLabel}>문장 틀</Text>
                  <Text style={stampStyles.frameText}>{enrichment.skeletonEn}</Text>
                  {trimText(enrichment.skeletonKo) ? (
                    <Text style={stampStyles.frameMeaning}>{enrichment.skeletonKo}</Text>
                  ) : null}
                </View>
                {view.enrichmentPhrases.length > 0 ? (
                  <>
                    <PlusDivider />
                    <PhraseChips phrases={view.enrichmentPhrases} />
                  </>
                ) : null}
              </View>
            </View>
          ) : null}
          {refinementChips.length > 0 ? (
            <View style={view.hasEnrichment ? stampStyles.otherPhrasesSection : undefined}>
              <PhraseChips label={OTHER_PHRASES_LABEL} phrases={refinementChips} />
            </View>
          ) : null}
        </Fold>
      ) : null}
    </>
  );
}

function pickReadyHeadline(...values: (string | null | undefined)[]) {
  for (const value of values) {
    const text = trimText(value);
    if (text) {
      return text;
    }
  }
  return "";
}
