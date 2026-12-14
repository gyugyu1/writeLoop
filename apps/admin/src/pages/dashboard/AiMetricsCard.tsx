import { useState } from "react";
import { api } from "../../api";
import { Card, EmptyState, ErrorNotice, Loading, StatTile } from "../../components/ui";
import { type DateRange, formatCount, formatRate, formatSeconds } from "../../lib/format";
import { useResource } from "../../lib/useResource";

const FEATURES: Record<string, string> = {
  ANSWER: "문장 피드백",
  DIARY: "영어일기",
  NOW_IN_ENGLISH: "Now in English",
  COACH: "AI 코치"
};

export function AiMetricsCard({ range }: { range: DateRange }) {
  const [feedbackType, setFeedbackType] = useState("");
  const metrics = useResource(`${range.from}:${range.to}:${feedbackType}`, () =>
    api.feedbackMetrics({ startDate: range.from, endDate: range.to, feedbackType })
  );
  const data = metrics.data;

  return (
    <Card
      title="AI 피드백 호출"
      description="토큰은 2026-10-24부터 기록해요."
      actions={
        <label className="inline-field">
          <span>기능</span>
          <select value={feedbackType} onChange={(event) => setFeedbackType(event.target.value)}>
            <option value="">전체</option>
            {Object.entries(FEATURES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      }
    >
      {metrics.error ? <ErrorNotice message={metrics.error} onRetry={() => void metrics.reload()} /> : null}
      {metrics.loading ? <Loading /> : null}
      {data ? (
        <>
          <div className="stat-grid compact">
            <StatTile label="호출" value={formatCount(data.totalCalls)} />
            <StatTile label="실패" value={formatCount(data.totalFailedCalls)} sub={formatRate(data.failureRate)} />
            <StatTile label="문장 피드백 계약 재시도" value={formatCount(data.answerContractRetries)} />
            <StatTile label="일시 오류 재시도" value={formatCount(data.answerProviderRetries)} />
          </div>
          {data.items.length === 0 ? (
            <EmptyState>이 기간에 AI 호출이 없어요.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {["기능", "호출", "실패", "실패율", "p50", "p95", "토큰 기록 호출", "입력", "캐시 입력", "캐시 입력 비율", "출력"].map(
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
                    <tr key={item.feedbackType}>
                      <th scope="row">{FEATURES[item.feedbackType] ?? item.feedbackType}</th>
                      <td className="number">{formatCount(item.calls)}</td>
                      <td className="number">{formatCount(item.failedCalls)}</td>
                      <td className="number">{formatRate(item.failureRate)}</td>
                      <td className="number">{formatSeconds(item.p50ElapsedMs)}</td>
                      <td className="number">{formatSeconds(item.p95ElapsedMs)}</td>
                      <td className="number">{formatCount(item.callsWithTokens)}</td>
                      <td className="number">{formatCount(item.inputTokens)}</td>
                      <td className="number">{formatCount(item.cachedInputTokens)}</td>
                      <td className="number">{formatRate(item.cachedInputRate)}</td>
                      <td className="number">{formatCount(item.outputTokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </Card>
  );
}
