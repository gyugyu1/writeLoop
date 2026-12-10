import type { Ref } from "react";
import type { ComponentProps } from "react";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import ProblemReportLink from "@/components/problem-report-link";
import {
  formatNowInEnglishTime,
  type NowInEnglishAiReflection,
  type NowInEnglishAiReflectionExpression,
  type NowInEnglishEntry,
  type NowInEnglishIntervalHours
} from "@/lib/now-in-english";
import type { NowInEnglishCoachFeedbackResponse } from "@/lib/types";
import { colors } from "@/theme/loop-card";
import { type NowInEnglishEntryGroup, hasUsefulCoachSuggestion } from "./now-helpers";
import { styles } from "./now-styles";

type SymbolName = ComponentProps<typeof SymbolView>["name"];
const MINUS_ICON: SymbolName = { ios: "minus", android: "remove", web: "remove" };
const PLUS_ICON: SymbolName = { ios: "plus", android: "add", web: "add" };

// 지금 영어로 화면의 카드와 조절 버튼: 기록 타임라인, 돌아보기, 방금 문장 코치, 방해금지·알림 간격 조절.
export function EntryTimeline({
  groups,
  emptyTitle,
  emptyBody
}: {
  groups: NowInEnglishEntryGroup[];
  emptyTitle: string;
  emptyBody: string;
}) {
  if (groups.length === 0) {
    return (
      <MascotBubble testID="now-timeline-empty">
        <Text style={styles.emptyListTitle}>{emptyTitle}</Text>
        <Text style={styles.emptyListBody}>{emptyBody}</Text>
      </MascotBubble>
    );
  }

  return (
    <View style={styles.timelineList}>
      {groups.map((group) => (
        <View key={group.dateKey} style={styles.timelineGroup} testID="now-timeline-group">
          <View style={styles.timelineGroupHeader}>
            <Text style={styles.timelineDateLabel}>{group.label}</Text>
            <Text style={styles.timelineCount}>{group.entries.length}줄 남겼어요</Text>
          </View>
          <View style={styles.entryList}>
            {group.entries.map((entry) => (
              <View key={entry.id} style={styles.entryCard}>
                <Text style={styles.entryTime}>{formatNowInEnglishTime(entry.createdAt)}</Text>
                {entry.polishedFromText ? (
                  <View style={styles.polishedComparison}>
                    <Text style={styles.polishedKicker}>다듬은 문장</Text>
                    <View style={styles.polishedRow}>
                      <Text style={styles.polishedLabel}>수정 전</Text>
                      <Text style={styles.polishedBeforeText}>{entry.polishedFromText}</Text>
                    </View>
                    <View style={[styles.polishedRow, styles.polishedAfterRow]}>
                      <Text style={styles.polishedLabel}>수정 후</Text>
                      <Text style={styles.polishedAfterText}>{entry.text}</Text>
                    </View>
                  </View>
                ) : (
                  <Text style={styles.entryText}>{entry.text}</Text>
                )}
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

export function YesterdayReflectionCard({
  headlineRef, onHeadlineLayout,
  entries,
  dateLabel,
  aiReflection,
  isLoadingAiReflection,
  aiReflectionError,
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
  onWriteToday: () => void;
  onToggleExpression: (expression: NowInEnglishAiReflectionExpression) => void;
  isExpressionSaved: (expression: string) => boolean;
  isSavingExpression: (expression: string) => boolean;
}) {
  const hasReflectionExpressions = (aiReflection?.expressions.length ?? 0) > 0;

  return (
    <View style={styles.reflectionStack} testID="now-reflection">
      <MascotBubble testID="now-reflection-ai">
        {isLoadingAiReflection ? (
          <ActivityIndicator size="small" color={colors.accent} accessibilityLabel="돌아보기를 만드는 중" />
        ) : null}

        {aiReflection ? (
          <>
            <View key={aiReflection.dateKey} ref={headlineRef} collapsable={false} onLayout={onHeadlineLayout}>
              <Text style={styles.instantTitle}>{aiReflection.headlineKo}</Text>
            </View>
            <Text style={styles.instantBody}>{aiReflection.summaryKo}</Text>

            {aiReflection.highlightsKo.length > 0 ? (
              <View style={styles.plainSection}>
                <Text style={styles.blockLabel}>잘 남긴 점</Text>
                {aiReflection.highlightsKo.map((highlight, index) => (
                  <View key={`${highlight}-${index}`} style={styles.reflectionHighlightItem}>
                    <Text style={styles.reflectionHighlightBullet}>{index + 1}</Text>
                    <Text style={styles.reflectionHighlightItemText}>{highlight}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {aiReflection.patternKo ? (
              <View style={styles.plainSection}>
                <Text style={styles.blockLabel}>오늘의 흐름</Text>
                <Text style={styles.sectionBody}>{aiReflection.patternKo}</Text>
              </View>
            ) : null}

            {aiReflection.gentleCorrectionKo ? (
              <View style={styles.plainSection}>
                <Text style={styles.blockLabel}>가볍게 다듬기</Text>
                <Text style={styles.sectionBody}>{aiReflection.gentleCorrectionKo}</Text>
              </View>
            ) : null}

            {aiReflection.nextActionKo ? (
              <View style={styles.plainSection}>
                <Text style={styles.blockLabel}>다음에 살 붙여보기</Text>
                <Text style={styles.sectionBody}>{aiReflection.nextActionKo}</Text>
                {aiReflection.nextActionExampleEn ? (
                  <Text style={styles.expressionExample}>{aiReflection.nextActionExampleEn}</Text>
                ) : null}
              </View>
            ) : null}

            {hasReflectionExpressions ? (
              <View style={styles.reflectionExpressionList}>
                <Text style={styles.blockLabel}>다음에 써먹을 표현</Text>
                {aiReflection.expressions.map((expression, index) => {
                  const saved = isExpressionSaved(expression.expression);
                  const saving = isSavingExpression(expression.expression);
                  return (
                    <View key={`${expression.expression}-${index}`} style={styles.reflectionExpressionCard}>
                      <View style={styles.reflectionExpressionHeader}>
                        <Text style={styles.reflectionExpressionText}>{expression.expression}</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={saved ? "저장한 표현 취소" : "표현 저장"}
                          accessibilityState={{ disabled: saving, selected: saved }}
                          style={[styles.reflectionSaveButton, saved && styles.reflectionSaveButtonSaved]}
                          onPress={() => onToggleExpression(expression)}
                          disabled={saving}
                        >
                          <Text style={[styles.reflectionSaveText, saved && styles.reflectionSaveTextSaved]}>
                            {saving ? "저장 중" : saved ? "저장됨" : "저장"}
                          </Text>
                        </Pressable>
                      </View>
                      {expression.meaningKo ? (
                        <Text style={styles.expressionMeaning}>{expression.meaningKo}</Text>
                      ) : null}
                      {expression.example ? <Text style={styles.expressionExample}>{expression.example}</Text> : null}
                    </View>
                  );
                })}
              </View>
            ) : null}

            {aiReflection.closingKo ? <Text style={styles.reflectionClosing}>{aiReflection.closingKo}</Text> : null}
          </>
        ) : (
          <Text style={styles.instantBody}>
            {isLoadingAiReflection ? "남긴 문장들을 살펴보고 있어요." : "이 날의 기록을 AI가 짧게 돌아봐 줄 수 있어요."}
          </Text>
        )}

        {aiReflectionError ? (
          <View>
            <Text style={styles.errorText}>{aiReflectionError}</Text>
            <ProblemReportLink source="now_reflection" errorCode="NOW_REFLECTION_ERROR" />
          </View>
        ) : null}
      </MascotBubble>

      {entries.length > 0 ? (
        <Panel tone="flat" style={styles.reflectionCard} testID="now-reflection-card">
          <Text style={styles.reflectionTitle}>
            {dateLabel} {entries.length}줄을 영어로 남겼어요.
          </Text>
          <Text style={styles.reflectionBody}>그날의 생각이 이렇게 남아 있어요.</Text>
          <View style={styles.reflectionSentenceList} testID="now-reflection-sentences">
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
        </Panel>
      ) : null}

      <PillButton label="오늘도 한 줄 남기기" onPress={onWriteToday} />
    </View>
  );
}

// 방금 남긴 문장에 라룹이가 말풍선으로 답한다. 버튼은 고쳐 쓰기·이대로 남기기, 코치에게 더 묻기는 글자 버튼
export function InstantCoachFeedbackCard({
  entry,
  feedback,
  isLoading,
  error,
  onAskCoach,
  onRevise,
  onKeep,
  onRetry
}: {
  entry: NowInEnglishEntry;
  feedback: NowInEnglishCoachFeedbackResponse | null;
  isLoading: boolean;
  error: string;
  onAskCoach: () => void;
  onRevise: () => void;
  onKeep: () => void;
  onRetry: () => void;
}) {
  const hasUsefulSuggestion = feedback ? hasUsefulCoachSuggestion(entry.text, feedback.suggestionEn) : false;

  return (
    <View style={styles.instantStack} testID="now-instant-coach">
      <MascotBubble testID="now-instant-bubble">
        {isLoading ? (
          <View style={styles.instantLoadingRow} accessible accessibilityRole="progressbar" accessibilityLabel="방금 문장을 살펴보는 중">
            <ActivityIndicator size="small" color={colors.inkSoft} />
            <Text style={styles.instantLoadingText}>저장은 끝났고, AI가 문장을 짧게 살펴보고 있어요.</Text>
          </View>
        ) : feedback ? (
          <>
            {feedback.headlineKo ? <Text style={styles.instantTitle}>{feedback.headlineKo}</Text> : null}
            {feedback.praiseKo ? <Text style={styles.instantBody}>{feedback.praiseKo}</Text> : null}
          </>
        ) : (
          <Text style={styles.instantBody}>저장은 완료됐어요.</Text>
        )}
      </MascotBubble>

      {/* 방금 문장과 고친 제안은 테두리 없는 가라앉은 면 하나 안의 두 줄이고, 줄 사이는 stampEmpty 가는 가름줄이다(No Nested Panel) */}
      <View style={styles.quote}>
        <View style={styles.quoteRow}>
          <Text style={styles.quoteLabel}>방금 남긴 문장</Text>
          <Text style={styles.quoteText}>{entry.text}</Text>
        </View>

        {feedback && hasUsefulSuggestion ? (
          <View style={[styles.quoteRow, styles.quoteRowDivided]}>
            <Text style={styles.blockLabel}>이렇게도 말해요</Text>
            <Text style={styles.suggestionText}>{feedback.suggestionEn}</Text>
            {feedback.suggestionTranslationKo ? (
              <Text style={styles.suggestionTranslation}>{feedback.suggestionTranslationKo}</Text>
            ) : null}
            {feedback.suggestionKo ? (
              <View style={styles.plainSection}>
                <Text style={styles.blockLabel}>왜 이렇게 말하나요</Text>
                <Text style={styles.sectionBody}>{feedback.suggestionKo}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {feedback?.nextQuestionKo ? (
        <View style={styles.plainSection}>
          <Text style={styles.blockLabel}>살 더 붙여보기</Text>
          <Text style={styles.sectionBody}>{feedback.nextQuestionKo}</Text>
        </View>
      ) : null}

      {feedback?.expression ? (
        <View style={styles.expressionBox}>
          <Text style={styles.expressionText}>{feedback.expression}</Text>
          {feedback.expressionMeaningKo ? (
            <Text style={styles.expressionMeaning}>{feedback.expressionMeaningKo}</Text>
          ) : null}
          {feedback.expressionExampleEn ? (
            <Text style={styles.expressionExample}>{feedback.expressionExampleEn}</Text>
          ) : null}
        </View>
      ) : null}

      {error ? (
        <View>
          <Text style={styles.errorText}>{error}</Text>
          <ProblemReportLink source="now_coach" errorCode="NOW_COACH_ERROR" />
        </View>
      ) : null}

      {!isLoading ? (
        <>
          <View style={styles.instantActions}>
            {error ? <PillButton label="AI 코치 다시 시도" onPress={onRetry} style={styles.instantActionButton} /> : null}
            <PillButton label="수정해보기" onPress={onRevise} style={styles.instantActionButton} />
            <PillButton label="이대로 남기기" onPress={onKeep} style={styles.instantActionButton} />
          </View>
          <Pressable accessibilityRole="button" onPress={onAskCoach} style={styles.textAction}>
            <Text style={styles.textActionText}>AI 코치에게 더 물어보기</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  disabled
}: {
  icon: SymbolName;
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[styles.stepperButton, disabled && styles.stepperButtonDisabled]}
      onPress={onPress}
      disabled={disabled}
    >
      <SymbolView name={icon} size={18} weight="bold" tintColor={disabled ? colors.stampEmpty : colors.ink} />
    </Pressable>
  );
}

export function QuietHourStepper({
  label,
  hour,
  onDecrease,
  onIncrease,
  disabled
}: {
  label: string;
  hour: number;
  onDecrease: () => void;
  onIncrease: () => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.stepper} testID={`now-stepper-${label}`}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperControl}>
        <StepButton icon={MINUS_ICON} label={`${label} 한 시간 앞으로`} onPress={onDecrease} disabled={disabled} />
        <Text style={styles.stepperValue}>{hour.toString().padStart(2, "0")}:00</Text>
        <StepButton icon={PLUS_ICON} label={`${label} 한 시간 뒤로`} onPress={onIncrease} disabled={disabled} />
      </View>
    </View>
  );
}

export function ReminderIntervalStepper({
  intervalHours,
  onDecrease,
  onIncrease,
  disabled
}: {
  intervalHours: NowInEnglishIntervalHours;
  onDecrease: () => void;
  onIncrease: () => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.stepper} testID="now-stepper-알림 주기">
      <Text style={styles.stepperLabel}>알림 주기</Text>
      <View style={styles.stepperControl}>
        <StepButton
          icon={MINUS_ICON}
          label="알림 주기 줄이기"
          onPress={onDecrease}
          disabled={disabled || intervalHours <= 1}
        />
        <Text style={styles.stepperValue}>{intervalHours}시간마다</Text>
        <StepButton
          icon={PLUS_ICON}
          label="알림 주기 늘리기"
          onPress={onIncrease}
          disabled={disabled || intervalHours >= 12}
        />
      </View>
    </View>
  );
}
