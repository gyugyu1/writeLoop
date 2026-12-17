import { AlertCircle, CheckCircle2, CircleDashed, Inbox, XCircle } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { type DateRange, lastDays, rangeError, singleDay } from "../lib/format";

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions}
    </header>
  );
}

export function Card({
  title,
  description,
  actions,
  children
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card" aria-label={title}>
      {title || actions ? (
        <div className="card-header">
          <div>
            {title ? <h2>{title}</h2> : null}
            {description ? <p className="muted">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function StatTile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat" role="group" aria-label={label}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {sub ? <span className="stat-sub">{sub}</span> : null}
    </div>
  );
}

export function Loading({ label = "불러오는 중이에요." }: { label?: string }) {
  return (
    <p className="loading" role="status">
      <CircleDashed size={16} aria-hidden /> {label}
    </p>
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="notice notice-error" role="alert">
      <AlertCircle size={18} aria-hidden />
      <span>{message}</span>
      {onRetry ? (
        <button type="button" className="button small" onClick={onRetry}>
          다시 시도
        </button>
      ) : null}
    </div>
  );
}

export function Notice({ tone, children }: { tone: "success" | "error"; children: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {tone === "error" ? <XCircle size={18} aria-hidden /> : <CheckCircle2 size={18} aria-hidden />}
      <span>{children}</span>
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={22} aria-hidden />
      <p>{children}</p>
    </div>
  );
}

export type Tone = "neutral" | "info" | "good" | "warning" | "critical";

export function Badge({ tone = "neutral", icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`badge badge-${tone}`}>
      {icon}
      {children}
    </span>
  );
}

export function Tabs<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className="tab"
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined ? <span className="tab-count">{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Pagination({
  page,
  size,
  totalCount,
  hasNext,
  onChange
}: {
  page: number;
  size: number;
  totalCount: number;
  hasNext: boolean;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(totalCount / Math.max(1, size)));
  return (
    <nav className="pagination" aria-label="페이지 이동">
      <button type="button" className="button" disabled={page <= 0} onClick={() => onChange(page - 1)}>
        이전
      </button>
      <span>
        {page + 1} / {pages} 쪽 · 총 {totalCount.toLocaleString("ko-KR")}건
      </span>
      <button type="button" className="button" disabled={!hasNext} onClick={() => onChange(page + 1)}>
        다음
      </button>
    </nav>
  );
}

const PRESETS = [
  { label: "오늘", range: () => singleDay(0) },
  { label: "어제", range: () => singleDay(-1) },
  ...[7, 14, 30].map((days) => ({ label: `${days}일`, range: () => lastDays(days) }))
];

/** 오늘/어제/7/14/30일 프리셋과 직접 고른 날짜. 직접 고른 날짜는 "적용"을 눌러야 반영한다. */
export function DateRangeFilter({ value, onChange }: { value: DateRange; onChange: (range: DateRange) => void }) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft(value);
    setError("");
  }, [value.from, value.to]);

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const message = rangeError(draft);
    setError(message ?? "");
    if (!message) onChange(draft);
  };

  return (
    <form className="range-filter" onSubmit={apply}>
      <div className="segmented" role="group" aria-label="기간">
        {PRESETS.map(({ label, range }) => {
          const preset = range();
          return (
            <button
              key={label}
              type="button"
              aria-pressed={preset.from === value.from && preset.to === value.to}
              onClick={() => {
                // 이미 고른 프리셋을 다시 눌러도 고치던 입력 칸을 되돌린다.
                setDraft(preset);
                setError("");
                onChange(preset);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <label className="inline-field">
        <span>시작일</span>
        <input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
      </label>
      <label className="inline-field">
        <span>종료일</span>
        <input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
      </label>
      <button type="submit" className="button">
        적용
      </button>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function TextBlock({ label, text, lang }: { label: string; text: string | null | undefined; lang?: string }) {
  if (!text) return null;
  return (
    <div className="text-block">
      <span className="text-label">{label}</span>
      <p lang={lang}>{text}</p>
    </div>
  );
}
