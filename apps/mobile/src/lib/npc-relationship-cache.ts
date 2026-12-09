import { currentHomeReadOwner } from "./api/home-read-cache";
import { getVillageNotebook } from "./api";
import { readRelationshipTone } from "./npc-mood";
import type { NpcRelationshipTone } from "./types";

/**
 * 로그인한 계정의 이웃별 현재 관계 톤(서운함·냉랭함) 캐시. 상점·시설 응대와 3D 반응이 같은 값을 읽는다.
 * 소유 계정(홈 조회 주인)이 바뀌면 통째로 버리므로 앞 계정의 기분이 다음 계정에 보이지 않는다.
 * 값은 서버가 준 세션·수첩에서만 채운다. 모르면 평소로 본다(거래 버튼은 이 값을 기다리지 않는다).
 */
type Owner = NonNullable<ReturnType<typeof currentHomeReadOwner>>;
let store: { owner: Owner; tones: Map<string, NpcRelationshipTone | null> } | null = null;

function mine(create: boolean) {
  const owner = currentHomeReadOwner();
  if (!owner) {
    store = null;
    return null;
  }
  if (store?.owner !== owner) store = create ? { owner, tones: new Map() } : null;
  return store;
}

/** 이 이웃의 지금 관계 톤. 서운하거나 냉랭하지 않거나 아직 모르면 null(평소 응대) */
export function npcRelationshipTone(npcId: string): NpcRelationshipTone | null {
  return mine(false)?.tones.get(npcId) ?? null;
}

/** 서버가 준 세션(오늘 대화·답장·수다·선물 응답)의 관계 톤을 기억한다. 다른 계정의 늦은 응답은 버린다 */
export function rememberNpcRelationship(userId: number | null, session: { npcId?: string; relationshipTone?: unknown } | null | undefined) {
  const owner = currentHomeReadOwner();
  if (userId === null || !owner || owner.userId !== userId || !session?.npcId) return;
  mine(true)?.tones.set(session.npcId, readRelationshipTone(session.relationshipTone) ?? null);
}

/**
 * 서버에서 받은 수첩의 이웃별 관계 톤을 그대로 기억한다. 수첩을 열어 최신 목록을 받을 때도 부른다(다른 기기에서 바뀐 톤이 상점 응대에 바로 반영된다).
 * 다른 계정의 늦은 응답이거나 목록이 없으면 아무것도 하지 않는다
 */
export function rememberNpcRelationshipsFrom(userId: number | null, notebook: { neighbors?: readonly { id: string; relationshipTone?: unknown }[] } | null | undefined) {
  const owner = currentHomeReadOwner();
  if (userId === null || !owner || owner.userId !== userId || !Array.isArray(notebook?.neighbors)) return;
  const tones = mine(true)?.tones;
  if (!tones) return;
  for (const neighbor of notebook.neighbors) tones.set(neighbor.id, readRelationshipTone(neighbor.relationshipTone) ?? null);
}

/** 이웃 수첩에서 모든 이웃(상점·시설 포함)의 관계 톤을 한 번에 읽어 채운다. 실패하면 조용히 둔다(평소 응대로 계속) */
export async function refreshNpcRelationships(userId: number | null): Promise<void> {
  const owner = currentHomeReadOwner();
  if (userId === null || !owner || owner.userId !== userId) return;
  try {
    const notebook = await getVillageNotebook(1);
    if (currentHomeReadOwner() !== owner) return;
    rememberNpcRelationshipsFrom(userId, notebook);
  } catch {
    // 관계 조회가 늦거나 실패해도 거래·서비스 버튼은 막지 않는다
  }
}

/** 테스트와 로그아웃 정리용 */
export function resetNpcRelationships() {
  store = null;
}
