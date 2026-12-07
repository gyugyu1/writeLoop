import type { CameraPose, DialoguePerson } from "./engine/camera";
import type { FloorPoint } from "./engine/types";
import { PLAYER_RATIO } from "./player";

// 이웃 선물 건네기 3D 효과(2026-12-08, 동물의 숲처럼): 대화 중인 플레이어와 이웃 사이에서 리본 선물 상자가 포물선을 그리며 건너가고,
// 받는 사람 앞에서 톡 튀었다 작아지며 사라지고 별빛 스파클이 퍼진다. 그림·소리를 직접 내지 않는 순수 계산이다.
// 화면이 giftHandoff({ id, direction })를 넘기면 캔버스가 id가 바뀔 때마다 한 번 start하고, 그리기(gift-handoff-fx)가 프레임마다 pose·sparks를 읽는다.

export type GiftHandoffDirection = "npc-to-player" | "player-to-npc";

/** 화면이 캔버스에 넘기는 선물 건네기 요청. id가 바뀔 때마다(새 이벤트) 한 번 재생한다. */
export interface GiftHandoffRequest {
  id: number;
  direction: GiftHandoffDirection;
}

export const GIFT_HANDOFF = {
  /** 건네는 단계(포물선 비행) 길이(밀리초). */
  flightMs: 600,
  /** 받는 사람 앞에서 톡 튀었다 사라지는 단계 길이(밀리초). */
  popMs: 350,
  /** 수령 때 퍼지는 스파클 길이(밀리초, 팝이 시작할 때 함께 시작한다). */
  sparkleMs: 420,
  /** 스파클 조각 수. */
  sparkles: 8,
  /** 손·가슴 앞 높이(바닥에서, 선 사람). 앉은 이웃은 seatedDrop만큼 낮다. */
  handY: 0.95 * PLAYER_RATIO,
  seatedDrop: 0.28 * PLAYER_RATIO,
  /** 몸 가운데에서 상대 쪽으로 내민 거리(칸). 두 사람이 가까우면 사이 거리의 gapShare까지만 내민다. */
  reach: 0.62 * PLAYER_RATIO,
  gapShare: 0.32,
  /** 포물선 꼭대기가 곧은 선보다 높은 정도(칸)와 두 사람 거리에 비례해 더하는 몫. */
  arc: 0.3 * PLAYER_RATIO,
  arcPerUnit: 0.08,
  /** 날아가는 동안 처음 크기(작게 시작해 키운다)와 다 자라는 몫. */
  startScale: 0.55,
  growShare: 0.35,
  /** 날아가며 도는 몸 방향(라디안)과 좌우로 갸웃하는 기울기. */
  spin: 1.1,
  tilt: 0.22,
  /** 팝: 튀어 오르는 높이(칸)와 커지는 몫. */
  popHop: 0.2 * PLAYER_RATIO,
  popSwell: 0.22,
  /** 상자 바깥을 감싸는 구 반지름(스케일 1, 칸). near 자름 판단에 쓴다. */
  boundRadius: 0.36 * PLAYER_RATIO,
  /** near 면을 상자 바깥 구에서 더 띄우는 거리. */
  nearMargin: 0.08
} as const;

/** 선물 건네기 한 번 전체 길이(밀리초). */
export const GIFT_HANDOFF_TOTAL_MS = GIFT_HANDOFF.flightMs + Math.max(GIFT_HANDOFF.popMs, GIFT_HANDOFF.sparkleMs);

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** 선물 건네기의 시작점(건네는 사람 손 앞)과 끝점(받는 사람 손 앞). 두 사람 자리가 너무 가까우면(같은 자리) null이다. */
export interface GiftHandoffPath {
  from: Point3;
  to: Point3;
  /** 포물선 꼭대기 높이(곧은 선 위로 더하는 칸). */
  arc: number;
  /** 날아가는 바닥 방향(라디안, (sin, cos)). 상자 몸 방향의 기준이다. */
  heading: number;
}

/** 바닥 높이(마을 나무 다리·부두는 0보다 높다). 실내는 0이다. */
export type GroundAt = (x: number, z: number) => number;

const flatGround: GroundAt = () => 0;

/**
 * 건네는 사람·받는 사람 바닥 자리에서 상자 길을 정한다. npc가 앉은 이웃(facing)이면 손 높이를 낮춘다.
 * 두 사람이 거의 같은 자리면 null(그릴 길이 없다).
 */
