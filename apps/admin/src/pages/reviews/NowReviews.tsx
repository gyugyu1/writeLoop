import { api } from "../../api";
import type { NowReviewItem } from "../../api/types";
import { ClientPlatformBadge } from "../../components/badges";
import { Badge, Card, DateRangeFilter, EmptyState, ErrorNotice, Loading, Pagination, StatTile, TextBlock } from "../../components/ui";
import { formatCount, formatDateTime, formatRate, parseJson } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { learnerName, SearchBox, SelectFilter, useReviewFilters } from "./filters";
import { BeforeAfter, RawJson } from "./parts";

export function NowReviews() {
  const { range, page, get, update } = useReviewFilters();
  const polished = get("polished", "ALL");
  const query = get("query");
  const entries = useResource([range.from, range.to, polished, query, page].join("|"), () =>
    api.reviewNowInEnglish({ ...range, polished, query, page, size: 20 })
  );
  const data = entries.data;

  return (
    <>
      <DateRangeFilter value={range} onChange={(next) => update({ from: next.from, to: next.to })} />
      <div className="filter-row">
        <SelectFilter
          label="다듬기"
          value={polished}
          onChange={(value) => update({ polished: value })}
          options={[
            ["ALL", "전체"],
            ["YES", "다듬음"],
            ["NO", "안 다듬음"]
          ]}
        />
        <SearchBox value={query} placeholder="검색" onSearch={(value) => update({ query: value })} />
      </div>
      {entries.error ? <ErrorNotice message={entries.error} onRetry={() => void entries.reload()} /> : null}
      {entries.loading ? <Loading /> : null}
      {data ? (
        <>
          <Card title="다듬기 요약">
            <div className="stat-grid compact">
              <StatTile label="저장한 문장" value={formatCount(data.summary.totalEntries)} />
              <StatTile label="다듬은 문장" value={formatCount(data.summary.polishedEntries)} />
              <StatTile label="다듬기율" value={formatRate(data.summary.polishRate)} />
              <StatTile label="코치 피드백 받음" value={formatCount(data.summary.withCoachFeedbackCount)} />
            </div>
          </Card>
          {data.items.length === 0 ? (
            <EmptyState>조건에 맞는 문장이 없어요.</EmptyState>
          ) : (
            <ul className="item-list">
              {data.items.map((item) => (
                <li key={item.id}>
                  <NowItem item={item} />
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

type CoachFeedback = Partial<
  Record<
    | "originalText"
    | "headlineKo"
    | "praiseKo"
    | "suggestionEn"
    | "suggestionTranslationKo"
    | "suggestionKo"
    | "nextQuestionKo"
    | "expression"
    | "expressionMeaningKo"
    | "expressionExampleEn"
    | "suggestionKind",
    string
  >
>;

function NowItem({ item }: { item: NowReviewItem }) {
  const polished = Boolean(item.polishedFromEntryId || item.polishedFromText);
  const parsed = parseJson(item.coachFeedback);
  const coach = parsed && typeof parsed === "object" ? (parsed as CoachFeedback) : null;

  return (
    <details className="card expandable">
      <summary>
        <span className="badges">
          <Badge tone={polished ? "good" : "neutral"}>{polished ? "다듬음" : "원문"}</Badge>
          {coach ? <Badge tone="info">코치 피드백</Badge> : null}
          <ClientPlatformBadge platform={item.clientPlatform} />
        </span>
        <strong lang="en">{item.text}</strong>
        <small>
          {learnerName(item)} · {formatDateTime(item.createdAt)}
        </small>
      </summary>
      {item.polishedFromText ? (
        <div className="text-block">
          <span className="text-label">다듬기 전 → 후</span>
          <BeforeAfter before={item.polishedFromText} after={item.text} />
        </div>
      ) : (
        <TextBlock label="원문" text={item.text} lang="en" />
      )}
      {coach ? (
        <section className="feedback-section" aria-label="코치 피드백">
          <h4>{coach.headlineKo || "코치 피드백"}</h4>
          <TextBlock label="잘한 점" text={coach.praiseKo} />
          <div className="text-block">
            <span className="text-label">{coach.suggestionKind === "FIX" ? "고친 문장" : "제안 문장"}</span>
            <BeforeAfter before={coach.originalText} after={coach.suggestionEn} />
          </div>
          <TextBlock label="제안 뜻" text={coach.suggestionTranslationKo} />
          <TextBlock label="설명" text={coach.suggestionKo} />
          <TextBlock
            label="표현"
            text={[coach.expression, coach.expressionMeaningKo].filter(Boolean).join(" — ")}
          />
          <TextBlock label="표현 예문" text={coach.expressionExampleEn} lang="en" />
          <TextBlock label="이어지는 질문" text={coach.nextQuestionKo} />
          <RawJson value={coach} />
        </section>
      ) : (
        <p className="muted">저장된 코치 피드백이 없어요.</p>
      )}
    </details>
  );
}
