import { ApiError } from "./api/http";
import type { NpcGiftDecline, NpcReconciliation, NpcRelationshipTone, NpcSuggestedPhraseHint } from "./types";

/**
 * 이웃의 서운함·냉랭함(마이너스 기분)을 다루는 순수 함수 모음.
 * 기분 수치·단계명·게이지는 화면에 내지 않는다. 서버가 주는 tone 문자열과 대사만 읽고, 모르는 값은 평소로 본다.
 */

/** 새 앱이 today·reply에 보내는 선택 헤더. 서버는 이 헤더가 있을 때만 화해 정보(reconciliation)를 담는다 */
export const NPC_MOOD_UX_HEADERS: Record<string, string> = { "X-Npc-Mood-UX": "1" };

/** 선물 거절 응답의 오류 코드 */
export const NPC_GIFT_DECLINED_CODE = "NPC_GIFT_DECLINED";

/** 서버의 tone을 읽는다. reserved·distant가 아니면(평소·옛 서버·모르는 값) undefined */
export function readRelationshipTone(value: unknown): NpcRelationshipTone | undefined {
  return value === "reserved" || value === "distant" ? value : undefined;
}

/** 서운하거나 냉랭한 관계인지. tone이 없거나 모르는 값이면 평소다 */
export function isNpcMoodNegative(subject: { relationshipTone?: unknown } | null | undefined): boolean {
  return readRelationshipTone(subject?.relationshipTone) !== undefined;
}

function readHints(value: unknown): NpcSuggestedPhraseHint[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const hints: NpcSuggestedPhraseHint[] = [];
  for (const item of value) {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    const phraseEn = typeof record?.phraseEn === "string" ? record.phraseEn.trim() : "";
    if (!phraseEn || seen.has(phraseEn)) continue;
    seen.add(phraseEn);
    hints.push({ phraseEn, meaningKo: typeof record?.meaningKo === "string" ? record.meaningKo.trim() : "" });
  }
  return hints;
}

/** 서버의 reconciliation을 읽는다. 객체가 아니거나 only가 불리언이 아니면 undefined(평소 표시) */
export function readReconciliation(value: unknown): NpcReconciliation | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.only !== "boolean") return undefined;
  const text = (field: unknown) => (typeof field === "string" ? field.trim() : "");
  return { only: record.only, openingEn: text(record.openingEn), openingKo: text(record.openingKo), hints: readHints(record.hints) };
}

type MoodSession = { relationshipTone?: unknown; reconciliation?: NpcReconciliation | null } | null | undefined;

/** 일반 대화를 닫고 사과 입력만 여는 재방문인지 */
export function isNpcRepairOnly(session: MoodSession): boolean {
  return session?.reconciliation?.only === true;
}

/** 서버가 현재 기분에 맞춰 준 오프닝(영·한). 영어가 비면 null이라 호출한 쪽이 서버 대사를 쓰지 않는다 */
export function npcReconciliationOpening(session: MoodSession): { en: string; ko: string | null } | null {
  const reconciliation = session?.reconciliation;
  if (!reconciliation?.openingEn) return null;
  return { en: reconciliation.openingEn, ko: reconciliation.openingKo || null };
}

/** 사과용 '표현 힌트'(참고만 하는 영어 표현과 한국어 뜻). 없으면 빈 배열 */
export function npcApologyHints(session: MoodSession): NpcSuggestedPhraseHint[] {
  return session?.reconciliation?.hints ?? [];
}

/** 422 NPC_GIFT_DECLINED 오류에서 이웃의 거절 대사를 꺼낸다. 다른 오류이거나 대사가 비면 null */
export function readGiftDecline(cause: unknown): NpcGiftDecline | null {
  if (!(cause instanceof ApiError) || cause.status !== 422 || cause.code !== NPC_GIFT_DECLINED_CODE) return null;
  const text = (field: unknown) => (typeof field === "string" ? field.trim() : "");
  const replyEn = text(cause.body?.replyEn);
  if (!replyEn) return null;
  return { replyEn, replyKo: text(cause.body?.replyKo) || text(cause.message) };
}

/**
 * 서버가 한 줄을 주지 않았을 때 쓰는 마이너스 관계의 인상 한 줄(수첩·기록). 서버 대사가 있으면 그것이 먼저다.
 * 서운함은 친밀도가 낮으면 거리감, 높으면 아쉬움으로 가른다. 평소이면 null이라 기존 친밀도 문구를 쓴다.
 */
export function npcMoodImpression(tone: unknown, level: number): string | null {
  const known = readRelationshipTone(tone);
  if (known === "distant") return "인사를 받아도 먼저 자리를 떠요.";
  if (known === "reserved") return level >= 3 ? "늘 불러 주던 별명이 오늘은 들리지 않아요." : "말을 건네면 조금 거리를 둬요.";
  return null;
}

function randomHex(length: number) {
  let out = "";
  for (let i = 0; i < length; i += 1) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}

/**
 * 답장 한 번의 멱등 키(UUID v4). 서버가 같은 키를 다시 받으면 저장된 결과를 돌려주고 보상·전이를 다시 하지 않는다.
 * 런타임 crypto가 없으면(Hermes) expo-crypto를, 그것도 없으면 난수로 만든다.
 */
export function newNpcRequestId(): string {
  const runtime = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const direct = runtime?.randomUUID?.();
  if (direct) return direct;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoUuid = (require("expo-crypto") as { randomUUID?: () => string }).randomUUID?.();
    if (typeof expoUuid === "string" && expoUuid) return expoUuid;
  } catch {
    // 오래된 네이티브 빌드: 아래 난수 UUID로 대신한다
  }
  const variant = "89ab"[Math.floor(Math.random() * 4)];
  return `${randomHex(8)}-${randomHex(4)}-4${randomHex(3)}-${variant}${randomHex(3)}-${randomHex(12)}`;
}
