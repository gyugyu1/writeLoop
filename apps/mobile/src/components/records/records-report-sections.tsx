import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ChevronIcon from "@/components/loop-card/chevron-icon";
import StampRow, { buildGoalSlots } from "@/components/loop-card/stamp-row";
import { GrowthChartPreview } from "@/components/records/learning-growth-chart";
import { LearningHabitGuideSheet } from "@/components/records/learning-habit-guide-sheet";
import {
  describeStabilityChange,
  errorRateToStabilityPct,
  formatReportRate,
  formatReportShortDate,
  getLearningGroupLabel,
  hasAnyRate
} from "@/lib/learning-report";
import type {
  LearningActivities,
  LearningGroupTrend,
  LearningImprovement,
  LearningRewriteStats,
  LearningWeakness
} from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { chartColors, colors, minTouch, type } from "@/theme/loop-card";

// 실시간 리포트와 주간 상세가 함께 쓰는 조각: 활동 건수, 4대 축 실수 없이 쓴 비율, 습관 목록, 나아진 습관, 다시 쓰기 해결.

/** 활동 건수. 0건은 흐린 글자로 낮춰 1건 이상인 활동이 눈에 띄게 한다 */
export function ActivityList({ activities }: { activities: LearningActivities }) {
  return (
    <View style={reportStyles.rows}>
      {activities.activities.map((activity) => {
        const empty = activity.count === 0;
        return (
          <View key={activity.type} style={reportStyles.row}>
            <Text style={[reportStyles.rowLabel, empty && reportStyles.rowLabelEmpty]}>{activity.displayLabel}</Text>
            <Text
              testID={`activity-count-${activity.type}`}
              style={[reportStyles.rowValue, empty && reportStyles.rowValueEmpty]}
            >
              {activity.count}건
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/**
 * 축마다 주별 '실수 없이 쓴 비율'(높을수록 좋음). 성장 그래프와 같은 방향으로 맞춰 주간 상세에서 높낮이 뜻이 뒤집히지 않게 한다.
 * 주가 하나면(주간 상세) 칸 하나와 전주 대비 변화만 보인다
 */
export function GroupTrendList({
  trends,
  currentWeekStartDate
}: {
  trends: LearningGroupTrend[];
  currentWeekStartDate?: string;
}) {
  return (
    <View style={reportStyles.rows}>
      {trends.map((trend) => {
        const latest = trend.weeks[trend.weeks.length - 1];
        const change = describeStabilityChange(latest?.deltaPct);
        return (
          <View key={trend.group} style={reportStyles.item}>
            <Text style={reportStyles.rowLabel}>{getLearningGroupLabel(trend.group)}</Text>
            {!hasAnyRate(trend.weeks) ? (
              <Text style={reportStyles.caption}>아직 살펴볼 글이 없어요</Text>
            ) : (
              <View style={reportStyles.weekRow}>
                {trend.weeks.map((week) => {
                  const stability = errorRateToStabilityPct(week.errorRate);
                  return (
                    <View key={week.weekStartDate} style={reportStyles.weekCell}>
                      <Text style={reportStyles.weekRate}>{stability == null ? "-" : `${stability}%`}</Text>
                      <Text style={reportStyles.caption}>
                        {week.weekStartDate === currentWeekStartDate
                          ? "이번 주"
                          : formatReportShortDate(week.weekStartDate)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
            {change ? <Text style={reportStyles.caption}>{change}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

export type ReportHabit = LearningWeakness | LearningImprovement;

export function WeaknessList({
  weaknesses,
  onSelectHabit,
  onStartPractice
}: {
  weaknesses: LearningWeakness[];
  onSelectHabit?: (habit: ReportHabit) => void;
  onStartPractice?: (weakTag: string) => void;
}) {
  if (weaknesses.length === 0) {
    return <Text style={reportStyles.caption}>눈에 띄게 반복되는 실수가 아직 없어요.</Text>;
  }
  return <HabitList habits={weaknesses} onSelectHabit={onSelectHabit} onStartPractice={onStartPractice} />;
}

export function ImprovementList({
  improvements,
  onSelectHabit,
  onStartPractice
}: {
  improvements: LearningImprovement[];
  onSelectHabit?: (habit: ReportHabit) => void;
  onStartPractice?: (weakTag: string) => void;
}) {
  return <HabitList habits={improvements} onSelectHabit={onSelectHabit} onStartPractice={onStartPractice} />;
}

export function describeHabit(habit: ReportHabit) {
  if ("errorCount" in habit) {
    return `글 ${habit.errorCount}편에서 나왔어요 · 실수 비율 ${formatReportRate(habit.errorRate)}`;
  }
  return `실수 비율이 ${formatReportRate(habit.previousErrorRate)}에서 ${formatReportRate(habit.currentErrorRate)}로 줄었어요`;
}

function HabitList({
  habits,
  onSelectHabit,
  onStartPractice
}: {
  habits: ReportHabit[];
  onSelectHabit?: (habit: ReportHabit) => void;
  onStartPractice?: (weakTag: string) => void;
}) {
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const selected = onSelectHabit ? undefined : habits.find((habit) => habit.tag === selectedTag);

  return (
    <View style={reportStyles.rows}>
      {habits.map((habit, index) => (
        <Pressable
          key={habit.tag}
          accessibilityRole="button"
          accessibilityHint="설명 보기"
          onPress={() => (onSelectHabit ? onSelectHabit(habit) : setSelectedTag(habit.tag))}
          style={({ pressed }) => [reportStyles.item, reportStyles.habitButton, pressed && reportStyles.pressed]}
        >
          <View style={reportStyles.habitCopy}>
            <Text style={reportStyles.rowLabel}>
              {"errorCount" in habit ? `${index + 1}. ` : ""}{habit.displayLabel}
            </Text>
            <Text style={reportStyles.caption}>{describeHabit(habit)}</Text>
          </View>
          <ChevronIcon />
        </Pressable>
      ))}
      {selected ? (
        <LearningHabitGuideSheet
          habit={selected}
          stats={describeHabit(selected)}
          onClose={() => setSelectedTag(null)}
          onStartPractice={onStartPractice && (() => {
            setSelectedTag(null);
            onStartPractice(selected.tag);
          })}
        />
      ) : null}
    </View>
  );
}

export function RewriteSummary({ stats }: { stats: LearningRewriteStats }) {
  if (stats.evaluatedCount === 0) {
    return <Text style={reportStyles.caption}>아직 다시 쓰기 기록이 없어요.</Text>;
  }
  // 새 서버는 열람을 수집한 기록만 나눠 준다. 옛 서버·옛 주간 스냅숏은 해결 수에서 참고 수를 뺀다.
  let selfCount = 0;
  let assistedCount = 0;
  if (stats.selfResolvedCount != null) {
    selfCount = Math.max(0, stats.selfResolvedCount);
    assistedCount = Math.max(0, stats.assistedCount ?? 0);
  } else if (stats.assistedCount != null) {
    assistedCount = Math.max(0, Math.min(stats.resolvedCount, stats.assistedCount));
    selfCount = stats.resolvedCount - assistedCount;
  }
  const breakdownTotal = selfCount + assistedCount;
  const showBreakdown = breakdownTotal > 0;
  const selfPct = breakdownTotal > 0 ? Math.round((selfCount / breakdownTotal) * 1000) / 10 : 0;
  const assistedPct = breakdownTotal > 0 ? Math.max(0, Math.round((100 - selfPct) * 10) / 10) : 0;

  return (
    <View style={reportStyles.rows}>
      <Text style={reportStyles.rowLabel}>
        다시 쓴 {stats.evaluatedCount}곳 중 {stats.resolvedCount}곳을 고쳤어요 (
        {formatReportRate(stats.resolutionRate)})
      </Text>
      {showBreakdown ? (
        <View style={reportStyles.rewriteBreakdown}>
          <Text style={reportStyles.caption}>
            스스로 해결 {selfCount}곳 · 참고 후 해결 {assistedCount}곳
          </Text>
          <View
            testID="rewrite-resolution-bar"
            accessible
            accessibilityLabel={`스스로 해결 ${selfCount}곳, 참고 후 해결 ${assistedCount}곳`}
            style={reportStyles.rewriteBarTrack}
          >
            {selfCount > 0 ? (
              <View
                testID="rewrite-bar-self"
                style={[reportStyles.rewriteBarSelf, { width: `${selfPct}%` }]}
              />
            ) : null}
            {assistedCount > 0 ? (
              <View
                testID="rewrite-bar-assisted"
                style={[reportStyles.rewriteBarAssisted, { width: `${assistedPct}%` }]}
              />
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** 분석이 열리기 전의 예시 그래프와 5칸 도장 진행도 */
export function AnalysisProgress({
  draftCount,
  requiredCount
}: {
  draftCount: number;
  requiredCount: number;
}) {
  const filled = Math.max(0, Math.min(draftCount, requiredCount));
  const label = `질문 답변·영어 일기 ${requiredCount}편이면 그래프가 열려요 (${filled}/${requiredCount})`;
  return (
    <View style={reportStyles.rows}>
      <GrowthChartPreview />
      <Text style={reportStyles.rowLabel}>{label}</Text>
      <View
        testID="analysis-progress-stamps"
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`성장 그래프까지 ${requiredCount}편 중 ${filled}편`}
        accessibilityValue={{ min: 0, max: requiredCount, now: filled }}
      >
        <StampRow slots={buildGoalSlots(filled, requiredCount)} />
      </View>
    </View>
  );
}

export const reportStyles = StyleSheet.create({
  stack: { gap: 20 },
  rows: { gap: 12 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  rowLabel: { flexShrink: 1, fontFamily: fontFamilyFor("700"), fontSize: 16, lineHeight: 23, color: colors.ink },
  rowLabelEmpty: { fontFamily: fontFamilyFor("500"), color: colors.inkSoft },
  rowValue: { fontFamily: fontFamilyFor("800"), fontSize: 16, lineHeight: 22, color: colors.ink },
  rowValueEmpty: { fontFamily: fontFamilyFor("500"), color: colors.inkMute },
  caption: { ...type.caption, lineHeight: 19, color: colors.inkSoft },
  item: { gap: 6, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.stampEmpty },
  habitButton: { minHeight: minTouch, flexDirection: "row", alignItems: "center", gap: 12 },
  habitCopy: { flex: 1, gap: 6 },
  pressed: { opacity: 0.7 },
  weekRow: { flexDirection: "row", gap: 8 },
  weekCell: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: colors.paper
  },
  weekRate: { fontFamily: fontFamilyFor("800"), fontSize: 16, lineHeight: 22, color: colors.ink },
  rewriteBreakdown: { gap: 8 },
  rewriteBarTrack: {
    flexDirection: "row",
    height: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    overflow: "hidden"
  },
  rewriteBarSelf: { height: "100%", backgroundColor: chartColors.rewriteSelf },
  rewriteBarAssisted: { height: "100%", backgroundColor: chartColors.rewriteAssisted }
});
