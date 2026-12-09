import { BODY, type BodyCircle, type BodyContact } from "./engine/bodies";
import type { FloorPoint, LobbyArea } from "./engine/types";
import { CLOTHING_NODES } from "./clothing-shop";
import { RESIDENT_INTERIORS, isResidentInterior } from "./resident-interiors";
import { SHOP_NODES } from "./shop";
import type { Roamer } from "./village-roaming";

// 플레이어가 NPC와 부딪혔을 때의 반응(2026-12-06, 동물의 숲처럼). 그림·소리를 직접 내지 않는다.
// - 가볍게 부딪힘(bump): 닿기 시작해 그쪽으로 밀 때 한 번(NPC마다 쿨다운). 둘 다 통통 움찔하고(squash·recoil), 발밑에 먼지가 퍼지고, '퉁' 소리가 난다.
//   NPC는 플레이어 쪽으로 몸·시선을 돌린다(notice).
// - 계속 밀기(shove): 닿은 채 shoveAfterS 넘게 밀면 한 번(쿨다운). 위에 더해 놀람 동작(Surprised)과 머리 위 순수 그래픽 이모트(땀방울·놀람 스파크)가
//   톡 튀었다 사라지고, 놀란 소리가 난다. 마을 산책 이웃은 걸을 수 있는 곳 안에서 살짝 뒤로 밀린다(VillageRoaming.shove).
// 머리 위 글 말풍선은 띄우지 않는다(village-npc-neighbor: NPC 머리 위 자동 3D 말풍선 금지).
// 대화 중이거나 말을 걸러 자동으로 걸어가는 동안은 반응하지 않는다(화면이 suppressed로 알린다).

export const BUMP = {
  /** 같은 NPC와 다시 가볍게 부딪힘 반응을 하기까지(밀리초). */
  bumpCooldownMs: 1400,
  /** 닿음이 이만큼(밀리초) 넘게 끊기면 다음 닿음은 새 부딪힘이다. */
  contactGapMs: 250,
  /** 닿은 채 이만큼(초) 넘게 밀면 계속 밀기 반응이다. */
  shoveAfterS: 0.7,
  /** 같은 NPC와 다시 계속 밀기 반응을 하기까지(밀리초). */
  shoveCooldownMs: 3200,
  /** 움찔(squash·recoil) 길이(밀리초): 가볍게 부딪힘·계속 밀기. */
  squashMs: 450,
  shoveSquashMs: 600,
  /** 움찔할 때 납작해지는 몫과 뒤로 물러나는 거리(칸). 계속 밀기는 strength만큼 더 크다. */
  squashAmount: 0.13,
  recoil: 0.09,
  shoveStrength: 1.4,
  /** NPC가 플레이어 쪽을 보는 시간(밀리초). */
  noticeMs: 2600,
  /** 머리 위 이모트(땀방울·스파크)가 보이는 시간(밀리초). */
  emoteMs: 1300,
  /** 발밑 먼지가 퍼졌다 사라지는 시간(밀리초)과 한 번에 퍼지는 조각 수. */
  dustMs: 650,
  dustPieces: 7
} as const;

export type BumpKind = "bump" | "shove";

/** 부딪힘 반응 하나: 종류, NPC 차례, 닿은 때의 NPC 바닥 자리. */
export interface BumpEvent {
  kind: BumpKind;
  id: string;
  x: number;
  z: number;
}

/** 플레이어 움찔에 쓰는 차례. */
export const PLAYER_BUMP_ID = "player";

/**
 * 닿음(LobbySim.bodyContact)을 프레임마다 받아 가볍게 부딪힘·계속 밀기 반응을 정한다. 한 프레임에 많아야 하나를 돌려준다.
 */
export class NpcBumpTracker {
  private touchId: string | null = null;
  private lastContactMs = Number.NEGATIVE_INFINITY;
  /** 이번 닿음에서 이미 가볍게 부딪힘 반응을 했는지. */
  private bumped = false;
  /** 이번 닿음에서 밀고 있는 시간(초). 밀지 않으면 처음부터 다시 잰다. */
  private pushSeconds = 0;
  private readonly lastBump = new Map<string, number>();
  private readonly lastShove = new Map<string, number>();

