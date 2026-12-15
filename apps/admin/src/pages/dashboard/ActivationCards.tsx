import type { RetentionActivation, RetentionCell } from "../../api/types";
import { Card } from "../../components/ui";
import { formatCount, formatRate } from "../../lib/format";

function Bar({ rate }: { rate: number | null }) {
  return (
    <div className="funnel-track" aria-hidden>
      <span style={{ width: `${Math.min(1, Math.max(0, rate ?? 0)) * 100}%` }} />
    </div>
  );
}

export function ActivationFunnelCard({ activation }: { activation: RetentionActivation }) {
  const steps = [
    { label: "가입", count: activation.signedUp, rate: activation.signedUp > 0 ? 1 : null, note: "" },
    { label: "첫날 작성", count: activation.firstDayWritten, rate: activation.firstDayWrittenRate, note: "" },
    {
      label: "첫날 루프 완료",
      count: activation.firstDayLoopCompleted,
      rate: activation.firstDayLoopCompletedRate,
      note: "다시 쓰기까지 마친 가입자"
    },
    {
      label: "7일 내 재방문",
      count: activation.returnedWithin7d,
      rate: activation.returnedWithin7dRate,
      note: `집계 대상 ${formatCount(activation.returnedWithin7dEligible)}명`
    }
  ];
  return (
    <Card title="첫날 활성화 퍼널" description="가입 비율 기준이에요. 재방문은 7일이 지난 가입자만 세요.">
      <ul className="platform-list retention-bars">
        {steps.map((step) => (
          <li key={step.label}>
            <span>
              <strong>{step.label}</strong>
              {step.note ? <small className="muted"> {step.note}</small> : null}
            </span>
            <span className="platform-values">
              {formatCount(step.count)}명 · {formatRate(step.rate)}
            </span>
            <Bar rate={step.rate} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function ActivationCompareCard({ activation }: { activation: RetentionActivation }) {
  const { loopCompleted, firstAttemptOnly, noWritingOnDay0 } = activation.d7ReturnByFirstDayLoop;
  const rows: { label: string; cell: RetentionCell }[] = [
    { label: "첫날 루프 완료", cell: loopCompleted },
    { label: "1차만 작성", cell: firstAttemptOnly },
    { label: "첫날 미작성", cell: noWritingOnDay0 }
  ];
  return (
    <Card title="첫날 행동별 7일 내 재방문율" description="첫날 루프를 끝낸 사람이 더 돌아오는지 비교해요.">
      <ul className="platform-list retention-bars">
        {rows.map(({ label, cell }) => (
          <li key={label}>
            <span>
              <strong>{label}</strong>
            </span>
            <span className="platform-values">
              {cell.rate === null ? "—" : formatRate(cell.rate)} · {formatCount(cell.retained)}/{formatCount(cell.eligible)}
            </span>
            <Bar rate={cell.rate} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
