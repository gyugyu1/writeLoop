// 지금 영어로 AI 회고 검수. 모바일 YesterdayReflectionCard의 순서·문구를 따른다.
import { api } from "../../api";
import type { NowReflectionItem } from "../../api/types";
import { Badge, Card, DateRangeFilter, EmptyState, ErrorNotice, Loading, Pagination, StatTile, TextBlock } from "../../components/ui";
import { formatCount, formatDateTime } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { asArray, asObject, text, textList } from "./feedbackModel";
import { learnerName, SearchBox, useReviewFilters } from "./filters";
import { PhraseChips } from "./parts";

export function NowReflectionsView() {
  const { range, page, get, update } = useReviewFilters();
  const query = get("query");
  const reflections = useResource([range.from, range.to, query, page].join("|"), () =>
    api.reviewNowReflections({ ...range, query, page, size: 20 })
  );
  const data = reflections.data;

  return (
    <>
      <DateRangeFilter value={range} onChange={(next) => update({ from: next.from, to: next.to })} />
      <div className="filter-row">
        <SearchBox value={query} placeholder="검색" onSearch={(value) => update({ query: value })} />
      </div>
      {reflections.error ? <ErrorNotice message={reflections.error} onRetry={() => void reflections.reload()} /> : null}
      {reflections.loading ? <Loading /> : null}
      {data ? (
        <>
          <Card title="AI 회고 요약">
            <div className="stat-grid compact">
              <StatTile label="회고" value={formatCount(data.summary.totalReflections)} />
              <StatTile label="회고에 담긴 문장" value={formatCount(data.summary.totalCoveredEntries)} />
              <StatTile
                label="회고당 평균 문장"
                value={
                  data.summary.avgEntriesPerReflection === null
                    ? "-"
                    : Math.round(data.summary.avgEntriesPerReflection * 10) / 10
                }
              />
            </div>
          </Card>
          {data.items.length === 0 ? (
            <EmptyState>조건에 맞는 회고가 없어요.</EmptyState>
          ) : (
            <ul className="item-list">
              {data.items.map((item) => (
                <li key={item.id}>
                  <ReflectionItem item={item} />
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

function ReflectionItem({ item }: { item: NowReflectionItem }) {
  const highlights = textList(item.highlightsKo);
  const expressions = asArray(item.expressions).flatMap((raw) => {
    const value = asObject(raw);
    const phrase = text(value?.expression);
    return value && phrase
      ? [{
          phrase,
          meaningKo: [text(value.meaningKo), text(value.usageTip)].filter(Boolean).join(" · "),
          example: text(value.example)
        }]
      : [];
  });
  const entries = [...(item.entries ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <details className="card expandable">
      <summary>
        <span className="badges">
          <Badge tone="info">AI 회고</Badge>
          <Badge>{item.entryCount}개 문장</Badge>
        </span>
        <strong>{item.headlineKo || "AI 회고"}</strong>
        <small>
          {learnerName(item)} · {item.reflectionDate}
        </small>
      </summary>
      <div className="feedback">
        {item.summaryKo ? <p>{item.summaryKo}</p> : null}
        {highlights.length ? (
          <div className="text-block">
            <span className="text-label">잘 남긴 점</span>
            <ol>
              {highlights.map((highlight, index) => (
                <li key={index}>{highlight}</li>
              ))}
            </ol>
          </div>
        ) : null}
        <TextBlock label="오늘의 흐름" text={item.patternKo} />
        <TextBlock label="가볍게 다듬기" text={item.gentleCorrectionKo} />
        {item.nextActionKo ? (
          <div className="text-block">
            <span className="text-label">다음에 살 붙여보기</span>
            <p>{item.nextActionKo}</p>
            {item.nextActionExampleEn ? <p lang="en">{item.nextActionExampleEn}</p> : null}
          </div>
        ) : null}
        <PhraseChips label="다음에 써먹을 표현" phrases={expressions} />
        {item.closingKo ? <p>{item.closingKo}</p> : null}
        {entries.length ? (
          <div className="text-block">
            <span className="text-label">남긴 문장</span>
            <ul>
              {entries.map((entry) => (
                <li key={entry.id}>
                  <small className="muted">{formatDateTime(entry.createdAt)}</small>
                  <p lang="en">{entry.text}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </details>
  );
}
