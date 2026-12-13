import { createReviewEvidence } from "../expression-review";
import { captureRelationshipWriter } from "../npc-relationship-cache";
import type { DialogueNpcId } from "../npc-dialogue";
import type {
  ReviewContext, NpcRevisitGreeting, NpcLaroopChance, NpcGiftCandidate, NpcGiftCandidatesResponse, NpcGiftReplyResponse, NpcMissionReplyResponse, NpcMissionSession, NpcNeighborGift, NpcWordLookupRequest, NpcWordLookupResponse, Wardrobe
} from "../types";
import { SERVER_LAYOUT_LIMITS, parseLobbyLayoutPayload } from "../lobby3d/lobby-layout-payload";
import { readFurnitureBuffBonus } from "../loop-points";
import { NPC_MOOD_UX_HEADERS, readReconciliation, readRelationshipTone } from "../npc-mood";
import { npcVisitQuery, type NpcVisitContext } from "../npc-visit-context";
import { apiFetch, parseApiError } from "./http";
import { currentHomeReadOwner } from "./home-read-cache";
import { replaceExpressions } from "../saved-expression-cache";
import { weeklyWritingChanged } from "../weekly-letter-activity";

/** 오늘의 이웃 대화를 불러온다. visit(날씨·시간대·장소·활동)는 선택이며, 서버가 오늘 대화를 처음 만들 때만 오프닝에 반영한다. */
export async function getTodayNpcMission(npcId: DialogueNpcId, visit?: NpcVisitContext | null): Promise<NpcMissionSession> {
  const remember = captureRelationshipWriter();
  const response = await apiFetch(`/api/npc-missions/${npcId}/today${npcVisitQuery(visit)}`, { headers: NPC_MOOD_UX_HEADERS });
  if (!response.ok) throw await parseApiError(response, "오늘의 이웃 미션을 불러오지 못했어요.");
  const session = readSession(await response.json());
  remember(npcId, session);
  return session;
}

/**
 * 답장 한 번의 시도 정보. 같은 시도를 다시 보낼 때는 sessionId·requestId(UUID)를 그대로 보내야 서버가 중복 처리하지 않는다.
 * mode "repair"는 사과 전용 재방문의 입력이다(서버가 현재 관계로 다시 검증한다). 없으면 일반 답장이다.
 */
export type NpcReplyAttempt = { sessionId?: number; requestId?: string; mode?: "repair"; reviewContext?: ReviewContext; revisit?: NpcRevisitGreeting };

export async function replyNpcMission(npcId: DialogueNpcId, message: string, attempt?: NpcReplyAttempt): Promise<NpcMissionReplyResponse> {
  const owner = currentHomeReadOwner();
  const remember = captureRelationshipWriter();
  const response = await apiFetch(`/api/npc-missions/${npcId}/today/reply`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...NPC_MOOD_UX_HEADERS },
    body: JSON.stringify({
      message,
      reviewContext: attempt?.reviewContext ?? createReviewEvidence().context(),
      ...(attempt?.mode && { mode: attempt.mode }),
      ...(attempt?.revisit && { revisit: attempt.revisit }),
      ...(attempt?.requestId && { requestId: attempt.requestId }),
      ...(attempt?.sessionId !== undefined && { sessionId: attempt.sessionId })
    })
  });
  if (!response.ok) throw await parseApiError(response, "답장을 받지 못했어요. 잠시 후 다시 보내 주세요.");
  const reply = readNpcMissionReply(await response.json());
  remember(npcId, reply.session);
  weeklyWritingChanged();
  // 이웃 답장에는 일치한 저장 표현 전체가 없다. 다음 목록 조회까지 이전 후보를 거둔다.
  replaceExpressions(owner, []);
  return reply;
}

/** 이웃이 먼저 건넨 아이템 한 개를 읽는다. 종류·id·이름이 없거나 모양이 다르면 null(수령 안내를 내지 않는다). 옛 서버 응답에는 없다. */
export function readNpcNeighborGift(value: unknown): NpcNeighborGift | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const text = (field: unknown) => (typeof field === "string" ? field.trim() : "");
  if ((item.kind !== "wearable" && item.kind !== "furniture") || !text(item.itemId) || !text(item.nameKo)) return null;
  return {
    kind: item.kind, itemType: text(item.itemType), itemId: text(item.itemId), nameKo: text(item.nameKo), nameEn: text(item.nameEn),
    ...("messageEn" in item && { messageEn: text(item.messageEn) || null }),
    ...("messageKo" in item && { messageKo: text(item.messageKo) || null })
  };
}

/**
 * 답장 응답을 읽는다. neighborGift·wardrobe·layout은 옛 서버 응답에 없으므로 모양이 다르면 null로 둔다.
 * 선물은 이미 서버에서 지급됐으므로 배치·옷장 모양이 깨져 있어도 답장 자체를 오류로 만들지 않는다(로비는 다음에 서버에서 다시 받는다).
 */
