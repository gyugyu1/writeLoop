"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type {
  LearningGroupTrend,
  LearningImprovement,
  LearningReportSummary,
  LearningWeakness,
  LearningWeekPoint
} from "../../lib/types";
import styles from "./learning-report.module.css";

export interface LearningGroupAxis {
  key: "GRAMMAR_ACCURACY" | "SENTENCE_STRUCTURE" | "NATURAL_EXPRESSION" | "CONTENT_DEVELOPMENT";
  label: string;
  color: string;
}

// 4대 축 색상·라벨(모바일과 동일). 내부 영어 코드는 화면에 직접 노출하지 않는다.
export const LEARNING_GROUP_AXES: readonly LearningGroupAxis[] = [
  { key: "GRAMMAR_ACCURACY", label: "문법 정확도", color: "#2E9E6B" },
  { key: "SENTENCE_STRUCTURE", label: "문장 구조", color: "#E05A47" },
  { key: "NATURAL_EXPRESSION", label: "자연스러운 표현", color: "#3B82F6" },
  { key: "CONTENT_DEVELOPMENT", label: "내용 전개", color: "#E59824" }
] as const;

export const LEARNING_GROUP_LABELS: Record<string, string> = Object.fromEntries(
  LEARNING_GROUP_AXES.map((axis) => [axis.key, axis.label])
);

type AxisSelection = "ALL" | LearningGroupAxis["key"];

const CHART_WIDTH = 560;
const CHART_HEIGHT = 220;
const PAD_LEFT = 46;
const PAD_RIGHT = 24;
const PAD_TOP = 28;
const PAD_BOTTOM = 34;
const X_INSET = 24;
const PLOT_HEIGHT = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
const INNER_LEFT = PAD_LEFT + X_INSET;
const INNER_RIGHT = CHART_WIDTH - PAD_RIGHT - X_INSET;
const INNER_WIDTH = INNER_RIGHT - INNER_LEFT;

const Y_TICKS = [100, 50, 0] as const;

const PREVIEW_WEEKS = ["1주차", "2주차", "3주차", "4주차"] as const;
const PREVIEW_SERIES: readonly { axis: LearningGroupAxis; values: readonly number[] }[] = [
  { axis: LEARNING_GROUP_AXES[0], values: [58, 66, 74, 84] },
  { axis: LEARNING_GROUP_AXES[1], values: [48, 54, 63, 72] },
  { axis: LEARNING_GROUP_AXES[2], values: [42, 52, 58, 68] },
  { axis: LEARNING_GROUP_AXES[3], values: [62, 65, 76, 80] }
];

function formatShortMonthDay(date: string) {
  const [, month, day] = date.split("-").map(Number);
  if (!month || !day) {
    return date;
  }
  return `${month}월 ${day}일`;
}

export function toStabilityPct(errorRate: number): number {
  return Math.max(0, Math.min(100, Math.round((1 - errorRate) * 100)));
}

function yForPct(pct: number): number {
  return PAD_TOP + PLOT_HEIGHT * (1 - pct / 100);
}

function xForIndex(index: number, count: number): number {
  if (count <= 1) {
    return INNER_LEFT + INNER_WIDTH / 2;
  }
  return INNER_LEFT + (INNER_WIDTH * index) / (count - 1);
}

function formatDetailDelta(deltaPct: number | null): string {
  if (deltaPct === null) {
    return "지난주와 비교할 기록이 아직 없어요";
  }
  const rounded = Math.round(Math.abs(deltaPct));
  if (rounded === 0) {
    return "지난주와 비슷한 흐름이에요";
  }
  return deltaPct < 0
    ? `지난주보다 실수가 ${rounded}%p 줄었어요`
    : `지난주보다 실수가 ${rounded}%p 늘었어요`;
}

interface PlottedPoint {
  index: number;
  weekStartDate: string;
  stabilityPct: number;
  x: number;
  y: number;
}

interface AxisSeries {
  axis: LearningGroupAxis;
  weeks: LearningWeekPoint[];
  validPoints: PlottedPoint[];
  latestDeltaPct: number | null;
}

