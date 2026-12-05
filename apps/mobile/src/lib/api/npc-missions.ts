import type { NeighborId } from "../lobby3d/neighbor-house";
import type { NpcMissionReplyResponse, NpcMissionSession, NpcSmalltalkReplyResponse } from "../types";
import { apiFetch, parseApiError } from "./http";

export async function getTodayNpcMission(npcId: NeighborId): Promise<NpcMissionSession> {
  const response = await apiFetch(`/api/npc-missions/${npcId}/today`);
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

export async function getNpcMissionRecords(limit = 30): Promise<NpcMissionSession[]> {
  const response = await apiFetch(`/api/npc-missions/records?limit=${limit}`);
  if (!response.ok) throw await parseApiError(response, "이웃 대화 기록을 불러오지 못했어요.");
  return response.json();
}
