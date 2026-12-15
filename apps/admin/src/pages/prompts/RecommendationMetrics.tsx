import { useState } from "react";
import { api } from "../../api";
import { Card, DateRangeFilter, EmptyState, ErrorNotice, Loading, StatTile } from "../../components/ui";
import { formatCount, formatRate, lastDays } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { SelectFilter } from "../reviews/filters";
import { DIFFICULTIES, DIFFICULTY_LABELS, REASON_LABELS, SLOT_LABELS } from "./labels";

export function RecommendationMetrics() {
  const [range, setRange] = useState(() => lastDays(14));
  const [difficulty, setDifficulty] = useState("");
  const metrics = useResource(`${range.from}:${range.to}:${difficulty}`, () =>
    api.recommendationMetrics({ startDate: range.from, endDate: range.to, difficulty })
  );
  const data = metrics.data;

  return (
    <>
      <DateRangeFilter value={range} onChange={setRange} />
      <div className="filter-row">
        <SelectFilter
          label="난이도"
          value={difficulty}
          onChange={setDifficulty}
          options={[["", "전체"], ...DIFFICULTIES.map((value): [string, string] => [value, DIFFICULTY_LABELS[value]])]}
        />
        <button type="button" className="button" disabled={metrics.loading} onClick={() => void metrics.reload()}>
          새로고침
        </button>
      </div>
      {metrics.error ? <ErrorNotice message={metrics.error} onRetry={() => void metrics.reload()} /> : null}
      {metrics.loading ? <Loading /> : null}
      {data ? (
        <>
          <div className="stat-grid">
            <StatTile label="총 노출" value={formatCount(data.totalShownCount)} />
            <StatTile label="총 클릭" value={formatCount(data.totalClickedCount)} sub={`클릭률 ${formatRate(data.clickRate)}`} />
            <StatTile label="첫 제출 시작" value={formatCount(data.totalStartedCount)} sub={`시작률 ${formatRate(data.startRate)}`} />
            <StatTile label="루프 완료" value={formatCount(data.totalCompletedCount)} sub={`완료율 ${formatRate(data.completeRate)}`} />
          </div>
          <Card title="질문·슬롯·이유별 성과">
            {data.items.length === 0 ? (
              <EmptyState>집계된 추천 로그가 아직 없어요. 기간이나 난이도를 바꿔 보세요.</EmptyState>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {["질문", "추천 슬롯", "추천 이유", "노출", "클릭", "시작", "완료", "클릭률", "시작률", "완료율", "시작 후 완료율"].map(
                        (head) => (
                          <th key={head} scope="col">
                            {head}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((item) => (
                      <tr key={`${item.promptId}-${item.slotType}-${item.reasonCode}`}>
                        <td className="cell-wide">
                          <span lang="en">{item.questionEn}</span>
                          <small>
                            {[item.topicCategory, item.topicDetail, DIFFICULTY_LABELS[item.difficulty]].filter(Boolean).join(" · ")}
                          </small>
                        </td>
                        <td>{SLOT_LABELS[item.slotType] ?? item.slotType}</td>
                        <td>{REASON_LABELS[item.reasonCode] ?? item.reasonCode}</td>
                        <td className="number">{formatCount(item.shownCount)}</td>
                        <td className="number">{formatCount(item.clickedCount)}</td>
                        <td className="number">{formatCount(item.startedCount)}</td>
                        <td className="number">{formatCount(item.completedCount)}</td>
                        <td className="number">{formatRate(item.clickRate)}</td>
                        <td className="number">{formatRate(item.startRate)}</td>
                        <td className="number">{formatRate(item.completeRate)}</td>
                        <td className="number">{formatRate(item.completionAfterStartRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </>
  );
}
