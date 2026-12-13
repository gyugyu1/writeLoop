import type { NpcRelationship } from "../npc-relationship-cache";
import type { NpcRelationshipTone } from "../types";
import { npcVisitActivity, type NpcVisitActivity } from "../npc-visit-context";
import { BODY_RADIUS, findPath, reachableGoals } from "./engine/pathfinding";
import type { FloorPoint } from "./engine/types";
import type { NeighborHouseArea, NeighborId } from "./neighbor-house";
import { ContextSteering, PLAYER_SEPARATION } from "./village-context-steering";
import { ResidentPassage, type PassageFrame } from "./village-resident-passage";
import type { VillageData } from "./village";
import {
  ACTIVITY, READ_CHANCE, ROAM, jogPoint,
  type ActivitySpot, type RoamActivity, type SitMode
} from "./village-activities";

import {
  roamerFree, roamingSolidTiles, roamingWaypoints, roamingBenches, roamingActivitySpots,
  smartSlots, SlotReservations, type SmartSlot, type SlotLease, type RoamBench, safeStop
} from "./village-smart-objects";
import { hashSeed, seededRandom, villageRoamingKey, villageTimeSlot, type VillageTimeSlot } from "./village-roaming-schedule";
import { acceptsRain, advanceNeeds, initialMemory, pickTopThree, preference, PROFILES, utilityScore,
  type Interaction, type UtilityMemory, type UtilitySession } from "./village-utility";
export { doorApproaches, nearDoor, roamerFree, roamingSolidTiles, roamingWaypoints, roamingBenches, roamingActivitySpots, type RoamBench } from "./village-smart-objects";
export { ROAM } from "./village-activities";
export { PLAYER_SEPARATION } from "./village-context-steering";

/** 냉랭(-2) 산책 이웃이 idle·fidget 중 플레이어가 이 거리 안에 오면 조기 출발로 거리를 둔다(m). */
export const DISTANT_AVOID_RADIUS = 1.5;

// 마을을 산책하는 이웃(동물의 숲 주민처럼)의 행동 규칙. 3D 그리기와 떨어져 있어 테스트에서 바로 부른다.
// 화면(lobby3d-screen)이 매 프레임 update로 진행하고, 마을 그리기(village-roamers)는 그 상태를 모델의 자리·방향·동작으로 옮긴다.
// 상태 열하나:
//   walk         웨이포인트로 걷는다(Walk 클립, 방향은 부드럽게 돈다)
//   idle/fidget  도착해 3~8초 쉬거나(Idle) 두리번거린다(Fidget)
//   hobby        쉬는 대신 5~9초 이웃마다 다른 취미 동작(나무·분수·광장 곁이면 더 자주. 헤이즐은 식물 쪽을 본다)
//   sit          빈 벤치 앞에 오면 벤치 정면을 보고 45~120초 느긋하게 앉아 멍을 때리거나 책을 읽는다(sitMode)
//                (다른 이웃이 가는 중·앉은 벤치, 플레이어가 곁에 선 벤치는 고르지 않는다)
//   fish         해변 물가에서 바다를 보고 35~90초 낚시한다(village-activities의 낚시 자리)
//   jog          해변 모래사장 호를 2.2~2.5칸/초로 30~60초 달린 뒤 그 자리에서 5~9초 숨 고르기·스트레칭을 한다
//   water        나무 앞에서 나무를 보고 35~50초 물뿌리개로 물을 준다
//                다음 활동은 현재 욕구·선호와 빈 자리의 접근거리로 고른다.
//                마을에 들어설 때(initialActivities) 이웃 가운데 최소 1명은 이미 활동 중인 모습으로 나타난다. 비가 오면 활동하지 않는다.
//   social       산책 이웃 둘이 가까워지면(쿨다운) 8~12초 서로 보며 인사(Greet)·수다(Talk). 쉬는 이웃 곁으로 일부러 다가가 만나기도 한다.
//                벤치·낚시·물주기를 socialAfter초 넘게 즐긴 이웃에게도 다가가 수다를 건다(받는 쪽은 소품을 치우고 일어난다. 둘 다 활동 중이면 걸지 않는다).
//                플레이어가 둘 중 하나를 누르면 엿듣기(beginOverhear): 수다가 끝나지 않게 붙들고, 화면이 턴마다 말하는 쪽(chatter)을 정한다
//   greetPlayer  플레이어가 가까워지면 멈춰 플레이어 쪽으로 돌아 손을 흔든다(멀어지면 산책을 이어 간다)
//   talking      플레이어와 대화 중(또는 대화하러 다가오는 중)이면 제자리에서 플레이어와 마주 본다
//                단, 벤치·낚시·조깅·물주기·취미 중인 이웃은 상태를 바꾸지 않고 그 자세로 시간만 멈춘 채 대화를 기다리고(앉은 채 고개만 돌려 플레이어를 본다), 활동 자리로 걸어가던 이웃은 길을 잡아 둔다. 대화가 끝나면(endTalk) 하던 활동을 이어 간다(최소 talkResumeMin초는 남긴다. 비가 오면 접는다)
// 머리 위 3D 말풍선은 띄우지 않는다(village-npc-neighbor 규칙). 대화는 아래 대화창(NpcMissionSheet)으로만 한다.

/** warm: 돌 화덕 앞에서 불 쬐기(야외 소품 1단계). */
export type RoamState = "walk" | "idle" | "fidget" | "hobby" | "sit" | "fish" | "jog" | "water" | "warm" | "social" | "greetPlayer" | "talking";
export const ROAM_STATES: readonly RoamState[] = ["walk", "idle", "fidget", "hobby", "sit", "fish", "jog", "water", "warm", "social", "greetPlayer", "talking"];
/** 활동 상태(소품·활동 자세를 쓴다). */
export const ACTIVITY_STATES: readonly RoamState[] = ["sit", "fish", "jog", "water", "warm"];

/** 대화로 끊긴 일을 대화가 끝나면 이어 가기 위해 beginTalk 때 잡아 두는 것. */
export type TalkResume = (
  /** 벤치·낚시·물주기·취미·숨 고르기 중이었다: 자세·소품·남은 시간을 그대로 두고 시간만 멈춘다. */
  | { kind: "hold" }
  /** 별도 활동 자세가 없는 자리에서는 대화 자세로 바꿨다가 남은 시간만큼 복귀한다. */
  | { kind: "slot"; state: "idle" | "fidget"; remaining: number }
  /** 조깅 달리기 중이었다: 대화 동안은 서서 숨을 고르고(jogRun을 지금으로 당김), 끝나면 원래 달리기 시간으로 되돌린다. */
  | { kind: "jog"; jogRun: number }
  /** 벤치·활동 자리로 걸어가던 중이었다: 남은 길과 가려던 곳을 잡아 둔다. */
  | { kind: "walk"; goal: number }
) & { lease?: SlotLease };

export interface Roamer {
  readonly id: NeighborId;
  readonly memory: UtilityMemory;
  plan: { slot: SmartSlot; action: Interaction; lease: SlotLease } | null;
  greetResume: { state: RoamState; time: number; duration: number } | null;
  /** 이번 접근에서 인사를 시작할 때 확정한 이탈 거리. */
  greetingExit: number | null;
  sincePlayerGreeting: number;
  x: number;
  z: number;
  /** 몸 방향(라디안, atan2(dx, dz). 0이면 +z). */
  heading: number;
  state: RoamState;
  /** 지금 상태로 들어온 뒤 지난 시간과 그 상태의 길이(끝없으면 Infinity). */
  stateTime: number;
  stateDuration: number;
  /** 상태에 들어갈 때마다 늘어난다(그리기가 한 번 하는 동작을 시작할 때를 안다). */
  motionSeq: number;
  /** social에서 먼저 인사하는 쪽인지(먼저 인사하는 쪽은 Greet, 받는 쪽은 Talk로 시작한다). */
  socialLead: boolean;
  /** talking에서 플레이어가 곁에 와 인사(Greet)할 때인지(cueTalkGreet). 다가오는 동안은 손을 흔들지 않고 기다린다. */
  talkGreet: boolean;
  partner: NeighborId | null;
  /** 가는 중이거나 앉은 벤치 차례(없으면 -1). */
  bench: number;
  /** 다시 벤치에 앉으러 갈 수 있을 때까지 남은 초. */
  benchCooldown: number;
  /** 벤치에서 하는 일(sit일 때 뜻이 있다): 멍 때리기·책 읽기. */
  sitMode: SitMode;
  /** 가는 중이거나 하고 있는 활동(낚시·조깅·물주기)과 그 자리. 없으면 null(벤치는 bench로 둔다). */
  activity: Exclude<RoamActivity, "bench"> | null;
  activitySpot: ActivitySpot | null;
  /** 다른 활동을 하러 갈 수 있을 때까지 남은 초. */
  activityCooldown: number;
  /** 조깅: 해변 호 위 각도(섬 가운데 기준 atan2(dz, dx)), 도는 방향, 달리는 시간(이 뒤로는 숨 고르기), 빠르기(칸/초). */
  jogAngle: number;
  jogDir: 1 | -1;
  jogRun: number;
  readonly jogSpeed: number;
  /** hobby에서 바라볼 곳(헤이즐의 나무·분수). 없으면 null. */
  hobbyFace: FloorPoint | null;
  /** 플레이어가 엿듣는 수다에서 지금 말하는 쪽(speak)·듣는 쪽(listen). 엿듣는 중이 아니면 null. */
  chatter: "speak" | "listen" | null;
  /** 대화가 끝나면 이어 갈 하던 일(없으면 null). beginTalk가 잡고 endTalk가 푼다. */
  talkResume: TalkResume | null;
  readonly speed: number;
  /** 남은 길(다음 점부터). */
  path: FloorPoint[];
  /** 쉬는 자리(웨이포인트) 번호(없으면 -1). */
  goal: number;
  socialCooldown: number;
  /** 막힘 판정: 창을 시작한 자리와 시간. */
  stuckFrom: FloorPoint;
  steering: number | null;
  stuckTime: number;
  /** 플레이어가 계속 밀어 뒤로 밀려나는 중이면 밀려 갈 자리와 남은 시간(초). 아니면 null(shove). */
  nudge: { x: number; z: number; left: number } | null;
}

