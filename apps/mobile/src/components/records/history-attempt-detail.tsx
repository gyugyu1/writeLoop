import { useState } from "react";
import { Text, View } from "react-native";
import Panel from "@/components/loop-card/panel";
import { derivePracticeFeedbackView } from "@/components/practice-feedback/feedback-view";
import { trimText } from "@/components/practice-feedback/feedback-helpers";
import {
  AttemptArrow,
  DiffText,
  FixBlock,
  Fold,
  PhraseChips,
  PreviousMissionResultRow,
  StrengthLine
} from "@/components/stamp-card/stamp-card-parts";
import { styles as stampStyles } from "@/components/stamp-card/stamp-card-styles";
import type { HistoryAttempt, HistorySession } from "@/lib/types";
import { buildHistoryFeedbackState, formatHistoryTime, getHistoryWordCount } from "./records-helpers";

// 기록 > 질문 기록 창에서 고른 차수 하나의 답과 그때 받은 피드백.
// 연습 화면(도장 카드 화면)과 같은 부품과 이름을 쓴다: 'N차에 쓴 답' 화살표 묶음(가라앉은 면), 고칠 곳 표시와 교정,
// 지난 미션 결과, 잘한 점 한 줄, 접는 칸('모범답안', '더 다듬어 보기(선택)'), 표현 칩('써 볼 표현', '빈칸에 넣을 말', '다른 표현').
// 지난 기록이라 '지금'·'이번에' 같은 말은 쓰지 않고, 고친 표현도 가리지 않는다. 칩은 읽기만 한다(넣을 쓰기 칸이 없다).

export const HISTORY_LEGACY_NOTICE = "이전 형식의 피드백이라 당시 화면에 보였던 내용을 정확히 복원할 수 없어요.";
const BLANK_PHRASES_LABEL = "빈칸에 넣을 말";
const OTHER_PHRASES_LABEL = "다른 표현";
const EXPRESSION_GROUP_LABEL = "써 볼 표현";
const COMPARISON_LABELS = { original: "고칠 문장", revised: "고친 문장" };

