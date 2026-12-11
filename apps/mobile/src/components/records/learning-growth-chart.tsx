import { useState } from "react";
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import {
  computeGrowthAxisFloor,
  describeAxisDeltaSummary,
  errorRateToStabilityPct,
  formatReportRate,
  formatReportShortDate,
  growthPeriods,
  type GrowthPeriod,
  LEARNING_GROUPS,
  type LearningGroupKey,
  type LearningGroupMarker,
  type LearningGroupMeta
} from "@/lib/learning-report";
import type { LearningGroupTrend, LearningImprovement, LearningWeakness, LearningPeriodTrend, LearningPeriodPoint } from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { chartColors, colors, CONTROL_MAX_FONT_SCALE, lineWidth, minTouch, type } from "@/theme/loop-card";

// 4대 학습 축의 기간별 성장 꺾은선 그래프(순수 React Native View·Text 구현).
// Y축은 '실수 없이 쓴 비율'로 위로 갈수록 성장하는 방향이다. 하한은 실제 값에 맞춰 자동으로 내려(computeGrowthAxisFloor)
// 60~95%처럼 위쪽에 몰린 성장도 또렷하게 보인다. 축은 색과 점 모양(원·네모·마름모·고리)으로 함께 구별한다.

const DEFAULT_PLOT_WIDTH = 280;
const PLOT_HEIGHT = 156;
const PREVIEW_PLOT_HEIGHT = 116;
const PAD_TOP = 24;
const PAD_BOTTOM = 12;
const PAD_X = 18;
const DASH_LENGTH = 6;
const DASH_GAP = 4;

interface PlottedPoint {
  dateKey: string;
  x: number;
  y: number;
  stabilityPct: number;
}

interface PlotSeries {
  key: LearningGroupKey;
  color: string;
  inkColor: string;
  marker: LearningGroupMarker;
  points: PlottedPoint[];
}

const SAMPLE_PREVIEW_WEEKS = ["1주", "2주", "3주", "4주"] as const;
/** 예시 그래프 값. 30~85% 안에서 축마다 굴곡이 달라(꾸준히 오름·한 번 꺾임·지그재그·올랐다 내려옴) 선이 겹쳐 뭉치지 않는다 */
const SAMPLE_PREVIEW_VALUES: Record<LearningGroupKey, readonly number[]> = {
  GRAMMAR_ACCURACY: [32, 48, 68, 85],
  SENTENCE_STRUCTURE: [56, 40, 60, 74],
  NATURAL_EXPRESSION: [30, 62, 50, 80],
  CONTENT_DEVELOPMENT: [44, 52, 78, 64]
};

function collectDates(trends: LearningPeriodTrend[]): string[] {
  const unique = new Set<string>();
  for (const trend of trends) {
    for (const point of trend.points) {
      unique.add(point.periodStartDate);
    }
  }
  return [...unique].sort((left, right) => left.localeCompare(right));
}

function getPointX(index: number, count: number, plotWidth: number): number {
  const innerWidth = Math.max(40, plotWidth - PAD_X * 2);
  if (count <= 1) {
    return PAD_X + innerWidth / 2;
  }
  return PAD_X + (innerWidth * index) / (count - 1);
}

function getPointY(stabilityPct: number, plotHeight: number, floor = 0): number {
  const innerHeight = Math.max(40, plotHeight - PAD_TOP - PAD_BOTTOM);
  const clamped = Math.max(floor, Math.min(100, stabilityPct));
  const span = Math.max(10, 100 - floor);
  return PAD_TOP + innerHeight * (1 - (clamped - floor) / span);
}

/** 기준선 셋: 맨 위(100), 가운데, 하한. 가운데는 5 단위로 맞춘다 */
function guideLevels(floor: number): number[] {
  const middle = Math.round((100 + floor) / 2 / 5) * 5;
  return [100, middle, floor];
}

function formatPeriodLabel(date: string, period: GrowthPeriod, current?: string) {
  if (date === current) return growthPeriods[period].current;
  return period === "monthly" ? `${Number(date.slice(5, 7))}월` : formatReportShortDate(date);
}