const twoPi = Math.PI * 2;
const wrap = (a: number) => ((((a + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;

/** 각도 a에서 b로 rate만큼 감쇠해 돈다. */
function turn(a: number, b: number, dt: number, rate: number): number {
  const diff = wrap(b - a);
  if (Math.abs(diff) < 1e-3) return b;
  return wrap(a + diff * (1 - Math.exp(-rate * dt)));
}

function roamerCanMove(data: VillageData, from: FloorPoint, x: number, z: number): boolean {
  return roamerFree(data, x, z) && (data.size.canTravel?.(from.x, from.z, x, z, BODY_RADIUS) ?? true);
}

// wave: 다가온 플레이어에게 멈춰 손을 흔드는지(greetPlayer). 서운하거나 냉랭한 이웃(관계 톤이 있으면)은
// 손을 흔들지 않고 하던 일을 이어 가며 거리를 둔다(2026-12-11 S5). 경계(enter·exit)는 앉은 이웃이 고개만 돌리는 범위로 남는다
const GREETING = {
  usual: { enter: ROAM.greetEnter, exit: ROAM.greetExit, cooldown: 0, wave: true },
  friendly: { enter: 2, exit: 2.8, cooldown: 0, wave: true },
  reserved: { enter: 1.55, exit: 2.35, cooldown: 50, wave: false },
  distant: { enter: 1.35, exit: 2.15, cooldown: 80, wave: false }
} as const;

export interface VillageRoamingOptions {
  random?: () => number;
  now?: Date;
  villageKey?: string;
  session?: UtilitySession;
  flowersVisible?: boolean;
  relationship?: (id: NeighborId) => NpcRelationship | undefined;
  /** 처음 자리를 고를 때 피할 곳(플레이어가 나타나는 라룹이 집 문 앞 등). */
  avoid?: FloorPoint;
  /** 처음부터 비가 오는지(setRainy와 같다). 오면 활동 중인 모습으로 나타나지 않는다. */
  rainy?: boolean;
  /**
   * 마을에 들어설 때 이웃이 이미 활동 중인 모습(벤치 책 읽기·멍, 낚시, 조깅, 물주기)으로 나타나게 한다(최소 1명, 비가 오면 아무도).
   * 주지 않으면 모두 쉬는 자리에서 잠깐 쉬다 걷기 시작한다(테스트가 걷기부터 본다).
   */
  initialActivities?: boolean;
}

/** 산책하는 이웃들(2~3명)의 상태 머신. */
export class VillageRoaming {
  readonly roamers: Roamer[] = [];
  readonly awayHouses = new Set<NeighborHouseArea>();
  readonly doorAngles = new Map<NeighborHouseArea, number>();
  private readonly passages = new Map<NeighborId, ResidentPassage<Roamer>>();
  private readonly heldIndoors = new Set<NeighborId>();
  private readonly targets = new Set<NeighborId>();
  private readonly listeners = new Set<() => void>();
  private readonly schedule: string;
  private outdoorIds: readonly NeighborId[] = [];
  getOutdoorIds = () => this.outdoorIds;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  /** 플레이어와 대화 중이거나 대화하러 다가오는 이웃(제자리에서 플레이어와 마주 본다). */
  talkTarget: NeighborId | null = null;
  /** 플레이어가 수다를 엿듣는 두 이웃(누른 이웃 tapped와 그 상대 partner). 엿듣는 중이 아니면 null. */
  overhear: { tapped: NeighborId; partner: NeighborId } | null = null;
  readonly reservations = new SlotReservations();
  private readonly steering = new ContextSteering((x, z, from) => roamerCanMove(this.data, from, x, z));
  private readonly avoidCooldowns = new Map<NeighborId, number>();
  private time: VillageTimeSlot;
  private readonly villageKey: string;
  private readonly session?: UtilitySession;
  private sessionAttached = false;
  private flowersVisible: boolean;
  private readonly relationship: VillageRoamingOptions["relationship"];
  private readonly random: () => number;
  private waypoints: readonly FloorPoint[];
  private benches: readonly RoamBench[];
  /** 활동 자리(낚시·조깅 시작·물주기). */
  spots: Readonly<Record<Exclude<RoamActivity, "bench">, readonly ActivitySpot[]>>;
  /** 마지막 update의 플레이어 자리(벤치가 차 있는지 볼 때 쓴다). */
  private player: FloorPoint | null = null;
  /** 비가 오는 중: 젖은 벤치에 앉지 않고, 우산을 접어야 하는 취미 동작도 하지 않는다. */
  private rainy = false;

  constructor(public data: VillageData, ids: readonly NeighborId[], options: VillageRoamingOptions = {}) {
    const now = options.now ?? new Date();
    const schedule = villageRoamingKey(now);
    this.schedule = schedule;
    this.time = villageTimeSlot(now);
    this.villageKey = options.villageKey ?? "24:1";
    this.session = options.session;
    this.random = options.random ?? seededRandom(hashSeed(`${this.villageKey}:${schedule}:${ids.join(",")}`));
    this.relationship = options.relationship;
    this.flowersVisible = options.flowersVisible ?? true;

    this.rainy = options.rainy ?? false;
    this.waypoints = roamingWaypoints(data);
    this.benches = roamingBenches(data);
    this.spots = roamingActivitySpots(data);
    const taken: FloorPoint[] = options.avoid ? [options.avoid] : [];
    for (const id of ids) {
      const start = this.spawnPoint(taken);
      if (!start) continue;
      taken.push(start);
      this.setOutside(this.createRoamer(id, start), true);
    }
    this.setTargets(ids);
    if (options.initialActivities && !this.rainy) this.seedActivities(options.avoid);
  }

  /**
   * 마을에 들어설 때 이웃마다 initialChance로 이미 활동 중인 모습으로 둔다(가중치로 활동을 고르고 그 자리에 바로 선다).
   * 아무도 활동 중이 아니면 한 명은 꼭 활동 중이게 한다. 활동 자리는 서로·플레이어 나타나는 곳에서 떨어진다.
   */
  private seedActivities(avoid?: FloorPoint): void {
    const tryStart = (r: Roamer) => this.choose(r, true, avoid);
    let any = false;
    for (const r of this.roamers) if (this.random() < ACTIVITY.initialChance && tryStart(r)) any = true;
    for (const r of this.roamers) {
      if (any) break;
      any = tryStart(r);
    }
  }

  private createRoamer(id: NeighborId, start: FloorPoint): Roamer {
    const saved = this.session?.get(`${this.villageKey}:${id}`);
    const memory = saved ? { ...saved, needs: { ...saved.needs } } : initialMemory(this.villageKey, this.schedule, id);
    const roamer: Roamer = {
      memory, plan: null, greetingExit: null, sincePlayerGreeting: Infinity, greetResume: null,
      id, x: start.x, z: start.z, heading: this.random() * twoPi - Math.PI,
      state: "idle", stateTime: 0, stateDuration: 0, motionSeq: 0, socialLead: false, talkGreet: false, partner: null,
      bench: -1, benchCooldown: memory.benchCooldown, sitMode: "daydream", activity: null, activitySpot: null, activityCooldown: memory.activityCooldown,
      jogAngle: 0, jogDir: 1, jogRun: 0, hobbyFace: null, chatter: null, talkResume: null,
      speed: PROFILES[id].speed,
      jogSpeed: ACTIVITY.jogSpeedMin + (ACTIVITY.jogSpeedMax - ACTIVITY.jogSpeedMin) * this.random(),
      path: [], goal: this.waypoints.indexOf(start), socialCooldown: ROAM.socialCooldown * this.random(),
      stuckFrom: { x: start.x, z: start.z }, stuckTime: 0, steering: null, nudge: null
    };
    this.rest(roamer, 0.5 + this.random() * 2);
    return roamer;
  }

  private setOutside(r: Roamer, outside: boolean): void {
    const house = `${r.id}House` as const;
    if (outside) {
      this.roamers.push(r);
      this.awayHouses.add(house);
    } else {
      this.roamers.splice(this.roamers.indexOf(r), 1);
      this.awayHouses.delete(house);
    }
    this.outdoorIds = this.roamers.map(resident => resident.id);
    for (const listener of this.listeners) listener();
  }

  setTargets(ids: readonly NeighborId[]): void {
    for (const id of this.heldIndoors) if (!ids.includes(id)) this.heldIndoors.delete(id);
    this.targets.clear();
    for (const id of ids) this.targets.add(id);
  }

  location(id: NeighborId) {
    return this.passages.get(id)?.direction ?? (this.roamer(id) ? "outdoor" : "indoor");
  }

  opacity(id: NeighborId) { return this.passages.get(id)?.opacity ?? 1; }

  private stepPassages(dt: number, player: FloorPoint | null, frame: PassageFrame): void {
    for (const id of this.targets) {
      if (this.roamer(id) || this.passages.has(id) || this.heldIndoors.has(id)) continue;
      const r = this.createRoamer(id, this.data.places[`${id}House`].faceTo);
      this.passages.set(id, new ResidentPassage("exiting", r));
    }
    for (const r of this.roamers) {
      if (this.targets.has(r.id) || this.passages.has(r.id) || this.talkTarget === r.id || frame.talking === r.id ||
          this.overhear?.tapped === r.id || this.overhear?.partner === r.id) continue;
      const partner = r.partner && this.roamer(r.partner);
      if (partner && partner.partner === r.id) this.rest(partner, 1);
      this.leaveActivity(r);
      r.greetingExit = null;
      r.talkResume = null;
      r.nudge = null;
      this.passages.set(r.id, new ResidentPassage("returning", r));
    }
    for (const [id, passage] of this.passages) {
      const r = passage.walker;
      const wasOutside = passage.outside;
      const heldForTalk = wasOutside && (this.talkTarget === id || frame.talking === id);
      if (heldForTalk) passage.opacity = 1;
      else passage.step(this.data, dt, this.targets.has(id), frame, player);
      if (passage.outside !== wasOutside) {
        this.setOutside(r, passage.outside);
        if (passage.outside) this.session?.set(`${this.villageKey}:${id}`, r.memory);
      }
      const house = `${id}House` as const;
      if (passage.angle && !passage.done && frame.blockedHouse !== house) this.doorAngles.set(house, passage.angle);
      else this.doorAngles.delete(house);
      if (passage.done) {
        this.passages.delete(id);
        if (passage.outside) this.rest(r, 1);
        else if (!passage.crossed && this.targets.has(id)) this.heldIndoors.add(id);
      } else if (!heldForTalk) {
        const state = passage.walking ? "walk" : "idle";
        if (r.state !== state) this.enter(r, state, Infinity);
      }
    }
  }

  private release(r: Roamer): void {
    if (r.plan) this.reservations.release(r.plan.lease);
    r.plan = null;
  }

  private finish(r: Roamer): void {
    const phase = r.plan?.lease.phase;
    const heldUsing = phase === "heldForTalk" && (r.talkResume
      ? r.talkResume.kind !== "walk"
      : Boolean(r.greetResume && r.greetResume.state !== "walk"));
    if (r.plan && (phase === "using" || heldUsing)) {
      r.memory.recent = r.plan.action;
      if (r.plan.action !== "stroll") r.activityCooldown = ACTIVITY.activityCooldown;
    }
    this.release(r);
  }

  private socialSlots(r: Roamer): SmartSlot[] {
    if (r.socialCooldown > 0) return [];
    const result: SmartSlot[] = [];
    for (const other of this.roamers) {
      if (r === other || !this.advertises(other)) continue;
      const distance = Math.hypot(other.x - r.x, other.z - r.z);
      if (distance < .01 || distance > ROAM.meetRange) continue;
      const heading = Math.atan2(r.x - other.x, r.z - other.z);
      for (const offset of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
        const x = other.x + Math.sin(heading + offset) * ROAM.meetDistance;
        const z = other.z + Math.cos(heading + offset) * ROAM.meetDistance;
        if (!safeStop(this.data, { x, z }) || !roamerCanMove(this.data, other, x, z)) continue;
        result.push({ id: `resident:${other.id}`, zone: "resident", capacity: 1, x, z,
          heading: Math.atan2(other.x - x, other.z - z), offers: ["social"],
          resident: { id: other.id, x: other.x, z: other.z, motionSeq: other.motionSeq } });
        break;
      }
    }
    return result;
  }

  private advertises(r: Roamer): boolean {
    return this.canSocial(r, this.player) && r.state !== "walk" && r.stateTime >= ACTIVITY.socialAfter &&
      r.stateDuration - r.stateTime >= ACTIVITY.talkResumeMin;
  }

  private validTarget(slot: SmartSlot): boolean {
    const target = slot.resident;
    if (!target) return true;
    const r = this.roamer(target.id);
    return !!r && this.canSocial(r, this.player) && r.motionSeq === target.motionSeq &&
      r.stateDuration > r.stateTime && Math.hypot(r.x - target.x, r.z - target.z) < .05;
  }

  private choose(r: Roamer, spawn = false, avoid?: FloorPoint, blockedSlot?: string): boolean {
    type Choice = { slot: SmartSlot; action: Interaction; distance: number; score: number };
    const nearest = new Map<string, Choice[]>();
    for (const slot of [...smartSlots(this.data), ...this.socialSlots(r)]) {
      if (slot.id === blockedSlot || this.reservations.current.has(slot.id) || (slot.zone === "flower" && !this.flowersVisible)) continue;
      if (slot.bench !== undefined && (r.benchCooldown > 0 || !this.benchFree(slot.bench, r))) continue;
      const distance = Math.hypot(slot.x - r.x, slot.z - r.z);
      if (avoid && Math.hypot(slot.x - avoid.x, slot.z - avoid.z) < 5) continue;
      if (!spawn && distance < ROAM.separation) continue;
      if (this.roamers.some((o) => o !== r && (Math.hypot(o.x - slot.x, o.z - slot.z) < (spawn ? 5 : ROAM.separation) ||
        (o.plan && Math.hypot(o.plan.slot.x - slot.x, o.plan.slot.z - slot.z) < ROAM.separation)))) continue;
      for (const action of slot.offers) {
        if (spawn && !["read", "daydream", "water", "warm", "jog", "fish"].includes(action)) continue;
        if (action !== "stroll" && r.activityCooldown > 0) continue;
        if ((this.rainy && !acceptsRain(action)) || preference(r.id, action) === 0) continue;
        const key = `${action}:${slot.zone}`;
        const group = nearest.get(key) ?? [];
        if (group.length === ACTIVITY.nearestPool && group[group.length - 1].distance <= distance) continue;
        group.push({ action, slot, distance, score: 0 });
        group.sort((a, b) => a.distance - b.distance);
        if (group.length > ACTIVITY.nearestPool) group.pop();
        nearest.set(key, group);
      }
    }
    const choices = Array.from(nearest.values()).flat();
    if (!choices.length) return false;
    const solid = roamingSolidTiles(this.data);
    const reachable = reachableGoals(r, choices.map((c) => c.slot), solid, this.data.size);
    const ranked = choices.filter((c, i) => {
      c.score = utilityScore(r.id, r.memory, c.action, c.slot.zone, this.time, this.rainy, spawn ? 0 : c.distance);
      return reachable[i] && c.score > 0;
    }).sort((a, b) => b.score - a.score);
    // 같은 행동·구역의 복제 후보가 상위 셋을 독점하지 않게 도달 가능한 최인접 제안으로 대표한다.
    const groups = new Set<string>();
    const shortlist = ranked.filter((c) => {
      const key = `${c.action}:${c.slot.zone}`;
      if (groups.has(key)) return false;
      groups.add(key);
      return true;
    });
    while (shortlist.length) {
      const choice = pickTopThree(shortlist, this.random)!;
      const { slot, action } = choice;
      const path = spawn ? [] : findPath(r, [slot], solid, this.data.size);
      if (path) {
        const lease = this.reservations.reserve(slot.id, r.id, "approach");
        if (lease) {
          this.walkPath(r, path, -1);
          r.plan = { slot, action, lease };
          r.bench = slot.bench ?? -1;
          if (action === "fish" || action === "jog" || action === "water" || action === "warm") {
            r.activity = action;
            r.activitySpot = slot;
          }
          if (spawn) {
            this.arrive(r);
            r.stateTime = Math.min(r.stateDuration * .4, this.random() * 12);
          }
          return true;
        }
      }
      shortlist.splice(shortlist.indexOf(choice), 1);
    }
    return false;
  }

  private arrive(r: Roamer): void {
    const plan = r.plan!;
    const { slot, action, lease } = plan;
    if (!this.reservations.owns(lease) || !this.validTarget(slot) || action === "social") {
      this.rest(r, 1);
      return;
    }
    lease.phase = "using";
    r.memory.recent = action;
    r.x = slot.x;
    r.z = slot.z;
    r.heading = slot.heading;
    if (slot.bench !== undefined) this.sit(r, this.benchOf(slot.bench)!);
    else if (r.activity) this.startActivity(r);
    else if (action === "hobby") {
      r.hobbyFace = { x: r.x + Math.sin(slot.heading), z: r.z + Math.cos(slot.heading) };
      this.enter(r, "hobby", ROAM.hobbyMin + this.random() * (ROAM.hobbyMax - ROAM.hobbyMin));
    } else {
      this.enter(r, action === "stroll" && this.random() < ROAM.fidgetChance ? "fidget" : "idle",
        ROAM.restMin + this.random() * (ROAM.restMax - ROAM.restMin));
    }
  }

  /** 활동 자리에 섰다: 그 활동을 시작한다(시간은 활동마다). */
  private startActivity(r: Roamer): void {
    const spot = r.activitySpot;
    if (!spot || !r.activity) return;
    r.path = [];
    r.x = spot.x;
    r.z = spot.z;
    const span = (min: number, max: number) => min + (max - min) * this.random();
    switch (r.activity) {
      case "fish":
        this.enter(r, "fish", span(ACTIVITY.fishMin, ACTIVITY.fishMax));
        return;
      case "water":
        this.enter(r, "water", span(ACTIVITY.waterMin, ACTIVITY.waterMax));
        return;
      case "warm":
        this.enter(r, "warm", span(ACTIVITY.warmMin, ACTIVITY.warmMax));
        return;
      case "jog":
        r.jogAngle = spot.angle ?? 0;
        r.jogDir = this.random() < 0.5 ? 1 : -1;
        r.jogRun = span(ACTIVITY.jogRunMin, ACTIVITY.jogRunMax);
        this.enter(r, "jog", r.jogRun + span(ACTIVITY.jogBreatheMin, ACTIVITY.jogBreatheMax));
        return;
    }
  }

  /** 활동을 마치거나 멈췄다: 소품을 치우고 잠깐 서 있다가 산책을 이어 간다(쿨다운). */
  private endActivity(r: Roamer, pause: number = ROAM.standUp + this.random()): void {
    this.finish(r);
    r.activity = null;
    r.activitySpot = null;
    r.activityCooldown = ACTIVITY.activityCooldown;
    this.enter(r, "idle", pause);
  }

  /** 조깅 한 걸음: 해변 호를 따라 돈다. 앞이 막혔으면 돌아서 반대로 달린다. 숨 고르기 동안은 그 자리에 선다. */
  private jog(r: Roamer, dt: number): void {
    if (r.stateTime >= r.jogRun) return;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const radius = Math.max(1, Math.hypot(r.x - this.data.layout.boundary.x, r.z - this.data.layout.boundary.z));
      let angle = r.jogAngle + (r.jogDir * r.jogSpeed * dt) / radius;
      let next = jogPoint(this.data, angle);
      // 둥근 사각형 섬·반도에서는 각도 한 칸에 가는 길이가 곳마다 달라, 실제로 간 거리가 조깅 빠르기에 맞게 각도 걸음을 고친다
      for (let fix = 0; fix < 2; fix += 1) {
        const moved = Math.hypot(next.x - r.x, next.z - r.z);
        if (!(moved > 1e-6 && moved < 4)) break;
        angle = r.jogAngle + (angle - r.jogAngle) * ((r.jogSpeed * dt) / moved);
        next = jogPoint(this.data, angle);
      }
      const blocked = Math.hypot(next.x - r.x, next.z - r.z) > r.jogSpeed * dt + .001 ||
        !roamerCanMove(this.data, r, next.x, next.z) ||
        this.roamers.some((o) => o !== r && Math.hypot(o.x - next.x, o.z - next.z) < ROAM.separation) ||
        (this.player !== null && Math.hypot(this.player.x - next.x, this.player.z - next.z) < ROAM.separation);
      if (!blocked) {
        const heading = Math.atan2(next.x - r.x, next.z - r.z);
        r.x = next.x;
        r.z = next.z;
        r.jogAngle = angle;
        if (r.plan && Math.hypot(r.x - r.plan.slot.x, r.z - r.plan.slot.z) > ROAM.separation) {
          r.memory.recent = "jog";
          this.release(r);
        }
        r.heading = turn(r.heading, heading, dt, ROAM.turnRate * 1.4);
        return;
      }
      r.jogDir = r.jogDir === 1 ? -1 : 1;
    }
  }

  /**
   * 비(천둥번개 포함)가 오는지 알린다. 오기 시작하면 벤치에 앉아 있거나 취미 중인 이웃은 바로 일어나 서서 쉰다(우산을 편다).
   * 대화 중인 이웃은 건드리지 않는다(상태가 talking이라 앉음·취미가 아니다).
   */
  setRainy(rainy: boolean, talking?: string | null): void {
    if (this.rainy === rainy) return;
    this.rainy = rainy;
    if (rainy) {
      for (const r of this.roamers) {
        if (!this.targets.has(r.id) && (this.talkTarget === r.id || talking === r.id || r.chatter)) continue;
        if (r.plan ? !acceptsRain(r.plan.action) : r.activity || r.bench >= 0 || r.state === "hobby" || r.state === "jog") {
          this.cancel(r);
        }
      }
    }
  }

  setTimeSlot(time: VillageTimeSlot): void { this.time = time; }

  setFlowersVisible(visible: boolean): void {
    if (this.flowersVisible === visible) return;
    this.flowersVisible = visible;
    if (!visible) for (const r of this.roamers) if (r.plan?.slot.zone === "flower") this.cancel(r);
  }

  private cancel(r: Roamer): void {
    const talking = this.talkTarget === r.id;
    if (r.state === "sit") r.benchCooldown = ROAM.benchCooldown;
    this.leaveActivity(r);
    r.talkResume = null;
    if (!talking) this.enter(r, "idle", ROAM.standUp);
    else if (r.state !== "talking") this.enter(r, "talking", Infinity);
  }

  dispose(): void {
    this.reservations.clear();
    this.avoidCooldowns.clear();
    this.targets.clear();
    this.passages.clear();
    this.heldIndoors.clear();
    this.doorAngles.clear();
    this.awayHouses.clear();
    this.outdoorIds = [];
    this.listeners.clear();
    for (const r of this.roamers) {
      r.plan = null;
      r.talkResume = null;
    }
    this.roamers.length = 0;
    this.overhear = null;
    this.talkTarget = null;
  }

  roamer(id: NeighborId): Roamer | undefined {
    return this.roamers.find((r) => r.id === id);
  }

  /** 해당 산책 이웃의 현재 관계 톤("reserved"·"distant"·null). */
  relationshipTone(id: NeighborId): NpcRelationshipTone | null {
    return this.relationship?.(id)?.relationshipTone ?? null;
  }

  private spawnPoint(taken: readonly FloorPoint[]): FloorPoint | null {
    const far = this.waypoints.filter((p) => taken.every((t) => Math.hypot(t.x - p.x, t.z - p.z) >= 5));
    const pool = far.length ? far : this.waypoints;
    if (pool.length === 0) return null;
    return pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
  }

  private enter(r: Roamer, state: RoamState, duration: number): void {
    r.state = state;
    r.stateTime = 0;
    r.stateDuration = duration;
    r.motionSeq += 1;
    if (state === "walk") {
      r.steering = null;
      r.stuckFrom = { x: r.x, z: r.z };
      r.stuckTime = 0;
    }
  }

  private leaveActivity(r: Roamer): void {
    this.finish(r);
    r.greetResume = null;
    r.path = [];
    r.partner = null;
    r.bench = -1;
    r.activity = null;
    r.activitySpot = null;
    r.hobbyFace = null;
    r.chatter = null;
  }

  /** 점유를 반납하고 현재 자리에서 잠시 쉬거나 둘러본다. */
  private rest(r: Roamer, duration?: number): void {
    this.leaveActivity(r);
    const rest = duration ?? ROAM.restMin + (ROAM.restMax - ROAM.restMin) * this.random();
    this.enter(r, this.random() < ROAM.fidgetChance ? "fidget" : "idle", rest);
  }

  /** 마을 야외 소품(플레이어 배치)이 바뀌면 산책 이웃 자리를 다시 계산하지 않고 벤치·활동 자리·충돌만 즉시 갱신한다. */
  setVillageData(next: VillageData): void {
    if (this.data === next) return;
    this.data = next;
    this.waypoints = roamingWaypoints(next);
    this.benches = roamingBenches(next);
    this.spots = roamingActivitySpots(next);
    const slots = new Set(smartSlots(next).map((s) => s.id));
    for (const r of this.roamers) {
      const benchGone = r.bench >= 0 && !this.benches.some((b) => b.index === r.bench);
      const planGone = Boolean(r.plan && !slots.has(r.plan.slot.id));
      if (benchGone || planGone) {
        if (r.state !== "talking") this.rest(r, 1);
        else {
          if (benchGone) r.bench = -1;
          if (planGone && r.plan) {
            this.reservations.release(r.plan.lease);
            r.plan = null;
          }
        }
      }
      if (!roamerFree(next, r.x, r.z)) {
        let moved = false;
        for (let rad = 0.5; rad <= 6 && !moved; rad += 0.5) {
          for (let i = 0; i < 12; i += 1) {
            const a = (i / 12) * twoPi;
            const nx = r.x + Math.cos(a) * rad, nz = r.z + Math.sin(a) * rad;
            if (roamerFree(next, nx, nz)) {
              r.x = nx;
              r.z = nz;
              r.path = [];
              moved = true;
              break;
            }
          }
        }
      }
    }
  }

  /** 그 벤치가 비었는지: 다른 이웃이 가는 중·앉은 벤치가 아니고, 플레이어가 곁에 서 있지 않다. */
  benchFree(index: number, me?: Roamer): boolean {
    const bench = this.benches.find((b) => b.index === index);
    if (!bench) return false;
    if (this.roamers.some((o) => o !== me && o.bench === index)) return false;
    const lease = this.reservations.current.get(`bench:${index}`);
    if (lease) return lease.reservedBy === me?.id;
    const p = this.player;
    return !p || Math.hypot(p.x - bench.x, p.z - bench.z) > ROAM.benchPlayerRadius;
  }

  /** 벤치 차례로 벤치 자료(가운데·정면·서는 자리). */
  benchOf(index: number): RoamBench | undefined {
    return this.benches.find((b) => b.index === index);
  }

  private walkPath(r: Roamer, path: FloorPoint[], goal: number): void {
    r.path = path;
    r.goal = goal;
    r.partner = null;
    r.bench = -1;
    r.activity = null;
    r.activitySpot = null;
    r.hobbyFace = null;
    this.enter(r, "walk", Infinity);
  }

  /** 벤치 앞에 왔다: 벤치 정면을 보고 앉아 멍을 때리거나 책을 읽는다(그리기가 좌석으로 옮겨 앉는 자세·책을 얹는다). */
  private sit(r: Roamer, bench: RoamBench): void {
    r.path = [];
    r.x = bench.approach.x;
    r.z = bench.approach.z;
    r.bench = bench.index;
    const chosen = r.plan?.action;
    r.sitMode = chosen === "read" || chosen === "daydream" ? chosen : this.random() < READ_CHANCE[r.id] ? "read" : "daydream";
    this.enter(r, "sit", ROAM.sitMin + (ROAM.sitMax - ROAM.sitMin) * this.random());
  }

  /** 앉아 있던 이웃이 일어난다(잠깐 서 있다가 산책을 이어 간다). */
  private standUp(r: Roamer): void {
    this.finish(r);
    r.bench = -1;
    r.benchCooldown = ROAM.benchCooldown;
    r.activityCooldown = ACTIVITY.activityCooldown;
    this.enter(r, "idle", ROAM.standUp);
  }

  /** 의사결정 경계에서만 점수를 계산한다. 제안이 없으면 안전한 웨이포인트로 걷는다. */
  private walkOn(r: Roamer, blockedSlot?: string, avoid?: FloorPoint): void {
    this.finish(r);
    r.bench = -1;
    r.activity = null;
    r.activitySpot = null;
    if (this.choose(r, false, avoid, blockedSlot)) return;
    const others = this.roamers.filter((o) => o !== r);
    const pool = this.waypoints.filter((p, i) => {
      const distance = Math.hypot(p.x - r.x, p.z - r.z);
      return i !== r.goal && distance >= ROAM.nextMin &&
        others.every((o) => o.goal !== i && Math.hypot(o.x - p.x, o.z - p.z) > 2 &&
          (!o.plan || Math.hypot(o.plan.slot.x - p.x, o.plan.slot.z - p.z) > ROAM.separation));
    });
    const awayPool = avoid ? pool.filter((p) => Math.hypot(p.x - avoid.x, p.z - avoid.z) >= 3) : pool;
    const candidates = awayPool.length ? awayPool : pool;
    const path = candidates.length && findPath(r, candidates, roamingSolidTiles(this.data), this.data.size);
    if (path && path.length) {
      const end = path[path.length - 1];
      this.walkPath(r, path, this.waypoints.findIndex((p) => p.x === end.x && p.z === end.z));
      return;
    }
    this.rest(r, ROAM.restMin);
  }

  captureVisit(r: Roamer, override?: NpcVisitActivity) {
    const activity = override ?? npcVisitActivity(r.state, r.sitMode);
    if (this.location(r.id) !== "outdoor") return { activity };
    const plan = r.plan;
    const phase = plan?.lease.phase;
    const heldUsing = phase === "heldForTalk" && r.greetResume !== null && r.greetResume.state !== "walk";
    if (!plan || activity === "SOCIAL" || plan.action === "social" || (phase !== "using" && !heldUsing) ||
        !this.reservations.owns(plan.lease) || !plan.slot.placeTag ||
        (plan.slot.placeTag === "FLOWERS" && !this.flowersVisible)) return { activity };
    return { activity, placeTag: plan.slot.placeTag };
  }

  /**
   * 플레이어가 이 이웃에게 말을 걸러 간다: 이웃은 그 자리에 멈춰 플레이어를 보고 기다린다(talking).
   * 플레이어가 설 자리(이웃에게서 talkDistance, 플레이어가 오는 쪽)를 돌려준다. 설 곳이 없으면 null.
   */
  beginTalk(id: NeighborId, player: FloorPoint, standable: (x: number, z: number) => boolean): FloorPoint | null {
    const r = this.roamer(id);
    if (!r) return null;
    const spot = talkSpot(r, player, (x, z) => standable(x, z) && (this.data.size.canTravel?.(r.x, r.z, x, z, BODY_RADIUS) ?? true));
    if (!spot) return null;
    if (this.talkTarget && this.talkTarget !== id) this.endTalk();
    if (this.overhear) this.endOverhear(id);
    this.talkTarget = id;
    if (r.greetResume) this.restoreGreeting(r);
    if (r.state === "social") this.finish(r);
    const partner = r.partner ? this.roamer(r.partner) : undefined;
    if (partner && partner.state === "social") this.rest(partner, 1 + this.random());
    // 하던 활동은 취소하지 않는다: 앉은·낚시·물주기·숨 고르기는 그 자세로 시간만 멈추고, 활동하러 가던 길은 잡아 두었다가 대화가 끝나면 이어 간다
    if (!r.talkResume) {
      r.talkResume = this.captureResume(r);
      if (r.talkResume && r.plan) r.talkResume.lease = r.plan.lease;
    }
    if (r.plan && r.talkResume) r.plan.lease.phase = "heldForTalk";
    const resume = r.talkResume;
    r.partner = null;
    r.talkGreet = false;
    if (this.heldActivity(r)) return spot;
    r.hobbyFace = null;
    r.path = [];
    if (resume?.kind !== "walk") {
      r.bench = -1;
      r.activity = null;
      r.activitySpot = null;
    }
    this.enter(r, "talking", Infinity);
    return spot;
  }

  /** 말을 걸 때 이웃이 하던 활동을 잡는다(이을 활동이 없으면 null). 조깅 달리기는 대화 동안 숨 고르기로 선다. */
  private captureResume(r: Roamer): TalkResume | null {
    if (r.state === "jog") {
      if (r.stateTime >= r.jogRun) return { kind: "hold" };
      const resume: TalkResume = { kind: "jog", jogRun: r.jogRun };
      r.jogRun = r.stateTime;
      return resume;
    }
    if (r.state === "sit" || r.state === "fish" || r.state === "water" || r.state === "warm" || r.state === "hobby") return { kind: "hold" };
    if ((r.state === "idle" || r.state === "fidget") && r.plan?.lease.phase === "using") {
      return { kind: "slot", state: r.state, remaining: r.stateDuration - r.stateTime };
    }
    if ((r.state === "walk" || r.state === "greetPlayer") && (r.plan || (r.activity && r.activitySpot) || r.bench >= 0)) {
      return { kind: "walk", goal: r.goal };
    }
    return null;
  }

  /** 대화를 마친 이웃이 하던 활동을 이어 간다. 이을 수 없으면(비가 오거나 이미 다른 상태) false. */
  private resumeAfterTalk(r: Roamer, resume: TalkResume): boolean {
    const plan = r.plan;
    if (resume.lease && (plan?.lease !== resume.lease || !this.reservations.owns(resume.lease))) return false;
    if (plan && (!this.reservations.owns(plan.lease) || !this.validTarget(plan.slot) || (this.rainy && !acceptsRain(plan.action)))) return false;
    if (resume.kind === "walk") {
      if (r.state !== "talking") return false;
      if (!plan && this.rainy) return false;
      const goal = plan?.slot ?? r.activitySpot ?? this.benchOf(r.bench)?.approach;
      const path = goal && findPath(r, [goal], roamingSolidTiles(this.data), this.data.size);
      if (!path) return false;
      if (plan) plan.lease.phase = "approach";
      r.path = path;
      r.goal = resume.goal;
      this.enter(r, "walk", Infinity);
      return true;
    }
    if (plan) plan.lease.phase = "using";
    if (resume.kind === "slot") {
      this.enter(r, resume.state, Math.max(resume.remaining, ACTIVITY.talkResumeMin));
      return true;
    }
    if (!plan && !ACTIVITY_STATES.includes(r.state) && r.state !== "hobby") return false;
    if (this.rainy && !plan) {
      if (r.state === "sit") this.standUp(r);
      else if (r.state === "hobby") {
        r.hobbyFace = null;
        this.enter(r, "idle", ROAM.standUp + this.random());
      } else this.endActivity(r);
      return true;
    }
    // 대화로 멈춘 활동이 곧바로 끊기지 않게 최소한은 더 남긴다
    const min = ACTIVITY.talkResumeMin;
    if (resume.kind === "jog") {
      r.jogRun = resume.jogRun;
      const left = r.jogRun - r.stateTime;
      if (left < min) {
        r.jogRun += min - left;
        r.stateDuration += min - left;
      }
      return true;
    }
    if (r.stateDuration - r.stateTime < min) r.stateDuration = r.stateTime + min;
    return true;
  }

  /**
   * 수다를 떠는 이웃(social)을 눌렀다: 두 이웃의 수다를 붙들어(끝나지 않게) 플레이어가 엿듣는다. 상대 이웃을 돌려준다.
   * 그 이웃이 지금 수다 중이 아니면 null(부르는 쪽은 1:1 대화로 간다).
   */
  beginOverhear(id: NeighborId): NeighborId | null {
    const r = this.roamer(id);
    const other = r?.partner ? this.roamer(r.partner) : undefined;
    if (!r || !other || r.state !== "social" || other.state !== "social" || other.partner !== id) return null;
    if (this.talkTarget) this.endTalk();
    this.overhear = { tapped: id, partner: other.id };
    for (const x of [r, other]) {
      x.stateDuration = Infinity;
      x.chatter = "listen";
    }
    return other.id;
  }

  /**
   * 엿들으러 플레이어가 설 자리: 두 이웃 가운데에서 둘을 잇는 선의 옆(플레이어가 오는 쪽)으로 overhearDistance.
   * 막혔으면 좌우로 20°씩 돌려 본다. 셋이 삼각형으로 서서 대화 카메라에 함께 담긴다.
   */
  overhearSpot(player: FloorPoint, standable: (x: number, z: number) => boolean): FloorPoint | null {
    const pair = this.overhear;
    const a = pair ? this.roamer(pair.tapped) : undefined;
    const b = pair ? this.roamer(pair.partner) : undefined;
    if (!a || !b) return null;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    let nx = -(b.z - a.z);
    let nz = b.x - a.x;
    const len = Math.hypot(nx, nz) || 1;
    nx /= len;
    nz /= len;
    if (nx * (player.x - mid.x) + nz * (player.z - mid.z) < 0) {
      nx = -nx;
      nz = -nz;
    }
    const base = Math.atan2(nx, nz);
    for (const offset of [0, 1, -1, 2, -2, 3, -3]) {
      const ang = base + (offset * Math.PI) / 9;
      const spot = { x: mid.x + Math.sin(ang) * ROAM.overhearDistance, z: mid.z + Math.cos(ang) * ROAM.overhearDistance };
      if (Math.hypot(spot.x - a.x, spot.z - a.z) < 1 || Math.hypot(spot.x - b.x, spot.z - b.z) < 1) continue;
      if (standable(spot.x, spot.z)) return spot;
    }
    return null;
  }

  /** 엿듣는 수다의 이번 턴 화자: 말하는 쪽은 수다 동작(Talk)을 새로 시작하고(motionSeq), 듣는 쪽은 화자를 본다. */
  setChatterSpeaker(id: NeighborId): void {
    const pair = this.overhear;
    if (!pair || (id !== pair.tapped && id !== pair.partner)) return;
    for (const other of [pair.tapped, pair.partner]) {
      const r = this.roamer(other);
      if (!r || r.state !== "social") continue;
      r.chatter = other === id ? "speak" : "listen";
      if (other === id) r.motionSeq += 1;
    }
  }

  /** 엿듣기를 마친다: 두 이웃은 수다를 마치고(쿨다운) 잠깐 쉬었다 산책을 이어 간다. keep은 곧바로 1:1 대화로 넘어갈 이웃이다. */
  endOverhear(keep?: NeighborId): void {
    const pair = this.overhear;
    this.overhear = null;
    if (!pair) return;
    for (const id of [pair.tapped, pair.partner]) {
      const r = this.roamer(id);
      if (!r) continue;
      r.chatter = null;
      if (r.state !== "social") continue;
      this.finish(r);
      r.socialCooldown = ROAM.socialCooldown;
      if (id === keep) {
        r.partner = null;
        continue;
      }
      this.rest(r, 1 + this.random());
    }
  }

  /** 대화하러 온 플레이어가 곁에 섰다: 대화 상대가 손을 한 번 흔든다(그리기가 motionSeq로 안다). 대화 상대가 없으면 false. */
  cueTalkGreet(): boolean {
    const r = this.talkTarget ? this.roamer(this.talkTarget) : undefined;
    if (!r || r.state !== "talking") return false;
    r.talkGreet = true;
    r.motionSeq += 1;
    return true;
  }

  /** 대화를 마치거나 거뒀다: 하던 활동(벤치·낚시·조깅·물주기·활동하러 가던 길)이 있으면 이어 가고, 아니면 잠깐 쉬었다 다시 산책한다. */
  endTalk(): void {
    const r = this.talkTarget ? this.roamer(this.talkTarget) : undefined;
    this.talkTarget = null;
    if (!r) return;
    const resume = r.talkResume;
    if (!this.targets.has(r.id)) {
      this.leaveActivity(r);
      r.talkResume = null;
      this.enter(r, "idle", 1);
      return;
    }
    if (resume) {
      const resumed = this.resumeAfterTalk(r, resume);
      if (resumed) r.socialCooldown = Math.max(r.socialCooldown, 6);
      else this.rest(r, 1.2);
      r.talkResume = null;
      return;
    }
    if (r.state === "talking") {
      r.socialCooldown = Math.max(r.socialCooldown, 6);
      this.rest(r, 1.2 + this.random());
    }
  }

  /**
   * 플레이어가 계속 밀어 이웃이 살짝 뒤로 밀려나도 되는지: 걷기·쉬기·딴짓·취미·인사·수다 중일 때만이다.
   * 벤치에 앉았거나 낚시·물주기·조깅 중이거나, 말을 걸러 오는 대화 상대이거나, 플레이어가 엿듣는 수다면 밀리지 않는다.
   */
  shovable(r: Roamer): boolean {
    if (this.passages.has(r.id) || r.id === this.talkTarget || r.nudge) return false;
    if (this.overhear && (r.id === this.overhear.tapped || r.id === this.overhear.partner)) return false;
    return r.state === "walk" || r.state === "idle" || r.state === "fidget" || r.state === "hobby" || r.state === "greetPlayer" ||
      r.state === "social";
  }

  /**
   * 플레이어(from)가 계속 밀었다: 이웃이 플레이어 반대쪽으로 shoveSeconds 동안 살짝 밀려난다.
   * 밀려 갈 길은 걸을 수 있는 곳(roamerFree: 건물·물·절벽·소품·문 앞 구역 밖)만이고, 길 중간이 막히면 그 앞까지만 간다.
   * 밀려 갈 거리(칸)를 돌려준다. 밀릴 수 없으면(shovable이 아니거나 바로 뒤가 막혔으면) 0.
   */
  shove(id: NeighborId, from: FloorPoint, distance: number = ROAM.shoveDistance): number {
    const r = this.roamer(id);
    if (!r || !this.shovable(r)) return 0;
    let dx = r.x - from.x;
    let dz = r.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-6) {
      dx /= d;
      dz /= d;
    } else {
      dx = -Math.sin(r.heading);
      dz = -Math.cos(r.heading);
    }
    const steps = 6;
    let reach = 0;
    for (let i = 1; i <= steps; i += 1) {
      const t = (distance * i) / steps;
      if (!roamerCanMove(this.data, r, r.x + dx * t, r.z + dz * t)) break;
      reach = t;
    }
    if (reach < 0.02) return 0;
    r.nudge = { x: r.x + dx * reach, z: r.z + dz * reach, left: ROAM.shoveSeconds };
    return reach;
  }

  /** 밀려나는 중이면 한 프레임만큼 밀려 간다(처음에 빠르고 끝에 느리게). 밀려나는 중이었으면 true. */
  private stepNudge(r: Roamer, dt: number): boolean {
    const n = r.nudge;
    if (!n) return false;
    const k = n.left <= dt ? 1 : Math.min(1, (dt / n.left) * 1.8);
    const nx = r.x + (n.x - r.x) * k;
    const nz = r.z + (n.z - r.z) * k;
    if (roamerCanMove(this.data, r, nx, nz)) {
      r.x = nx;
      r.z = nz;
    } else n.left = 0;
    n.left -= dt;
    if (n.left <= 0) r.nudge = null;
    // 밀려난 만큼은 막힌 것이 아니다
    r.stuckFrom = { x: r.x, z: r.z };
    r.stuckTime = 0;
    return true;
  }

  /** 한 프레임 진행. player는 플레이어 바닥 자리(없으면 null). */
  update(dt: number, player: FloorPoint | null, frame: PassageFrame = {}): void {
    const step = Math.min(Math.max(0, dt), 0.1);
    if (step <= 0) return;
    this.player = player;
    this.stepPassages(step, player, frame);
    for (const [id, left] of this.avoidCooldowns) {
      if (left <= step) this.avoidCooldowns.delete(id);
      else this.avoidCooldowns.set(id, left - step);
    }
    for (const r of this.roamers) {
      if (this.passages.has(r.id)) continue;
      // 말을 건 상대가 하던 활동(앉기·낚시·물주기·숨 고르기)은 대화 동안 시간이 흐르지 않는다
      const paused = this.talkTarget === r.id || r.greetResume || r.state === "greetPlayer" || !!r.chatter;
      if (!paused) {
        const action = this.activeEffect(r);
        advanceNeeds(r.memory.needs, r.id, action, step);
      }
      if (!r.greetResume && !this.heldActivity(r)) r.stateTime += step;
      if (r.plan?.slot.resident && !this.validTarget(r.plan.slot)) this.cancel(r);
      r.sincePlayerGreeting += step;
      r.socialCooldown = Math.max(0, r.socialCooldown - step);
      r.benchCooldown = Math.max(0, r.benchCooldown - step);
      r.activityCooldown = Math.max(0, r.activityCooldown - step);
    }
    // 이웃끼리 인사(둘 다 걷거나 쉬는 중이고 쿨다운이 끝났으면)
    for (let i = 0; i < this.roamers.length; i += 1) {
      for (let j = i + 1; j < this.roamers.length; j += 1) {
        const a = this.roamers[i];
        const b = this.roamers[j];
        if (!this.canSocial(a, player) || !this.canSocial(b, player)) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) > ROAM.socialRadius) continue;
        if (!safeStop(this.data, a) || !safeStop(this.data, b)) continue;
        if (!this.availablePartner(a, b) || !this.availablePartner(b, a)) continue;
        if (this.data.size.canTravel && !this.data.size.canTravel(a.x, a.z, b.x, b.z, BODY_RADIUS)) continue;
        const duration = ROAM.socialMin + (ROAM.socialMax - ROAM.socialMin) * this.random();
        // 둘 다 활동 중이면(벤치·낚시·물주기) 각자 하던 일을 한다
        if (this.chattyActivity(a) && this.chattyActivity(b)) continue;
        for (const [me, other, lead] of [[a, b, true], [b, a, false]] as const) {
          // 활동하던 쪽은 소품을 치우고(그리기가 상태로 안다) 일어나며, 한동안 다시 앉거나 활동하지 않는다
          if (me.state === "sit") me.benchCooldown = ROAM.benchCooldown;
          if (this.chattyActivity(me)) me.activityCooldown = ACTIVITY.activityCooldown;
          this.leaveActivity(me);
          const slot: SmartSlot = { id: `pair:${me.id}`, x: me.x, z: me.z, heading: me.heading,
            offers: ["social"], capacity: 1, zone: "resident" };
          const lease = this.reservations.reserve(slot.id, me.id, "using")!;
          me.plan = { slot, action: "social", lease };
          me.partner = other.id;
          me.socialLead = lead;
          this.enter(me, "social", duration);
        }
      }
    }
    for (const r of this.roamers) {
      const waitingForDialogue = !this.targets.has(r.id) && frame.talking === r.id && this.talkTarget !== r.id;
      if ((!this.passages.has(r.id) || this.talkTarget === r.id) && !waitingForDialogue) this.step(r, step, player);
      r.memory.benchCooldown = r.benchCooldown;
      r.memory.activityCooldown = r.activityCooldown;
      if (!this.sessionAttached) this.session?.set(`${this.villageKey}:${r.id}`, r.memory);
    }
    this.sessionAttached = true;
  }

  private availablePartner(r: Roamer, other: Roamer): boolean {
    const visitor = this.reservations.current.get(`resident:${r.id}`);
    return (!visitor || visitor.reservedBy === other.id) && (!r.plan?.slot.resident || r.plan.slot.resident.id === other.id);
  }

  private activeEffect(r: Roamer): Interaction | "breathe" | null {
    if (r.state === "walk") return "stroll";
    if (r.state === "jog") return jogRunning(r) ? "jog" : "breathe";
    if (r.state === "sit") return r.sitMode;
    if (r.state === "fish" || r.state === "water" || r.state === "warm" || r.state === "social" || r.state === "hobby") return r.state;
    if (r.plan?.action === "observe") return "observe";
    return "stand";
  }

  /** 수다를 받아 줄 만큼 활동(벤치·낚시·물주기)을 즐겼는지. left를 주면 활동이 그만큼은 남아 있어야 한다. */
  private chattyActivity(r: Roamer, left = 0): boolean {
    return (r.state === "sit" || r.state === "fish" || r.state === "water" || r.state === "warm") && r.stateTime >= ACTIVITY.socialAfter &&
      r.stateDuration - r.stateTime >= left;
  }

  private canSocial(r: Roamer, player: FloorPoint | null): boolean {
    if (this.passages.has(r.id)) return false;
    if (r.greetResume !== null || r.socialCooldown > 0 || r.id === this.talkTarget) return false;
    if (this.overhear && (r.id === this.overhear.tapped || r.id === this.overhear.partner)) return false;
    if (r.state !== "walk" && r.state !== "idle" && r.state !== "fidget" && r.state !== "hobby" && !this.chattyActivity(r)) return false;
    // 플레이어가 곁에 있으면 플레이어에게 인사하는 쪽이 먼저다
    if (!player) return true;
    const profile = this.greetingProfile(r);
    return r.sincePlayerGreeting < profile.cooldown || Math.hypot(player.x - r.x, player.z - r.z) > profile.enter;
  }

  /** 말을 건 상대가 하던 활동 자세 그대로 대화를 기다리는 중인지(비가 오면 활동을 접으니 아니다). */
  private heldActivity(r: Roamer): boolean {
    return r.id === this.talkTarget && (r.talkResume?.kind === "hold" || r.talkResume?.kind === "jog");
  }

  /** 대화를 기다리며 활동 자세를 지킨다: 벤치·낚시·물주기는 하던 방향을 보고(그리기가 고개만 돌린다), 조깅은 서서 플레이어를 본다. */
  private holdActivity(r: Roamer, dt: number, player: FloorPoint | null, toPlayer: number): void {
    if (r.state === "sit") {
      const bench = this.benchOf(r.bench);
      if (!bench) {
        this.standUp(r);
        return;
      }
      r.heading = turn(r.heading, bench.heading, dt, ROAM.turnRate);
    } else if (r.state === "jog") {
      if (player && toPlayer > 1e-3) r.heading = turn(r.heading, Math.atan2(player.x - r.x, player.z - r.z), dt, ROAM.turnRate);
    } else if (r.state === "hobby") {
      if (r.hobbyFace) r.heading = turn(r.heading, Math.atan2(r.hobbyFace.x - r.x, r.hobbyFace.z - r.z), dt, ROAM.turnRate);
    } else if (r.activitySpot) r.heading = turn(r.heading, r.activitySpot.heading, dt, ROAM.turnRate);
    else if (!r.plan) this.endActivity(r);
  }

  private greetingProfile(r: Roamer) {
    const relationship = this.relationship?.(r.id);
    if (relationship?.relationshipTone) return GREETING[relationship.relationshipTone];
    return (relationship?.level ?? 0) >= 3 ? GREETING.friendly : GREETING.usual;
  }

  private step(r: Roamer, dt: number, player: FloorPoint | null): void {
    // 밀려나는 동안은 걷지 않는다(밀려난 뒤 하던 일을 이어 간다)
    if (this.stepNudge(r, dt) && r.state === "walk") return;
    const toPlayer = player ? Math.hypot(player.x - r.x, player.z - r.z) : Infinity;
    if (r.greetingExit !== null && toPlayer > r.greetingExit) r.greetingExit = null;
    const profile = this.greetingProfile(r);
    const enter = jogRunning(r) ? Math.min(ROAM.jogGreetEnter, profile.enter) : profile.enter;
    const greet = r.greetingExit === null && r.sincePlayerGreeting >= profile.cooldown && toPlayer <= enter && player !== null &&
      (this.data.size.canTravel?.(r.x, r.z, player.x, player.z, BODY_RADIUS) ?? true) &&
      r.id !== this.talkTarget && !r.chatter && r.state !== "social";
    const wave = greet && profile.wave;
    if (greet) {
      r.greetingExit = profile.exit;
      r.sincePlayerGreeting = 0;
      r.memory.needs.social = Math.min(100, r.memory.needs.social + 3);
    }
    if (r.id === this.talkTarget) {
      if (this.heldActivity(r)) {
        this.holdActivity(r, dt, player, toPlayer);
        return;
      }
      if (r.state !== "talking") this.enter(r, "talking", Infinity);
      if (player && toPlayer > 1e-3) r.heading = turn(r.heading, Math.atan2(player.x - r.x, player.z - r.z), dt, ROAM.turnRate);
      return;
    }
    if (r.greetResume && r.state !== "greetPlayer") {
      if (r.greetingExit !== null) return;
      this.restoreGreeting(r);
    }
    // 앉거나 낚시·물주기 중에는 일어나지 않고 고개만 돌린다(손을 흔들지 않으니 서운·냉랭한 이웃도 같은 경계에서 하던 일을 잠시 멈춘다)
    if (r.plan && (r.state === "sit" || r.state === "fish" || r.state === "water" || r.state === "warm") && greet) {
      this.pauseForGreeting(r);
      return;
    }
    switch (r.state) {
      case "walk":
      case "idle":
      case "fidget":
      case "hobby":
        // 플레이어가 다가오면 하던 취미도 풀고 인사한다(그리기가 자세를 부드럽게 푼다)
        if (player && wave) {
          this.pauseForGreeting(r);
          this.enter(r, "greetPlayer", Infinity);
          break;
        }
        if (r.state === "walk") this.walk(r, dt, player);
        else {
          if (r.hobbyFace) r.heading = turn(r.heading, Math.atan2(r.hobbyFace.x - r.x, r.hobbyFace.z - r.z), dt, ROAM.turnRate);
          // 냉랭(-2) 이웃은 쉬기·딴짓 중 플레이어가 매우 가까이 오면 자연스럽게 다른 웨이포인트로 조기 출발해 거리를 둔다
          const distantClose = (r.state === "idle" || r.state === "fidget") &&
            player !== null &&
            this.relationshipTone(r.id) === "distant" &&
            toPlayer <= DISTANT_AVOID_RADIUS &&
            (this.avoidCooldowns.get(r.id) ?? 0) <= 0 &&
            (this.data.size.canTravel?.(r.x, r.z, player.x, player.z, BODY_RADIUS) ?? true);
          if (distantClose) {
            this.avoidCooldowns.set(r.id, 3);
            this.walkOn(r, undefined, player);
          } else if (r.stateTime >= r.stateDuration) this.walkOn(r);
        }
        return;
      case "sit": {
        // 앉은 채로 벤치 정면을 본다(플레이어가 곁에 와도 앉아 있고, 그리기가 고개만 돌린다)
        const bench = this.benchOf(r.bench);
        if (bench) r.heading = turn(r.heading, bench.heading, dt, ROAM.turnRate);
        if (!bench || r.stateTime >= r.stateDuration) this.standUp(r);
        return;
      }
      case "fish":
      case "water":
      case "warm": {
        // 바다(낚시)·나무·원예대(물주기)·화덕(불 쬐기)을 본 채로 느긋하게 한다(플레이어가 곁에 와도 하던 일을 하고, 그리기가 고개만 돌린다)
        if (r.activitySpot) r.heading = turn(r.heading, r.activitySpot.heading, dt, ROAM.turnRate);
        if (!r.activitySpot || r.stateTime >= r.stateDuration) this.endActivity(r);
        return;
      }
      case "jog": {
        // 달리는 중에 플레이어가 다가오면 멈춰 인사한다(숨 고르기 중이면 하던 대로 쉰다)
        if (player && wave && r.stateTime < r.jogRun) {
          this.pauseForGreeting(r);
          if (!r.plan) {
            r.activity = null;
            r.activitySpot = null;
            r.activityCooldown = ACTIVITY.activityCooldown;
          }
          this.enter(r, "greetPlayer", Infinity);
          break;
        }
        this.jog(r, dt);
        if (r.stateTime >= r.stateDuration) this.endActivity(r);
        return;
      }
      case "social": {
        const other = r.partner ? this.roamer(r.partner) : undefined;
        if (!other || other.state !== "social" || other.partner !== r.id) {
          r.socialCooldown = ROAM.socialCooldown;
          r.chatter = null;
          if (this.overhear && (this.overhear.tapped === r.id || this.overhear.partner === r.id)) this.overhear = null;
          this.rest(r, 1 + this.random());
          return;
        }
        r.heading = turn(r.heading, Math.atan2(other.x - r.x, other.z - r.z), dt, ROAM.turnRate);
        if (r.stateTime >= r.stateDuration) {
          r.socialCooldown = ROAM.socialCooldown;
          r.partner = null;
          this.walkOn(r);
        }
        return;
      }
      case "greetPlayer":
        if (r.greetingExit === null) {
          if (r.greetResume) this.restoreGreeting(r);
          else if (r.path.length > 0) this.enter(r, "walk", Infinity);
          else this.walkOn(r);
          return;
        }
        break;
      case "talking":
        // 대화 상대가 아닌데 talking이면(대화가 끝났다) 쉬었다 걷는다
        this.rest(r, 1);
        return;
    }
    if (r.state === "greetPlayer" && player && toPlayer > 1e-3) {
      r.heading = turn(r.heading, Math.atan2(player.x - r.x, player.z - r.z), dt, ROAM.turnRate);
    }
  }

  private pauseForGreeting(r: Roamer): void {
    if (!r.plan) return;
    r.greetResume = { state: r.state, time: r.stateTime, duration: r.stateDuration };
    r.plan.lease.phase = "heldForTalk";
  }

  private restoreGreeting(r: Roamer): void {
    const resume = r.greetResume!;
    r.greetResume = null;
    if (r.state !== resume.state) {
      this.enter(r, resume.state, resume.duration);
      r.stateTime = resume.time;
    }
    if (r.plan) r.plan.lease.phase = resume.state === "walk" ? "approach" : "using";
  }

  private walk(r: Roamer, dt: number, player: FloorPoint | null): void {
    let target = r.path[0];
    while (target && Math.hypot(target.x - r.x, target.z - r.z) < 0.06) {
      r.path.shift();
      target = r.path[0];
    }
    if (!target) {
      if (r.plan) {
        if (Math.hypot(r.x - r.plan.slot.x, r.z - r.plan.slot.z) < .3) this.arrive(r);
        else this.rest(r, 1);
        return;
      }
      // 벤치 앞에 왔으면(아직 비었으면) 앉고, 활동 자리에 왔으면(다른 이웃이 차지하지 않았으면) 활동을 시작한다
      const bench = r.bench >= 0 ? this.benchOf(r.bench) : undefined;
      const spot = r.activitySpot;
      if (bench && !this.rainy && this.benchFree(bench.index, r) && Math.hypot(bench.approach.x - r.x, bench.approach.z - r.z) < 0.3) this.sit(r, bench);
      else if (spot && r.activity && !this.rainy && Math.hypot(spot.x - r.x, spot.z - r.z) < 0.3) this.startActivity(r);
      else this.rest(r);
      return;
    }
    const x = r.x, z = r.z;
    const tone = this.relationshipTone(r.id);
    const playerSep = tone === "distant" ? PLAYER_SEPARATION.distant
      : tone === "reserved" ? PLAYER_SEPARATION.reserved
      : PLAYER_SEPARATION.usual;
    this.steering.walk(r, target, this.roamers, player, r.speed, dt, playerSep);
    if (r.x !== x || r.z !== z) r.heading = turn(r.heading, Math.atan2(r.x - x, r.z - z), dt, ROAM.turnRate);
    // 막힘: stuckSeconds 동안 stuckDistance도 못 갔으면 새 목표를 고른다
    r.stuckTime += dt;
    if (r.stuckTime >= ROAM.stuckSeconds) {
      const moved = Math.hypot(r.x - r.stuckFrom.x, r.z - r.stuckFrom.z);
      r.stuckFrom = { x: r.x, z: r.z };
      r.stuckTime = 0;
      if (moved < ROAM.stuckDistance) this.walkOn(r, r.plan?.slot.id);
    }
  }
}

