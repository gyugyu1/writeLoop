import type { NeighborId } from "../lobby3d/neighbor-house";
import type { NpcMissionReplyResponse, NpcMissionSession } from "../types";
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

export async function getNpcMissionRecords(limit = 30): Promise<NpcMissionSession[]> {
  const response = await apiFetch(`/api/npc-missions/records?limit=${limit}`);
  if (!response.ok) throw await parseApiError(response, "이웃 대화 기록을 불러오지 못했어요.");
  return response.json();
}
