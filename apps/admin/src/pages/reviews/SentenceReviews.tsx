import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import type { ClientPlatform, SessionItem, SessionSummary } from "../../api/types";
import { CoachCountBadge } from "./CoachQuestionsSection";
import {
  ClientPlatformBadge,
  IssueBadges,
  MissionBadge,
  PLATFORM_LABELS,
  SessionStatusBadge
} from "../../components/badges";
import { Card, DateRangeFilter, EmptyState, ErrorNotice, Loading, Pagination, StatTile } from "../../components/ui";
import { formatCount, formatDateTime, formatRate } from "../../lib/format";
import { useIsDesktop } from "../../lib/useMediaQuery";
import { useResource } from "../../lib/useResource";
import { learnerName, SearchBox, SelectFilter, useReviewFilters } from "./filters";

export function SentenceReviews() {
  const { range, page, get, update, search } = useReviewFilters();
  const status = get("status", "ALL");
  const rewritten = get("rewritten", "ALL");
  const missionStatus = get("missionStatus", "ALL");
  const platform = get("platform", "ALL") as ClientPlatform | "ALL";
  const issuesOnly = get("issues") === "1";
  const query = get("query");

  const sessions = useResource(
    [range.from, range.to, status, rewritten, missionStatus, platform, issuesOnly, query, page].join("|"),
    () =>
      api.reviewSessions({
        ...range,
        status,
        rewritten,
        missionStatus,
        platform,
        hasIssue: issuesOnly ? true : undefined,
        query,
        page,
        size: 20
      })
  );
  const data = sessions.data;

  return (
    <>
      <DateRangeFilter value={range} onChange={(next) => update({ from: next.from, to: next.to })} />
      <div className="filter-row">
        <SelectFilter
          label="상태"
          value={status}
          onChange={(value) => update({ status: value })}
          options={[
            ["ALL", "전체"],
            ["COMPLETED", "완료"],
            ["IN_PROGRESS", "진행 중"]
          ]}
        />
        <SelectFilter
          label="다시쓰기"
          value={rewritten}
          onChange={(value) => update({ rewritten: value })}
          options={[
            ["ALL", "전체"],
            ["YES", "다시 씀"],
            ["NO", "안 씀"]
          ]}
        />
        <SelectFilter
          label="미션 결과"
          value={missionStatus}
          onChange={(value) => update({ missionStatus: value })}
          options={[
            ["ALL", "전체"],
            ["RESOLVED", "이행"],
            ["PARTIAL", "일부 이행"],
            ["UNRESOLVED", "미이행"],
            ["NONE", "판정 없음"]
          ]}
        />
        <SelectFilter
          label="기기"
          value={platform}
          onChange={(value) => update({ platform: value })}
          options={[["ALL", "전체"], ...Object.entries(PLATFORM_LABELS)]}
        />
        <label className="check">
          <input type="checkbox" checked={issuesOnly} onChange={(event) => update({ issues: event.target.checked ? "1" : "" })} />
          문제 있는 세션만
        </label>
        <SearchBox value={query} placeholder="검색" onSearch={(value) => update({ query: value })} />
      </div>

      {sessions.error ? <ErrorNotice message={sessions.error} onRetry={() => void sessions.reload()} /> : null}
      {sessions.loading ? <Loading /> : null}
      {data ? (
        <>
          <ComplianceSummary summary={data.summary} />
          {data.items.length === 0 ? (
            <EmptyState>조건에 맞는 세션이 없어요.</EmptyState>
          ) : (
            <SessionList items={data.items} search={search} />
          )}
          <Pagination
            page={data.page}
            size={data.size}
            totalCount={data.totalCount}
            hasNext={data.hasNext}
            onChange={(next) => update({ page: String(next) })}
          />
        </>
      ) : null}
    </>
  );
}