export function giftHandoffPath(
  direction: GiftHandoffDirection,
  player: FloorPoint,
  npc: DialoguePerson,
  groundAt: GroundAt = flatGround
): GiftHandoffPath | null {
  const giver = direction === "npc-to-player" ? npc : player;
  const receiver = direction === "npc-to-player" ? player : npc;
  const giverSeated = direction === "npc-to-player" && npc.facing !== undefined;
  const receiverSeated = direction === "player-to-npc" && npc.facing !== undefined;
  const dx = receiver.x - giver.x;
  const dz = receiver.z - giver.z;
  const gap = Math.hypot(dx, dz);
  if (!(gap > 1e-3)) return null;
  const ux = dx / gap;
  const uz = dz / gap;
  const reach = Math.min(GIFT_HANDOFF.reach, gap * GIFT_HANDOFF.gapShare);
  const handY = (seated: boolean) => GIFT_HANDOFF.handY - (seated ? GIFT_HANDOFF.seatedDrop : 0);
  const fx = giver.x + ux * reach;
  const fz = giver.z + uz * reach;
  const tx = receiver.x - ux * reach;
  const tz = receiver.z - uz * reach;
  return {
    from: { x: fx, y: groundAt(giver.x, giver.z) + handY(giverSeated), z: fz },
    to: { x: tx, y: groundAt(receiver.x, receiver.z) + handY(receiverSeated), z: tz },
    arc: GIFT_HANDOFF.arc + GIFT_HANDOFF.arcPerUnit * gap,
    heading: Math.atan2(ux, uz)
  };
}

export type GiftHandoffPhase = "flight" | "pop";

/** 상자 하나의 지금 모습: 자리, 크기, 몸 방향(바닥 heading 기준 더한 각), 좌우 기울기. */
export interface GiftBoxPose extends Point3 {
  phase: GiftHandoffPhase;
  scale: number;
  yaw: number;
  tilt: number;
}

const easeInOutSine = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);
/** 살짝 넘쳤다 돌아오는 easeOutBack(0→1). */
const easeOutBack = (t: number) => {
  const k = t - 1;
  return 1 + 2.4 * k * k * k + 1.4 * k * k;
};

/**
 * 시작 뒤 ageMs의 상자 모습. 건네는 단계는 손 앞에서 받는 사람 손 앞까지 포물선으로 날며 작게 시작해 커지고 돈다.
 * 팝 단계는 받는 사람 앞에서 톡 튀어 커졌다 작아지며 사라진다. 끝났거나 시작 전이면 null.
 */
export function giftBoxPoseAt(ageMs: number, path: GiftHandoffPath): GiftBoxPose | null {
  const { flightMs, popMs } = GIFT_HANDOFF;
  if (!(ageMs >= 0) || ageMs >= flightMs + popMs) return null;
  if (ageMs < flightMs) {
    const t = ageMs / flightMs;
    const e = easeInOutSine(t);
    const grow = Math.min(1, t / GIFT_HANDOFF.growShare);
    return {
      phase: "flight",
      x: path.from.x + (path.to.x - path.from.x) * e,
      y: path.from.y + (path.to.y - path.from.y) * e + 4 * path.arc * e * (1 - e),
      z: path.from.z + (path.to.z - path.from.z) * e,
      scale: GIFT_HANDOFF.startScale + (1 - GIFT_HANDOFF.startScale) * easeOutBack(grow),
      yaw: GIFT_HANDOFF.spin * e,
      tilt: GIFT_HANDOFF.tilt * Math.sin(Math.PI * t)
    };
  }
  const u = (ageMs - flightMs) / popMs;
  // 앞 35%: 톡 튀며 부푼다. 뒤 65%: 작아지며 사라진다(가속)
  const swell = u < 0.35 ? GIFT_HANDOFF.popSwell * Math.sin((Math.PI / 2) * (u / 0.35)) : GIFT_HANDOFF.popSwell;
  const shrink = u < 0.35 ? 1 : 1 - ((u - 0.35) / 0.65) ** 2;
  return {
    phase: "pop",
    x: path.to.x,
    y: path.to.y + GIFT_HANDOFF.popHop * Math.sin(Math.PI * Math.min(1, u / 0.7)),
    z: path.to.z,
    scale: Math.max(0, (1 + swell) * shrink),
    yaw: GIFT_HANDOFF.spin,
    tilt: 0
  };
}

/** 스파클 조각 하나의 자리(끝점 기준 더하는 값)·크기·돌림. 끝났거나 시작 전이면 null. */
export interface GiftSparkle {
  dx: number;
  dy: number;
  dz: number;
  size: number;
  spin: number;
  /** 금빛(true)·크림빛(false). */
  gold: boolean;
}

/** 팝이 시작한 뒤 ageMs(팝 기준)의 스파클 조각 index. 끝점 둘레로 위쪽으로 퍼지며 반짝였다 줄어든다. */
export function giftSparkleAt(popAgeMs: number, index: number, seed: number): GiftSparkle | null {
  if (!(popAgeMs >= 0) || popAgeMs >= GIFT_HANDOFF.sparkleMs) return null;
  const t = popAgeMs / GIFT_HANDOFF.sparkleMs;
  const n = GIFT_HANDOFF.sparkles;
  const angle = seed + (index / n) * Math.PI * 2;
  const out = 1 - (1 - t) ** 3;
  const reach = (0.16 + 0.46 * out) * (index % 2 === 0 ? 1 : 0.78) * PLAYER_RATIO;
  const lift = (0.05 + 0.32 * out) * (index % 3 === 0 ? 1.2 : 0.85) * PLAYER_RATIO;
  // 톡 커졌다(앞 25%) 줄어든다
  const size = (t < 0.25 ? t / 0.25 : 1 - ((t - 0.25) / 0.75) ** 1.5) * (index % 2 === 0 ? 0.075 : 0.055) * PLAYER_RATIO;
  return {
    dx: Math.sin(angle) * reach,
    dy: lift,
    dz: Math.cos(angle) * reach,
    size: Math.max(0, size),
    spin: angle + t * Math.PI,
    gold: index % 2 === 0
  };
}