/** 축의 점 모양. 색맹 보조로 색과 함께 모양도 다르게 그린다(순수 View) */
export function AxisMarker({
  marker,
  color,
  size = 8,
  hollow = false,
  testID
}: {
  marker: LearningGroupMarker;
  color: string;
  size?: number;
  /** 예시 그래프처럼 속을 비워 흐리게 보일 때 */
  hollow?: boolean;
  testID?: string;
}) {
  const fill = hollow ? colors.paper : color;
  if (marker === "ring") {
    return (
      <View
        testID={testID}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: Math.max(2, size / 4),
          borderColor: color,
          backgroundColor: colors.paper
        }}
      />
    );
  }
  if (marker === "diamond") {
    const side = size * 0.78;
    return (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <View
          testID={testID}
          style={{
            width: side,
            height: side,
            borderRadius: 1,
            borderWidth: hollow ? 1.5 : 0,
            borderColor: color,
            backgroundColor: fill,
            transform: [{ rotate: "45deg" }]
          }}
        />
      </View>
    );
  }
  return (
    <View
      testID={testID}
      style={{
        width: size,
        height: size,
        borderRadius: marker === "circle" ? size / 2 : 1.5,
        borderWidth: hollow ? 1.5 : 0,
        borderColor: color,
        backgroundColor: fill
      }}
    />
  );
}

function SegmentLine({
  start,
  end,
  color,
  strokeWidth,
  dashed,
  testID
}: {
  start: PlottedPoint;
  end: PlottedPoint;
  color: string;
  strokeWidth: number;
  dashed: boolean;
  testID: string;
}) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length <= 0) {
    return null;
  }
  const angleRad = Math.atan2(dy, dx);
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  // 안드로이드는 한쪽 테두리만 점선(borderStyle: dashed)으로 그리지 못해 짧은 조각을 늘어놓아 점선을 만든다
  const dashCount = dashed ? Math.max(1, Math.floor((length + DASH_GAP) / (DASH_LENGTH + DASH_GAP))) : 0;
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[
        chartStyles.segment,
        {
          left: midX - length / 2,
          top: midY - strokeWidth / 2,
          width: length,
          height: strokeWidth,
          borderRadius: strokeWidth / 2,
          backgroundColor: dashed ? "transparent" : color,
          transform: [{ rotate: `${angleRad}rad` }]
        },
        dashed && chartStyles.dashRow
      ]}
    >
      {dashed
        ? Array.from({ length: dashCount }, (_, index) => (
            <View
              key={index}
              style={{
                width: DASH_LENGTH,
                height: strokeWidth,
                borderRadius: strokeWidth / 2,
                marginRight: DASH_GAP,
                backgroundColor: color
              }}
            />
          ))
        : null}
    </View>
  );
}

