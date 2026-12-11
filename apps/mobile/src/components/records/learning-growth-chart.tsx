import { useState } from "react";
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import {
  describeAxisDeltaSummary,
  errorRateToStabilityPct,
  formatReportRate,
  formatReportShortDate,
  LEARNING_GROUPS,
  type LearningGroupKey,
  type LearningGroupMeta
} from "@/lib/learning-report";
import type { LearningGroupTrend, LearningImprovement, LearningWeakness, LearningWeekPoint } from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, CONTROL_MAX_FONT_SCALE, lineWidth } from "@/theme/loop-card";

// 4대 학습 축의 최근 4주 성장 꺾은선 그래프(순수 React Native View·Text 구현).
// Y축은 '실수 없이 쓴 비율'(0%~100%)로 위로 갈수록 성장하는 방향을 나타낸다.

const DEFAULT_PLOT_WIDTH = 280;
const PLOT_HEIGHT = 156;
const PREVIEW_PLOT_HEIGHT = 116;
const PAD_TOP = 24;
const PAD_BOTTOM = 12;
const PAD_X = 20;
const GUIDE_LEVELS = [100, 50, 0] as const;

interface PlottedPoint {
  weekStartDate: string;
  x: number;
  y: number;
  stabilityPct: number;
}

interface PlotSeries {
  key: LearningGroupKey;
  color: string;
  points: PlottedPoint[];
}

const SAMPLE_PREVIEW_WEEKS = ["w1", "w2", "w3", "w4"] as const;
const SAMPLE_PREVIEW_VALUES: Record<LearningGroupKey, readonly number[]> = {
  GRAMMAR_ACCURACY: [52, 61, 74, 84],
  SENTENCE_STRUCTURE: [44, 55, 62, 76],
  NATURAL_EXPRESSION: [58, 64, 70, 79],
  CONTENT_DEVELOPMENT: [48, 52, 66, 72]
};

function collectWeekDates(trends: LearningGroupTrend[]): string[] {
  const unique = new Set<string>();
  for (const trend of trends) {
    for (const week of trend.weeks) {
      unique.add(week.weekStartDate);
    }
  }
  return [...unique].sort((left, right) => left.localeCompare(right)).slice(-4);
}

function getPointX(index: number, count: number, plotWidth: number): number {
  const innerWidth = Math.max(40, plotWidth - PAD_X * 2);
  if (count <= 1) {
    return PAD_X + innerWidth / 2;
  }
  return PAD_X + (innerWidth * index) / (count - 1);
}

function getPointY(stabilityPct: number, plotHeight: number): number {
  const innerHeight = Math.max(40, plotHeight - PAD_TOP - PAD_BOTTOM);
  const clamped = Math.max(0, Math.min(100, stabilityPct));
  return PAD_TOP + innerHeight * (1 - clamped / 100);
}

function formatWeekLabel(weekStartDate: string, currentWeekStartDate?: string) {
  return weekStartDate === currentWeekStartDate ? "이번 주" : formatReportShortDate(weekStartDate);
}

