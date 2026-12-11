import { currentHomeReadOwner } from "./api/home-read-cache";
import { readRelationshipTone } from "./npc-mood";
import type { NpcRelationshipTone } from "./types";

export interface NpcRelationship {
  relationshipTone: NpcRelationshipTone | null;
  level: number | null;
}

type Fields = { relationshipTone?: unknown; friendship?: { level?: unknown } | null };
type Owner = NonNullable<ReturnType<typeof currentHomeReadOwner>>;
let store: { owner: Owner; entries: Map<string, NpcRelationship & { sequence: number }> } | null = null;
let sequence = 0;
let revision = 0;
const listeners = new Set<() => void>();

function notify() {
  revision += 1;
  for (const listener of listeners) listener();
}

export function subscribeNpcRelationships(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function npcRelationshipsRevision(): string {
  const owner = currentHomeReadOwner();
  if (store?.owner !== owner) store = null;
  return `${owner ?? ""}:${revision}`;
}

export function npcRelationship(npcId: string): NpcRelationship | undefined {
  if (store?.owner !== currentHomeReadOwner()) store = null;
  return store?.entries.get(npcId);
}

export function npcRelationshipTone(npcId: string): NpcRelationshipTone | null {
  return npcRelationship(npcId)?.relationshipTone ?? null;
}

/** 요청을 시작한 계정의 응답만 반영한다. 늦은 수첩이 더 최근 화해 결과를 덮지 않는다. */
export function captureRelationshipWriter() {
  const owner = currentHomeReadOwner();
  const order = ++sequence;
  return (id: string, fields: Fields) => {
    if (!id || !owner || owner !== currentHomeReadOwner()) return;
    if (store?.owner !== owner) store = { owner, entries: new Map() };
    const existing = store.entries.get(id);
    if ((existing?.sequence ?? 0) > order) return;
    const level = fields.friendship?.level;
    const nextTone = readRelationshipTone(fields.relationshipTone) ?? null;
    const nextLevel = typeof level === "number" && Number.isInteger(level) && level > 0 ? level : null;
    store.entries.set(id, { sequence: order, relationshipTone: nextTone, level: nextLevel });
    if (!existing || existing.relationshipTone !== nextTone || existing.level !== nextLevel) notify();
  };
}

export function resetNpcRelationships() {
  store = null;
  notify();
}
