import { Pressable, StyleSheet, Text, View } from "react-native";
import { GrowthChartPreview } from "@/components/records/learning-growth-chart";
import {
  describeRateChange,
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
import { colors, lineWidth } from "@/theme/loop-card";

// 실시간 리포트와 주간 상세가 함께 쓰는 조각: 활동 건수, 4대 축 실수 비율, 습관 목록, 나아진 습관, 다시 쓰기 해결.

export function ActivityList({ activities }: { activities: LearningActivities }) {
  return (
    <View style={reportStyles.rows}>
      {activities.activities.map((activity) => (
        <View key={activity.type} style={reportStyles.row}>
          <Text style={reportStyles.rowLabel}>{activity.displayLabel}</Text>
          <Text style={reportStyles.rowValue}>{activity.count}건</Text>
        </View>
      ))}
    </View>
  );
}

/** 축마다 주별 실수 비율. 주가 하나면(주간 상세) 칸 하나와 전주 대비 변화만 보인다. */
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
        const change = describeRateChange(latest?.deltaPct);
        return (
          <View key={trend.group} style={reportStyles.item}>
            <Text style={reportStyles.rowLabel}>{getLearningGroupLabel(trend.group)}</Text>
            {!hasAnyRate(trend.weeks) ? (
              <Text style={reportStyles.caption}>아직 살펴볼 글이 없어요</Text>
            ) : (
              <View style={reportStyles.weekRow}>
                {trend.weeks.map((week) => (
                  <View key={week.weekStartDate} style={reportStyles.weekCell}>
                    <Text style={reportStyles.weekRate}>{formatReportRate(week.errorRate)}</Text>
                    <Text style={reportStyles.caption}>
                      {week.weekStartDate === currentWeekStartDate
                        ? "이번 주"
                        : formatReportShortDate(week.weekStartDate)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            {change ? <Text style={reportStyles.caption}>{change}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

export function WeaknessList({ weaknesses }: { weaknesses: LearningWeakness[] }) {
  if (weaknesses.length === 0) {
    return <Text style={reportStyles.caption}>눈에 띄게 반복되는 실수가 아직 없어요.</Text>;
  }
  return (
    <View style={reportStyles.rows}>
      {weaknesses.map((weakness, index) => (
        <View key={weakness.tag} style={reportStyles.item}>
          <Text style={reportStyles.rowLabel}>
            {index + 1}. {weakness.displayLabel}
          </Text>
          <Text style={reportStyles.caption}>
            글 {weakness.errorCount}편에서 나왔어요 · 실수 비율 {formatReportRate(weakness.errorRate)}
          </Text>
          {weakness.latestSuggestion ? (
            <Text style={reportStyles.suggestion}>이렇게 써 보세요: {weakness.latestSuggestion}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function ImprovementList({ improvements }: { improvements: LearningImprovement[] }) {
  return (
    <View style={reportStyles.rows}>
      {improvements.map((item) => (
        <View key={item.tag} style={reportStyles.item}>
          <Text style={reportStyles.rowLabel}>{item.displayLabel}</Text>
          <Text style={reportStyles.caption}>
            실수 비율이 {formatReportRate(item.previousErrorRate)}에서 {formatReportRate(item.currentErrorRate)}로
            줄었어요
          </Text>
        </View>
      ))}
    </View>
  );
}

export function RewriteSummary({ stats }: { stats: LearningRewriteStats }) {
  if (stats.evaluatedCount === 0) {
    return <Text style={reportStyles.caption}>아직 다시 쓰기 기록이 없어요.</Text>;
  }
  const showBreakdown = stats.assistedCount != null && stats.resolvedCount > 0;
  const selfCount = showBreakdown ? Math.max(0, stats.resolvedCount - stats.assistedCount!) : 0;
  const assistedCount = showBreakdown ? Math.max(0, Math.min(stats.resolvedCount, stats.assistedCount!)) : 0;
  const breakdownTotal = selfCount + assistedCount;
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
            스스로 해결 {selfCount}곳 · 참고 후 해결 {stats.assistedCount}곳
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

/** 분석이 열리기 전의 미리보기와 진행 안내 */
export function AnalysisProgress({
  draftCount,
  requiredCount,
  neededCount
}: {
  draftCount: number;
  requiredCount: number;
  neededCount: number;
}) {
  const filled = Math.min(draftCount, requiredCount);
  const ratio = requiredCount > 0 ? filled / requiredCount : 0;
  return (
    <View style={reportStyles.rows}>
      <GrowthChartPreview />
      <Text style={reportStyles.rowLabel}>앞으로 {neededCount}편 더 쓰면 내 성장 그래프가 열려요</Text>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: requiredCount, now: filled }}
        style={reportStyles.progressTrack}
      >
        <View style={[reportStyles.progressFill, { width: `${ratio * 100}%` }]} />
      </View>
      <Text style={reportStyles.caption}>
        최근 28일 질문 답변·영어 일기의 첫 글 {draftCount}/{requiredCount}편
      </Text>
    </View>
  );
}

export function ReportAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={reportStyles.action} onPress={onPress}>
      <Text style={reportStyles.actionText}>{label}</Text>
    </Pressable>
  );
}

export const reportStyles = StyleSheet.create({
  stack: { gap: 20 },
  rows: { gap: 12 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  rowLabel: { flexShrink: 1, fontFamily: fontFamilyFor("700"), fontSize: 16, lineHeight: 23, color: colors.ink },
  rowValue: { fontFamily: fontFamilyFor("800"), fontSize: 16, color: colors.ink },
  caption: { fontFamily: fontFamilyFor("500"), fontSize: 13, lineHeight: 19, color: colors.inkSoft },
  suggestion: { fontFamily: fontFamilyFor("500"), fontSize: 14, lineHeight: 21, color: colors.ink },
  item: { gap: 6, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.stampEmpty },
  weekRow: { flexDirection: "row", gap: 8 },
  weekCell: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: colors.paper
  },
  weekRate: { fontFamily: fontFamilyFor("800"), fontSize: 16, color: colors.ink },
  progressTrack: {
    height: 14,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    overflow: "hidden"
  },
  progressFill: { height: "100%", backgroundColor: colors.stamp },
  rewriteBreakdown: { gap: 8 },
  rewriteBarTrack: {
    flexDirection: "row",
    height: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.sunken,
    overflow: "hidden"
  },
  rewriteBarSelf: { height: "100%", backgroundColor: "#2E9E6B" },
  rewriteBarAssisted: { height: "100%", backgroundColor: "#E59824" },
  reportItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
  },
  reportItemCopy: { flex: 1, gap: 2 },
  unreadBadge: {
    borderRadius: 999,
    backgroundColor: colors.highlight,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  unreadBadgeText: { fontFamily: fontFamilyFor("800"), fontSize: 12, color: colors.ink },
  action: {
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.accent
  },
  actionText: { fontFamily: fontFamilyFor("800"), fontSize: 16, color: colors.onAccent }
});
