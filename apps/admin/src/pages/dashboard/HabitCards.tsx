import type { RetentionMetrics, RetentionSegmentKey } from "../../api/types";
import { Card, EmptyState } from "../../components/ui";
import { formatCount } from "../../lib/format";
import { BarList } from "./RetentionBars";

const SEGMENT_TONE: Partial<Record<RetentionSegmentKey, "warning" | "critical">> = {
  AT_RISK: "warning",
  DORMANT: "critical"
};

export function SegmentsCard({ data }: { data: RetentionMetrics }) {
  const { segments, stickiness } = data;
  const distribution = stickiness.weeklyActiveDaysDistribution;
  return (
    <Card
      title="유저 상태 세그먼트"
      description={`${segments.asOf} 기준 · 전체 ${formatCount(segments.totalUsers)}명. 이탈 위험·휴면은 따로 눈에 띄게 표시해요.`}
    >
      {segments.totalUsers === 0 ? (
        <EmptyState>집계할 회원이 없어요.</EmptyState>
      ) : (
        <BarList
          ariaLabel="유저 상태"
          rows={segments.items.map((item) => ({
            key: item.key,
            label: item.label,
            users: item.users,
            share: item.share,
            tone: SEGMENT_TONE[item.key]
          }))}
        />
      )}
      <h3 className="retention-subtitle">주간 작성 일수 분포</h3>
      {distribution.length === 0 || distribution.every((b) => b.users === 0) ? (
        <EmptyState>이번 주에 작성한 회원이 없어요.</EmptyState>
      ) : (
        <BarList
          ariaLabel="주간 작성 일수"
          rows={distribution.map((item) => ({ key: item.bucket, label: item.label, users: item.users, share: item.share }))}
        />
      )}
    </Card>
  );
}

export function StreakCard({ data }: { data: RetentionMetrics }) {
  const { streaks } = data;
  return (
    <Card
      title="스트릭 분포"
      description={`${streaks.asOf} 기준 · 활성 스트릭 ${formatCount(streaks.activeStreakUsers)}명`}
    >
      <h3 className="retention-subtitle">현재 연속 학습</h3>
      <BarList
        ariaLabel="현재 연속 학습"
        rows={streaks.currentBuckets.map((item) => ({ key: item.bucket, label: item.label, users: item.users, share: item.share }))}
      />
      <h3 className="retention-subtitle">스트릭이 끊긴 유저의 최장 기록</h3>
      {streaks.brokenLongestBuckets.length === 0 || streaks.brokenLongestBuckets.every((b) => b.users === 0) ? (
        <EmptyState>끊긴 스트릭 기록이 없어요.</EmptyState>
      ) : (
        <BarList
          ariaLabel="끊긴 최장 스트릭"
          rows={streaks.brokenLongestBuckets.map((item) => ({
            key: item.bucket,
            label: item.label,
            users: item.users,
            share: item.share
          }))}
        />
      )}
    </Card>
  );
}
