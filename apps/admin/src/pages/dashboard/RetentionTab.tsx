import { useState } from "react";
import { api } from "../../api";
import type { RetentionParams } from "../../api/types";
import { ErrorNotice, Loading, StatTile } from "../../components/ui";
import { formatRate } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { ActivationCompareCard, ActivationFunnelCard } from "./ActivationCards";
import { CohortHeatmapCard } from "./CohortHeatmapCard";
import { GuestCard, NotificationCard } from "./EngagementCard";
import { SegmentsCard, StreakCard } from "./HabitCards";
import { RetentionFilters } from "./RetentionFilters";
import { retentionRange } from "./retentionOptions";

export function RetentionTab() {
  const [params, setParams] = useState<RetentionParams>(() => ({
    ...retentionRange(30),
    granularity: "WEEKLY",
    provider: "ALL",
    platform: "ALL"
  }));
  const key = JSON.stringify(params);
  const retention = useResource(key, () => api.retention(params));
  const data = retention.data;

  return (
    <>
      <RetentionFilters value={params} onChange={setParams} />
      {retention.error ? <ErrorNotice message={retention.error} onRetry={() => void retention.reload()} /> : null}
      {retention.loading ? <Loading /> : null}
      {data ? (
        <>
          <div className="stat-grid">
            <StatTile label="DAU/WAU 고착도" value={formatRate(data.stickiness.dauPerWau)} sub="평균 DAU ÷ 최근 7일 활성" />
            <StatTile label="DAU/MAU 고착도" value={formatRate(data.stickiness.dauPerMau)} sub="평균 DAU ÷ 최근 30일 활성" />
            <StatTile label="첫날 작성 전환율" value={formatRate(data.activation.firstDayWrittenRate)} sub="가입 당일 작성" />
            <StatTile label="첫날 루프 완료율" value={formatRate(data.activation.firstDayLoopCompletedRate)} sub="가입 당일 다시 쓰기까지" />
            <StatTile label="7일 내 재방문율" value={formatRate(data.activation.returnedWithin7dRate)} sub="가입 후 7일 안에 다시 작성" />
            <StatTile label="활성 스트릭 유저" value={data.streaks.activeStreakUsers.toLocaleString("ko-KR")} sub="현재 연속 학습 중" />
            <StatTile label="알림→당일 작성 전환율" value={formatRate(data.notificationConversion.convertedSameDayRate)} sub="알림 탭 당일 작성" />
          </div>
          <CohortHeatmapCard data={data} />
          <div className="chart-grid">
            <ActivationFunnelCard activation={data.activation} />
            <ActivationCompareCard activation={data.activation} />
            <SegmentsCard data={data} />
            <StreakCard data={data} />
            <NotificationCard data={data} />
            <GuestCard data={data} />
          </div>
        </>
      ) : null}
    </>
  );
}