function PolylinePlot({
  seriesList,
  plotWidth,
  plotHeight,
  showValues,
  strokeWidth,
  dotSize,
  testIdPrefix,
  onLayout
}: {
  seriesList: PlotSeries[];
  plotWidth: number;
  plotHeight: number;
  showValues: boolean;
  strokeWidth: number;
  dotSize: number;
  testIdPrefix: string;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View
      testID={`${testIdPrefix}-plot-canvas`}
      style={[chartStyles.plotCanvas, { height: plotHeight }]}
      onLayout={onLayout}
    >
      {GUIDE_LEVELS.map((level) => {
        const y = getPointY(level, plotHeight);
        return (
          <View
            key={level}
            pointerEvents="none"
            style={[chartStyles.guideLine, { top: y }]}
          />
        );
      })}

      {seriesList.map((series) =>
        series.points.slice(0, -1).map((start, index) => {
          const end = series.points[index + 1];
          const dx = end.x - start.x;
          const dy = end.y - start.y;
          const length = Math.hypot(dx, dy);
          if (length <= 0) {
            return null;
          }
          const angleRad = Math.atan2(dy, dx);
          const midX = (start.x + end.x) / 2;
          const midY = (start.y + end.y) / 2;
          return (
            <View
              key={`${series.key}-seg-${start.weekStartDate}-${end.weekStartDate}`}
              testID={`${testIdPrefix}-line-${series.key}-${index}`}
              pointerEvents="none"
              style={[
                chartStyles.segment,
                {
                  left: midX - length / 2,
                  top: midY - strokeWidth / 2,
                  width: length,
                  height: strokeWidth,
                  borderRadius: strokeWidth / 2,
                  backgroundColor: series.color,
                  transform: [{ rotate: `${angleRad}rad` }]
                }
              ]}
            />
          );
        })
      )}

      {seriesList.map((series) =>
        series.points.map((point) => (
          <View
            key={`${series.key}-dot-${point.weekStartDate}`}
            testID={`${testIdPrefix}-dot-${series.key}-${point.weekStartDate}`}
            pointerEvents="none"
            style={[
              chartStyles.dot,
              {
                left: point.x - dotSize / 2,
                top: point.y - dotSize / 2,
                width: dotSize,
                height: dotSize,
                borderRadius: dotSize / 2,
                backgroundColor: series.color
              }
            ]}
          />
        ))
      )}

      {showValues
        ? seriesList.map((series) =>
            series.points.map((point) => (
              <Text
                key={`${series.key}-val-${point.weekStartDate}`}
                testID={`${testIdPrefix}-value-${series.key}-${point.weekStartDate}`}
                pointerEvents="none"
                maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[
                  chartStyles.valueLabel,
                  {
                    left: Math.max(0, Math.min(plotWidth - 44, point.x - 22)),
                    top: Math.max(2, point.y - 22),
                    color: series.color
                  }
                ]}
              >
                {point.stabilityPct}%
              </Text>
            ))
          )
        : null}
    </View>
  );
}