  /** 닿음 상태를 잊는다(쿨다운은 남긴다). */
  reset(): void {
    this.touchId = null;
    this.lastContactMs = Number.NEGATIVE_INFINITY;
    this.bumped = false;
    this.pushSeconds = 0;
  }

  /** 지금 밀고 있는 시간(초). */
  get pushTime(): number {
    return this.pushSeconds;
  }

  /**
   * 한 프레임. contact는 이번 프레임의 닿음(없으면 null), suppressed면(대화 중·말 걸러 가는 중·전환 중) 반응하지 않고 닿음을 잊는다.
   */
  update(nowMs: number, dt: number, contact: BodyContact | null, suppressed: boolean): BumpEvent | null {
    if (suppressed) {
      this.reset();
      return null;
    }
    if (!contact) {
      if (nowMs - this.lastContactMs > BUMP.contactGapMs) {
        this.touchId = null;
        this.bumped = false;
        this.pushSeconds = 0;
      }
      return null;
    }
    if (this.touchId !== contact.id || nowMs - this.lastContactMs > BUMP.contactGapMs) {
      this.touchId = contact.id;
      this.bumped = false;
      this.pushSeconds = 0;
    }
    this.lastContactMs = nowMs;
    if (!contact.pushing) {
      this.pushSeconds = 0;
      return null;
    }
    this.pushSeconds += Math.max(0, dt);
    const event = { id: contact.id, x: contact.x, z: contact.z };
    if (this.pushSeconds >= BUMP.shoveAfterS && nowMs - (this.lastShove.get(contact.id) ?? Number.NEGATIVE_INFINITY) >= BUMP.shoveCooldownMs) {
      this.lastShove.set(contact.id, nowMs);
      this.lastBump.set(contact.id, nowMs);
      this.bumped = true;
      this.pushSeconds = 0;
      return { kind: "shove", ...event };
    }
    if (!this.bumped && nowMs - (this.lastBump.get(contact.id) ?? Number.NEGATIVE_INFINITY) >= BUMP.bumpCooldownMs) {
      this.bumped = true;
      this.lastBump.set(contact.id, nowMs);
      return { kind: "bump", ...event };
    }
    // 쿨다운 안에 다시 닿았어도 이번 닿음은 부딪힌 것으로 둔다(쿨다운이 끝났다고 밀던 중에 갑자기 움찔하지 않게)
    this.bumped = true;
    return null;
  }
}

/** 움찔 자세: 키 배율(sy), 옆 배율(sxz), 뒤로 물러난 세계 바닥 거리(ox·oz). */
export interface BumpSquash {
  sy: number;
  sxz: number;
  ox: number;
  oz: number;
}

/**
 * 움찔 곡선: 처음에 납작해졌다(sy < 1) 통통 튀며 늘었다 돌아온다. 뒤로 물러남은 0에서 커졌다 돌아온다. 끝났으면 null.
 * (nx, nz)는 물러나는 방향(세계 바닥, 단위 벡터).
 */
export function bumpSquashAt(ageMs: number, durationMs: number, strength: number, nx: number, nz: number): BumpSquash | null {
  if (!(ageMs >= 0) || ageMs >= durationMs) return null;
  const t = ageMs / durationMs;
  const wobble = BUMP.squashAmount * strength * Math.exp(-3.5 * t) * Math.cos(Math.PI * 3 * t) * (1 - t);
  const back = BUMP.recoil * strength * Math.sin(Math.PI * t) * (1 - t);
  return { sy: 1 - wobble, sxz: 1 + wobble * 0.55, ox: nx * back, oz: nz * back };
}

/** 머리 위 이모트 모양: 크기(톡 튀어 커졌다 줄어든다), 떠오른 높이, 스파크가 퍼진 몫, 땀방울이 흘러내린 몫, 보이는 정도. 끝났으면 null. */
export interface EmotePose {
  scale: number;
  rise: number;
  spark: number;
  drop: number;
  opacity: number;
}