/** 조깅 중 달리는 때인지(숨 고르기 전). */
export function jogRunning(r: Pick<Roamer, "state" | "stateTime" | "jogRun">): boolean {
  return r.state === "jog" && r.stateTime < r.jogRun;
}

/** 각도가 카메라 앞뒤 줄(+z 쪽 0, −z 쪽 π)에서 talkFrontClearance 안인지. */
function facesCameraLine(angle: number): boolean {
  const a = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
  return a < ROAM.talkFrontClearance - 1e-6 || a > Math.PI - ROAM.talkFrontClearance + 1e-6;
}

/**
 * 플레이어가 대화하러 설 자리: 이웃에게서 talkDistance 떨어진, 플레이어가 오는 쪽. 그 자리가 막혔으면 좌우로 30°씩 돌려 본다.
 * 오는 쪽이 카메라 앞뒤 줄(이웃 바로 앞·뒤)이면 같은 쪽 대각선 앞·뒤(talkFrontClearance)로 비켜, 대화를 마치고 카메라가 돌아와도
 * 두 캐릭터가 화면에서 겹쳐 서지 않게 한다. 돌려 볼 때도 앞뒤 줄 자리는 다른 자리가 모두 막혔을 때만 쓴다.
 */
export function talkSpot(r: { x: number; z: number }, player: FloorPoint, standable: (x: number, z: number) => boolean): FloorPoint | null {
  let base = Math.hypot(player.x - r.x, player.z - r.z) > 1e-3 ? Math.atan2(player.x - r.x, player.z - r.z) : 0;
  if (facesCameraLine(base)) {
    const side = Math.sin(base) < 0 ? -1 : 1;
    base = side * (Math.cos(base) < 0 ? Math.PI - ROAM.talkFrontClearance : ROAM.talkFrontClearance);
  }
  const angles = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map((offset) => base + (offset * Math.PI) / 6);
  for (const a of [...angles.filter((a) => !facesCameraLine(a)), ...angles.filter(facesCameraLine)]) {
    const spot = { x: r.x + Math.sin(a) * ROAM.talkDistance, z: r.z + Math.cos(a) * ROAM.talkDistance };
    if (standable(spot.x, spot.z)) return spot;
  }
  return null;
}