function buildAxisSeries(trends: LearningGroupTrend[]): { weekDates: string[]; series: AxisSeries[] } {
  const dateSet = new Set<string>();
  for (const trend of trends) {
    for (const week of trend.weeks) {
      dateSet.add(week.weekStartDate);
    }
  }
  const weekDates = Array.from(dateSet)
    .sort((left, right) => left.localeCompare(right))
    .slice(-4);

  const trendByGroup = new Map(trends.map((trend) => [trend.group, trend]));

  const series: AxisSeries[] = LEARNING_GROUP_AXES.map((axis) => {
    const trend = trendByGroup.get(axis.key);
    const pointByDate = new Map((trend?.weeks ?? []).map((point) => [point.weekStartDate, point]));
    const weeks = weekDates.map<LearningWeekPoint>(
      (weekStartDate) =>
        pointByDate.get(weekStartDate) ?? {
          weekStartDate,
          exposureCount: 0,
          errorCount: 0,
          errorRate: null,
          deltaPct: null
        }
    );

    const validPoints: PlottedPoint[] = [];
    weeks.forEach((week, index) => {
      if (week.errorRate === null || !Number.isFinite(week.errorRate)) {
        return;
      }
      const stabilityPct = toStabilityPct(week.errorRate);
      validPoints.push({
        index,
        weekStartDate: week.weekStartDate,
        stabilityPct,
        x: xForIndex(index, weekDates.length),
        y: yForPct(stabilityPct)
      });
    });

    const latest = weeks[weeks.length - 1];
    return {
      axis,
      weeks,
      validPoints,
      latestDeltaPct: latest?.deltaPct ?? null
    };
  });

  return { weekDates, series };
}

