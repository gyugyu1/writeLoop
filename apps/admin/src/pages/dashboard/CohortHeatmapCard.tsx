import { useState } from "react";
import type { RetentionCell, RetentionCohort, RetentionMetrics } from "../../api/types";
import { Card, EmptyState, Tabs } from "../../components/ui";
import { formatCount, formatRate } from "../../lib/format";

type View = "weeks" | "windows" | "exactDays";

const VIEWS: { value: View; label: string }[] = [
  { value: "weeks", label: "주간" },
  { value: "windows", label: "구간" },
  { value: "exactDays", label: "정확한 일차" }
];

const COLUMNS: Record<View, { key: string; label: string }[]> = {
  weeks: [
    { key: "w1", label: "W1" },
    { key: "w2", label: "W2" },
    { key: "w3", label: "W3" },
    { key: "w4", label: "W4" }
  ],
  windows: [
    { key: "d1To3", label: "D1-3" },
    { key: "d4To7", label: "D4-7" },
    { key: "d8To14", label: "D8-14" },
    { key: "d15To30", label: "D15-30" }
  ],
  exactDays: [
    { key: "d1", label: "D1" },
    { key: "d3", label: "D3" },
    { key: "d7", label: "D7" },
    { key: "d14", label: "D14" },
    { key: "d30", label: "D30" }
  ]
};

// 옅은 파랑 → 진한 파랑. 비율이 50% 이상이면 가장 진하다. 숫자를 항상 함께 적어 색에만 의존하지 않는다.
function heat(rate: number | null): { background: string; color: string } | undefined {
  if (rate === null) return undefined;
  const t = Math.min(1, Math.max(0, rate / 0.5));
  const mix = (from: number, to: number) => Math.round(from + (to - from) * t);
  return {
    background: `rgb(${mix(238, 23)}, ${mix(243, 74)}, ${mix(251, 150)})`,
    color: t > 0.72 ? "#ffffff" : "#191919"
  };
}

function cellOf(source: object, view: View, key: string): RetentionCell | undefined {
  return (source as Record<View, Record<string, RetentionCell>>)[view]?.[key];
}

function Cell({ cell }: { cell: RetentionCell | undefined }) {
  if (!cell || cell.rate === null) {
    return (
      <td className="heat-cell heat-empty" aria-label="데이터 없음">
        —
      </td>
    );
  }
  return (
    <td className="heat-cell" style={heat(cell.rate)}>
      <strong>{formatRate(cell.rate)}</strong>
      <small>
        {formatCount(cell.retained)}/{formatCount(cell.eligible)}
      </small>
    </td>
  );
}

export function CohortHeatmapCard({ data }: { data: RetentionMetrics }) {
  const [view, setView] = useState<View>("weeks");
  const columns = COLUMNS[view];
  const cohorts = data.cohorts;

  return (
    <Card
      title="가입 코호트 리텐션"
      description="가입 후 기간별로 다시 작성한 비율이에요. 칸 아래 숫자는 다시 작성한 사람/집계 대상이에요."
      actions={
        <Tabs<View> label="코호트 보기" value={view} options={VIEWS} onChange={setView} />
      }
    >
      {cohorts.length === 0 ? (
        <EmptyState>이 기간에 가입한 코호트가 없어요.</EmptyState>
      ) : (
        <div className="table-wrap heatmap-wrap">
          <table className="heatmap">
            <thead>
              <tr>
                <th scope="col" className="heat-sticky">
                  코호트
                </th>
                {columns.map((column) => (
                  <th key={column.key} scope="col">
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="heat-summary">
                <th scope="row" className="heat-sticky">
                  전체 합산
                  <small>{formatCount(data.cohortSummary.totalCohortUsers)}명</small>
                </th>
                {columns.map((column) => (
                  <Cell key={column.key} cell={cellOf(data.cohortSummary, view, column.key)} />
                ))}
              </tr>
              {cohorts.map((cohort: RetentionCohort) => (
                <tr key={cohort.cohortStart}>
                  <th scope="row" className="heat-sticky">
                    {cohort.label}
                    <small>{formatCount(cohort.size)}명</small>
                  </th>
                  {columns.map((column) => (
                    <Cell key={column.key} cell={cellOf(cohort, view, column.key)} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
