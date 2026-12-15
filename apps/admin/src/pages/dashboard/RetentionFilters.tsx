import { type FormEvent, useEffect, useState } from "react";
import type { RetentionGranularity, RetentionParams, RetentionPlatform, RetentionProvider } from "../../api/types";
import {
  GRANULARITY_OPTIONS,
  PLATFORM_OPTIONS,
  PROVIDER_OPTIONS,
  RETENTION_PRESETS,
  retentionRange,
  retentionRangeError
} from "./retentionOptions";

export function RetentionFilters({
  value,
  onChange
}: {
  value: RetentionParams;
  onChange: (next: RetentionParams) => void;
}) {
  const [draft, setDraft] = useState({ from: value.from, to: value.to });
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft({ from: value.from, to: value.to });
    setError("");
  }, [value.from, value.to]);

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const message = retentionRangeError(draft);
    setError(message ?? "");
    if (!message) onChange({ ...value, ...draft });
  };

  return (
    <div className="retention-filters">
      <form className="range-filter" onSubmit={apply}>
        <div className="segmented" role="group" aria-label="기간">
          {RETENTION_PRESETS.map((days) => {
            const preset = retentionRange(days);
            return (
              <button
                key={days}
                type="button"
                aria-pressed={preset.from === value.from && preset.to === value.to}
                onClick={() => onChange({ ...value, ...preset })}
              >
                {days}일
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
      <div className="retention-filter-row">
        <SegmentedFilter<RetentionGranularity>
          label="코호트 단위"
          options={GRANULARITY_OPTIONS}
          value={value.granularity}
          onChange={(granularity) => onChange({ ...value, granularity })}
        />
        <SegmentedFilter<RetentionProvider>
          label="가입 수단"
          options={PROVIDER_OPTIONS}
          value={value.provider}
          onChange={(provider) => onChange({ ...value, provider })}
        />
        <SegmentedFilter<RetentionPlatform>
          label="기기"
          options={PLATFORM_OPTIONS}
          value={value.platform}
          onChange={(platform) => onChange({ ...value, platform })}
        />
      </div>
    </div>
  );
}

function SegmentedFilter<T extends string>({
  label,
  options,
  value,
  onChange
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="retention-filter-group">
      <span className="retention-filter-label">{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
