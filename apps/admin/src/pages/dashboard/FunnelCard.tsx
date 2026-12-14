import { api } from "../../api";
import { Card, ErrorNotice, Loading } from "../../components/ui";
import { type DateRange, formatCount, formatRate } from "../../lib/format";
import { useResource } from "../../lib/useResource";

type Step = { label: string; value: number | null; rate?: string };

/** 첫 단계를 기준으로 한 가로 막대. 값은 항상 글자로도 보여준다. */
function Steps({ title, steps }: { title: string; steps: Step[] }) {
  const max = Math.max(1, ...steps.map((step) => step.value ?? 0));
  return (
    <section className="funnel-group" aria-label={title}>
      <h3>{title}</h3>
      <ul>
        {steps.map((step) => (
          <li key={step.label}>
            <span>{step.label}</span>
            <strong>
              {formatCount(step.value)}
              {step.rate !== undefined ? <small> ({step.rate})</small> : null}
            </strong>
            <span className="funnel-track" aria-hidden>
              <span style={{ width: `${((step.value ?? 0) / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FunnelCard({ range }: { range: DateRange }) {
  const funnel = useResource(`${range.from}:${range.to}`, () => api.learningFunnel(range));
  const data = funnel.data;

  return (
    <Card title="학습 퍼널" description="행동 이벤트는 작성 내용 없이 횟수만 모아요.">
      {funnel.error ? <ErrorNotice message={funnel.error} onRetry={() => void funnel.reload()} /> : null}
      {funnel.loading ? <Loading /> : null}
      {data ? (
        <div className="funnel">
          <Steps
            title="문답"
            steps={[
              { label: "시작", value: data.practice.startedSessions },
              { label: "1차 완료", value: data.practice.firstAttemptCompletedSessions },
              { label: "다시쓰기 대상", value: data.practice.rewriteEligibleSessions },
              {
                label: "다시쓰기 시도",
                value: data.practice.rewriteAttemptedSessions,
                rate: `전환율 ${formatRate(data.practice.rewriteConversionRate)}`
              },
              {
                label: "최종 완료",
                value: data.practice.completedSessions,
                rate: `완료율 ${formatRate(data.practice.completionRate)}`
              }
            ]}
          />
          <Steps
            title="영어일기"
            steps={[
              { label: "제출", value: data.diary.submittedEntries },
              { label: "다시쓰기", value: data.diary.rewrittenEntries, rate: formatRate(data.diary.rewriteRate) }
            ]}
          />
          <Steps
            title="Now in English"
            steps={[
              { label: "저장", value: data.nowInEnglish.savedEntries },
              { label: "다듬기", value: data.nowInEnglish.polishedEntries, rate: formatRate(data.nowInEnglish.polishRate) }
            ]}
          />
          <Steps title="저장 표현" steps={[{ label: "저장", value: data.savedExpressions.savedCount }]} />
          <Steps
            title="재방문"
            steps={[
              { label: "활성 사용자", value: data.retention.activeUsers },
              { label: "D1 대상", value: data.retention.d1CohortUsers },
              { label: "D1 재방문", value: data.retention.d1RetainedUsers, rate: formatRate(data.retention.d1RetentionRate) },
              { label: "D7 대상", value: data.retention.d7CohortUsers },
              { label: "D7 재방문", value: data.retention.d7RetainedUsers, rate: formatRate(data.retention.d7RetentionRate) }
            ]}
          />
          <Steps
            title="행동 이벤트"
            steps={[
              { label: "쓰기 시작", value: data.events.writingStarted },
              { label: "알림 열기", value: data.events.notificationTapped },
              { label: "힌트 펼침", value: data.events.hintExpanded },
              { label: "코치 열기", value: data.events.coachOpened },
              { label: "완료 도달", value: data.events.completeViewed }
            ]}
          />
        </div>
      ) : null}
    </Card>
  );
}