function AxisDetailPanel({
  axis,
  weekDates,
  weekByDate,
  currentWeekStartDate,
  weaknesses,
  improvements
}: {
  axis: LearningGroupMeta;
  weekDates: string[];
  weekByDate: Map<string, LearningWeekPoint>;
  currentWeekStartDate?: string;
  weaknesses: LearningWeakness[];
  improvements: LearningImprovement[];
}) {
  const orderedWeeks = weekDates.map((date) => ({
    weekStartDate: date,
    point: weekByDate.get(date) ?? null
  }));
  const latestPoint = orderedWeeks[orderedWeeks.length - 1]?.point ?? null;
  const deltaSummary = describeAxisDeltaSummary(latestPoint?.deltaPct);
  const axisWeaknesses = weaknesses.filter((item) => item.group === axis.key);
  const axisImprovements = improvements.filter((item) => item.group === axis.key);

  return (
    <View
      testID={`growth-detail-${axis.key}`}
      style={[chartStyles.detailPanel, { borderLeftColor: axis.color }]}
    >
      <View style={chartStyles.detailHeader}>
        <View style={[chartStyles.dotBadge, { backgroundColor: axis.color }]} />
        <Text style={chartStyles.detailTitle}>{axis.label}</Text>
      </View>

      <Text style={chartStyles.detailDelta}>
        {deltaSummary ?? "아직 지난주와 비교할 기록이 없어요"}
      </Text>

      {orderedWeeks.length === 0 ? (
        <Text style={chartStyles.emptyNote}>아직 살펴볼 글이 없어요.</Text>
      ) : (
        <View style={chartStyles.weekList}>
          {orderedWeeks.map(({ weekStartDate, point }) => {
            const label = formatWeekLabel(weekStartDate, currentWeekStartDate);
            const hasRecord = point != null && point.exposureCount > 0 && point.errorRate != null;
            const stabilityPct = hasRecord ? errorRateToStabilityPct(point.errorRate) : null;
            return (
              <View key={weekStartDate} style={chartStyles.weekRow}>
                <Text style={chartStyles.weekLabel}>{label}</Text>
                {hasRecord && stabilityPct != null ? (
                  <View style={chartStyles.weekMetrics}>
                    <Text style={[chartStyles.weekPct, { color: axis.color }]}>{stabilityPct}%</Text>
                    <Text style={chartStyles.weekCounts}>
                      오류 {point.errorCount}건 / 평가 {point.exposureCount}건
                    </Text>
                  </View>
                ) : (
                  <Text style={chartStyles.weekNoData}>기록 없음</Text>
                )}
              </View>
            );
          })}
        </View>
      )}

      <View style={chartStyles.detailDivider} />

      {axisWeaknesses.length === 0 && axisImprovements.length === 0 ? (
        <Text style={chartStyles.emptyNote}>이 영역에서 반복되는 약점이 아직 없어요.</Text>
      ) : (
        <View style={chartStyles.insightStack}>
          {axisWeaknesses.length > 0 ? (
            <View style={chartStyles.insightGroup}>
              <Text style={chartStyles.insightHeading}>자주 틀리는 습관</Text>
              {axisWeaknesses.map((weakness) => (
                <View key={weakness.tag} style={chartStyles.insightItem}>
                  <Text style={chartStyles.insightTitle}>{weakness.displayLabel}</Text>
                  <Text style={chartStyles.insightMeta}>글 {weakness.errorCount}편에서 나왔어요</Text>
                  {weakness.latestSuggestion?.trim() ? (
                    <Text style={chartStyles.insightSuggestion}>
                      이렇게 써 보세요: {weakness.latestSuggestion}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {axisImprovements.length > 0 ? (
            <View style={chartStyles.insightGroup}>
              <Text style={chartStyles.insightHeading}>나아진 습관</Text>
              {axisImprovements.map((improvement) => (
                <View key={improvement.tag} style={chartStyles.insightItem}>
                  <Text style={chartStyles.insightTitle}>{improvement.displayLabel}</Text>
                  <Text style={chartStyles.insightMeta}>
                    실수 비율이 {formatReportRate(improvement.previousErrorRate)}에서{" "}
                    {formatReportRate(improvement.currentErrorRate)}로 줄었어요
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

export function LearningGrowthChart({
  trends,
  weaknesses,
  improvements,
  currentWeekStartDate
}: {
  trends: LearningGroupTrend[];
  weaknesses: LearningWeakness[];
  improvements: LearningImprovement[];
  currentWeekStartDate?: string;
}) {
  const [selectedGroup, setSelectedGroup] = useState<LearningGroupKey | null>(null);
  const [plotWidth, setPlotWidth] = useState(DEFAULT_PLOT_WIDTH);

  const weekDates = collectWeekDates(trends);
  const weekMapsByGroup = new Map<LearningGroupKey, Map<string, LearningWeekPoint>>();
  for (const axis of LEARNING_GROUPS) {
    const trend = trends.find((item) => item.group === axis.key);
    const map = new Map<string, LearningWeekPoint>();
    for (const week of trend?.weeks ?? []) {
      map.set(week.weekStartDate, week);
    }
    weekMapsByGroup.set(axis.key, map);
  }

  const visibleAxes = selectedGroup
    ? LEARNING_GROUPS.filter((axis) => axis.key === selectedGroup)
    : LEARNING_GROUPS;

  const seriesList: PlotSeries[] = visibleAxes.map((axis) => {
    const weekMap = weekMapsByGroup.get(axis.key) ?? new Map<string, LearningWeekPoint>();
    const points: PlottedPoint[] = [];
    weekDates.forEach((weekDate, index) => {
      const point = weekMap.get(weekDate);
      const stabilityPct = errorRateToStabilityPct(point?.errorRate);
      if (stabilityPct == null) {
        return;
      }
      points.push({
        weekStartDate: weekDate,
        x: getPointX(index, weekDates.length, plotWidth),
        y: getPointY(stabilityPct, PLOT_HEIGHT),
        stabilityPct
      });
    });
    return { key: axis.key, color: axis.color, points };
  });

  const hasVisiblePoints = seriesList.some((series) => series.points.length > 0);
  const selectedAxis = selectedGroup
    ? LEARNING_GROUPS.find((axis) => axis.key === selectedGroup) ?? null
    : null;

  const handlePlotLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0 && Math.abs(width - plotWidth) > 0.5) {
      setPlotWidth(width);
    }
  };

  const toggleGroup = (key: LearningGroupKey) => {
    setSelectedGroup((prev) => (prev === key ? null : key));
  };

  return (
    <View style={chartStyles.container}>
      <View style={chartStyles.filterRow}>
        <Pressable
          testID="growth-filter-ALL"
          accessibilityRole="button"
          accessibilityState={{ selected: selectedGroup === null }}
          hitSlop={4}
          style={[chartStyles.filterChip, selectedGroup === null && chartStyles.filterChipAllActive]}
          onPress={() => setSelectedGroup(null)}
        >
          <Text
            maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
            style={[chartStyles.filterChipText, selectedGroup === null && chartStyles.filterChipTextAllActive]}
          >
            전체
          </Text>
        </Pressable>

        {LEARNING_GROUPS.map((axis) => {
          const active = selectedGroup === axis.key;
          return (
            <Pressable
              key={axis.key}
              testID={`growth-filter-${axis.key}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              hitSlop={4}
              style={[
                chartStyles.filterChip,
                active && {
                  borderColor: axis.color,
                  borderWidth: lineWidth,
                  backgroundColor: `${axis.color}1C`
                }
              ]}
              onPress={() => toggleGroup(axis.key)}
            >
              <View style={[chartStyles.dotBadge, { backgroundColor: axis.color }]} />
              <Text
                maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[chartStyles.filterChipText, active && chartStyles.filterChipTextAxisActive]}
              >
                {axis.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={chartStyles.chartCard}>
        <View style={chartStyles.chartBody}>
          <View style={[chartStyles.yAxisColumn, { height: PLOT_HEIGHT }]}>
            {GUIDE_LEVELS.map((level) => (
              <Text
                key={level}
                maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[chartStyles.yAxisLabel, { top: getPointY(level, PLOT_HEIGHT) - 8 }]}
              >
                {level}%
              </Text>
            ))}
          </View>

          <View style={chartStyles.plotColumn}>
            <PolylinePlot
              seriesList={seriesList}
              plotWidth={plotWidth}
              plotHeight={PLOT_HEIGHT}
              showValues={selectedGroup !== null}
              strokeWidth={selectedGroup !== null ? 3 : 2.5}
              dotSize={selectedGroup !== null ? 10 : 8}
              testIdPrefix="growth"
              onLayout={handlePlotLayout}
            />

            {weekDates.length > 0 ? (
              <View style={chartStyles.xAxisRow}>
                {weekDates.map((weekDate, index) => {
                  const x = getPointX(index, weekDates.length, plotWidth);
                  return (
                    <Text
                      key={weekDate}
                      numberOfLines={1}
                      maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                      style={[
                        chartStyles.xAxisLabel,
                        { left: Math.max(0, Math.min(plotWidth - 48, x - 24)) }
                      ]}
                    >
                      {formatWeekLabel(weekDate, currentWeekStartDate)}
                    </Text>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>

        {!hasVisiblePoints ? (
          <Text style={chartStyles.emptyChartText}>아직 살펴볼 글이 없어요</Text>
        ) : null}
      </View>

      {selectedAxis === null ? (
        <View testID="growth-legend" style={chartStyles.legendRow}>
          {LEARNING_GROUPS.map((axis) => (
            <Pressable
              key={axis.key}
              testID={`growth-legend-${axis.key}`}
              accessibilityRole="button"
              accessibilityLabel={`${axis.label} 자세히 보기`}
              hitSlop={4}
              style={chartStyles.legendItem}
              onPress={() => setSelectedGroup(axis.key)}
            >
              <View style={[chartStyles.dotBadge, { backgroundColor: axis.color }]} />
              <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={chartStyles.legendLabel}>
                {axis.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <AxisDetailPanel
          axis={selectedAxis}
          weekDates={weekDates}
          weekByDate={weekMapsByGroup.get(selectedAxis.key) ?? new Map()}
          currentWeekStartDate={currentWeekStartDate}
          weaknesses={weaknesses}
          improvements={improvements}
        />
      )}
    </View>
  );
}

/** 초안 5편 미만일 때 보여 주는 은은한 4색 예시 실루엣 꺾은선 그래프. */
export function GrowthChartPreview() {
  const [plotWidth, setPlotWidth] = useState(DEFAULT_PLOT_WIDTH);

  const previewSeries: PlotSeries[] = LEARNING_GROUPS.map((axis) => ({
    key: axis.key,
    color: axis.color,
    points: SAMPLE_PREVIEW_VALUES[axis.key].map((pct, index) => ({
      weekStartDate: SAMPLE_PREVIEW_WEEKS[index],
      x: getPointX(index, SAMPLE_PREVIEW_WEEKS.length, plotWidth),
      y: getPointY(pct, PREVIEW_PLOT_HEIGHT),
      stabilityPct: pct
    }))
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0 && Math.abs(width - plotWidth) > 0.5) {
      setPlotWidth(width);
    }
  };

  return (
    <View testID="growth-chart-preview" style={chartStyles.previewCard}>
      <View style={chartStyles.previewHeader}>
        <View style={chartStyles.previewBadge}>
          <Text style={chartStyles.previewBadgeText}>예시 그래프</Text>
        </View>
      </View>

      <View
        style={chartStyles.previewSilhouette}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <PolylinePlot
          seriesList={previewSeries}
          plotWidth={plotWidth}
          plotHeight={PREVIEW_PLOT_HEIGHT}
          showValues={false}
          strokeWidth={2.5}
          dotSize={7}
          testIdPrefix="growth-preview"
          onLayout={handleLayout}
        />
      </View>
    </View>
  );
}

const chartStyles = StyleSheet.create({
  container: { gap: 12 },
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
  },
  filterChipAllActive: {
    borderColor: colors.line,
    borderWidth: lineWidth,
    backgroundColor: colors.line
  },
  filterChipText: {
    fontFamily: fontFamilyFor("700"),
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft
  },
  filterChipTextAllActive: {
    fontFamily: fontFamilyFor("800"),
    color: colors.onAccent
  },
  filterChipTextAxisActive: {
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  dotBadge: { width: 8, height: 8, borderRadius: 4 },
  chartCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.sunken,
    backgroundColor: colors.paper,
    paddingTop: 10,
    paddingBottom: 12,
    paddingHorizontal: 10,
    gap: 6
  },
  chartBody: { flexDirection: "row", alignItems: "flex-start" },
  yAxisColumn: { width: 38, position: "relative" },
  yAxisLabel: {
    position: "absolute",
    left: 0,
    width: 34,
    textAlign: "right",
    fontFamily: fontFamilyFor("500"),
    fontSize: 11,
    lineHeight: 16,
    color: colors.inkMute
  },
  plotColumn: { flex: 1 },
  plotCanvas: { width: "100%", position: "relative" },
  guideLine: {
    position: "absolute",
    left: 4,
    right: 4,
    height: 1,
    backgroundColor: "#EFE2CE"
  },
  segment: { position: "absolute" },
  dot: {
    position: "absolute",
    borderWidth: 1.5,
    borderColor: colors.paper
  },
  valueLabel: {
    position: "absolute",
    width: 44,
    textAlign: "center",
    fontFamily: fontFamilyFor("800"),
    fontSize: 12,
    lineHeight: 16
  },
  xAxisRow: { height: 20, position: "relative", marginTop: 4 },
  xAxisLabel: {
    position: "absolute",
    width: 48,
    textAlign: "center",
    fontFamily: fontFamilyFor("500"),
    fontSize: 11,
    lineHeight: 16,
    color: colors.inkSoft
  },
  emptyChartText: {
    textAlign: "center",
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
    paddingBottom: 4
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingTop: 2
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.sunken
  },
  legendLabel: {
    fontFamily: fontFamilyFor("700"),
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink
  },
  detailPanel: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.sunken,
    borderLeftWidth: 4,
    backgroundColor: colors.paper,
    padding: 14,
    gap: 10
  },
  detailHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  detailTitle: {
    fontFamily: fontFamilyFor("800"),
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink
  },
  detailDelta: {
    fontFamily: fontFamilyFor("700"),
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSoft
  },
  weekList: { gap: 8 },
  weekRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.panel
  },
  weekLabel: {
    fontFamily: fontFamilyFor("700"),
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink
  },
  weekMetrics: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  weekPct: {
    fontFamily: fontFamilyFor("800"),
    fontSize: 14,
    lineHeight: 18
  },
  weekCounts: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSoft
  },
  weekNoData: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkMute
  },
  detailDivider: { height: 1, backgroundColor: colors.sunken },
  emptyNote: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSoft
  },
  insightStack: { gap: 12 },
  insightGroup: { gap: 8 },
  insightHeading: {
    fontFamily: fontFamilyFor("800"),
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft
  },
  insightItem: { gap: 3 },
  insightTitle: {
    fontFamily: fontFamilyFor("700"),
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink
  },
  insightMeta: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft
  },
  insightSuggestion: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink
  },
  previewCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.sunken,
    backgroundColor: colors.paper,
    padding: 10,
    gap: 4
  },
  previewHeader: {
    flexDirection: "row",
    justifyContent: "flex-end"
  },
  previewBadge: {
    borderRadius: 999,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.sunken,
    paddingHorizontal: 9,
    paddingVertical: 3
  },
  previewBadgeText: {
    fontFamily: fontFamilyFor("700"),
    fontSize: 11,
    lineHeight: 15,
    color: colors.inkSoft
  },
  previewSilhouette: {
    opacity: 0.35
  }
});