export function emotePoseAt(ageMs: number): EmotePose | null {
  if (!(ageMs >= 0) || ageMs >= BUMP.emoteMs) return null;
  const t = ageMs / BUMP.emoteMs;
  let scale: number;
  if (t < 0.16) {
    // 톡 튀어나온다(살짝 넘쳤다 돌아오는 easeOutBack)
    const k = t / 0.16 - 1;
    scale = 1 + 2.4 * k * k * k + 1.4 * k * k;
  } else if (t > 0.78) scale = Math.max(0, 1 - (t - 0.78) / 0.22);
  else scale = 1;
  return {
    scale: Math.max(0, scale),
    rise: 0.08 + 0.22 * Math.min(1, t * 1.6),
    spark: Math.min(1, t / 0.22),
    drop: Math.min(1, Math.max(0, (t - 0.18) / 0.7)),
    opacity: t > 0.7 ? Math.max(0, 1 - (t - 0.7) / 0.3) : 1
  };
}

/** 발밑 먼지 한 번: 바닥 자리, 시작 시각, 세기, 퍼지는 방향(돌림). */
export interface BumpDust {
  x: number;
  z: number;
  startMs: number;
  strength: number;
  spin: number;
}

/** 먼지 조각 하나의 자리(먼지 가운데 기준)·높이·크기. 끝났으면 null. */
export function dustPieceAt(ageMs: number, index: number, dust: Pick<BumpDust, "strength" | "spin">): { dx: number; dz: number; y: number; size: number } | null {
  if (!(ageMs >= 0) || ageMs >= BUMP.dustMs) return null;
  const t = ageMs / BUMP.dustMs;
  const angle = dust.spin + (index / BUMP.dustPieces) * Math.PI * 2;
  const out = 1 - (1 - t) * (1 - t);
  const reach = (0.12 + 0.42 * out) * (0.85 + 0.15 * dust.strength);
  const size = 0.11 * dust.strength * (1 - t) ** 1.4 * (index % 2 === 0 ? 1 : 0.75);
  return { dx: Math.sin(angle) * reach, dz: Math.cos(angle) * reach, y: 0.04 + 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.2)), size };
}

interface Hit {
  startMs: number;
  durationMs: number;
  strength: number;
  nx: number;
  nz: number;
}

/**
 * 부딪힘 반응을 그리기 쪽(플레이어·NPC 그리기, 먼지)이 프레임마다 읽는 곳. 화면이 trigger로 넣는다.
 * NPC 그리기는 자기 차례(id)로 움찔·놀람 횟수·이모트·돌아볼지를 읽고, 먼지 그리기는 liveDusts를 읽는다.
 */
export class BumpFxStore {
  private readonly hits = new Map<string, Hit>();
  private readonly shoves = new Map<string, number>();
  private readonly emotes = new Map<string, number>();
  private readonly notices = new Map<string, number>();
  private dusts: BumpDust[] = [];
  private activeUntil = Number.NEGATIVE_INFINITY;

  /** 반응을 넣는다. player는 플레이어 바닥 자리. */
  trigger(event: BumpEvent, player: FloorPoint, nowMs: number): void {
    const shove = event.kind === "shove";
    const strength = shove ? BUMP.shoveStrength : 1;
    const durationMs = shove ? BUMP.shoveSquashMs : BUMP.squashMs;
    let nx = event.x - player.x;
    let nz = event.z - player.z;
    const d = Math.hypot(nx, nz);
    if (d > 1e-6) {
      nx /= d;
      nz /= d;
    } else {
      nx = 0;
      nz = 1;
    }
    this.hits.set(event.id, { startMs: nowMs, durationMs, strength, nx, nz });
    this.hits.set(PLAYER_BUMP_ID, { startMs: nowMs, durationMs, strength: strength * 0.8, nx: -nx, nz: -nz });
    this.notices.set(event.id, nowMs + BUMP.noticeMs);
    // 먼지는 두 몸이 닿은 자리(플레이어 쪽에서 몸 반지름만큼)에 퍼진다
    const reach = Math.min(d, BODY.playerRadius);
    this.dusts.push({ x: player.x + nx * reach, z: player.z + nz * reach, startMs: nowMs, strength, spin: Math.atan2(nx, nz) + 0.3 });
    if (this.dusts.length > 6) this.dusts.shift();
    let until = nowMs + Math.max(durationMs, BUMP.dustMs);
    if (shove) {
      this.shoves.set(event.id, (this.shoves.get(event.id) ?? 0) + 1);
      this.emotes.set(event.id, nowMs);
      until = Math.max(until, nowMs + BUMP.emoteMs);
    }
    this.activeUntil = Math.max(this.activeUntil, until);
  }