function readNpcMissionReply(payload: unknown): NpcMissionReplyResponse {
  const reply = payload as NpcMissionReplyResponse & { wardrobe?: unknown; layout?: unknown; neighborGift?: unknown };
  const result: NpcMissionReplyResponse = { ...reply, session: readSession(reply.session) };
  // 가구 버프 보너스(미션은 loopReward, 실전 연습은 bonusReward): 양의 정수만 남기고 그 밖은 키를 지운다(옛 서버 응답엔 원래 없다)
  for (const key of ["loopReward", "bonusReward"] as const) {
    const reward = reply[key];
    if (reward && typeof reward === "object" && "furnitureBuffBonus" in reward) {
      const { furnitureBuffBonus, ...rest } = reward;
      const bonus = readFurnitureBuffBonus(furnitureBuffBonus);
      result[key] = bonus === undefined ? rest : { ...rest, furnitureBuffBonus: bonus };
    }
  }
  // 옛 서버 응답에는 세 필드가 없다. 없으면 필드도 두지 않는다
  if ("neighborGift" in reply) result.neighborGift = readNpcNeighborGift(reply.neighborGift);
  if ("wardrobe" in reply) {
    result.wardrobe = reply.wardrobe && typeof reply.wardrobe === "object" && !Array.isArray(reply.wardrobe) ? (reply.wardrobe as Wardrobe) : null;
  }
  if ("layout" in reply) result.layout = reply.layout == null ? null : parseLobbyLayoutPayload(reply.layout, SERVER_LAYOUT_LIMITS);
  return result;
}

function isGiftCandidate(value: unknown): value is NpcGiftCandidate {
  const item = value as Partial<NpcGiftCandidate> | null;
  return Boolean(item) && (item?.kind === "wearable" || item?.kind === "furniture")
    && typeof item.itemId === "string" && item.itemId !== "" && typeof item.nameKo === "string" && item.nameKo !== "";
}

/** 이웃에게 건넬 수 있는 보관 중인 옷·가구 목록. 오늘 이미 선물했으면 giftGivenToday가 true다. */
export async function getNpcGiftCandidates(npcId: DialogueNpcId): Promise<NpcGiftCandidatesResponse> {
  const response = await apiFetch(`/api/npc-missions/${npcId}/gift-candidates`);
  if (!response.ok) throw await parseApiError(response, "건넬 수 있는 것을 불러오지 못했어요.");
  const value = await response.json();
  return {
    giftGivenToday: value?.giftGivenToday === true,
    candidates: (Array.isArray(value?.candidates) ? value.candidates : []).filter(isGiftCandidate)
  };
}

/** 보관 중인 옷이나 가구 하나를 이웃에게 건넨다(하루 한 번). 오늘 이미 건넸으면 409, 건넬 수 없는 것이면 400이다. */
export async function submitNpcGift(npcId: DialogueNpcId, gift: { kind: "wearable" | "furniture"; itemId: string }): Promise<NpcGiftReplyResponse> {
  const remember = captureRelationshipWriter();
  const response = await apiFetch(`/api/npc-missions/${npcId}/today/gift`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: gift.kind, itemId: gift.itemId })
  });
  if (!response.ok) throw await parseApiError(response, "선물을 건네지 못했어요. 잠시 후 다시 해 주세요.");
  const payload = await response.json();
  // 서버 배치(version·빈 stored·앱이 모르는 새 가구 종류)는 로비가 쓰는 모양으로 정규화한다.
  // 선물은 이미 서버에서 소모됐으므로 배치 모양이 깨져 있어도 오류로 만들지 않고 null(로비는 다음에 서버에서 다시 받는다)로 넘긴다.
  const session = readSession(payload.session);
  remember(npcId, session);
  return { ...payload, session, layout: payload?.layout == null ? null : parseLobbyLayoutPayload(payload.layout, SERVER_LAYOUT_LIMITS) };
}

export async function getNpcMissionRecords(limit = 30): Promise<NpcMissionSession[]> {
  const response = await apiFetch(`/api/npc-missions/records?limit=${limit}`);
  if (!response.ok) throw await parseApiError(response, "이웃 대화 기록을 불러오지 못했어요.");
  return (await response.json() as NpcMissionSession[]).map(readSession);
}

function readChance(value: unknown): NpcLaroopChance | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Partial<NpcLaroopChance>;
  const validChips = (chips: unknown) => Array.isArray(chips) && chips.length > 0 &&
    chips.every(chip => typeof chip?.phrase === "string" && typeof chip.meaningKo === "string");
  if (!Number.isInteger(data.turnIndex) || typeof data.coachLineKo !== "string" ||
      !validChips(data.frames) || !validChips(data.phrases)) return null;
  return data as NpcLaroopChance;
}

