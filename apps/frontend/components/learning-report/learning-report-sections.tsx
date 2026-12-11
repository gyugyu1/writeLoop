import type {
  LearningActivities,
  LearningGroupTrend,
  LearningImprovement,
  LearningRewriteStats,
  LearningWeakness,
  LearningWeekPoint
} from "../../lib/types";
import { LEARNING_GROUP_LABELS } from "./learning-growth-chart";
import styles from "./learning-report.module.css";

export function formatMonthDay(date: string) {
  const [, month, day] = date.split("-").map(Number);
  return `${month}월 ${day}일`;
}

export function formatWeekRange(start: string, end: string) {
  return `${formatMonthDay(start)} ~ ${formatMonthDay(end)}`;
}

function formatRate(rate: number | null) {
  return rate === null ? "기록 없음" : `${Math.round(rate * 100)}%`;
}

function formatDelta(deltaPct: number | null) {
  if (deltaPct === null) {
    return "전주와 비교할 기록 없음";
  }
  const rounded = Math.round(deltaPct);
  if (rounded === 0) {
    return "전주와 비슷해요";
  }
  return rounded < 0 ? `전주보다 ${-rounded}%p 줄었어요` : `전주보다 ${rounded}%p 늘었어요`;
}

export function ActivityList({ activities }: { activities: LearningActivities }) {
  return (
    <ul className={styles.activityList}>
      {activities.activities.map((activity) => (
        <li key={activity.type}>
          <span>{activity.displayLabel}</span>
          <strong>{`${activity.count}건`}</strong>
        </li>
      ))}
    </ul>
  );
}

function WeekBar({ point, label }: { point: LearningWeekPoint; label: string }) {
  return (
    <li>
      <span className={styles.trendRate}>{point.errorRate === null ? "–" : formatRate(point.errorRate)}</span>
      <span className={styles.trendTrack} aria-hidden="true">
        {point.errorRate === null ? null : (
          <span style={{ height: `${Math.max(4, Math.min(100, point.errorRate * 100))}%` }} />
        )}
      </span>
      <span className={styles.trendWeek}>{label}</span>
    </li>
  );
}

export function GroupTrendList({ trends }: { trends: LearningGroupTrend[] }) {
  return (
    <div className={styles.trendGrid}>
      {trends.map((trend) => {
        const latest = trend.weeks[trend.weeks.length - 1];
        const label = LEARNING_GROUP_LABELS[trend.group] ?? "그 밖의 항목";

        return (
          <article key={trend.group} className={styles.trendCard} aria-label={label}>
            <h4>{label}</h4>
            <p className={styles.trendHeadline}>
              {latest && latest.errorRate !== null ? `오류율 ${formatRate(latest.errorRate)}` : "아직 기록이 없어요"}
            </p>
            <p className={styles.muted}>{formatDelta(latest?.deltaPct ?? null)}</p>
            {trend.weeks.length > 1 ? (
              <ol className={styles.trendBars}>
                {trend.weeks.map((point, index) => (
                  <WeekBar
                    key={point.weekStartDate}
                    point={point}
                    label={index === trend.weeks.length - 1 ? "이번 주" : `${formatMonthDay(point.weekStartDate)}~`}
                  />
                ))}
              </ol>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

export function WeaknessList({ weaknesses }: { weaknesses: LearningWeakness[] }) {
  if (weaknesses.length === 0) {
    return <p className={styles.muted}>표시할 만큼 반복된 습관이 아직 없어요.</p>;
  }

  return (
    <ol className={styles.itemList}>
      {weaknesses.map((weakness) => (
        <li key={weakness.tag}>
          <strong>{weakness.displayLabel}</strong>
          <span className={styles.muted}>
            {`글 ${weakness.errorCount}편에서 나왔어요 · 오류율 ${formatRate(weakness.errorRate)}`}
          </span>
          {weakness.latestSuggestion?.trim() ? (
            <p className={styles.suggestion}>
              <span>최근 제안</span>
              {weakness.latestSuggestion}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function ImprovementList({ improvements }: { improvements: LearningImprovement[] }) {
  if (improvements.length === 0) {
    return <p className={styles.muted}>아직 눈에 띄게 달라진 습관이 없어요.</p>;
  }

  return (
    <ul className={styles.itemList}>
      {improvements.map((improvement) => (
        <li key={improvement.tag}>
          <strong>{improvement.displayLabel}</strong>
          <span className={styles.improved}>
            {`오류율 ${formatRate(improvement.previousErrorRate)} → ${formatRate(improvement.currentErrorRate)} · ${Math.round(Math.abs(improvement.deltaPct))}%p 줄었어요`}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function RewriteSummary({ stats }: { stats: LearningRewriteStats }) {
  if (stats.evaluatedCount === 0 || stats.resolutionRate === null) {
    return <p className={styles.muted}>아직 다시 쓰기로 확인한 고칠 점이 없어요.</p>;
  }

  const showSplit = stats.assistedCount != null && stats.resolvedCount > 0;
  const assistedCount = showSplit ? Math.max(0, Math.min(stats.resolvedCount, stats.assistedCount!)) : 0;
  const selfCount = showSplit ? stats.resolvedCount - assistedCount : 0;
  const totalForBar = selfCount + assistedCount;
  const selfPct = totalForBar > 0 ? Math.round((selfCount / totalForBar) * 100) : 0;
  const assistedPct = totalForBar > 0 ? 100 - selfPct : 0;

  return (
    <div className={styles.rewrite}>
      <p className={styles.rewriteHeadline}>
        {`${stats.assistedCount == null ? "전체 해결률" : "해결률"} ${formatRate(stats.resolutionRate)}`}
      </p>
      <p className={styles.muted}>{`고칠 점 ${stats.evaluatedCount}개 중 ${stats.resolvedCount}개를 해결했어요.`}</p>
      {showSplit ? (
        <div className={styles.rewriteSplit}>
          <p className={styles.muted}>
            {`스스로 해결 ${selfCount}개 · 참고 후 해결 ${assistedCount}개`}
          </p>
          <div
            className={styles.rewriteBarTrack}
            role="img"
            aria-label={`스스로 해결 ${selfPct}%, 참고 후 해결 ${assistedPct}%`}
          >
            {selfPct > 0 ? (
              <span
                className={styles.rewriteBarSelf}
                style={{ width: `${selfPct}%` }}
                data-rewrite-segment="self"
              />
            ) : null}
            {assistedPct > 0 ? (
              <span
                className={styles.rewriteBarAssisted}
                style={{ width: `${assistedPct}%` }}
                data-rewrite-segment="assisted"
              />
            ) : null}
          </div>
          <div className={styles.rewriteBarLegend} aria-hidden="true">
            <span>
              <i className={styles.rewriteLegendDotSelf} />
              {`스스로 ${selfPct}%`}
            </span>
            <span>
              <i className={styles.rewriteLegendDotAssisted} />
              {`참고 후 ${assistedPct}%`}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
