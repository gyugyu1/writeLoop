import { useState, type Ref } from "react";
import { colors } from "@/theme/loop-card";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle
} from "react-native";
import { InlineLoadingStages } from "@/components/loop-card/loading-progress";
import { BookmarkSaveButton, PhraseChip, PhraseChipGroup } from "@/components/loop-card/phrase-chip";
import ProblemReportLink from "@/components/problem-report-link";
import { buildAnswerComparison, type AnswerDiffSegment } from "@/lib/answer-diff";
import {
  formatNowInEnglishTime,
  type NowInEnglishAiReflection,
  type NowInEnglishAiReflectionExpression,
  type NowInEnglishEntry
} from "@/lib/now-in-english";
import type { NowInEnglishCoachFeedbackResponse } from "@/lib/types";
import { type NowInEnglishEntryGroup, hasUsefulCoachSuggestion } from "./now-helpers";
import { styles } from "./now-styles";

// Now in English 화면의 카드와 조절 버튼: 기록 타임라인, 돌아보기 카드, 바로 코치 피드백 카드, 조용한 시간·알림 간격 조절.
type CoachExpressionActions = {
  onToggleExpression: (expression: NowInEnglishAiReflectionExpression) => void;
  isExpressionSaved: (expression: string) => boolean;
  isSavingExpression: (expression: string) => boolean;
};

