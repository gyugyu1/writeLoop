import { ArrowLeft } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api } from "../../api";
import type { DiagnosisLog, SessionAttempt } from "../../api/types";
import { MissionBadge, SessionStatusBadge } from "../../components/badges";
import { Badge, Card, ErrorNotice, Loading, PageHeader, TextBlock } from "../../components/ui";
import { formatCount, formatDateTime, formatSeconds, parseJson } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { FeedbackView, usedExpressionText } from "./FeedbackView";
import { learnerName } from "./filters";

export function SessionDetailPage() {
  const { sessionId = "" } = useParams();
  const location = useLocation();
  const back = (location.state as { back?: string } | null)?.back;
  const session = useResource(sessionId, () => api.reviewSession(sessionId));
  const data = session.data;

  return (
    <>
      <Link className="back-link" to={{ pathname: "/reviews", search: back ?? "" }}>
        <ArrowLeft size={16} aria-hidden />
        검수 목록
      </Link>
      <PageHeader title="세션 상세" description={sessionId} />
      {session.error ? <ErrorNotice message={session.error} onRetry={() => void session.reload()} /> : null}
      {session.loading ? <Loading /> : null}
      {data ? (
        <>
          <Card title="질문">
            <p className="question" lang="en">
              {data.promptQuestionEn}
            </p>
            <p>{data.promptQuestionKo}</p>
            <div className="badges">
              <SessionStatusBadge status={data.status} completionType={data.completionType} />
              {data.promptTopic ? <Badge>{data.promptTopic}</Badge> : null}
              {data.promptDifficulty ? <Badge>난이도 {data.promptDifficulty}</Badge> : null}
            </div>
            <p className="muted">
              {learnerName(data)} · 시작 {formatDateTime(data.createdAt)} · 최근 {formatDateTime(data.updatedAt)}
            </p>
          </Card>
          <ol className="timeline">
            {data.attempts.map((attempt) => (
              <li key={attempt.attemptId}>
                <AttemptCard attempt={attempt} />
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </>
  );
}

function AttemptCard({ attempt }: { attempt: SessionAttempt }) {
  const feedback = attempt.visibleFeedback;
  const previous = attempt.previousMissionResult ?? feedback?.previousMissionResult;
  const used = (attempt.usedCoachExpressions ?? []).map(usedExpressionText).filter(Boolean);

  return (
    <Card
      title={`${attempt.attemptNo}차 답변`}
      actions={
        <span className="badges">
          <Badge tone="info">{attempt.attemptType === "REWRITE" ? "다시쓰기" : "첫 작성"}</Badge>
          <span className="muted">{formatDateTime(attempt.createdAt)}</span>
        </span>
      }
    >
      <p className="answer" lang="en">
        {attempt.answerText}
      </p>
      <TextBlock label="한국어 해석" text={attempt.answerKo ?? feedback?.answerKo} />
      {previous ? (
        <section className="previous-mission" aria-label="이전 미션 결과">
          <span className="text-label">이전 미션 결과{previous.title ? `: ${previous.title}` : ""}</span>
          <MissionBadge status={previous.status} appliedCount={previous.appliedCount} totalCount={previous.totalCount} />
          {previous.message ? <p>{previous.message}</p> : null}
        </section>
      ) : null}
      {used.length ? (
        <p>
          <span className="text-label">사용한 코치 표현 </span>
          <span lang="en">{used.join(", ")}</span>
        </p>
      ) : null}
      <h3>학습자가 본 피드백</h3>
      {feedback ? (
        <FeedbackView feedback={feedback} />
      ) : (
        <p className="muted">화면에 보여준 피드백 기록이 없어요. {attempt.feedbackSummary}</p>
      )}
      <h3>진단 로그</h3>
      {attempt.diagnosisLog ? <DiagnosisMeta log={attempt.diagnosisLog} /> : <p className="muted">진단 로그가 없어요.</p>}
      <details className="raw-json">
        <summary>Raw JSON</summary>
        <pre>
          {JSON.stringify(
            {
              visibleFeedback: feedback,
              feedbackPayload: parseJson(attempt.feedbackPayload),
              diagnosisPayload: parseJson(attempt.diagnosisLog?.diagnosisPayload ?? null)
            },
            null,
            2
          )}
        </pre>
      </details>
    </Card>
  );
}

function DiagnosisMeta({ log }: { log: DiagnosisLog }) {
  const rows: [string, string][] = [
    ["실행 결과", log.executionStatus ?? "-"],
    ["모델", [log.llmProvider, log.llmModel, log.reasoningEffort].filter(Boolean).join(" / ") || "-"],
    ["소요 시간", formatSeconds(log.elapsedMs)],
    [
      "토큰",
      `입력 ${formatCount(log.llmInputTokens)} (캐시 ${formatCount(log.llmCachedInputTokens)}) · 출력 ${formatCount(log.llmOutputTokens)} · 추론 ${formatCount(log.llmReasoningTokens)}`
    ],
    ["주제 관련성", log.diagnosisTopicRelevance ?? "-"],
    ["발화 형태", log.diagnosisUtteranceForm ?? "-"],
    ["문법 오류 수", formatCount(log.diagnosisGrammarIssueCount)],
    ["계약 위반", log.contractViolationDetected ? "있음" : "없음"],
    [
      "계약 재시도",
      log.retryAttempted
        ? `${log.contractRetrySucceeded ? "성공" : "실패"} · 처음: ${log.contractOriginalErrorReason ?? "-"} · 마지막: ${log.contractFinalErrorReason ?? "-"}`
        : "없음"
    ],
    ["일시 오류 재시도", log.providerRetryAttempted ? (log.providerRetrySucceeded ? "성공" : "실패") : "없음"]
  ];

  return (
    <dl className="meta">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
