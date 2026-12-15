import { formatCount, formatRate } from "../../lib/format";

export interface BarRow {
  key: string;
  label: string;
  users: number;
  share: number | null;
  tone?: "warning" | "critical";
}

/** 인원 분포 막대 목록. 비율은 글자로도 항상 보여 준다. */
export function BarList({ rows, ariaLabel }: { rows: BarRow[]; ariaLabel: string }) {
  return (
    <ul className="platform-list retention-bars" aria-label={ariaLabel}>
      {rows.map((row) => (
        <li key={row.key} className={row.tone ? `retention-bar-${row.tone}` : undefined}>
          <span>
            <strong>{row.label}</strong>
          </span>
          <span className="platform-values">
            {formatCount(row.users)}명 · {formatRate(row.share)}
          </span>
          <div className="funnel-track" aria-hidden>
            <span style={{ width: `${Math.min(1, Math.max(0, row.share ?? 0)) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