function PolylinePlot({
  seriesList,
  plotWidth,
  plotHeight,
  floor,
  showValues,
  strokeWidth,
  dotSize,
  dashed = false,
  testIdPrefix,
  onLayout
}: {
  seriesList: PlotSeries[];
  plotWidth: number;
  plotHeight: number;
  floor: number;
  showValues: boolean;
  strokeWidth: number;
  dotSize: number;
  dashed?: boolean;
  testIdPrefix: string;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View
      testID={`${testIdPrefix}-plot-canvas`}
      style={[chartStyles.plotCanvas, { height: plotHeight }]}
      onLayout={onLayout}
    >
      {guideLevels(floor).map((level) => (
        <View
          key={level}
          pointerEvents="none"
          style={[chartStyles.guideLine, { top: getPointY(level, plotHeight, floor) }]}
        />
      ))}

      {seriesList.map((series) =>
        series.points.slice(0, -1).map((start, index) => (
          <SegmentLine
            key={`${series.key}-seg-${start.dateKey}`}
            start={start}
            end={series.points[index + 1]}
            color={series.color}
            strokeWidth={strokeWidth}
            dashed={dashed}
            testID={`${testIdPrefix}-line-${series.key}-${index}`}
          />
        ))
      )}

      {seriesList.map((series) =>
        series.points.map((point) => (
          <View
            key={`${series.key}-dot-${point.dateKey}`}
            testID={`${testIdPrefix}-dot-${series.key}-${point.dateKey}`}
            pointerEvents="none"
            style={[chartStyles.dot, { left: point.x - dotSize / 2, top: point.y - dotSize / 2 }]}
          >
            <AxisMarker
              marker={series.marker}
              color={series.color}
              size={dotSize}
              hollow={dashed}
              testID={`${testIdPrefix}-marker-${series.key}-${point.dateKey}`}
            />
          </View>
        ))
      )}

      {showValues
        ? seriesList.map((series) =>
            series.points.map((point) => (
              <Text
                key={`${series.key}-val-${point.dateKey}`}
                testID={`${testIdPrefix}-value-${series.key}-${point.dateKey}`}
                pointerEvents="none"
                maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[
                  chartStyles.valueLabel,
                  {
                    left: Math.max(0, Math.min(plotWidth - 44, point.x - 22)),
                    top: Math.max(2, point.y - 22),
                    color: series.inkColor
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

/** 최근 주 오류율 변화(deltaPct, %p)를 우상향 배지 문자열("+10%p" / "-8%p" / "±0%p")로 바꾼다. 비교 기준은 describeAxisDeltaSummary와 같다. */
function formatAxisDeltaLabel(deltaPct: number | null | undefined): string | null {
  if (deltaPct == null || !Number.isFinite(deltaPct)) {
    return null;
  }
  const rounded = Math.round(Math.abs(deltaPct));
  if (rounded === 0) {
    return "±0%p";
  }
  return deltaPct < 0 ? `+${rounded}%p` : `-${rounded}%p`;
}

function AxisDetailPanel({
  axis,
  dates,
  pointsByDate,
  currentStart,
  period,
  weaknesses,
  improvements
}: {
  axis: LearningGroupMeta;
  dates: string[];
  pointsByDate: Map<string, LearningPeriodPoint>;
  currentStart?: string;
  period: GrowthPeriod;
  weaknesses: LearningWeakness[];
  improvements: LearningImprovement[];
}) {
  const orderedPoints = dates.map((date) => ({
    dateKey: date,
    point: pointsByDate.get(date) ?? null
  }));
  const latestPoint = orderedPoints[orderedPoints.length - 1]?.point ?? null;
  const deltaLabel = formatAxisDeltaLabel(latestPoint?.deltaPct);
  const deltaSummary = describeAxisDeltaSummary(latestPoint?.deltaPct, period);
  const axisWeaknesses = weaknesses.filter((item) => item.group === axis.key);
  const axisImprovements = improvements.filter((item) => item.group === axis.key);

  return (
    <View testID={`growth-detail-${axis.key}`} style={chartStyles.detailPanel}>
      <View style={chartStyles.detailHeader}>
        <AxisMarker marker={axis.marker} color={axis.color} size={10} />
        <Text style={chartStyles.detailTitle}>{axis.label}</Text>
        {deltaLabel ? (
          <Text testID={`growth-delta-${axis.key}`} style={[chartStyles.deltaBadge, { color: axis.inkColor }]}>
            {deltaLabel}
          </Text>
        ) : null}
      </View>

      <Text style={chartStyles.detailDelta}>{deltaSummary ?? `아직 ${growthPeriods[period].comparison} 비교할 기록이 없어요`}</Text>

      {orderedPoints.length === 0 ? (
        <Text style={chartStyles.emptyNote}>아직 살펴볼 글이 없어요.</Text>
      ) : (
        <View style={chartStyles.weekList}>
          {orderedPoints.map(({ dateKey, point }) => {
            const label = formatPeriodLabel(dateKey, period, currentStart);
            const hasRecord = point != null && point.exposureCount > 0 && point.errorRate != null;
            const stabilityPct = hasRecord ? errorRateToStabilityPct(point.errorRate) : null;
            return (
              <View key={dateKey} style={chartStyles.weekRow}>
                <Text style={chartStyles.weekLabel}>{label}</Text>
                {hasRecord && stabilityPct != null ? (
                  <View style={chartStyles.weekMetrics}>
                    <Text style={[chartStyles.weekPct, { color: axis.inkColor }]}>{stabilityPct}%</Text>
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
                    <Text style={chartStyles.insightSuggestion}>이렇게 써 보세요: {weakness.latestSuggestion}</Text>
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

/** 스크린리더용 한 줄 요약: "문법 정확도 62%에서 84%로, 문장 구조 70%" */
export function describeGrowthSummary(seriesList: { label: string; values: number[] }[], period: GrowthPeriod = "weekly"): string {
  const parts = seriesList
    .filter((series) => series.values.length > 0)
    .map((series) => {
      const first = series.values[0];
      const last = series.values[series.values.length - 1];
      return series.values.length > 1 ? `${series.label} ${first}%에서 ${last}%로` : `${series.label} ${last}%`;
    });
  if (parts.length === 0) {
    return "성장 그래프, 아직 살펴볼 글이 없어요";
  }
  return `${growthPeriods[period].range} 실수 없이 쓴 비율. ${parts.join(", ")}`;
}

export function LearningGrowthChart({
  trends: weeklyTrends,
  dailyTrends,
  monthlyTrends,
  currentDate,
  weaknesses,
  improvements,
  currentWeekStartDate
}: {
  trends: LearningGroupTrend[];
  dailyTrends?: LearningPeriodTrend[];
  monthlyTrends?: LearningPeriodTrend[];
  currentDate?: string;
  weaknesses: LearningWeakness[];
  improvements: LearningImprovement[];
  currentWeekStartDate?: string;
}) {
  const [selectedGroup, setSelectedGroup] = useState<LearningGroupKey | null>(null);
  const [plotWidth, setPlotWidth] = useState(DEFAULT_PLOT_WIDTH);

  const [period, setPeriod] = useState<GrowthPeriod>("weekly");
  const trends = period === "weekly"
    ? weeklyTrends.map(({ group, weeks }) => ({
        group, points: weeks.map(({ weekStartDate, ...counts }) => ({ periodStartDate: weekStartDate, ...counts }))
      }))
    : (period === "daily" ? dailyTrends : monthlyTrends) ?? [];
  const dates = collectDates(trends);
  const currentStart = period === "weekly" ? currentWeekStartDate
    : period === "monthly" && currentDate ? currentDate.slice(0, 7) + "-01" : currentDate;
  const labelWidth = Math.min(48, (plotWidth - 2 * PAD_X) / Math.max(1, dates.length - 1));
  const pointMapsByGroup = new Map<LearningGroupKey, Map<string, LearningPeriodPoint>>();
  for (const axis of LEARNING_GROUPS) {
    const trend = trends.find((item) => item.group === axis.key);
    const map = new Map<string, LearningPeriodPoint>();
    for (const point of trend?.points ?? []) {
      map.set(point.periodStartDate, point);
    }
    pointMapsByGroup.set(axis.key, map);
  }

  const valuesByGroup = new Map<LearningGroupKey, { dateKey: string; index: number; pct: number }[]>();
  for (const axis of LEARNING_GROUPS) {
    const pointMap = pointMapsByGroup.get(axis.key) ?? new Map<string, LearningPeriodPoint>();
    const values: { dateKey: string; index: number; pct: number }[] = [];
    dates.forEach((date, index) => {
      const point = pointMap.get(date);
      const pct = point && point.exposureCount > 0 ? errorRateToStabilityPct(point.errorRate) : null;
      if (pct != null) values.push({ dateKey: date, index, pct });
    });
    valuesByGroup.set(axis.key, values);
  }

  const visibleAxes = selectedGroup ? LEARNING_GROUPS.filter((axis) => axis.key === selectedGroup) : LEARNING_GROUPS;
  const floor = computeGrowthAxisFloor(
    visibleAxes.flatMap((axis) => (valuesByGroup.get(axis.key) ?? []).map((value) => value.pct))
  );

  const seriesList: PlotSeries[] = visibleAxes.map((axis) => ({
    key: axis.key,
    color: axis.color,
    inkColor: axis.inkColor,
    marker: axis.marker,
    points: (valuesByGroup.get(axis.key) ?? []).map((value) => ({
      dateKey: value.dateKey,
      x: getPointX(value.index, dates.length, plotWidth),
      y: getPointY(value.pct, PLOT_HEIGHT, floor),
      stabilityPct: value.pct
    }))
  }));

  const hasVisiblePoints = seriesList.some((series) => series.points.length > 0);
  const filledPeriodCount = dates.filter((date) =>
    LEARNING_GROUPS.some((axis) => (valuesByGroup.get(axis.key) ?? []).some((value) => value.dateKey === date))
  ).length;
  const selectedAxis = selectedGroup ? LEARNING_GROUPS.find((axis) => axis.key === selectedGroup) ?? null : null;
  const summaryLabel = describeGrowthSummary(
    visibleAxes.map((axis) => ({
      label: axis.label,
      values: (valuesByGroup.get(axis.key) ?? []).map((value) => value.pct)
    })), period
  );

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
      <Text style={chartStyles.periodMeta}>{growthPeriods[period].range} 실수 없이 쓴 비율</Text>
      <View style={chartStyles.periodRow}>
        {(["daily", "weekly", "monthly"] as const).map((key) => (
          <Pressable
            key={key}
            testID={`growth-period-${key}`}
            accessibilityRole="button"
            accessibilityState={{ selected: period === key }}
            hitSlop={{ top: 5, bottom: 5 }}
            onPress={() => setPeriod(key)}
            style={[chartStyles.periodButton, period === key && chartStyles.controlActive]}
          >
            <Text
              maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
              style={[chartStyles.controlLabel, period === key && chartStyles.controlLabelActive]}
            >
              {growthPeriods[key].label}
            </Text>
          </Pressable>
        ))}
      </View>
      {/* 범례가 곧 필터다: 누르면 그 축만, 다시 누르면 4축 모두 */}
      <View testID="growth-legend" style={chartStyles.legendGrid}>
        {[0, 2].map((rowStart) => (
          <View key={rowStart} style={chartStyles.legendRow}>
            {LEARNING_GROUPS.slice(rowStart, rowStart + 2).map((axis) => {
              const active = selectedGroup === axis.key;
              const values = valuesByGroup.get(axis.key) ?? [];
              const latest = values[values.length - 1];
              const rate = latest ? `${latest.pct}%` : "–";
              return (
                <Pressable
                  key={axis.key}
                  testID={`growth-legend-${axis.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${axis.label}, ${latest ? rate : "기록 없음"}`}
                  accessibilityHint={active ? "다시 누르면 네 영역을 모두 봐요" : "이 영역만 자세히 봐요"}
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [
                    chartStyles.legendTile,
                    active && chartStyles.controlActive,
                    pressed && chartStyles.pressed
                  ]}
                  onPress={() => toggleGroup(axis.key)}
                >
                  <View style={chartStyles.legendTitle}>
                    <AxisMarker marker={axis.marker} color={axis.color} size={10} />
                    <Text
                      maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                      style={[chartStyles.controlLabel, chartStyles.legendLabel, active && chartStyles.controlLabelActive]}
                    >
                      {axis.label}
                    </Text>
                  </View>
                  <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[chartStyles.legendRate, { color: axis.inkColor }]}>
                    {rate}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View
        testID="growth-chart-summary"
        accessible
        accessibilityRole="image"
        accessibilityLabel={summaryLabel}
        style={chartStyles.chartCard}
      >
        <View style={chartStyles.chartBody}>
          <View style={[chartStyles.yAxisColumn, { height: PLOT_HEIGHT }]}>
            {guideLevels(floor).map((level) => (
              <Text
                key={level}
                testID={`growth-y-label-${level}`}
                maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[chartStyles.yAxisLabel, { top: getPointY(level, PLOT_HEIGHT, floor) - 8 }]}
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
              floor={floor}
              showValues={selectedGroup !== null}
              strokeWidth={selectedGroup !== null ? 3 : 2.5}
              dotSize={selectedGroup !== null ? 11 : 9}
              testIdPrefix="growth"
              onLayout={handlePlotLayout}
            />

            {dates.length > 0 ? (
              <View style={chartStyles.xAxisRow}>
                {dates.map((date, index) => {
                  const x = getPointX(index, dates.length, plotWidth);
                  return (
                    <Text
                      key={date}
                      numberOfLines={1}
                      maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                      style={[chartStyles.xAxisLabel, { left: Math.max(0, Math.min(plotWidth - labelWidth, x - labelWidth / 2)), width: labelWidth }]}
                    >
                      {formatPeriodLabel(date, period, currentStart)}
                    </Text>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>

        {!hasVisiblePoints ? <Text style={chartStyles.emptyChartText}>아직 살펴볼 글이 없어요</Text> : null}
      </View>

      {filledPeriodCount === 1 ? (
        <Text testID="growth-one-week-note" style={chartStyles.oneWeekNote}>
          {growthPeriods[period].next}
        </Text>
      ) : null}

      {selectedAxis ? (
        <AxisDetailPanel
          axis={selectedAxis}
          dates={dates}
          pointsByDate={pointMapsByGroup.get(selectedAxis.key) ?? new Map()}
          currentStart={currentStart}
          period={period}
          weaknesses={weaknesses}
          improvements={improvements}
        />
      ) : null}
    </View>
  );
}

/** 초안 5편 미만일 때 보여 주는 예시 그래프. 점선·속 빈 점으로 실제 기록이 아님을 보이고, 범례와 1주~4주 라벨을 함께 둔다 */
export function GrowthChartPreview() {
  const [plotWidth, setPlotWidth] = useState(DEFAULT_PLOT_WIDTH);
  const floor = 20;

  const previewSeries: PlotSeries[] = LEARNING_GROUPS.map((axis) => ({
    key: axis.key,
    color: axis.color,
    inkColor: axis.inkColor,
    marker: axis.marker,
    points: SAMPLE_PREVIEW_VALUES[axis.key].map((pct, index) => ({
      dateKey: SAMPLE_PREVIEW_WEEKS[index],
      x: getPointX(index, SAMPLE_PREVIEW_WEEKS.length, plotWidth),
      y: getPointY(pct, PREVIEW_PLOT_HEIGHT, floor),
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

      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <PolylinePlot
          seriesList={previewSeries}
          plotWidth={plotWidth}
          plotHeight={PREVIEW_PLOT_HEIGHT}
          floor={floor}
          showValues={false}
          strokeWidth={2.5}
          dotSize={8}
          dashed
          testIdPrefix="growth-preview"
          onLayout={handleLayout}
        />
        <View style={chartStyles.xAxisRow}>
          {SAMPLE_PREVIEW_WEEKS.map((label, index) => {
            const x = getPointX(index, SAMPLE_PREVIEW_WEEKS.length, plotWidth);
            return (
              <Text
                key={label}
                numberOfLines={1}
                maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[chartStyles.xAxisLabel, { left: Math.max(0, Math.min(plotWidth - 48, x - 24)) }]}
              >
                {label}
              </Text>
            );
          })}
        </View>
      </View>

      <View testID="growth-preview-legend" style={chartStyles.previewLegend}>
        {LEARNING_GROUPS.map((axis) => (
          <View key={axis.key} style={chartStyles.previewLegendItem}>
            <AxisMarker marker={axis.marker} color={axis.color} size={9} hollow />
            <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={chartStyles.previewLegendLabel}>
              {axis.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const chartStyles = StyleSheet.create({
  container: { gap: 12 },
  pressed: { opacity: 0.75 },
  periodMeta: { ...type.caption, color: colors.inkSoft },
  periodRow: { flexDirection: "row", gap: 4, paddingHorizontal: 4, paddingVertical: 5, borderRadius: 14, backgroundColor: colors.sunken },
  periodButton: {
    flex: 1,
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: lineWidth,
    borderColor: "transparent"
  },
  chartCard: { gap: 6 },
  chartBody: { flexDirection: "row", alignItems: "flex-start" },
  yAxisColumn: { width: 34, position: "relative" },
  yAxisLabel: {
    position: "absolute",
    left: 0,
    width: 31,
    textAlign: "right",
    fontFamily: fontFamilyFor("500"),
    fontSize: 10,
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
    backgroundColor: chartColors.guide
  },
  segment: { position: "absolute" },
  dashRow: { flexDirection: "row", overflow: "hidden" },
  dot: { position: "absolute", alignItems: "center", justifyContent: "center" },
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
  emptyChartText: { ...type.caption, textAlign: "center", color: colors.inkSoft, paddingBottom: 4 },
  oneWeekNote: { ...type.caption, color: colors.inkSoft, textAlign: "center" },
  legendGrid: { gap: 8 },
  legendRow: { flexDirection: "row", gap: 8 },
  legendTile: {
    flex: 1,
    gap: 2,
    justifyContent: "center",
    minHeight: minTouch,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: chartColors.guide,
    backgroundColor: colors.paper
  },
  legendTitle: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendLabel: { flexShrink: 1 },
  legendRate: { marginStart: 16, fontFamily: fontFamilyFor("800"), fontSize: 16, lineHeight: 20 },
  controlActive: { backgroundColor: colors.highlight, borderWidth: lineWidth, borderColor: colors.line },
  controlLabel: { fontFamily: fontFamilyFor("700"), fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  controlLabelActive: { fontFamily: fontFamilyFor("800"), color: colors.ink },
  detailPanel: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.sunken, paddingTop: 12, gap: 10 },
  detailHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  detailTitle: { flex: 1, fontFamily: fontFamilyFor("800"), fontSize: 16, lineHeight: 22, color: colors.ink },
  deltaBadge: { fontFamily: fontFamilyFor("800"), fontSize: 18, lineHeight: 24 },
  detailDelta: { fontFamily: fontFamilyFor("700"), fontSize: 14, lineHeight: 20, color: colors.inkSoft },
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
  weekLabel: { fontFamily: fontFamilyFor("700"), fontSize: 13, lineHeight: 18, color: colors.ink },
  weekMetrics: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  weekPct: { fontFamily: fontFamilyFor("800"), fontSize: 14, lineHeight: 18 },
  weekCounts: { fontFamily: fontFamilyFor("500"), fontSize: 12, lineHeight: 16, color: colors.inkSoft },
  weekNoData: { ...type.caption, color: colors.inkMute },
  detailDivider: { height: 1, backgroundColor: colors.sunken },
  emptyNote: { ...type.caption, lineHeight: 19, color: colors.inkSoft },
  insightStack: { gap: 12 },
  insightGroup: { gap: 8 },
  insightHeading: { fontFamily: fontFamilyFor("800"), fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  insightItem: { gap: 3 },
  insightTitle: { fontFamily: fontFamilyFor("700"), fontSize: 14, lineHeight: 20, color: colors.ink },
  insightMeta: { ...type.caption, color: colors.inkSoft },
  insightSuggestion: { ...type.caption, lineHeight: 19, color: colors.ink },
  previewCard: { gap: 6 },
  previewHeader: { flexDirection: "row", justifyContent: "flex-end" },
  previewBadge: {
    borderRadius: 999,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.sunken,
    paddingHorizontal: 9,
    paddingVertical: 3
  },
  previewBadgeText: { fontFamily: fontFamilyFor("700"), fontSize: 11, lineHeight: 15, color: colors.inkSoft },
  previewLegend: { flexDirection: "row", flexWrap: "wrap", rowGap: 6, paddingHorizontal: 4 },
  previewLegendItem: { width: "50%", flexDirection: "row", alignItems: "center", gap: 5 },
  previewLegendLabel: { flexShrink: 1, fontFamily: fontFamilyFor("600"), fontSize: 12, lineHeight: 16, color: colors.inkSoft }
});