/** 마이너스 관계 필드를 읽는다. 모르는 tone·깨진 reconciliation은 키를 지워 평소 표시로 돌린다(옛 서버 응답에는 원래 없다) */
function readMoodFields(session: NpcMissionSession): NpcMissionSession {
  const { relationshipTone, relationshipImpressionKo, reconciliation, ...rest } = session;
  const tone = readRelationshipTone(relationshipTone);
  const impression = typeof relationshipImpressionKo === "string" ? relationshipImpressionKo.trim() : "";
  const recon = readReconciliation(reconciliation);
  return {
    ...rest,
    ...(tone && { relationshipTone: tone }),
    ...(impression && { relationshipImpressionKo: impression }),
    ...(recon && { reconciliation: recon })
  };
}

/** 타깃 표현 뜻 맵을 읽는다. 객체가 아니면 키를 지우고, 비었거나 문자열이 아닌 값은 뺀다(옛 서버 응답에는 원래 없다) */
function readTargetExpressionMeanings(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const meanings: Record<string, string> = {};
  for (const [expression, meaning] of Object.entries(value)) {
    if (typeof meaning === "string" && expression.trim() && meaning.trim()) meanings[expression] = meaning.trim();
  }
  return meanings;
}

function readSession(session: NpcMissionSession): NpcMissionSession {
  const { targetExpressionMeanings, ...rest } = session;
  const meanings = readTargetExpressionMeanings(targetExpressionMeanings);
  return {
    ...readMoodFields(rest),
    turns: (session.turns ?? []).map(turn => "neighborGift" in turn ? { ...turn, neighborGift: readNpcNeighborGift(turn.neighborGift) } : turn),
    ...("conversationEnded" in session && { conversationEnded: session.conversationEnded === true }),
    ...("laroopChance" in session && { laroopChance: readChance(session.laroopChance) }),
    ...(meanings && { targetExpressionMeanings: meanings })
  };
}

export async function requestNpcLaroopChance(npcId: DialogueNpcId, koreanIdea: string,
  revisit?: NpcRevisitGreeting): Promise<NpcLaroopChance> {
  const response = await apiFetch(`/api/npc-missions/${npcId}/today/laroop-chance`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ koreanIdea: koreanIdea.trim().slice(0, 200), ...(revisit && { revisit }) })
  });
  if (!response.ok) throw await parseApiError(response, "라룹이의 귀띔을 받지 못했어요.");
  const chance = readChance(await response.json());
  if (!chance) throw new Error("라룹이의 귀띔을 읽을 수 없어요.");
  return chance;
}

// 단어 풀이는 앱을 켠 동안 같은 (단어, 문장)이면 다시 묻지 않는다. 진행 중인 요청도 함께 쓰고, 실패한 요청은 남기지 않는다
const wordLookups = new Map<string, Promise<NpcWordLookupResponse>>();

/** 테스트용: 단어 풀이 캐시를 비운다 */
export function resetNpcWordLookupCache() {
  wordLookups.clear();
}

const lookupKeyPart = (value: string) => value.replace(/\u2019/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/** 이웃 대사 속 단어의 문맥 풀이(뜻·예문). */
export function lookupNpcWord(request: NpcWordLookupRequest): Promise<NpcWordLookupResponse> {
  const body = {
    word: request.word.trim().slice(0, 40),
    sentenceEn: request.sentenceEn.trim().slice(0, 500),
    sentenceKo: request.sentenceKo?.trim().slice(0, 500) || null
  };
  const key = JSON.stringify([lookupKeyPart(body.word), lookupKeyPart(body.sentenceEn)]);
  const cached = wordLookups.get(key);
  if (cached) return cached;
  const result: Promise<NpcWordLookupResponse> = requestNpcWord(body).catch((cause) => {
    if (wordLookups.get(key) === result) wordLookups.delete(key);
    throw cause;
  });
  wordLookups.set(key, result);
  return result;
}

async function requestNpcWord(body: NpcWordLookupRequest): Promise<NpcWordLookupResponse> {
  const response = await apiFetch("/api/npc-missions/word-lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw await parseApiError(response, "잠시 단어 풀이를 불러오지 못했어요. 다시 눌러 주세요.");
  const value = await response.json() as Partial<NpcWordLookupResponse> | null;
  const text = (field: unknown) => {
    if (typeof field !== "string" || !field.trim()) throw new Error("단어 풀이를 읽을 수 없어요.");
    return field.trim();
  };
  return {
    expression: text(value?.expression),
    partOfSpeechKo: text(value?.partOfSpeechKo),
    meaningKo: text(value?.meaningKo),
    exampleEn: text(value?.exampleEn),
    exampleKo: text(value?.exampleKo)
  };
}
