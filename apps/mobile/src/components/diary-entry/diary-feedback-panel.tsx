import { Text, View } from "react-native";
import type { DiaryExpression, DiaryFeedback } from "@/lib/types";
import { PhraseChip } from "@/components/loop-card/phrase-chip";
import { firstText, getDiaryFeedbackHeadline, normalizeExpressionKey, trimText } from "./diary-entry-helpers";
import { styles } from "./diary-entry-styles";
import {
  DiaryFixPoints,
  DiaryRewriteIdeas,
  getDiaryFixPoints,
  getDiaryMissionText,
  getDiaryRewriteIdeas
} from "./diary-feedback-details";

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
  /** 끝낸 일기는 미션을 '지난 미션' 기록으로 표시한다 */
  isFinished?: boolean;
};

export function getDiaryFeedbackSummary(feedback: DiaryFeedback) {
  return firstText(feedback.summaryKo, feedback.diaryFlow?.commentKo);
}

export function DiaryFeedbackPanel({
  feedback,
  onSaveDiaryExpression,
  isDiaryExpressionSaved,
  isSavingDiaryExpression,
  showHeadline = true,
  isFinished = false
}: DiaryFeedbackPanelProps) {
  const fixPoints = getDiaryFixPoints(feedback);
  const rewriteIdeas = getDiaryRewriteIdeas(feedback);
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
  const starter = isFinished ? "" : trimText(feedback.nextDiaryMission?.starterEn);

  return (
    <View style={styles.feedbackStack} testID="diary-feedback-panel">
      {showHeadline ? (
        <View style={styles.section}>
          <Text style={styles.feedbackHeadline}>{getDiaryFeedbackHeadline(feedback)}</Text>
          {summary ? <Text style={styles.feedbackSummary}>{summary}</Text> : null}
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

      {fixPoints.length > 0 ? <DiaryFixPoints fixPoints={fixPoints.slice(0, 5)} /> : null}

      {diaryExpressions.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>써 볼 표현</Text>
          {/* 표현 칩은 연습 화면과 같은 공용 칩(영어/뜻 두 줄, 오른쪽 저장 칸)이다(2026-12-01 화면 점검 C4) */}
          <View style={styles.expressionList}>
            {diaryExpressions.slice(0, 6).map((item, index) => (
              <PhraseChip
                key={`${normalizeExpressionKey(item.expression)}-${index}`}
                phrase={item.expression}
                meaningKo={item.meaningKo}
                save={
                  onSaveDiaryExpression
                    ? {
                        isSaved: Boolean(isDiaryExpressionSaved?.(item.expression)),
                        isSaving: Boolean(isSavingDiaryExpression?.(item.expression)),
                        onToggle: () =>
                          onSaveDiaryExpression(
                            item.expression,
                            item.meaningKo || undefined,
                            item.exampleEn || undefined,
                            item.usageTipKo || undefined,
                            item.tags
                          ),
                        labels: { save: "표현 저장", unsave: "표현 저장 취소" }
                      }
                    : undefined
                }
              />
            ))}
          </View>
        </View>
      ) : null}

      {missionText || starter || rewriteIdeas.length > 0 ? (
        <View
          style={isFinished ? styles.missionRecord : styles.missionBlock}
          testID={isFinished ? "diary-mission-record" : "diary-mission-card"}
        >
          <Text style={isFinished ? styles.missionRecordLabel : styles.missionLabel}>
            {isFinished ? "지난 미션" : "다시 써보기 미션"}
          </Text>
          {missionText ? (
            <Text style={isFinished ? styles.missionRecordText : styles.missionText}>{missionText}</Text>
          ) : null}
          {starter ? <Text style={styles.exampleText}>{starter}</Text> : null}
          <DiaryRewriteIdeas ideas={rewriteIdeas} hasDivider={Boolean(missionText || starter)} />
        </View>
      ) : null}
    </View>
  );
}
