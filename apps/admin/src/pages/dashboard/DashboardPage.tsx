import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../api";
import type { DailyKpi } from "../../api/types";
import { TrendChart } from "../../components/charts";
import { Card, DateRangeFilter, EmptyState, ErrorNotice, Loading, PageHeader, StatTile, Tabs } from "../../components/ui";
import { formatCompact, formatCount, formatRate, lastDays } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { AiMetricsCard } from "./AiMetricsCard";
import { FunnelCard } from "./FunnelCard";
import { PlatformBreakdownCard } from "./PlatformBreakdownCard";
import { RetentionTab } from "./RetentionTab";

// 순서를 고정한 범주색. 검증: dataviz validate_palette (light, #ffffff)
const BLUE = "#257de0";
const ORANGE = "#f47230";
const AQUA = "#00b894";
const RED = "#dc3c3d";

type DashboardTab = "overview" | "retention";

const TABS: { value: DashboardTab; label: string }[] = [
  { value: "overview", label: "개요" },
  { value: "retention", label: "리텐션" }
];

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const tab: DashboardTab = params.get("tab") === "retention" ? "retention" : "overview";

  const changeTab = (next: DashboardTab) => {
    const copy = new URLSearchParams(params);
    if (next === "overview") copy.delete("tab");
    else copy.set("tab", next);
    setParams(copy, { replace: true });
  };

  return (
    <>
      <PageHeader title="대시보드" />
      <Tabs<DashboardTab> label="대시보드 보기" value={tab} options={TABS} onChange={changeTab} />
      {tab === "retention" ? <RetentionTab /> : <OverviewTab />}
    </>
  );
}

function OverviewTab() {
  const [range, setRange] = useState(() => lastDays(14));
  const key = `${range.from}:${range.to}`;
  const kpi = useResource(key, () => api.dailyKpi(range));

  return (
    <>
      <p className="muted">{`${range.from} ~ ${range.to} (KST)`}</p>
      <DateRangeFilter value={range} onChange={setRange} />
      {kpi.error ? <ErrorNotice message={kpi.error} onRetry={() => void kpi.reload()} /> : null}
      {kpi.loading ? <Loading /> : null}
      {kpi.data ? <KpiSection kpi={kpi.data} /> : null}
      <FunnelCard range={range} />
      <AiMetricsCard range={range} />
    </>
  );
}

function KpiSection({ kpi }: { kpi: DailyKpi }) {
  const { summary, items } = kpi;
  const dates = items.map((item) => item.date);
  const totalWriting = summary.periodAnswerAttempts + summary.periodDiarySubmissions + summary.periodNowEntries;
  const totalTokens = summary.periodInputTokens + summary.periodOutputTokens;

  return (
    <>
      <div className="stat-grid">
        <StatTile label="총 회원" value={formatCount(summary.totalUsers)} sub={`제보 ${formatCount(summary.periodUserFeedback)}건`} />
        <StatTile label="신규 가입" value={formatCount(summary.periodNewUsers)} sub="기간 합계" />
        <StatTile label="평균 DAU" value={formatCount(summary.avgDau)} sub={`기간 활성 ${formatCount(summary.periodActiveUsers)}명`} />
        <StatTile label="WAU" value={formatCount(summary.wau)} sub="최근 7일" />
        <StatTile
          label="총 작성량"
          value={formatCount(totalWriting)}
          sub={`문답 ${formatCount(summary.periodAnswerAttempts)} · 일기 ${formatCount(summary.periodDiarySubmissions)} · Now ${formatCount(summary.periodNowEntries)}`}
        />
        <StatTile
          label="AI 호출"
          value={formatCount(summary.periodLlmCalls)}
          sub={`실패 ${formatCount(summary.periodLlmFailedCalls)} (${formatRate(summary.periodLlmFailureRate)})`}
        />
        <StatTile
          label="토큰"
          value={formatCompact(totalTokens)}
          sub={`입력 ${formatCompact(summary.periodInputTokens)} (캐시 ${formatCompact(summary.periodCachedInputTokens)}) · 출력 ${formatCompact(summary.periodOutputTokens)}`}
        />
      </div>

      <PlatformBreakdownCard items={kpi.platformBreakdown} />

      {items.length === 0 ? (
        <EmptyState>이 기간에 모인 지표가 없어요.</EmptyState>
      ) : (
        <>
          <div className="chart-grid">
            <Card>
              <TrendChart
                title="가입·활성 사용자"
                type="line"
                dates={dates}
                series={[
                  { key: "active", label: "활성 사용자(DAU)", color: BLUE, values: items.map((i) => i.activeUsers) },
                  { key: "new", label: "신규 가입", color: ORANGE, values: items.map((i) => i.newUsers) }
                ]}
              />
            </Card>
            <Card>
              <TrendChart
                title="작성량"
                type="stacked"
                dates={dates}
                series={[
                  { key: "answers", label: "문답", color: BLUE, values: items.map((i) => i.answerAttempts) },
                  { key: "diary", label: "영어일기", color: ORANGE, values: items.map((i) => i.diarySubmissions) },
                  { key: "now", label: "Now in English", color: AQUA, values: items.map((i) => i.nowEntries) }
                ]}
              />
            </Card>
            <Card>
              <TrendChart
                title="AI 호출"
                type="stacked"
                dates={dates}
                series={[
                  { key: "ok", label: "성공", color: BLUE, values: items.map((i) => Math.max(0, i.llmCalls - i.llmFailedCalls)) },
                  { key: "failed", label: "실패", color: RED, values: items.map((i) => i.llmFailedCalls) }
                ]}
              />
            </Card>
            <Card>
              <TrendChart
                title="토큰"
                type="stacked"
                dates={dates}
                series={[
                  { key: "input", label: "입력(비캐시)", color: BLUE, values: items.map((i) => Math.max(0, i.llmInputTokens - i.llmCachedInputTokens)) },
                  { key: "cached", label: "캐시 입력", color: ORANGE, values: items.map((i) => i.llmCachedInputTokens) },
                  { key: "output", label: "출력", color: AQUA, values: items.map((i) => i.llmOutputTokens) }
                ]}
              />
            </Card>
          </div>
          <DailyTable kpi={kpi} />
        </>
      )}
    </>
  );
}

function DailyTable({ kpi }: { kpi: DailyKpi }) {
  return (
    <Card title="일자별 지표">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {["날짜", "가입", "DAU", "문답 세션", "답변", "완료", "일기", "Now", "제보", "AI 호출", "AI 실패", "입력 토큰", "캐시", "출력 토큰"].map(
                (head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody>
            {[...kpi.items].reverse().map((item) => (
              <tr key={item.date}>
                <th scope="row">{item.date}</th>
                {[
                  item.newUsers,
                  item.activeUsers,
                  item.answerSessions,
                  item.answerAttempts,
                  item.answerCompleted,
                  item.diarySubmissions,
                  item.nowEntries,
                  item.userFeedbackCount,
                  item.llmCalls,
                  item.llmFailedCalls,
                  item.llmInputTokens,
                  item.llmCachedInputTokens,
                  item.llmOutputTokens
                ].map((value, index) => (
                  <td key={index} className="number">
                    {formatCount(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
