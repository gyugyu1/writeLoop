import { AlertTriangle, CheckCircle2, CircleDot, Clock, Monitor, Smartphone, XCircle } from "lucide-react";
import type { ClientPlatform } from "../api/types";
import { Badge } from "./ui";

export const PLATFORM_LABELS: Record<ClientPlatform, string> = {
  IOS_APP: "iOS 앱",
  ANDROID_APP: "Android 앱",
  WEB_MOBILE: "모바일 웹",
  WEB_DESKTOP: "데스크톱 웹",
  UNKNOWN: "기타",
  UNRECORDED: "기록 전"
};

/** 서버가 새 값을 보내도 화면에 코드가 드러나지 않게 "기타"로 묶는다. */
export function platformLabel(platform: string): string {
  return PLATFORM_LABELS[platform as ClientPlatform] ?? PLATFORM_LABELS.UNKNOWN;
}

/** 기기 기록이 없는 데이터에는 배지를 붙이지 않는다. */
export function ClientPlatformBadge({ platform }: { platform: string | null | undefined }) {
  if (!platform || platform === "UNRECORDED") return null;
  const Icon = platform === "WEB_DESKTOP" ? Monitor : Smartphone;
  return (
    <Badge icon={platform === "UNKNOWN" ? undefined : <Icon size={14} aria-hidden />}>{platformLabel(platform)}</Badge>
  );
}

export const MISSION_LABELS: Record<string, string> = {
  RESOLVED: "미션 이행",
  PARTIAL: "일부 이행",
  UNRESOLVED: "미이행"
};

export function MissionBadge({
  status,
  appliedCount,
  totalCount
}: {
  status: string | null | undefined;
  appliedCount?: number | null;
  totalCount?: number | null;
}) {
  if (!status) return <Badge>미션 판정 없음</Badge>;
  const count = totalCount ? ` ${appliedCount ?? 0}/${totalCount}` : "";
  const icon =
    status === "RESOLVED" ? (
      <CheckCircle2 size={14} aria-hidden />
    ) : status === "PARTIAL" ? (
      <AlertTriangle size={14} aria-hidden />
    ) : (
      <XCircle size={14} aria-hidden />
    );
  const tone = status === "RESOLVED" ? "good" : status === "PARTIAL" ? "warning" : "critical";
  return (
    <Badge tone={tone} icon={icon}>
      {(MISSION_LABELS[status] ?? status) + count}
    </Badge>
  );
}

const SESSION_LABELS: Record<string, string> = {
  IN_PROGRESS: "진행 중",
  READY_TO_FINISH: "완료 대기",
  COMPLETED: "완료"
};

export function SessionStatusBadge({ status, completionType }: { status: string; completionType?: string | null }) {
  const done = status === "COMPLETED";
  const soft = done && completionType?.toUpperCase().includes("SOFT");
  return (
    <Badge
      tone={done ? "info" : "neutral"}
      icon={done ? <CircleDot size={14} aria-hidden /> : <Clock size={14} aria-hidden />}
    >
      {(SESSION_LABELS[status] ?? status) + (soft ? " (가벼운 완료)" : "")}
    </Badge>
  );
}

export function IssueBadges({ contract, diagnosis }: { contract: boolean; diagnosis: boolean }) {
  return (
    <>
      {contract ? (
        <Badge tone="warning" icon={<AlertTriangle size={14} aria-hidden />}>
          계약 위반
        </Badge>
      ) : null}
      {diagnosis ? (
        <Badge tone="critical" icon={<XCircle size={14} aria-hidden />}>
          진단 실패
        </Badge>
      ) : null}
    </>
  );
}
