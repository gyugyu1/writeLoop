import { useState, type ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import {
  buildInlineFeedbackSegments,
  type RenderedInlineFeedbackSegment
} from "@/lib/inline-feedback";
import type {
  DiaryCorrectionPoint,
  DiaryExpression,
  DiaryFeedback,
  DiaryRewriteIdea
} from "@/lib/types";
import { colors, minTouch, space } from "@/theme/loop-card";
import {
  trimText,
  firstText,
  normalizeExpressionKey,
  getNextFlowSuggestion,
  formatConnectionTipSuggestion,
  getDiaryFeedbackHeadline
} from "./diary-entry-helpers";
import { styles } from "./diary-entry-styles";

// 영어일기 피드백 패널: 글 전체에 대한 피드백이라 연습의 '미션 하나'와 달리 고칠 곳 여러 개를 한 번에 보인다.
// 먼저 볼 것(좋았던 점, 고칠 곳, 써볼 표현, 다시 써보기 미션)은 펼쳐 두고, 흐름 코칭과 아이디어는 접어 둔다.
export function renderDiaryDiffSegment(
  segment: RenderedInlineFeedbackSegment,
  mode: "original" | "revised",
  index: number
) {
  switch (segment.kind) {
    case "equal":
      return <Text key={`${mode}-equal-${index}`}>{segment.text}</Text>;
    case "replace":
      return mode === "original" ? (
        <Text key={`${mode}-replace-${index}`} style={styles.diaryRemovedText}>
          {segment.removed}
        </Text>
      ) : (
        <Text key={`${mode}-replace-${index}`} style={styles.diaryAddedText}>
          {segment.added}
        </Text>
      );
    case "remove":
      return mode === "original" ? (
        <Text key={`${mode}-remove-${index}`} style={styles.diaryRemovedText}>
          {segment.text}
        </Text>
      ) : null;
    case "add":
      return mode === "revised" ? (
        <Text key={`${mode}-add-${index}`} style={styles.diaryAddedText}>
          {segment.text}
        </Text>
      ) : null;
    default:
      return null;
  }
}

export function renderDiaryFixDiffText(original: string, revised: string, mode: "original" | "revised") {
  if (original && revised && original !== revised) {
    const segments = buildInlineFeedbackSegments(original, revised, null);
    if (segments.length > 0) {
      return segments.map((segment, index) => renderDiaryDiffSegment(segment, mode, index));
    }
  }

  return mode === "original" ? original : revised;
}

export function renderExpressionSaveIcon(saved: boolean, saving: boolean) {
  if (saving) {
    return <ActivityIndicator color={colors.inkSoft} size="small" />;
  }

  return (
    <SymbolView
      name={{
        ios: saved ? "bookmark.fill" : "bookmark",
        android: saved ? "bookmark" : "bookmark_border",
        web: saved ? "bookmark" : "bookmark_border"
      }}
      size={18}
      weight="semibold"
      tintColor={saved ? colors.added : colors.inkSoft}
    />
  );
}

/** 판 안에서 접고 펴는 줄(판 안에 판을 다시 넣지 않으려고 Fold 대신 쓴다) */
function InlineFold({
  title,
  open,
  onToggle,
  children
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <View style={foldStyles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? `${title} 접기` : `${title} 펼치기`}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={foldStyles.header}
      >
        <Text style={styles.sectionTitle}>{title}</Text>
        <SymbolView
          name={
            open
              ? { ios: "chevron.up", android: "expand_less", web: "expand_less" }
              : { ios: "chevron.down", android: "expand_more", web: "expand_more" }
          }
          size={20}
          weight="semibold"
          tintColor={colors.inkSoft}
        />
      </Pressable>
      {open ? <View style={foldStyles.body}>{children}</View> : null}
    </View>
  );
}

const foldStyles = StyleSheet.create({
  root: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  header: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm
  },
  body: { gap: space.md, paddingBottom: space.xs }
});

export const DIARY_FLOW_FOLD_TITLE = "흐름 코칭과 아이디어";

export type DiaryFeedbackPanelProps = {
  feedback: DiaryFeedback;
  onSaveDiaryExpression?: (
    expression: string,
    meaningKo?: string | null,
    exampleEn?: string | null,
    usageTip?: string | null,
    tags?: string[] | null
  ) => void;
  isDiaryExpressionSaved?: (expression: string) => boolean;
  isSavingDiaryExpression?: (expression: string) => boolean;
  /** 머리글(피드백 제목·요약)을 보일지. 말풍선이 이미 보이면 숨긴다 */
  showHeadline?: boolean;
  /** 다시 써보기 미션을 보일지. 다시 쓰는 동안 말풍선이 미션을 보이면 숨긴다 */
  showMission?: boolean;
  /** 끝낸 일기의 피드백인지. 끝낸 일기는 미션을 할 일 카드가 아니라 '지난 미션' 기록 한 줄로 보인다 */
  isFinished?: boolean;
};