/**
 * 상자(점 center, 크기 scale)를 자르지 않는 가장 먼 near(보는 방향 깊이). 상자가 카메라 뒤나 바로 앞이면 0.1이다.
 * 대화 카메라 near(두 사람 머리·몸 기준)보다 상자가 카메라 쪽에 있으면 캔버스가 near를 이 값까지 줄인다.
 */
export function giftSafeNear(pose: CameraPose, center: Point3, scale: number): number {
  const fx = pose.lookAt.x - pose.position.x;
  const fy = pose.lookAt.y - pose.position.y;
  const fz = pose.lookAt.z - pose.position.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  const depth = ((center.x - pose.position.x) * fx + (center.y - pose.position.y) * fy + (center.z - pose.position.z) * fz) / fl;
  return Math.max(0.1, depth - GIFT_HANDOFF.boundRadius * Math.max(0, scale) - GIFT_HANDOFF.nearMargin);
}

interface ActiveHandoff {
  path: GiftHandoffPath;
  startMs: number;
  seed: number;
  popped: boolean;
}

/**
 * 선물 건네기 상태. 캔버스가 요청 id가 바뀔 때 request로 넣고, 그리기가 프레임마다 box·sparkles를 읽는다.
 * 한 번에 하나만 재생한다(새 요청이 오면 지금 것을 바꾼다).
 */
export class GiftHandoffFx {
  private current: ActiveHandoff | null = null;
  private lastId: number | null = null;

  /**
   * 요청을 받는다. id가 지난번과 같으면(같은 이벤트) 아무것도 하지 않는다. 대화 중이 아니거나(npc null) 혼잣말·라룹이 펫 대화이거나
   * 두 사람이 같은 자리면 재생하지 않는다(id는 본 것으로 둔다). 재생을 시작했으면 true.
   */
  request(
    request: GiftHandoffRequest | null | undefined,
    player: FloorPoint,
    talk: { npc: DialoguePerson; solo?: boolean } | null,
    nowMs: number,
    groundAt?: GroundAt
  ): boolean {
    if (!request || request.id === this.lastId) return false;
    this.lastId = request.id;
    if (!talk || talk.solo || talk.npc.pet) return false;
    const path = giftHandoffPath(request.direction, player, talk.npc, groundAt);
    if (!path) return false;
    this.current = { path, startMs: nowMs, seed: (request.id * 2.399963) % (Math.PI * 2), popped: false };
    return true;
  }

  /** 지금 재생 중인 길(없으면 null). */
  get path(): GiftHandoffPath | null {
    return this.current?.path ?? null;
  }

  /** 지금 상자 모습(없으면 null). 다 끝났으면 상태를 지운다. */
  box(nowMs: number): GiftBoxPose | null {
    const cur = this.current;
    if (!cur) return null;
    const age = nowMs - cur.startMs;
    if (age >= GIFT_HANDOFF_TOTAL_MS) {
      this.current = null;
      return null;
    }
    return giftBoxPoseAt(age, cur.path);
  }

  /** 지금 스파클의 끝점(받는 사람 손 앞)과 팝 기준 경과 시각, 돌림 씨앗(없으면 null). */
  sparkleOrigin(nowMs: number): { at: Point3; popAgeMs: number; seed: number } | null {
    const cur = this.current;
    if (!cur) return null;
    const popAge = nowMs - cur.startMs - GIFT_HANDOFF.flightMs;
    if (popAge < 0 || popAge >= GIFT_HANDOFF.sparkleMs) return null;
    return { at: cur.path.to, popAgeMs: popAge, seed: cur.seed };
  }

  /** 받는 사람 앞에 막 닿았으면(팝 시작) 한 번만 true. 소리를 낼 때다. */
  takeArrival(nowMs: number): boolean {
    const cur = this.current;
    if (!cur || cur.popped || nowMs - cur.startMs < GIFT_HANDOFF.flightMs) return false;
    cur.popped = true;
    return true;
  }

  /** 아직 그릴 것이 있는지(프레임 루프가 쉬지 않게). */
  active(nowMs: number): boolean {
    return Boolean(this.current && nowMs - this.current.startMs < GIFT_HANDOFF_TOTAL_MS);
  }

  /** 재생 중인 것을 지운다(구역이 바뀔 때). 본 id는 남겨 같은 요청을 다시 재생하지 않는다. */
  clear(): void {
    this.current = null;
  }
}
