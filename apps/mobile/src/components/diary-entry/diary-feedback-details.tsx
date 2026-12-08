import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { buildInlineFeedbackSegments, type RenderedInlineFeedbackSegment } from "@/lib/inline-feedback";
import type { DiaryCorrectionPoint, DiaryFeedback, DiaryRewriteIdea } from "@/lib/types";
import { firstText, trimText } from "./diary-entry-helpers";
import { styles } from "./diary-entry-styles";

export function getDiaryFixPoints(feedback: DiaryFeedback) {
  return (feedback.fixPoints ?? []).filter(
    (point) => Boolean(firstText(point?.title, point?.reasonKo))
  );
}

export function getDiaryRewriteIdeas(feedback: DiaryFeedback) {
  return (feedback.rewriteIdeas ?? []).filter(
    (idea) => Boolean(firstText(idea?.title, idea?.meaningKo, idea?.noteKo, idea?.exampleEn))
  );
}

export function getDiaryMissionText(feedback: DiaryFeedback) {
  return firstText(feedback.nextDiaryMission?.instructionKo, feedback.nextDiaryMission?.titleKo);
}

function renderDiaryDiffSegment(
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

function renderDiaryFixDiffText(original: string, revised: string, mode: "original" | "revised") {
  if (original && revised && original !== revised) {
    const segments = buildInlineFeedbackSegments(original, revised, null);
    if (segments.length > 0) {
      return segments.map((segment, index) => renderDiaryDiffSegment(segment, mode, index));
    }
  }

  return mode === "original" ? original : revised;
}

export function DiaryFixPoints({ fixPoints }: { fixPoints: DiaryCorrectionPoint[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>고치면 더 자연스러운 부분</Text>
      {/* 교정 하나하나를 카드로 쌓지 않고, 테두리 없는 가라앉은 면 하나 안에 가는 가름줄로 나눈다(No Nested Panel) */}
      <View style={styles.fixGroup} testID="diary-fix-group">
        {fixPoints.map((point, index) => {
          const title = firstText(point.title, `포인트 ${index + 1}`);
          const originalText = trimText(point.originalText);
          const revisedText = trimText(point.revisedText);
          const supportText = firstText(point.reasonKo);

          return (
            <View key={`${title}-${index}`} style={[styles.fixRow, index > 0 && styles.fixRowDivided]}>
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
    </View>
  );
}

export function DiaryRewriteIdeas({
  ideas,
  hasDivider,
  showAll = false
}: {
  ideas: DiaryRewriteIdea[];
  hasDivider: boolean;
  showAll?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (ideas.length === 0) return null;

  const canExpand = !showAll && ideas.length > 3;
  const visibleIdeas = showAll ? ideas : ideas.slice(0, expanded ? 5 : 3);

  return (
    <View style={[styles.section, hasDivider && styles.ideaSectionDivided]}>
      <Text style={styles.sectionTitle}>다시 쓸 때 붙여볼 아이디어</Text>
      {visibleIdeas.map((idea, index) => {
        const translation = firstText(idea.meaningKo, `아이디어 ${index + 1}`);
        const note = trimText(idea.noteKo);
        const example = trimText(idea.exampleEn);

        return (
          <View key={`${translation}-${example}-${index}`} style={styles.ideaItem}>
            <Text style={styles.ideaTitle}>{translation}</Text>
            {note ? <Text style={styles.ideaNote}>{note}</Text> : null}
            {example ? <Text style={styles.exampleText}>{example}</Text> : null}
          </View>
        );
      })}
      {canExpand ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((current) => !current)}
          style={({ pressed }) => [styles.ideaToggle, pressed && styles.pressed]}
        >
          <Text style={styles.metaFoldAction}>{expanded ? "접기" : "더 보기"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