  /** 그 차례(NPC id·PLAYER_BUMP_ID)의 지금 움찔 자세(없으면 null). */
  squash(id: string, nowMs: number): BumpSquash | null {
    const hit = this.hits.get(id);
    if (!hit) return null;
    const pose = bumpSquashAt(nowMs - hit.startMs, hit.durationMs, hit.strength, hit.nx, hit.nz);
    if (!pose) this.hits.delete(id);
    return pose;
  }

  /** 그 NPC가 계속 밀기로 놀란 횟수(늘면 그리기가 놀람 동작을 한 번 한다). */
  shoveCount(id: string): number {
    return this.shoves.get(id) ?? 0;
  }

  /** 그 NPC 머리 위 이모트의 지금 모양(없으면 null). */
  emote(id: string, nowMs: number): EmotePose | null {
    const start = this.emotes.get(id);
    if (start === undefined) return null;
    const pose = emotePoseAt(nowMs - start);
    if (!pose) this.emotes.delete(id);
    return pose;
  }

  /** 그 NPC가 부딪힌 플레이어 쪽을 보고 있을 때인지. */
  noticing(id: string, nowMs: number): boolean {
    return nowMs < (this.notices.get(id) ?? Number.NEGATIVE_INFINITY);
  }

  /** 아직 퍼지고 있는 먼지들(끝난 것은 버린다). */
  liveDusts(nowMs: number): readonly BumpDust[] {
    if (this.dusts.length > 0 && this.dusts.some((d) => nowMs - d.startMs >= BUMP.dustMs)) {
      this.dusts = this.dusts.filter((d) => nowMs - d.startMs < BUMP.dustMs);
    }
    return this.dusts;
  }

  /** 그릴 반응(움찔·먼지·이모트)이 남아 있는지(필요할 때만 그리는 프레임 루프가 읽는다). */
  active(nowMs: number): boolean {
    return nowMs < this.activeUntil;
  }

  /** 모두 잊는다(구역을 옮길 때). */
  clear(): void {
    this.hits.clear();
    this.emotes.clear();
    this.notices.clear();
    this.dusts = [];
    this.activeUntil = Number.NEGATIVE_INFINITY;
  }
}

/** 앱 전체에서 하나(화면이 넣고 그리기들이 읽는다). */
export const npcBumpFx = new BumpFxStore();

/**
 * 지금 구역의 NPC 몸들. 마을은 산책 이웃(벤치에 앉은 이웃은 벤치 위라 뺀다), 이웃 집·가게 점원 실내는 그 NPC가 서는 자리,
 * 가구점·옷집 1층은 계산대 뒤 점원 자리(걸어갈 수 없는 칸이라 닿지는 않지만 같은 규칙으로 둔다).
 */
export function npcBodiesFor(area: LobbyArea, roamers: readonly Pick<Roamer, "id" | "x" | "z" | "state">[] = [], away?: ReadonlySet<string>): BodyCircle[] {
  const radius = BODY.npcRadius;
  if (area === "village") {
    return roamers.filter((r) => r.state !== "sit").map((r) => ({ id: r.id, x: r.x, z: r.z, radius }));
  }
  if (isResidentInterior(area)) {
    if (away?.has(area)) return [];
    const room = RESIDENT_INTERIORS[area];
    return [{ id: room.id, x: room.stand.x, z: room.stand.z, radius }];
  }
  if (area === "shop") return [{ id: "arthur", x: SHOP_NODES.checkoutNpc.x, z: SHOP_NODES.checkoutNpc.z, radius }];
  if (area === "clothing1") return [{ id: "chloe", x: CLOTHING_NODES.checkoutNpc.x, z: CLOTHING_NODES.checkoutNpc.z, radius }];
  return [];
}
