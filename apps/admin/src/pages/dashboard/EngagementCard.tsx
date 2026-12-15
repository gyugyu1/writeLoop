import type { RetentionMetrics } from "../../api/types";
import { Card, StatTile } from "../../components/ui";
import { formatCount, formatRate } from "../../lib/format";

export function NotificationCard({ data }: { data: RetentionMetrics }) {
  const n = data.notificationConversion;
  return (
    <Card title="알림 탭 → 작성 전환" description="알림을 누른 뒤 실제로 작성한 비율이에요.">
      <div className="stat-grid compact">
        <StatTile label="알림 탭" value={`${formatCount(n.tappedEvents)}회`} sub={`${formatCount(n.tappedUsers)}명`} />
        <StatTile label="30분 내 작성" value={formatRate(n.convertedWithin30mRate)} sub={`${formatCount(n.convertedWithin30m)}건`} />
        <StatTile label="당일 작성" value={formatRate(n.convertedSameDayRate)} sub={`${formatCount(n.convertedSameDay)}건`} />
      </div>
    </Card>
  );
}

export function GuestCard({ data }: { data: RetentionMetrics }) {
  const g = data.guests;
  return (
    <Card title="게스트 요약" description="게스트는 기간·기기 필터만 적용돼요. 가입 수단·코호트 단위 필터와 무관해요.">
      <div className="stat-grid compact">
        <StatTile label="게스트 수" value={formatCount(g.uniqueGuests)} sub={`여러 날 방문 ${formatCount(g.multiDayGuests)}명`} />
        <StatTile label="게스트 재방문율" value={formatRate(g.multiDayRate)} />
        <StatTile
          label="게스트 완료율"
          value={formatRate(g.completionRate)}
          sub={`${formatCount(g.sessionsCompleted)}/${formatCount(g.sessionsStarted)} 세션`}
        />
      </div>
    </Card>
  );
}
