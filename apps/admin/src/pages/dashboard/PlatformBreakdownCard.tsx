import type { PlatformBreakdownItem } from "../../api/types";
import { PLATFORM_LABELS, platformLabel } from "../../components/badges";
import { Card, EmptyState } from "../../components/ui";
import { formatCount, formatRate } from "../../lib/format";

const ORDER = Object.keys(PLATFORM_LABELS);

/** 접속 기기별 작성 건수·활성 사용자·비율. 기록 전 데이터는 맨 아래에 구분해 둔다. */
export function PlatformBreakdownCard({ items }: { items: PlatformBreakdownItem[] | undefined }) {
  const rows = [...(items ?? [])].sort((a, b) => ORDER.indexOf(a.platform) - ORDER.indexOf(b.platform));

  return (
    <Card title="접속 기기 / 플랫폼" description="비율은 작성 건수 기준이에요.">
      {rows.length === 0 ? (
        <EmptyState>이 기간에 모인 접속 기기 기록이 없어요.</EmptyState>
      ) : (
        <ul className="platform-list">
          {rows.map((row) => {
            const unrecorded = row.platform === "UNRECORDED";
            return (
              <li key={row.platform} className={unrecorded ? "platform-unrecorded" : undefined}>
                <span>
                  <strong>{platformLabel(row.platform)}</strong>
                  {unrecorded ? <small className="muted"> 기기를 기록하기 전 데이터</small> : null}
                </span>
                <span className="platform-values">
                  작성 {formatCount(row.writings)}건 · 활성 {formatCount(row.activeUsers)}명 · {formatRate(row.share)}
                </span>
                <div className="funnel-track" aria-hidden>
                  <span style={{ width: `${Math.min(1, Math.max(0, row.share ?? 0)) * 100}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
