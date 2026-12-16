import { api } from "../../api";
import type { NowReviewItem } from "../../api/types";
import { ClientPlatformBadge } from "../../components/badges";
import { Badge, Card, DateRangeFilter, EmptyState, ErrorNotice, Loading, Pagination, StatTile, TextBlock } from "../../components/ui";
import { formatCount, formatDateTime, formatRate, parseJson } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { CoachCountBadge, CoachQuestionsSection } from "./CoachQuestionsSection";
import { learnerName, SearchBox, SelectFilter, useReviewFilters } from "./filters";
import { diffWords, keepsSomeWord } from "./diff";
import { NowReflectionsView } from "./NowReflectionsView";
import { DiffLine, PhraseChips, RawJson } from "./parts";

export function NowReviews() {
  const { get, update } = useReviewFilters();
  const view = get("view") === "reflections" ? "reflections" : "entries";

  return (
    <>
      <div className="segmented" role="group" aria-label="지금 영어로 보기">
        {(
          [
            ["entries", "한 줄 기록"],
            ["reflections", "AI 회고"]
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => update({ view: value === "reflections" ? value : "", query: "", polished: "" })}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "reflections" ? <NowReflectionsView /> : <NowEntries />}
    </>
  );
}

function NowEntries() {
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

/** 모바일 now-helpers.hasUsefulCoachSuggestion: 대소문자·공백·끝 문장부호만 다르면 제안이 아니다. */
function normalizeSuggestion(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase().replace(/[.!?]+$/g, "").trim();
}

function hasUsefulCoachSuggestion(original: string, suggestion: string) {
  const normalized = normalizeSuggestion(suggestion);
  return Boolean(normalized) && normalized !== normalizeSuggestion(original);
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
  const before = item.polishedFromText;

  return (
    <details className="card expandable">
      <summary>
        <span className="badges">
          <Badge tone={polished ? "good" : "neutral"}>{polished ? "다듬음" : "원문"}</Badge>
          {coach ? <Badge tone="info">코치 피드백</Badge> : null}
          <ClientPlatformBadge platform={item.clientPlatform} />
          <CoachCountBadge count={item.coachQuestionCount} />
        </span>
        <strong lang="en">{item.text}</strong>
        <small>
          {learnerName(item)} · {formatDateTime(item.createdAt)}
        </small>
      </summary>
      {before ? <PolishedComparison before={before} after={item.text} /> : <TextBlock label="원문" text={item.text} lang="en" />}
      {coach ? <CoachCard text={item.text} coach={coach} /> : <p className="muted">저장된 코치 피드백이 없어요.</p>}
      <CoachQuestionsSection items={item.coachInteractions} />
    </details>
  );
}

function PolishedComparison({ before, after }: { before: string; after: string }) {
  const diff = before === after ? null : diffWords(before, after);
  return (
    <section className="feedback-section" aria-label="다듬은 문장">
      <h4>다듬은 문장</h4>
      <DiffLine label="수정 전" parts={diff?.before ?? [{ text: before, changed: false }]} mark="del" />
      <DiffLine label="수정 후" parts={diff?.after ?? [{ text: after, changed: false }]} mark="ins" />
    </section>
  );
}

/** 모바일 "방금 문장 AI 코치" 카드와 같은 규칙. 숨기는 값은 아래 접이식에 둔다. */
function CoachCard({ text, coach }: { text: string; coach: CoachFeedback }) {
  const suggestion = coach.suggestionEn ?? "";
  const useful = hasUsefulCoachSuggestion(text, suggestion);
  const diff = useful ? diffWords(text, suggestion) : null;
  const partial = diff && keepsSomeWord(diff.after) ? diff : null;
  const fullExpression = Boolean(coach.expression && coach.expressionMeaningKo && coach.expressionExampleEn);

  return (
    <>
      <section className="feedback-section" aria-label="방금 문장 AI 코치">
        <h4>방금 문장 AI 코치</h4>
        <p className="diff" lang="en">
          {partial
            ? partial.before.map((part, index) => (part.changed ? <del key={index}>{part.text}</del> : <span key={index}>{part.text}</span>))
            : text}
        </p>
        {coach.headlineKo ? <p className="fb-headline">{coach.headlineKo}</p> : null}
        {coach.praiseKo ? <p>{coach.praiseKo}</p> : null}
        {useful ? (
          <div className="fb-card fb-ready">
            <DiffLine
              label={coach.suggestionKind === "FIX" ? "이렇게 고쳐 보세요" : "이렇게도 말해요"}
              parts={partial?.after ?? [{ text: suggestion, changed: false }]}
              mark="ins"
            />
            {coach.suggestionTranslationKo ? <p className="muted">{coach.suggestionTranslationKo}</p> : null}
          </div>
        ) : null}
        {useful ? <TextBlock label="왜 이렇게 말하나요" text={coach.suggestionKo} /> : null}
        <TextBlock label="살 더 붙여보기" text={coach.nextQuestionKo} />
        {fullExpression ? (
          <PhraseChips
            label="표현"
            phrases={[{ phrase: coach.expression!, meaningKo: coach.expressionMeaningKo!, example: coach.expressionExampleEn! }]}
          />
        ) : null}
      </section>
      <details className="raw-json backend-only">
        <summary>모바일 미노출 원본 / JSON</summary>
        <div className="fb-body">
          {useful ? null : (
            <>
              <TextBlock label="숨긴 제안 문장" text={coach.suggestionEn} lang="en" />
              <TextBlock label="숨긴 제안 뜻" text={coach.suggestionTranslationKo} />
              <TextBlock label="숨긴 설명" text={coach.suggestionKo} />
            </>
          )}
          {fullExpression ? null : (
            <>
              <TextBlock label="불완전 표현" text={coach.expression} lang="en" />
              <TextBlock label="불완전 표현 뜻" text={coach.expressionMeaningKo} />
              <TextBlock label="불완전 표현 예문" text={coach.expressionExampleEn} lang="en" />
            </>
          )}
          <RawJson value={coach} />
        </div>
      </details>
    </>
  );
}
