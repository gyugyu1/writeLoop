import { useState } from "react";
import { api } from "../api";
import type { UserFeedbackItem, UserFeedbackStatus } from "../api/types";
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader, Pagination, Tabs, type Tone } from "../components/ui";
import { errorMessage, formatDateTime } from "../lib/format";
import { useResource } from "../lib/useResource";
import { useRefreshInboxBadge } from "../shell/AppShell";
import { learnerName, SearchBox, SelectFilter } from "./reviews/filters";

const STATUSES: { value: UserFeedbackStatus; label: string; tone: Tone }[] = [
  { value: "NEW", label: "새 제보", tone: "critical" },
  { value: "IN_REVIEW", label: "확인 중", tone: "warning" },
  { value: "RESOLVED", label: "해결", tone: "good" },
  { value: "ARCHIVED", label: "보관", tone: "neutral" }
];

const CATEGORIES: Record<string, string> = { BUG: "버그", IDEA: "아이디어", OTHER: "기타" };

export function InboxPage() {
  const [status, setStatus] = useState<"ALL" | UserFeedbackStatus>("ALL");
  const [category, setCategory] = useState("");
  const [platform, setPlatform] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const refreshBadge = useRefreshInboxBadge();

  const feedback = useResource([status, category, platform, query, page].join("|"), () =>
    api.userFeedback({ status: status === "ALL" ? "" : status, category, platform, query, page, size: 20 })
  );
  const data = feedback.data;

  const filter = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(0);
  };

  const saved = (item: UserFeedbackItem) => {
    feedback.setData((current) => ({
      ...current,
      items: current.items.map((row) => (row.id === item.id ? item : row))
    }));
    void feedback.reload();
    refreshBadge();
  };

  const counts = data?.counts;

  return (
    <>
      <PageHeader title="유저 의견·버그 제보함" />
      <Tabs
        label="처리 상태"
        value={status}
        onChange={filter(setStatus)}
        options={[
          { value: "ALL", label: "전체", count: counts?.total },
          { value: "NEW", label: "NEW", count: counts?.newCount },
          { value: "IN_REVIEW", label: "IN_REVIEW", count: counts?.inReviewCount },
          { value: "RESOLVED", label: "RESOLVED", count: counts?.resolvedCount },
          { value: "ARCHIVED", label: "ARCHIVED", count: counts?.archivedCount }
        ]}
      />
      <div className="filter-row">
        <SelectFilter
          label="분류"
          value={category}
          onChange={filter(setCategory)}
          options={[
            ["", "전체"],
            ["BUG", "BUG"],
            ["IDEA", "IDEA"],
            ["OTHER", "OTHER"]
          ]}
        />
        <SelectFilter
          label="플랫폼"
          value={platform}
          onChange={filter(setPlatform)}
          options={[
            ["", "전체"],
            ["ios", "iOS"],
            ["android", "Android"],
            ["web", "웹"]
          ]}
        />
        <SearchBox value={query} placeholder="검색" onSearch={filter(setQuery)} />
      </div>
      {feedback.error ? <ErrorNotice message={feedback.error} onRetry={() => void feedback.reload()} /> : null}
      {feedback.loading ? <Loading /> : null}
      {data ? (
        <>
          {data.items.length === 0 ? (
            <EmptyState>조건에 맞는 제보가 없어요.</EmptyState>
          ) : (
            <ul className="item-list inbox">
              {data.items.map((item) => (
                <li key={item.id}>
                  <FeedbackCard item={item} onSaved={saved} />
                </li>
              ))}
            </ul>
          )}
          <Pagination
            page={data.page}
            size={data.size}
            totalCount={data.totalCount}
            hasNext={data.hasNext}
            onChange={setPage}
          />
        </>
      ) : null}
    </>
  );
}

function FeedbackCard({ item, onSaved }: { item: UserFeedbackItem; onSaved: (item: UserFeedbackItem) => void }) {
  const [note, setNote] = useState(item.adminNote ?? "");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const current = STATUSES.find((entry) => entry.value === item.status);
  const tags: [string, string | null][] = [
    ["플랫폼", item.platform],
    ["기기", item.deviceModel],
    ["OS", item.osVersion],
    ["앱", item.appVersion],
    ["화면", item.sourceScreen],
    ["오류", item.errorCode]
  ];

  // 상태를 바꿀 때도 화면에 적힌 메모를 함께 저장해 입력을 잃지 않는다.
  const save = async (status: UserFeedbackStatus, message: string) => {
    setPending(true);
    setResult(null);
    try {
      const updated = await api.updateUserFeedback(item.id, { status, adminNote: note });
      setResult({ tone: "success", text: message });
      onSaved(updated);
    } catch (cause) {
      setResult({ tone: "error", text: errorMessage(cause, "저장하지 못했어요.") });
    } finally {
      setPending(false);
    }
  };

  return (
    <article className="card inbox-card" aria-label={`제보 ${item.id}`}>
      <div className="badges">
        <Badge tone={current?.tone}>{current?.label ?? item.status}</Badge>
        <Badge tone="info">{CATEGORIES[item.category] ?? item.category}</Badge>
        <span className="muted">{formatDateTime(item.createdAt)}</span>
      </div>
      <p className="message">{item.message}</p>
      <p className="muted">
        {learnerName(item)}
        {item.contactEmail ? ` · 연락처 ${item.contactEmail}` : ""}
      </p>
      <ul className="tags">
        {tags
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <li key={label}>
              <span>{label}</span> {value}
            </li>
          ))}
      </ul>
      <div className="segmented" role="group" aria-label="상태 변경">
        {STATUSES.map((entry) => (
          <button
            key={entry.value}
            type="button"
            aria-pressed={entry.value === item.status}
            disabled={pending || entry.value === item.status}
            onClick={() => void save(entry.value, `상태를 "${entry.label}"(으)로 바꿨어요.`)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span>관리자 메모</span>
        <textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <button
        type="button"
        className="button"
        disabled={pending || note === (item.adminNote ?? "")}
        onClick={() => void save(item.status, "메모를 저장했어요.")}
      >
        메모 저장
      </button>
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
    </article>
  );
}