export function EntryTimeline({
  groups,
  emptyTitle,
  emptyBody,
  instantCoachEntryId,
  ...expressionActions
}: CoachExpressionActions & {
  groups: NowInEnglishEntryGroup[];
  emptyTitle: string;
  emptyBody: string;
  /** 위의 즉시 코치 카드에 열려 있는 문장. 같은 피드백을 두 번 펼치지 않는다. */
  instantCoachEntryId: string | null;
}) {
  if (groups.length === 0) {
    return (
      <View style={styles.emptyListCard}>
        <Text style={styles.emptyListTitle}>{emptyTitle}</Text>
        <Text style={styles.emptyListBody}>{emptyBody}</Text>
      </View>
    );
  }

  return (
    <View style={styles.timelineList}>
      {groups.map((group) => (
        <View key={group.dateKey} style={styles.timelineGroup}>
          <View style={styles.timelineGroupHeader}>
            <Text style={styles.timelineDateLabel}>{group.label}</Text>
            <Text style={styles.timelineCount}>{group.entries.length}개 남겼어요</Text>
          </View>
          <View style={styles.entryList}>
            {group.entries.map((entry) => (
              <View key={entry.id} style={styles.entryCard}>
                <Text style={styles.entryTime}>{formatNowInEnglishTime(entry.createdAt)}</Text>
                {entry.polishedFromText ? (
                  <PolishedComparison before={entry.polishedFromText} after={entry.text} />
                ) : (
                  <Text style={styles.entryText}>{entry.text}</Text>
                )}
                {entry.coachFeedback && entry.id !== instantCoachEntryId ? (
                  <SavedCoachFeedback
                    key={entry.text}
                    text={entry.text}
                    feedback={entry.coachFeedback}
                    {...expressionActions}
                  />
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const PUNCTUATION_ONLY = /^[.,!?;:"“”()[\]{}…]+$/;

// 문장 하나를 그린다. 비교 조각이 있으면 문답 완료 화면처럼 띄어쓰기는 칠하지 않고 바뀐 낱말만 칠한다.
function DiffText({
  style,
  text,
  segments,
  changedStyle,
  changedTestID
}: {
  style: StyleProp<TextStyle>;
  text: string;
  segments?: AnswerDiffSegment[];
  changedStyle: TextStyle;
  changedTestID: string;
}) {
  return (
    <Text style={[styles.diffBase, style]}>
      {segments
        ? segments.map((segment, index) => (
            <Text key={`${index}-${segment.text}`}>
              {index > 0 && segment.spaceBefore ? " " : ""}
              {segment.changed ? (
                <Text style={changedStyle} testID={changedTestID}>
                  {segment.text}
                </Text>
              ) : (
                segment.text
              )}
            </Text>
          ))
        : text}
    </Text>
  );
}

function PolishedComparison({ before, after }: { before: string; after: string }) {
  const comparison = buildAnswerComparison(before, after);

  return (
    <View style={styles.polishedComparison}>
      <Text style={styles.polishedKicker}>다듬은 문장</Text>
      <View style={styles.polishedRow}>
        <Text style={styles.polishedLabel}>수정 전</Text>
        <DiffText
          style={[styles.polishedBeforeText, comparison && styles.polishedBeforeCompared]}
          text={before}
          segments={comparison?.initialSegments}
          changedStyle={styles.diffRemoved}
          changedTestID="now-diff-removed"
        />
      </View>
      <View style={[styles.polishedRow, styles.polishedAfterRow]}>
        <Text style={styles.polishedLabel}>수정 후</Text>
        <DiffText
          style={[styles.polishedAfterText, comparison && styles.polishedAfterCompared]}
          text={after}
          segments={comparison?.finalSegments}
          changedStyle={styles.diffAdded}
          changedTestID="now-diff-added"
        />
      </View>
    </View>
  );
}

function expressionSaveLabels(expression: string) {
  return { save: `${expression} 표현 저장`, unsave: `${expression} 표현 저장 취소` };
}

export function NowExpressionSaveButton({
  expression,
  isSaved,
  isSaving,
  onToggle
}: {
  expression: string;
  isSaved: boolean;
  isSaving: boolean;
  onToggle: () => void;
}) {
  const labels = expressionSaveLabels(expression);
  return (
    <BookmarkSaveButton
      label={isSaved ? labels.unsave : labels.save}
      isSaved={isSaved}
      isSaving={isSaving}
      onToggle={onToggle}
    />
  );
}

// 지금 영어로가 인라인으로 보여 주는 기다림 단계 문구. 렌더마다 바뀌지 않게 모듈 상수로 둔다.
const REFLECTION_LOADING_STAGES = [
  { title: "남긴 문장들을 살펴보고 있어요.", message: "" },
  { title: "잘 남긴 점을 찾고 있어요.", message: "" },
  { title: "다음에 써먹을 표현을 정리하고 있어요.", message: "" }
];
const INSTANT_COACH_LOADING_STAGES = [
  { title: "저장은 끝났고, AI가 문장을 짧게 살펴보고 있어요.", message: "" },
  { title: "더 자연스러운 표현을 찾고 있어요.", message: "" },
  { title: "바로 써먹을 한마디를 정리하고 있어요.", message: "" }
];

export function YesterdayReflectionCard({
  headlineRef, onHeadlineLayout,
  entries,
  dateLabel,
  aiReflection,
  isLoadingAiReflection,
  aiReflectionError,
  onRetry,
  onWriteToday,
  onToggleExpression,
  isExpressionSaved,
  isSavingExpression
}: {
  headlineRef: Ref<View>;
  onHeadlineLayout: () => void;
  entries: NowInEnglishEntry[];
  dateLabel: string;
  aiReflection: NowInEnglishAiReflection | null;
  isLoadingAiReflection: boolean;
  aiReflectionError: string;
  onRetry: () => void;
  onWriteToday: () => void;
  onToggleExpression: (expression: NowInEnglishAiReflectionExpression) => void;
  isExpressionSaved: (expression: string) => boolean;
  isSavingExpression: (expression: string) => boolean;
}) {
  const hasReflectionExpressions = (aiReflection?.expressions.length ?? 0) > 0;
  const observeHeader = Boolean(aiReflection && !aiReflection.headlineKo);

  return (
    <View style={styles.reflectionStack}>
      <View style={styles.reflectionAiCard}>
        <View
          style={styles.reflectionAiHeader}
          ref={observeHeader ? headlineRef : undefined}
          collapsable={observeHeader ? false : undefined}
          onLayout={observeHeader ? onHeadlineLayout : undefined}
        >
          <Text style={styles.reflectionAiKicker}>AI 회고</Text>
          {isLoadingAiReflection ? <ActivityIndicator size="small" color={colors.accent} /> : null}
        </View>

        {aiReflection ? (
          <>
            {aiReflection.headlineKo ? (
              <View key={aiReflection.dateKey} ref={headlineRef} collapsable={false} onLayout={onHeadlineLayout}>
                <Text style={styles.reflectionAiTitle}>{aiReflection.headlineKo}</Text>
              </View>
            ) : null}
            {aiReflection.summaryKo ? <Text style={styles.reflectionAiBody}>{aiReflection.summaryKo}</Text> : null}

            {aiReflection.highlightsKo.length > 0 ? (
              <View style={styles.reflectionFeedbackBox}>
                <Text style={styles.reflectionInsightLabel}>잘 남긴 점</Text>
                {aiReflection.highlightsKo.map((highlight, index) => (
                  <View key={`${highlight}-${index}`} style={styles.reflectionHighlightItem}>
                    <Text style={styles.reflectionHighlightBullet}>{index + 1}</Text>
                    <Text style={styles.reflectionHighlightItemText}>{highlight}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {aiReflection.patternKo ? (
              <View style={styles.reflectionPlainSection}>
                <Text style={styles.reflectionInsightLabel}>오늘의 흐름</Text>
                <Text style={styles.reflectionInsightText}>{aiReflection.patternKo}</Text>
              </View>
            ) : null}

            {aiReflection.gentleCorrectionKo ? (
              <View style={styles.reflectionPlainSection}>
                <Text style={styles.reflectionInsightLabel}>가볍게 다듬기</Text>
                <Text style={styles.reflectionInsightText}>{aiReflection.gentleCorrectionKo}</Text>
              </View>
            ) : null}

            {aiReflection.nextActionKo ? (
              <View style={styles.reflectionPlainSection}>
                <Text style={styles.reflectionInsightLabel}>다음에 살 붙여보기</Text>
                <Text style={styles.reflectionInsightText}>{aiReflection.nextActionKo}</Text>
                {aiReflection.nextActionExampleEn ? (
                  <Text style={styles.reflectionNextActionExample}>{aiReflection.nextActionExampleEn}</Text>
                ) : null}
              </View>
            ) : null}

            {hasReflectionExpressions ? (
              <View style={styles.reflectionPlainSection}>
                <PhraseChipGroup label="다음에 써먹을 표현">
                  {aiReflection.expressions.map((expression, index) => (
                    <PhraseChip
                      key={`${expression.expression}-${index}`}
                      phrase={expression.expression}
                      meaningKo={expression.meaningKo}
                      guidanceKo={expression.usageTip}
                      exampleEn={expression.example}
                      defaultExpanded
                      save={{
                        isSaved: isExpressionSaved(expression.expression),
                        isSaving: isSavingExpression(expression.expression),
                        onToggle: () => onToggleExpression(expression),
                        labels: expressionSaveLabels(expression.expression)
                      }}
                    />
                  ))}
                </PhraseChipGroup>
              </View>
            ) : null}

            {aiReflection.closingKo ? (
              <Text style={styles.reflectionAiClosing}>{aiReflection.closingKo}</Text>
            ) : null}
          </>
        ) : isLoadingAiReflection ? (
          <InlineLoadingStages stages={REFLECTION_LOADING_STAGES} />
        ) : null}

        {aiReflectionError ? (
          <View>
            <Text style={styles.reflectionAiError}>{aiReflectionError}</Text>
            <Pressable accessibilityRole="button" style={styles.instantCoachRetryButton} onPress={onRetry}>
              <Text style={styles.instantCoachRetryButtonText}>다시 불러오기</Text>
            </Pressable>
            <ProblemReportLink source="now_reflection" errorCode="NOW_REFLECTION_ERROR" />
          </View>
        ) : null}
      </View>

      {entries.length > 0 ? (
        <View style={styles.reflectionCard}>
          <Text style={styles.reflectionKicker}>{dateLabel}의 지금 영어로</Text>
          <Text style={styles.reflectionTitle}>{dateLabel} {entries.length}개의 순간을 영어로 남겼어요.</Text>
          <Text style={styles.reflectionBody}>그날의 생각이 이렇게 남아 있어요.</Text>

          <View style={styles.reflectionHighlight}>
            <Text style={styles.reflectionHighlightLabel}>남긴 문장</Text>
            <View style={styles.reflectionSentenceList}>
              {entries.map((entry, index) => (
                <View
                  key={entry.id}
                  style={[styles.reflectionSentenceItem, index > 0 && styles.reflectionSentenceItemWithBorder]}
                >
                  <Text style={styles.reflectionTime}>{formatNowInEnglishTime(entry.createdAt)}</Text>
                  <Text style={styles.reflectionEntryText}>{entry.text}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      ) : null}

      <Pressable accessibilityRole="button" style={styles.reflectionButton} onPress={onWriteToday}>
        <Text style={styles.reflectionButtonText}>오늘도 한 줄 남기기</Text>
      </Pressable>
    </View>
  );
}

// 코치 제안을 원문과 견줄지와 칠할 조각.
function compareCoachSuggestion(text: string, feedback: NowInEnglishCoachFeedbackResponse | null) {
  const hasUsefulSuggestion = feedback ? hasUsefulCoachSuggestion(text, feedback.suggestionEn) : false;
  const comparison = hasUsefulSuggestion ? buildAnswerComparison(text, feedback?.suggestionEn) : null;
  // 남은 낱말이 하나도 없는 전체 교체(번역 등)는 칠하지 않는다. 문장부호만 같은 것은 남은 낱말로 치지 않는다.
  const partialComparison = comparison?.finalSegments.some(
    (segment) => !segment.changed && !PUNCTUATION_ONLY.test(segment.text)
  ) ? comparison : null;
  return { hasUsefulSuggestion, partialComparison };
}

// 즉시 코치 카드와 타임라인의 다시 보기가 함께 쓰는 피드백 본문. flat이면 카드 안에 면을 또 만들지 않는다.
function CoachFeedbackBody({
  feedback,
  hasUsefulSuggestion,
  partialComparison,
  flat = false,
  onToggleExpression,
  isExpressionSaved,
  isSavingExpression
}: CoachExpressionActions & {
  feedback: NowInEnglishCoachFeedbackResponse;
  hasUsefulSuggestion: boolean;
  partialComparison: ReturnType<typeof buildAnswerComparison>;
  flat?: boolean;
}) {
  return (
    <>
      {feedback.headlineKo ? <Text style={styles.instantCoachTitle}>{feedback.headlineKo}</Text> : null}
      {feedback.praiseKo ? <Text style={styles.instantCoachBody}>{feedback.praiseKo}</Text> : null}

      {hasUsefulSuggestion ? (
        <View style={flat ? styles.savedCoachSuggestion : styles.instantCoachSuggestionBox}>
          <Text style={styles.instantCoachLabel}>
            {feedback.suggestionKind === "FIX" ? "이렇게 고쳐 보세요" : "이렇게도 말해요"}
          </Text>
          <DiffText
            style={styles.instantCoachSuggestion}
            text={feedback.suggestionEn}
            segments={partialComparison?.finalSegments}
            changedStyle={styles.diffAdded}
            changedTestID="now-diff-added"
          />
          {feedback.suggestionTranslationKo ? (
            <Text style={styles.instantCoachSuggestionTranslation}>{feedback.suggestionTranslationKo}</Text>
          ) : null}
        </View>
      ) : null}

      {hasUsefulSuggestion && feedback.suggestionKo ? (
        <View style={styles.instantCoachSection}>
          <Text style={styles.instantCoachSectionLabel}>왜 이렇게 말하나요</Text>
          <Text style={styles.instantCoachSectionBody}>{feedback.suggestionKo}</Text>
        </View>
      ) : null}

      {feedback.nextQuestionKo ? (
        <View style={styles.instantCoachSection}>
          <Text style={styles.instantCoachSectionLabel}>살 더 붙여보기</Text>
          <Text style={styles.instantCoachInstruction}>{feedback.nextQuestionKo}</Text>
        </View>
      ) : null}

      {feedback.expression && feedback.expressionMeaningKo && feedback.expressionExampleEn ? (
        <PhraseChipGroup>
          <PhraseChip
            key={feedback.expression}
            phrase={feedback.expression}
            meaningKo={feedback.expressionMeaningKo}
            exampleEn={feedback.expressionExampleEn}
            defaultExpanded
            save={{
              isSaved: isExpressionSaved(feedback.expression),
              isSaving: isSavingExpression(feedback.expression),
              onToggle: () => onToggleExpression({
                expression: feedback.expression,
                meaningKo: feedback.expressionMeaningKo,
                example: feedback.expressionExampleEn,
                usageTip: ""
              }),
              labels: expressionSaveLabels(feedback.expression)
            }}
          />
        </PhraseChipGroup>
      ) : null}
    </>
  );
}

// 저장해 둔 코치 피드백을 문장 아래에서 다시 펼쳐 본다.
function SavedCoachFeedback({
  text,
  feedback,
  ...expressionActions
}: CoachExpressionActions & { text: string; feedback: NowInEnglishCoachFeedbackResponse }) {
  const [expanded, setExpanded] = useState(false);
  const { hasUsefulSuggestion, partialComparison } = compareCoachSuggestion(text, feedback);

  return (
    <View style={styles.savedCoach}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((current) => !current)}
        style={styles.savedCoachToggle}
      >
        <Text style={styles.savedCoachToggleText}>{expanded ? "피드백 접기" : "AI 코치 피드백 보기"}</Text>
      </Pressable>
      {expanded ? (
        <CoachFeedbackBody
          flat
          feedback={feedback}
          hasUsefulSuggestion={hasUsefulSuggestion}
          partialComparison={partialComparison}
          {...expressionActions}
        />
      ) : null}
    </View>
  );
}

export function InstantCoachFeedbackCard({
  entry,
  feedback,
  isLoading,
  error,
  onAskCoach,
  onRevise,
  onKeep,
  onRetry,
  onToggleExpression,
  isExpressionSaved,
  isSavingExpression,
  onLayout
}: {
  entry: NowInEnglishEntry;
  feedback: NowInEnglishCoachFeedbackResponse | null;
  isLoading: boolean;
  error: string;
  onAskCoach: () => void;
  onRevise: () => void;
  onKeep: () => void;
  onRetry: () => void;
  onToggleExpression: (expression: NowInEnglishAiReflectionExpression) => void;
  isExpressionSaved: (expression: string) => boolean;
  isSavingExpression: (expression: string) => boolean;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const { hasUsefulSuggestion, partialComparison } = compareCoachSuggestion(entry.text, feedback);

  return (
    <View style={styles.instantCoachCard} onLayout={onLayout}>
      <View style={styles.instantCoachHeader}>
        <Text style={styles.instantCoachKicker}>방금 문장 AI 코치</Text>
        {isLoading ? <ActivityIndicator size="small" color={colors.accent} /> : null}
      </View>

      <DiffText
        style={styles.instantCoachOriginal}
        text={entry.text}
        segments={partialComparison?.initialSegments}
        changedStyle={styles.diffRemoved}
        changedTestID="now-diff-removed"
      />

      {feedback ? (
        <CoachFeedbackBody
          feedback={feedback}
          hasUsefulSuggestion={hasUsefulSuggestion}
          partialComparison={partialComparison}
          onToggleExpression={onToggleExpression}
          isExpressionSaved={isExpressionSaved}
          isSavingExpression={isSavingExpression}
        />
      ) : isLoading ? (
        <InlineLoadingStages stages={INSTANT_COACH_LOADING_STAGES} />
      ) : (
        <Text style={styles.instantCoachBody}>저장은 완료됐어요.</Text>
      )}

      {error ? (
        <View>
          <Text style={styles.instantCoachError}>{error}</Text>
          <ProblemReportLink source="now_coach" errorCode="NOW_COACH_ERROR" />
        </View>
      ) : null}

      {!isLoading ? (
        <View style={styles.instantCoachActions}>
          {error ? (
            <Pressable accessibilityRole="button" style={styles.instantCoachRetryButton} onPress={onRetry}>
              <Text style={styles.instantCoachRetryButtonText}>AI 코치 다시 시도</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" style={styles.instantCoachReviseButton} onPress={onRevise}>
            <Text style={styles.instantCoachReviseButtonText}>수정해보기</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.instantCoachKeepButton} onPress={onKeep}>
            <Text style={styles.instantCoachKeepButtonText}>이대로 남기기</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.instantCoachAskButton} onPress={onAskCoach}>
            <Text style={styles.instantCoachAskButtonText}>AI 코치에게 더 물어보기</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
