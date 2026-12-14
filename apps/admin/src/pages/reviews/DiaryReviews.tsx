import { api } from "../../api";
import type { DiaryReviewAttempt, DiaryReviewItem } from "../../api/types";
import { Badge, Card, DateRangeFilter, EmptyState, ErrorNotice, Loading, Pagination, StatTile, TextBlock } from "../../components/ui";
import { formatCount, formatDateTime, formatRate, parseJson } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { BeforeAfter } from "./FeedbackView";
import { learnerName, SearchBox, SelectFilter, useReviewFilters } from "./filters";

export function DiaryReviews() {
  const { range, page, get, update } = useReviewFilters();
  const rewritten = get("rewritten", "ALL");
  const query = get("query");
  const diaries = useResource([range.from, range.to, rewritten, query, page].join("|"), () =>
    api.reviewDiaries({ ...range, rewritten, query, page, size: 20 })
  );
  const data = diaries.data;

  return (
    <>
      <DateRangeFilter value={range} onChange={(next) => update({ from: next.from, to: next.to })} />
      <div className="filter-row">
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
        <SearchBox value={query} placeholder="검색" onSearch={(value) => update({ query: value })} />
      </div>
      {diaries.error ? <ErrorNotice message={diaries.error} onRetry={() => void diaries.reload()} /> : null}
      {diaries.loading ? <Loading /> : null}
      {data ? (
        <>
          <Card title="다시쓰기 요약">
            <div className="stat-grid compact">
              <StatTile label="일기" value={formatCount(data.summary.totalEntries)} />
              <StatTile label="다시 쓴 일기" value={formatCount(data.summary.rewrittenEntries)} />
              <StatTile label="다시쓰기율" value={formatRate(data.summary.rewriteRate)} />
              <StatTile
                label="평균 점수"
                value={data.summary.avgScore === null ? "-" : Math.round(data.summary.avgScore * 10) / 10}
              />
            </div>
          </Card>
          {data.items.length === 0 ? (
            <EmptyState>조건에 맞는 일기가 없어요.</EmptyState>
          ) : (
            <ul className="item-list">
              {data.items.map((item) => (
                <li key={item.entryId}>
                  <DiaryItem item={item} />
                </li>
              ))}
            </ul>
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

function DiaryItem({ item }: { item: DiaryReviewItem }) {
  return (
    <details className="card expandable">
      <summary>
        <span className="badges">
          <Badge tone={item.rewritten ? "good" : "neutral"}>{item.rewritten ? "다시 씀" : "한 번 씀"}</Badge>
          <Badge>
            점수 {item.firstScore ?? "-"}
            {item.rewritten ? ` → ${item.latestScore ?? "-"}` : ""}
          </Badge>
          {item.latestAnswerBand ? <Badge>{item.latestAnswerBand}</Badge> : null}
        </span>
        <strong>{item.title || "제목 없음"}</strong>
        <small>
          {learnerName(item)} · {item.entryDate} · 시도 {item.attemptCount}회
          {item.mood ? ` · ${item.mood}` : ""}
        </small>
      </summary>
      {item.attempts.map((attempt) => (
        <DiaryAttemptView key={attempt.id} attempt={attempt} />
      ))}
    </details>
  );
}

type Correction = { title?: string; kind?: string; originalText?: string; revisedText?: string; reasonKo?: string };

/** strengths·corrections는 JSON 배열(또는 그 문자열)이다. */
function asList(value: unknown): unknown[] {
  const parsed = parseJson(value);
  if (Array.isArray(parsed)) return parsed;
  return parsed ? [parsed] : [];
}

function DiaryAttemptView({ attempt }: { attempt: DiaryReviewAttempt }) {
  const strengths = asList(attempt.strengths).map((item) => (typeof item === "string" ? item : JSON.stringify(item)));
  const corrections = asList(attempt.corrections);

  return (
    <section className="feedback-section" aria-label={`${attempt.attemptNo}차 작성`}>
      <h4>
        {attempt.attemptNo}차 작성 · {attempt.score ?? "-"}점
      </h4>
      <small>
        {formatDateTime(attempt.createdAt)}
        {attempt.feedbackModel ? ` · ${attempt.feedbackModel}` : ""}
      </small>
      <p className="answer" lang="en">
        {attempt.diaryText}
      </p>
      <TextBlock label="피드백 요약" text={attempt.feedbackSummary} />
      {strengths.length ? (
        <div className="text-block">
          <span className="text-label">잘한 점</span>
          <ul>
            {strengths.map((strength, index) => (
              <li key={index}>{strength}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {corrections.length ? (
        <div className="text-block">
          <span className="text-label">교정</span>
          <ul className="corrections">
            {corrections.map((raw, index) => {
              if (typeof raw !== "object" || raw === null) return <li key={index}>{String(raw)}</li>;
              const item = raw as Correction;
              return (
                <li key={index}>
                  <small>{item.title ?? item.kind}</small>
                  <BeforeAfter before={item.originalText} after={item.revisedText} />
                  {item.reasonKo ? <p>{item.reasonKo}</p> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <TextBlock label="모범 답안" text={attempt.modelAnswer} lang="en" />
      <TextBlock label="다시쓰기 과제" text={attempt.rewriteChallenge} />
    </section>
  );
}