function buildLinePath(points: { x: number; y: number }[]): string {
  return points.map((pt, index) => `${index === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(" ");
}

export function LearningGrowthChart({
  trends,
  weaknesses,
  improvements
}: {
  trends: LearningGroupTrend[];
  weaknesses: LearningWeakness[];
  improvements: LearningImprovement[];
}) {
  const [selectedGroup, setSelectedGroup] = useState<AxisSelection>("ALL");
  const { weekDates, series } = useMemo(() => buildAxisSeries(trends), [trends]);

  const selectedSeries = useMemo(
    () => (selectedGroup === "ALL" ? null : series.find((item) => item.axis.key === selectedGroup) ?? null),
    [selectedGroup, series]
  );

  const visibleSeries = selectedSeries ? [selectedSeries] : series;
  const isSolo = selectedSeries !== null;
  const hasVisiblePoints = visibleSeries.some((item) => item.validPoints.length > 0);

  const groupWeaknesses = useMemo(
    () => (selectedGroup === "ALL" ? [] : weaknesses.filter((item) => item.group === selectedGroup)),
    [selectedGroup, weaknesses]
  );

  const groupImprovements = useMemo(
    () => (selectedGroup === "ALL" ? [] : improvements.filter((item) => item.group === selectedGroup)),
    [selectedGroup, improvements]
  );

  function handleSelectAxis(key: LearningGroupAxis["key"]) {
    setSelectedGroup((current) => (current === key ? "ALL" : key));
  }

  return (
    <div className={styles.growthChart}>
      <p className={styles.chartCaption}>
        실수 없이 쓴 비율(%) — 위로 갈수록 안정적으로 쓰고 있어요.
      </p>

      <div className={styles.filterBar} role="group" aria-label="성장 그래프 영역 필터">
        <button
          type="button"
          className={selectedGroup === "ALL" ? styles.filterButtonActive : styles.filterButton}
          aria-pressed={selectedGroup === "ALL"}
          onClick={() => setSelectedGroup("ALL")}
        >
          전체
        </button>
        {LEARNING_GROUP_AXES.map((axis) => {
          const active = selectedGroup === axis.key;
          return (
            <button
              key={axis.key}
              type="button"
              className={active ? styles.filterButtonActive : styles.filterButton}
              style={active ? { borderColor: axis.color, backgroundColor: `${axis.color}14` } : undefined}
              aria-pressed={active}
              onClick={() => handleSelectAxis(axis.key)}
            >
              <span
                className={styles.filterDot}
                style={{ backgroundColor: axis.color }}
                aria-hidden="true"
              />
              {axis.label}
            </button>
          );
        })}
      </div>

      <div className={styles.chartCanvasWrap}>
        <svg
          className={styles.chartSvg}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label={
            selectedSeries
              ? `${selectedSeries.axis.label} 최근 4주 성장 그래프`
              : "4개 영역 최근 4주 성장 그래프"
          }
        >
          {Y_TICKS.map((tick) => {
            const y = yForPct(tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke="#E4D7C8"
                  strokeWidth={1}
                  strokeDasharray="4 4"
                />
                <text
                  x={PAD_LEFT - 8}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fill="#8A765D"
                  fontSize="11"
                >
                  {`${tick}%`}
                </text>
              </g>
            );
          })}

          {weekDates.map((date, index) => (
            <text
              key={date}
              x={xForIndex(index, weekDates.length)}
              y={CHART_HEIGHT - 10}
              textAnchor="middle"
              fill="#6A5D4E"
              fontSize="11"
              data-chart-week={date}
            >
              {formatShortMonthDay(date)}
            </text>
          ))}

          {visibleSeries.map((item) => {
            const linePath = item.validPoints.length >= 2 ? buildLinePath(item.validPoints) : null;
            return (
              <g key={item.axis.key} data-chart-series={item.axis.label}>
                {linePath ? (
                  <path
                    d={linePath}
                    fill="none"
                    stroke={item.axis.color}
                    strokeWidth={isSolo ? 3 : 2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    data-chart-line={item.axis.label}
                  />
                ) : null}
                {item.validPoints.map((pt) => (
                  <g key={`${item.axis.key}-${pt.weekStartDate}`}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSolo ? 5 : 4}
                      fill={item.axis.color}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      data-chart-point={item.axis.label}
                      data-week={pt.weekStartDate}
                    />
                    {isSolo ? (
                      <text
                        x={pt.x}
                        y={pt.y - 11}
                        textAnchor="middle"
                        fill={item.axis.color}
                        fontSize="11"
                        fontWeight="700"
                        data-chart-value={item.axis.label}
                      >
                        {`${pt.stabilityPct}%`}
                      </text>
                    ) : null}
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
        {!hasVisiblePoints ? (
          <p className={styles.emptyChartText}>아직 살펴볼 글이 없어요</p>
        ) : null}
      </div>

      {!selectedSeries ? (
        <div className={styles.legendBar} role="group" aria-label="성장 그래프 범례">
          {LEARNING_GROUP_AXES.map((axis) => (
            <button
              key={axis.key}
              type="button"
              className={styles.legendButton}
              aria-label={`${axis.label} 자세히 보기`}
              onClick={() => handleSelectAxis(axis.key)}
            >
              <span
                className={styles.legendSwatch}
                style={{ backgroundColor: axis.color }}
                aria-hidden="true"
              />
              <span>{axis.label}</span>
            </button>
          ))}
        </div>
      ) : (
        <div
          className={styles.detailPanel}
          style={{ borderLeftColor: selectedSeries.axis.color }}
          aria-label={`${selectedSeries.axis.label} 자세한 내역`}
        >
          <div className={styles.detailHeader}>
            <span
              className={styles.filterDot}
              style={{ backgroundColor: selectedSeries.axis.color }}
              aria-hidden="true"
            />
            <h4>{selectedSeries.axis.label}</h4>
            <p className={styles.detailDelta}>{formatDetailDelta(selectedSeries.latestDeltaPct)}</p>
          </div>

          {selectedSeries.weeks.length > 0 ? (
            <ul className={styles.detailWeekList} aria-label={`${selectedSeries.axis.label} 주차별 기록`}>
              {selectedSeries.weeks.map((week) => {
                const hasRecord = week.exposureCount > 0 && week.errorRate !== null;
                return (
                  <li key={week.weekStartDate} className={styles.detailWeekRow}>
                    <span className={styles.detailWeekDate}>{formatShortMonthDay(week.weekStartDate)}</span>
                    {hasRecord && week.errorRate !== null ? (
                      <>
                        <strong
                          className={styles.detailWeekPct}
                          style={{ color: selectedSeries.axis.color }}
                        >
                          {`${toStabilityPct(week.errorRate)}%`}
                        </strong>
                        <span className={styles.muted}>
                          {`오류 ${week.errorCount}건 / 평가 ${week.exposureCount}건`}
                        </span>
                      </>
                    ) : (
                      <span className={styles.muted}>기록 없음</span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.muted}>아직 주간 기록이 없어요.</p>
          )}

          <div className={styles.detailSubsection}>
            <h5>반복되는 약점</h5>
            {groupWeaknesses.length === 0 ? (
              <p className={styles.muted}>이 영역에서 반복되는 약점이 아직 없어요.</p>
            ) : (
              <ul className={styles.detailItemList}>
                {groupWeaknesses.map((weakness) => (
                  <li key={weakness.tag}>
                    <div className={styles.detailItemTop}>
                      <strong>{weakness.displayLabel}</strong>
                      <span className={styles.muted}>{`오류 ${weakness.errorCount}회`}</span>
                    </div>
                    {weakness.latestSuggestion?.trim() ? (
                      <p className={styles.suggestion}>
                        <span>최근 제안</span>
                        {weakness.latestSuggestion}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {groupImprovements.length > 0 ? (
            <div className={styles.detailSubsection}>
              <h5>나아진 항목</h5>
              <ul className={styles.detailItemList}>
                {groupImprovements.map((improvement) => (
                  <li key={improvement.tag}>
                    <div className={styles.detailItemTop}>
                      <strong>{improvement.displayLabel}</strong>
                      <span className={styles.improved}>
                        {`실수 ${Math.round(Math.abs(improvement.deltaPct))}%p 줄었어요`}
                      </span>
                    </div>
                    <span className={styles.muted}>
                      {`실수 없이 쓴 비율 ${toStabilityPct(improvement.previousErrorRate)}% → ${toStabilityPct(improvement.currentErrorRate)}%`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function LearningGrowthPreview({ summary }: { summary: LearningReportSummary }) {
  const done = Math.min(summary.recent28dDraftCount, summary.requiredDraftCount);
  const progressPct = (done / Math.max(1, summary.requiredDraftCount)) * 100;

  return (
    <div className={styles.previewWrap}>
      <div className={styles.previewCanvasBox}>
        <span className={styles.previewBadge}>예시 그래프</span>
        <svg
          className={styles.previewSvg}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label="성장 그래프 예시 미리보기"
        >
          {Y_TICKS.map((tick) => {
            const y = yForPct(tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke="#E4D7C8"
                  strokeWidth={1}
                  strokeDasharray="4 4"
                />
                <text
                  x={PAD_LEFT - 8}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fill="#B2A28E"
                  fontSize="11"
                >
                  {`${tick}%`}
                </text>
              </g>
            );
          })}

          {PREVIEW_WEEKS.map((label, index) => (
            <text
              key={label}
              x={xForIndex(index, PREVIEW_WEEKS.length)}
              y={CHART_HEIGHT - 10}
              textAnchor="middle"
              fill="#B2A28E"
              fontSize="11"
            >
              {label}
            </text>
          ))}

          {PREVIEW_SERIES.map(({ axis, values }) => {
            const points = values.map((pct, index) => ({
              x: xForIndex(index, values.length),
              y: yForPct(pct)
            }));
            return (
              <g key={axis.key} opacity={0.42} data-preview-series={axis.label}>
                <path
                  d={buildLinePath(points)}
                  fill="none"
                  stroke={axis.color}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  data-preview-line={axis.label}
                />
                {points.map((pt, index) => (
                  <circle
                    key={`${axis.key}-${index}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={3.5}
                    fill={axis.color}
                    stroke="#FFFFFF"
                    strokeWidth={1.5}
                  />
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      <p className={styles.lockedMessage}>
        {`앞으로 ${summary.draftsNeededForAnalysis}편 더 쓰면 내 성장 그래프가 열려요`}
      </p>

      <div className={styles.progressRow}>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="성장 그래프까지 모은 글"
          aria-valuemin={0}
          aria-valuemax={summary.requiredDraftCount}
          aria-valuenow={done}
        >
          <span style={{ width: `${progressPct}%` }} />
        </div>
        <span className={styles.progressCount}>{`${done}/${summary.requiredDraftCount}편`}</span>
      </div>

      <div className={styles.previewActions}>
        <Link href="/" className={styles.previewCta}>
          오늘 질문 쓰러 가기
        </Link>
      </div>
    </div>
  );
}
