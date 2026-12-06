import type { NeighborId } from "../lobby3d/neighbor-house";
import type {
  NpcGiftCandidate, NpcGiftCandidatesResponse, NpcGiftReplyResponse, NpcMissionReplyResponse, NpcMissionSession, NpcSmalltalkReplyResponse
} from "../types";
import { SERVER_LAYOUT_LIMITS, parseLobbyLayoutPayload } from "../lobby3d/lobby-layout-payload";
import { npcVisitQuery, type NpcVisitContext } from "../npc-visit-context";
import { apiFetch, parseApiError } from "./http";

/** 오늘의 이웃 대화를 불러온다. visit(날씨·시간대·장소·활동)는 선택이며, 서버가 오늘 대화를 처음 만들 때만 오프닝에 반영한다. */
export async function getTodayNpcMission(npcId: NeighborId, visit?: NpcVisitContext | null): Promise<NpcMissionSession> {
  const response = await apiFetch(`/api/npc-missions/${npcId}/today${npcVisitQuery(visit)}`);
  if (!response.ok) throw await parseApiError(response, "오늘의 이웃 미션을 불러오지 못했어요.");
  return response.json();
}

export async function replyNpcMission(npcId: NeighborId, message: string): Promise<NpcMissionReplyResponse> {
  const response = await apiFetch(`/api/npc-missions/${npcId}/today/reply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message })
  });
  if (!response.ok) throw await parseApiError(response, "답장을 받지 못했어요. 잠시 후 다시 보내 주세요.");
  return response.json();
}

/** 영작 없이 고른 스몰톡 선택지를 보내고 이웃의 반응을 받는다. 같은 날 다시 보내도 서버가 저장된 반응을 안전하게 돌려준다. */
export async function submitNpcSmalltalk(npcId: NeighborId, choiceKey: string): Promise<NpcSmalltalkReplyResponse> {
  const response = await apiFetch(`/api/npc-missions/${npcId}/today/smalltalk`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ choiceKey })
  });
  if (!response.ok) throw await parseApiError(response, "이야기를 전하지 못했어요. 잠시 후 다시 해 주세요.");
  return response.json();
}

function isGiftCandidate(value: unknown): value is NpcGiftCandidate {
  const item = value as Partial<NpcGiftCandidate> | null;
  return Boolean(item) && (item?.kind === "wearable" || item?.kind === "furniture")
    && typeof item.itemId === "string" && item.itemId !== "" && typeof item.nameKo === "string" && item.nameKo !== "";
}

/** 이웃에게 건넬 수 있는 보관 중인 옷·가구 목록. 오늘 이미 선물했으면 giftGivenToday가 true다. */
export async function getNpcGiftCandidates(npcId: NeighborId): Promise<NpcGiftCandidatesResponse> {
  const response = await apiFetch(`/api/npc-missions/${npcId}/gift-candidates`);
  if (!response.ok) throw await parseApiError(response, "건넬 수 있는 것을 불러오지 못했어요.");
  const value = await response.json();
  return {
    giftGivenToday: value?.giftGivenToday === true,
    candidates: (Array.isArray(value?.candidates) ? value.candidates : []).filter(isGiftCandidate)
  };
}

/** 보관 중인 옷이나 가구 하나를 이웃에게 건넨다(하루 한 번). 오늘 이미 건넸으면 409, 건넬 수 없는 것이면 400이다. */
export async function submitNpcGift(npcId: NeighborId, gift: { kind: "wearable" | "furniture"; itemId: string }): Promise<NpcGiftReplyResponse> {
  const response = await apiFetch(`/api/npc-missions/${npcId}/today/gift`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: gift.kind, itemId: gift.itemId })
  });
  if (!response.ok) throw await parseApiError(response, "선물을 건네지 못했어요. 잠시 후 다시 해 주세요.");
  const payload = await response.json();
  // 서버 배치(version·빈 stored·앱이 모르는 새 가구 종류)는 로비가 쓰는 모양으로 정규화한다.
  // 선물은 이미 서버에서 소모됐으므로 배치 모양이 깨져 있어도 오류로 만들지 않고 null(로비는 다음에 서버에서 다시 받는다)로 넘긴다.
  return { ...payload, layout: payload?.layout == null ? null : parseLobbyLayoutPayload(payload.layout, SERVER_LAYOUT_LIMITS) };
}

export async function getNpcMissionRecords(limit = 30): Promise<NpcMissionSession[]> {
  const response = await apiFetch(`/api/npc-missions/records?limit=${limit}`);
  if (!response.ok) throw await parseApiError(response, "이웃 대화 기록을 불러오지 못했어요.");
  return response.json();
}