function ComplianceSummary({ summary }: { summary: SessionSummary }) {
  const segments = [
    { label: "이행", value: summary.missionResolvedCount, tone: "good", Icon: CheckCircle2 },
    { label: "일부 이행", value: summary.missionPartialCount, tone: "warning", Icon: AlertTriangle },
    { label: "미이행", value: summary.missionUnresolvedCount, tone: "critical", Icon: XCircle }
  ];

  return (
    <Card title="이행 요약">
      <div className="stat-grid compact">
        <StatTile label="세션" value={formatCount(summary.totalSessions)} sub={`1차 완료 ${formatCount(summary.firstPassCompleted)}`} />
        <StatTile
          label="다시쓰기율"
          value={formatRate(summary.rewriteRate)}
          sub={`${formatCount(summary.rewrittenSessions)} / 대상 ${formatCount(summary.rewriteEligible)}`}
        />
        <StatTile
          label="완료율"
          value={formatRate(summary.completionRate)}
          sub={`완료 ${formatCount(summary.completedSessions)} (가벼운 완료 ${formatCount(summary.softCompletedSessions)})`}
        />
        <StatTile
          label="미션 이행률"
          value={formatRate(summary.missionComplianceRate)}
          sub={`판정 ${formatCount(summary.missionEvaluatedCount)}건`}
        />
        <StatTile label="계약 위반 세션" value={formatCount(summary.contractViolationSessions)} />
        <StatTile label="진단 실패 세션" value={formatCount(summary.failedDiagnosisSessions)} />
      </div>
      <h3>미션 결과 분포</h3>
      <div className="distribution" aria-hidden>
        {segments
          .filter((segment) => segment.value > 0)
          .map((segment) => (
            <span key={segment.label} className={`fill-${segment.tone}`} style={{ flexGrow: segment.value }} />
          ))}
      </div>
      <ul className="distribution-legend">
        {segments.map(({ label, value, tone, Icon }) => (
          <li key={label}>
            <Icon size={16} className={`text-${tone}`} aria-hidden />
            {label} <strong>{formatCount(value)}</strong>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function SessionBadges({ item }: { item: SessionItem }) {
  return (
    <span className="badges">
      <SessionStatusBadge status={item.status} completionType={item.completionType} />
      <MissionBadge
        status={item.latestMissionStatus}
        appliedCount={item.latestMissionAppliedCount}
        totalCount={item.latestMissionTotalCount}
      />
      <IssueBadges contract={item.hasContractViolation} diagnosis={item.hasDiagnosisFailure} />
      <ClientPlatformBadge platform={item.clientPlatform} />
      <CoachCountBadge count={item.coachQuestionCount} />
    </span>
  );
}

function SessionList({ items, search }: { items: SessionItem[]; search: string }) {
  const desktop = useIsDesktop();
  const link = (item: SessionItem) => ({
    to: `/reviews/sessions/${encodeURIComponent(item.sessionId)}`,
    state: { back: search }
  });

  if (desktop) {
    return (
      <div className="table-wrap card">
        <table>
          <thead>
            <tr>
              {["질문", "학습자", "첫 답변 → 최근 답변", "시도", "첫 미션", "결과", "최근 활동"].map((head) => (
                <th key={head} scope="col">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.sessionId}>
                <td className="cell-wide">
                  <Link {...link(item)}>{item.promptQuestionKo || item.promptQuestionEn || item.promptId}</Link>
                  <small>
                    {[item.promptTopic, item.promptDifficulty].filter(Boolean).join(" · ")}
                  </small>
                </td>
                <td>{learnerName(item)}</td>
                <td className="cell-wide">
                  <span lang="en">{item.firstAnswer}</span>
                  {item.attemptCount > 1 ? (
                    <small lang="en">→ {item.latestAnswer}</small>
                  ) : null}
                </td>
                <td className="number">{item.attemptCount}</td>
                <td>{item.firstMissionFocus ?? "-"}</td>
                <td>
                  <SessionBadges item={item} />
                  {item.latestMissionMessage ? <small>{item.latestMissionMessage}</small> : null}
                </td>
                <td>{formatDateTime(item.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <ul className="item-list">
      {items.map((item) => (
        <li key={item.sessionId}>
          <Link className="card item-card" {...link(item)}>
            <SessionBadges item={item} />
            <strong>{item.promptQuestionKo || item.promptQuestionEn || item.promptId}</strong>
            <span lang="en" className="clamp">
              {item.latestAnswer || item.firstAnswer}
            </span>
            <small>
              {learnerName(item)} · 시도 {item.attemptCount}회 · {formatDateTime(item.updatedAt)}
            </small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