export function getDiaryFeedbackSummary(feedback: DiaryFeedback) {
  return firstText(feedback.summaryKo, feedback.diaryFlow?.commentKo);
}

export function getDiaryMissionText(feedback: DiaryFeedback) {
  return firstText(feedback.nextDiaryMission?.instructionKo, feedback.nextDiaryMission?.titleKo);
}

export function DiaryFeedbackPanel({
  feedback,
  onSaveDiaryExpression,
  isDiaryExpressionSaved,
  isSavingDiaryExpression,
  showHeadline = true,
  showMission = true,
  isFinished = false
}: DiaryFeedbackPanelProps) {
  const [isFlowOpen, setIsFlowOpen] = useState(false);
  const fixPoints = (feedback.fixPoints ?? []).filter(
    (point): point is DiaryCorrectionPoint => Boolean(point?.title || point?.reasonKo)
  );
  const rewriteIdeas = (feedback.rewriteIdeas ?? []).filter(
    (idea): idea is DiaryRewriteIdea =>
      Boolean(idea?.title || idea?.meaningKo || idea?.noteKo || idea?.exampleEn)
  );
  const diaryExpressions = [
    ...(feedback.usedDiaryExpressions ?? []),
    ...(feedback.diaryExpressions ?? [])
  ].filter((item): item is DiaryExpression => Boolean(item?.expression))
    .filter((item, index, items) => {
      const normalizedExpression = normalizeExpressionKey(item.expression);
      if (!normalizedExpression) {
        return true;
      }

      return items.findIndex((candidate) =>
        normalizeExpressionKey(candidate.expression) === normalizedExpression
      ) === index;
    });
  const summary = getDiaryFeedbackSummary(feedback);
  const missionText = getDiaryMissionText(feedback);
  const diaryFlow = feedback.diaryFlow;
  const goodFlowItems = [
    { label: "시간 흐름", value: diaryFlow?.timeFlow },
    { label: "디테일", value: diaryFlow?.detail }
  ].filter((item) => Boolean(trimText(item.value)));
  const nextFlowItems = [
    { label: "감정 더하기", value: getNextFlowSuggestion("emotion", diaryFlow?.emotion) },
    { label: "마무리 더하기", value: getNextFlowSuggestion("reflection", diaryFlow?.reflection) },
    {
      label: "연결 표현",
      value: formatConnectionTipSuggestion(diaryFlow?.connectionTips)
    }
  ].filter((item) => Boolean(trimText(item.value)));
  const hasDiaryFlow = goodFlowItems.length > 0 || nextFlowItems.length > 0;

  return (
    <View style={styles.feedbackStack} testID="diary-feedback-panel">
      {showHeadline ? (
        <View style={styles.section}>
          <Text style={styles.feedbackHeadline}>{getDiaryFeedbackHeadline(feedback)}</Text>
          {summary ? <Text style={styles.feedbackSummary}>{summary}</Text> : null}
          <ScorePill score={feedback.score} />
        </View>
      ) : null}

      {feedback.strengths?.length ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>좋았던 점</Text>
          <View style={styles.strengthBlock}>
            {feedback.strengths.slice(0, 3).map((strength, index) => (
              <Text key={`${strength}-${index}`} style={styles.bulletText}>
                • {strength}
              </Text>
            ))}
          </View>
        </View>
      ) : null}

      {fixPoints.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>고치면 더 자연스러운 부분</Text>
          {fixPoints.slice(0, 5).map((point, index) => {
            const title = firstText(point.title, `포인트 ${index + 1}`);
            const originalText = trimText(point.originalText);
            const revisedText = trimText(point.revisedText);
            const supportText = firstText(point.reasonKo);

            return (
              <View key={`${title}-${index}`} style={styles.fixCard}>
                <Text style={styles.fixTitle}>{title}</Text>
                {originalText || revisedText ? (
                  <View style={styles.repairBox}>
                    {originalText ? (
                      <Text style={styles.originalText}>
                        {renderDiaryFixDiffText(originalText, revisedText, "original")}
                      </Text>
                    ) : null}
                    {revisedText ? (
                      <Text style={styles.revisedText}>
                        {renderDiaryFixDiffText(originalText, revisedText, "revised")}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {supportText ? <Text style={styles.fixSupport}>{supportText}</Text> : null}
                {point.exampleEn ? <Text style={styles.exampleText}>{point.exampleEn}</Text> : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {diaryExpressions.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>일기에 써볼 표현</Text>
          <View style={styles.expressionList}>
            {diaryExpressions.slice(0, 6).map((item, index) => {
              const saved = Boolean(isDiaryExpressionSaved?.(item.expression));
              const saving = Boolean(isSavingDiaryExpression?.(item.expression));
              return (
                <View
                  key={`${normalizeExpressionKey(item.expression)}-${index}`}
                  style={[styles.expressionCard, saved && styles.expressionCardSaved]}
                >
                  <View style={styles.expressionHeaderRow}>
                    <Text style={styles.expressionText}>{item.expression}</Text>
                    {onSaveDiaryExpression ? (
                      <Pressable
                        style={[styles.expressionSaveButton, saved && styles.expressionSaveButtonSaved]}
                        onPress={() =>
                          onSaveDiaryExpression(
                            item.expression,
                            item.meaningKo || undefined,
                            item.exampleEn || undefined,
                            item.usageTipKo || undefined,
                            item.tags
                          )
                        }
                        disabled={saving}
                        accessibilityRole="button"
                        accessibilityLabel={saved ? "표현 저장 취소" : "표현 저장"}
                        accessibilityState={{ disabled: saving, selected: saved }}
                      >
                        {renderExpressionSaveIcon(saved, saving)}
                      </Pressable>
                    ) : null}
                  </View>
                  {item.meaningKo ? <Text style={styles.expressionMeaning}>{item.meaningKo}</Text> : null}
                  {item.exampleEn ? <Text style={styles.expressionMeaning}>{item.exampleEn}</Text> : null}
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {showMission && missionText && isFinished ? (
        // 끝낸 일기: 아직 할 일처럼 보이지 않게 연습 화면의 지난 미션 기록과 같은 결의 한 줄로 둔다(2026-12-01 화면 점검)
        <View style={styles.missionRecord} testID="diary-mission-record">
          <Text style={styles.missionRecordLabel}>지난 미션</Text>
          <Text style={styles.missionRecordText}>{missionText}</Text>
        </View>
      ) : null}

      {showMission && missionText && !isFinished ? (
        <View style={styles.missionBlock} testID="diary-mission-card">
          <Text style={styles.missionLabel}>다시 써보기 미션</Text>
          <Text style={styles.missionText}>{missionText}</Text>
          {feedback.nextDiaryMission?.starterEn ? (
            <Text style={styles.exampleText}>{feedback.nextDiaryMission.starterEn}</Text>
          ) : null}
        </View>
      ) : null}

      {hasDiaryFlow || rewriteIdeas.length > 0 ? (
        <InlineFold
          title={DIARY_FLOW_FOLD_TITLE}
          open={isFlowOpen}
          onToggle={() => setIsFlowOpen((current) => !current)}
        >
          {hasDiaryFlow ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>일기 흐름 코칭</Text>
              {goodFlowItems.length > 0 ? (
                <View style={styles.flowGroup}>
                  <Text style={styles.flowSubTitle}>좋았던 흐름</Text>
                  {goodFlowItems.map((item) => (
                    <Text key={item.label} style={styles.flowItemText}>
                      <Text style={styles.flowItemLabel}>{item.label}: </Text>
                      {item.value}
                    </Text>
                  ))}
                </View>
              ) : null}
              {nextFlowItems.length > 0 ? (
                <View style={styles.flowGroup}>
                  <Text style={styles.flowSubTitle}>다음에 더 붙이면 좋을 흐름</Text>
                  {nextFlowItems.map((item) => (
                    <Text key={item.label} style={styles.flowItemText}>
                      <Text style={styles.flowItemLabel}>{item.label}: </Text>
                      {item.value}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {rewriteIdeas.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>다시 쓸 때 붙여볼 아이디어</Text>
              {rewriteIdeas.slice(0, 5).map((idea, index) => {
                const translation = firstText(idea.meaningKo, `아이디어 ${index + 1}`);
                const note = firstText(idea.noteKo);
                const example = firstText(idea.exampleEn);

                return (
                  <View key={`${translation}-${example}-${index}`} style={styles.ideaItem}>
                    <Text style={styles.ideaTitle}>{translation}</Text>
                    {note ? <Text style={styles.ideaNote}>{note}</Text> : null}
                    {example ? <Text style={styles.exampleText}>{example}</Text> : null}
                  </View>
                );
              })}
            </View>
          ) : null}
        </InlineFold>
      ) : null}
    </View>
  );
}

/** 피드백 점수. 서버가 준 값을 그대로 보인다 */
export function ScorePill({ score }: { score: number }) {
  return (
    <View style={styles.scorePill} accessible accessibilityLabel={`점수 ${score}`}>
      <Text style={styles.scorePillText}>{`${score}점`}</Text>
    </View>
  );
}
