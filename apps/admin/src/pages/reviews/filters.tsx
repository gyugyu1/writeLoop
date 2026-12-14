import { Search } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Learner } from "../../api/types";
import { lastDays } from "../../lib/format";

/** 검수 목록의 조건은 주소에 둔다. 상세를 보고 돌아와도 그대로다. */
export function useReviewFilters() {
  const [params, setParams] = useSearchParams();
  const fallback = lastDays(14);
  const range = { from: params.get("from") || fallback.from, to: params.get("to") || fallback.to };
  const page = Math.max(0, Number(params.get("page")) || 0);

  const update = (patch: Record<string, string>) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        // 조건이 바뀌면 첫 쪽부터 다시 본다.
        next.delete("page");
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true }
    );
  };

  return {
    range,
    page,
    get: (key: string, defaultValue = "") => params.get(key) ?? defaultValue,
    update,
    search: params.toString()
  };
}

export function SearchBox({
  value,
  placeholder,
  onSearch
}: {
  value: string;
  placeholder: string;
  onSearch: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(draft.trim());
  };

  return (
    <form className="search-box" role="search" onSubmit={submit}>
      <input
        type="search"
        aria-label="검색어"
        placeholder={placeholder}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <button type="submit" className="button">
        <Search size={16} aria-hidden />
        검색
      </button>
    </form>
  );
}

export function SelectFilter({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <label className="inline-field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}

export function learnerName({ userId, userDisplayName, userEmail, guestId }: Learner): string {
  if (userDisplayName || userEmail) return [userDisplayName, userEmail].filter(Boolean).join(" · ");
  if (userId !== null && userId !== undefined) return `회원 #${userId}`;
  return guestId ? `비회원 ${guestId.slice(0, 8)}` : "비회원";
}