export function HistoryAttemptDetail({
  session,
  attempt,
  attempts,
  onSelectAttempt
}: {
  session: HistorySession;
  attempt: HistoryAttempt;
  /** 차수 순으로 늘어놓은 이 질문의 답 전부. 둘 이상이면 화살표로 오간다 */
  attempts: HistoryAttempt[];
  onSelectAttempt: (attemptNo: number) => void;
}) {
  const [isOtherOpen, setIsOtherOpen] = useState(false);
  const [isModelAnswerOpen, setIsModelAnswerOpen] = useState(false);
  const [isRefineOpen, setIsRefineOpen] = useState(false);

  const snapshot = attempt.visibleFeedback ?? null;
  const view = derivePracticeFeedbackView({
    feedbackState: buildHistoryFeedbackState(session, attempt),
    // 지난 기록이라 교정은 모두 펼쳐 둔다
    areAllLanguageCorrectionsVisible: true,
    isCompletionRewriteOpen: false,
    isSubmittingRewrite: false
  });
  const isReady = snapshot?.state === "READY_TO_FINISH";
  const isRewrite = Boolean(snapshot) && !isReady && view.shouldShowCoachMoveCard;

  const index = attempts.findIndex((item) => item.id === attempt.id);
  const previousAttemptNo = index > 0 ? attempts[index - 1].attemptNo : null;
  const nextAttemptNo = index >= 0 && index < attempts.length - 1 ? attempts[index + 1].attemptNo : null;
  const label = `${attempt.attemptNo}차에 쓴 답`;

  // 고칠 문장이 이 답 안에 있으면 답 자리에 고칠 곳을 칠하고 바로 아래 고친 문장을 둔다(연습 화면의 다시 쓰기와 같은 표시)
  const coachBefore = trimText(view.coachMove?.before);
  const coachAfter = trimText(view.coachMove?.after);
  const marked =
    isRewrite && view.shouldShowCoachMoveComparison && coachBefore && coachAfter && attempt.answerText.includes(coachBefore)
      ? { before: attempt.answerText, after: attempt.answerText.replace(coachBefore, coachAfter) }
      : null;
  const allIndexes = view.allLanguageCorrections.map((_, correctionIndex) => correctionIndex);
  const strength = trimText(snapshot?.strength);
  const answerKo = trimText(snapshot?.answerKo);
  const readyHeadline = pickReadyHeadline(snapshot?.completion?.headline, snapshot?.completion?.improvedPoint);

  const enrichment = view.enrichment;
  const refinementChips = view.completionRefinementPhrases.map((phrase) => ({
    phrase: phrase.phrase,
    meaningKo: phrase.meaningKo
  }));
  const hasRefine = view.hasEnrichment || refinementChips.length > 0;

  return (
    <>
      <View style={stampStyles.lastAnswer} testID="history-attempt">
        {attempts.length > 1 ? (
          <View style={stampStyles.lastAnswerHeader}>
            <Text style={[stampStyles.lastAnswerLabel, stampStyles.lastAnswerHeaderLabel]} accessibilityLiveRegion="polite">
              {label}
            </Text>
            <AttemptArrow direction="previous" targetAttemptNo={previousAttemptNo} onPress={onSelectAttempt} />
            <AttemptArrow direction="next" targetAttemptNo={nextAttemptNo} onPress={onSelectAttempt} />
          </View>
        ) : (
          <Text style={stampStyles.lastAnswerLabel}>{label}</Text>
        )}
        <Text style={stampStyles.questionMeta}>
          {`${formatHistoryTime(attempt.createdAt)} · ${getHistoryWordCount(attempt.answerText)}단어`}
        </Text>
        {marked ? (
          <View testID="history-attempt-marked">
            <DiffText before={marked.before} after={marked.after} mode="original" />
          </View>
        ) : (
          <Text style={stampStyles.lastAnswerText}>{attempt.answerText}</Text>
        )}
        {answerKo ? <Text style={stampStyles.lastAnswerKo}>{answerKo}</Text> : null}
        {marked ? (
          <View style={stampStyles.quoteRevised} testID="history-attempt-revised">
            <Text style={stampStyles.swapLabel}>{COMPARISON_LABELS.revised}</Text>
            <DiffText before={marked.before} after={marked.after} mode="revised" />
          </View>
        ) : null}
        {isRewrite ? (
          <FixBlock
            before={coachBefore}
            after={coachAfter}
            showComparison={view.shouldShowCoachMoveComparison && !marked}
            isLanguageFix={view.isLanguageFix}
            isRevisedSentenceRevealed
            onRevealSentence={noop}
            focusCorrections={view.languageCorrections}
            hiddenFocusCount={0}
            areAllFocusVisible
            onToggleAllFocus={noop}
            otherCorrections={view.otherLanguageCorrections}
            isOtherOpen={isOtherOpen}
            onToggleOther={() => setIsOtherOpen((current) => !current)}
            revealedIndexes={allIndexes}
            onRevealCorrection={noop}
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
        <PreviousMissionResultRow result={snapshot?.previousMissionResult} />
        {strength ? <StrengthLine strength={strength} /> : null}
        {!snapshot ? <Text style={stampStyles.lastAnswerKo}>{HISTORY_LEGACY_NOTICE}</Text> : null}
      </View>

      {isRewrite ? (
        <Panel tone="flat" style={stampStyles.refinePanel} testID="history-mission">
          <Text style={stampStyles.lastAnswerLabel}>{`${attempt.attemptNo}차 답에 받은 미션`}</Text>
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
          title="모범답안"
          open={isModelAnswerOpen}
          onToggle={() => setIsModelAnswerOpen((current) => !current)}
          openLabel="모범답안 접기"
          closedLabel="모범답안 펼치기"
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
              <Text style={stampStyles.refineTitle}>{enrichment.focus}</Text>
              {trimText(enrichment.why) ? <Text style={stampStyles.whyText}>{enrichment.why}</Text> : null}
              {trimText(enrichment.instruction) ? <Text style={stampStyles.whyText}>{enrichment.instruction}</Text> : null}
              <View style={stampStyles.frameBox}>
                <Text style={stampStyles.frameLabel}>문장 틀</Text>
                <Text style={stampStyles.frameText}>{enrichment.skeletonEn}</Text>
                {trimText(enrichment.skeletonKo) ? (
                  <Text style={stampStyles.frameMeaning}>{enrichment.skeletonKo}</Text>
                ) : null}
              </View>
              <PhraseChips label={BLANK_PHRASES_LABEL} phrases={view.enrichmentPhrases} />
            </View>
          ) : null}
          <PhraseChips label={OTHER_PHRASES_LABEL} phrases={refinementChips} />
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

function noop() {}
