import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { buildInlineFeedbackSegments, type RenderedInlineFeedbackSegment } from "@/lib/inline-feedback";
import type { DiaryCorrectionPoint, DiaryFeedback, DiaryRewriteIdea } from "@/lib/types";
import { firstText, trimText } from "./diary-entry-helpers";
import { colors, minTouch } from "@/theme/loop-card";
import { REVEAL_TOGGLE_HEIGHT, styles } from "./diary-entry-styles";

export function getDiaryFixPoints(feedback: DiaryFeedback) {
  return (feedback.fixPoints ?? []).filter(
    (point) => Boolean(
      firstText(point?.title, point?.reasonKo) || (!trimText(point?.originalText) && trimText(point?.revisedText))
    )
  );
}

export function getDiaryFeedbackKey(feedback: DiaryFeedback) {
  return `${feedback.entryId}:${feedback.attemptNo}`;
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

function DiaryFixPointRow({
  point,
  index,
  hideAnswers,
  onReveal
}: {
  point: DiaryCorrectionPoint;
  index: number;
  hideAnswers: boolean;
  onReveal?: (point: DiaryCorrectionPoint) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const title = firstText(point.title, `포인트 ${index + 1}`);
  const originalText = trimText(point.originalText);
  const revisedText = trimText(point.revisedText);
  const supportText = trimText(point.reasonKo);
  const canToggle = hideAnswers && Boolean(originalText && revisedText);
  const showAnswer = !canToggle || expanded;
  const toggleLabel = expanded ? "고친 문장 접기" : "고친 문장 보기";

  return (
    <View style={[styles.fixRow, index > 0 && styles.fixRowDivided]}>
      <Text style={styles.fixTitle}>{title}</Text>
      {originalText ? (
        <Text style={styles.originalText}>
          {renderDiaryFixDiffText(originalText, revisedText, "original")}
        </Text>
      ) : null}
      {supportText ? <Text style={styles.fixSupport}>{supportText}</Text> : null}
      {canToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${toggleLabel}: ${title}`}
          accessibilityState={{ expanded }}
          hitSlop={(minTouch - REVEAL_TOGGLE_HEIGHT) / 2}
          onPress={() => {
            if (!expanded) onReveal?.(point);
            setExpanded(!expanded);
          }}
          style={({ pressed }) => [styles.revealToggle, pressed && styles.pressed]}
        >
          <Text style={styles.revealToggleText}>{toggleLabel}</Text>
        </Pressable>
      ) : null}
      {showAnswer && originalText && revisedText ? (
        <View style={styles.revisedMarker}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <SymbolView
              name={{ ios: "arrow.down", android: "arrow_downward", web: "arrow_downward" }}
              size={16}
              weight="semibold"
              tintColor={colors.inkMute}
            />
          </View>
          <Text style={styles.revisedMarkerText}>고친 문장</Text>
        </View>
      ) : null}
      {showAnswer && revisedText ? (
        <Text style={styles.revisedText}>
          {renderDiaryFixDiffText(originalText, revisedText, "revised")}
        </Text>
      ) : null}
      {showAnswer && point.exampleEn ? <Text style={styles.exampleText}>{point.exampleEn}</Text> : null}
    </View>
  );
}

export function DiaryFixPoints({
  fixPoints,
  hideAnswers,
  onReveal
}: {
  fixPoints: DiaryCorrectionPoint[];
  hideAnswers: boolean;
  /** 답을 펼친 교정. 원본 feedback.fixPoints의 객체를 그대로 넘긴다. */
  onReveal?: (point: DiaryCorrectionPoint) => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>이번에 고칠 곳</Text>
      {/* 교정 하나하나를 카드로 쌓지 않고, 테두리 없는 가라앉은 면 하나 안에 가는 가름줄로 나눈다(No Nested Panel) */}
      <View style={styles.fixGroup} testID="diary-fix-group">
        {fixPoints.map((point, index) => (
          <DiaryFixPointRow
            key={`${point.title}-${index}`}
            point={point}
            index={index}
            hideAnswers={hideAnswers}
            onReveal={onReveal}
          />
        ))}
      </View>
    </View>
  );
}

export function DiaryRewriteIdeas({
  ideas,
  hasDivider,
  defaultExpanded
}: {
  ideas: DiaryRewriteIdea[];
  hasDivider: boolean;
  defaultExpanded: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  if (ideas.length === 0) return null;

  return (
    <View style={[styles.section, hasDivider && styles.ideaSectionDivided]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((current) => !current)}
        style={({ pressed }) => [styles.detailToggle, pressed && styles.pressed]}
      >
        <Text style={styles.ideaToggleText}>{expanded ? "아이디어 접기" : `다른 아이디어 보기 (${ideas.length})`}</Text>
      </Pressable>
      {expanded ? <Text style={styles.sectionTitle}>다시 쓸 때 붙여볼 아이디어</Text> : null}
      {expanded && ideas.map((idea, index) => {
        const title = firstText(idea.title, idea.meaningKo, `아이디어 ${index + 1}`);
        const note = trimText(idea.noteKo);
        const example = trimText(idea.exampleEn);

        return (
          <View key={`${title}-${example}-${index}`} style={styles.ideaItem}>
            <Text style={styles.ideaTitle}>{title}</Text>
            {note ? <Text style={styles.ideaNote}>{note}</Text> : null}
            {example ? <Text style={styles.exampleText}>{example}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}
