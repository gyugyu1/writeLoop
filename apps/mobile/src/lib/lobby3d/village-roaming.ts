import { BODY_RADIUS, findPath, isFree } from "./engine/pathfinding";
import type { FloorPoint } from "./engine/types";
import type { NeighborId } from "./neighbor-house";
import type { VillageData } from "./village";
import {
  ACTIVITY, ACTIVITY_WEIGHTS, READ_CHANCE, fishingSpots, jogPoint, joggingSpots, wateringSpots,
  type ActivitySpot, type RoamActivity, type SitMode
} from "./village-activities";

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
//                활동(sit·fish·jog·water)은 쉬고 나서 다음 목표를 고를 때 이웃별 가중치(ACTIVITY_WEIGHTS)로 고르고, 마친 뒤 쿨다운 동안은 다시 하지 않는다.
//                마을에 들어설 때(initialActivities) 이웃 가운데 최소 1명은 이미 활동 중인 모습으로 나타난다. 비가 오면 활동하지 않는다.
//   social       산책 이웃 둘이 가까워지면(쿨다운) 8~12초 서로 보며 인사(Greet)·수다(Talk). 쉬는 이웃 곁으로 일부러 다가가 만나기도 한다.
//                벤치·낚시·물주기를 socialAfter초 넘게 즐긴 이웃에게도 다가가 수다를 건다(받는 쪽은 소품을 치우고 일어난다. 둘 다 활동 중이면 걸지 않는다).
//                플레이어가 둘 중 하나를 누르면 엿듣기(beginOverhear): 수다가 끝나지 않게 붙들고, 화면이 턴마다 말하는 쪽(chatter)을 정한다
//   greetPlayer  플레이어가 가까워지면 멈춰 플레이어 쪽으로 돌아 손을 흔든다(멀어지면 산책을 이어 간다)
//   talking      플레이어와 대화 중(또는 대화하러 다가오는 중)이면 제자리에서 플레이어와 마주 본다
//                단, 벤치·낚시·조깅·물주기·취미 중인 이웃은 상태를 바꾸지 않고 그 자세로 시간만 멈춘 채 대화를 기다리고(앉은 채 고개만 돌려 플레이어를 본다), 활동 자리로 걸어가던 이웃은 길을 잡아 둔다. 대화가 끝나면(endTalk) 하던 활동을 이어 간다(최소 talkResumeMin초는 남긴다. 비가 오면 접는다)
// 머리 위 3D 말풍선은 띄우지 않는다(village-npc-neighbor 규칙). 대화는 아래 대화창(NpcMissionSheet)으로만 한다.

export type RoamState = "walk" | "idle" | "fidget" | "hobby" | "sit" | "fish" | "jog" | "water" | "social" | "greetPlayer" | "talking";
export const ROAM_STATES: readonly RoamState[] = ["walk", "idle", "fidget", "hobby", "sit", "fish", "jog", "water", "social", "greetPlayer", "talking"];
/** 활동 상태(소품·활동 자세를 쓴다). */
export const ACTIVITY_STATES: readonly RoamState[] = ["sit", "fish", "jog", "water"];

/** 산책 수치(거리는 마을 칸, 시간은 초). */
export const ROAM = {
  /** 걷는 빠르기 범위(칸/초). 이웃마다 처음에 하나 고른다. */
  speedMin: 1.1,
  speedMax: 1.35,
  /** 도착한 뒤 쉬는 시간 범위와, 그동안 두리번거릴(Fidget) 비율. */
  restMin: 3,
  restMax: 8,
  fidgetChance: 0.35,
  /** 이웃끼리 인사: 이 거리 안이면 시작하고, 이만큼 이야기하고, 그 뒤 이만큼은 다시 하지 않는다(플레이어가 엿들으러 갈 만큼 길게). */
  socialRadius: 2.4,
  socialMin: 8,
  socialMax: 12,
  socialCooldown: 20,
  /** 엿들을 때 플레이어가 서는 거리(두 이웃 가운데에서, 둘을 잇는 선의 옆). */
  overhearDistance: 1.75,
  /** 다음 목표를 고를 때 쉬고 있는(활동 중인) 다른 이웃 곁으로 수다를 떨러 갈 비율, 다가가 설 거리, 찾아갈 수 있는 거리. */
  meetChance: 0.4,
  meetDistance: 1.6,
  meetRange: 90,
  /** 취미 동작: 쉴 때 이 비율로(나무·분수 곁이나 광장 안이면 spot 비율로) 이만큼 한다. spot은 이 반지름 안의 나무·분수. */
  hobbyChance: 0.3,
  hobbySpotChance: 0.6,
  hobbySpotRadius: 3.5,
  hobbyMin: 5,
  hobbyMax: 9,
  /** 벤치: 앉아 쉬는 시간(느긋하게 멍 때리기·책 읽기), 일어난 뒤 잠깐 서 있는 시간. 벤치로 갈지는 활동 가중치(village-activities)가 정한다. */
  /** 벤치에서 일어난 뒤 이만큼은 다시 앉으러 가지 않는다(벤치만 오가지 않게). */
  benchCooldown: 90,
  sitMin: 45,
  sitMax: 120,
  standUp: 0.8,
  /** 벤치 앞(앉으러 서는 자리)은 벤치 가운데에서 정면으로 이만큼. 플레이어가 벤치 가운데에서 이 거리 안이면 그 벤치는 차 있다. */
  benchApproach: 1.3,
  benchPlayerRadius: 1.8,
  /** 플레이어에게 인사: 이 거리 안에 오면 멈추고, 이 거리 밖으로 가면 산책을 이어 간다(흔들리지 않게 둘을 벌린다). */
  greetEnter: 1.8,
  greetExit: 2.6,
  /** 조깅 중에는 플레이어가 이 거리 안으로 꽤 가까이 왔을 때만 멈춘다(멀리서 달리는 모습을 구경할 수 있게). separation보다 커야 막히기 전에 멈춘다. */
  jogGreetEnter: 1.5,
  /** 대화할 때 플레이어가 서는 거리(주민에게서). */
  talkDistance: 1.45,
  /**
   * 대화 자리가 카메라 앞뒤 줄(이웃에게서 +z·−z, 마을 카메라는 늘 +z 쪽에서 −z를 본다)에서 벗어나야 하는 각도(라디안, 50°).
   * 이웃 바로 앞(카메라 쪽)에 서면 대화를 마치고 카메라가 돌아왔을 때 플레이어가 이웃을 가린다(2026-12-06 실기기 QA N-4).
   * 1.45칸에서 50°면 옆으로 약 1.1칸 비켜 두 캐릭터가 화면에서 겹치지 않는다.
   */
  talkFrontClearance: (50 * Math.PI) / 180,
  /** 서로(이웃·플레이어) 밀어내기 시작하는 거리와 세기. */
  separation: 1.1,
  separationWeight: 1.3,
  /** 문 앞 서는 자리(approach)에서 이 반지름 안의 칸은 걷지 않는다(문 열기를 막지 않게). */
  doorClearance: 1.3,
  /** 멈춰 쉬는 자리(웨이포인트)는 문 앞 서는 자리에서 이만큼 떨어진다. */
  stopClearance: 2.4,
  /** 플레이어가 계속 밀면 이만큼(칸)까지, 이 시간(초) 동안 뒤로 밀려난다(걸을 수 있는 곳 안에서만). */
  shoveDistance: 0.45,
  shoveSeconds: 0.32,
  /** 이 시간 동안 거의 나아가지 못하면 막힌 것으로 보고 새 목표를 고른다. */
  stuckSeconds: 1.6,
  stuckDistance: 0.3,
  /** 몸 돌리기 빠르기(1/초). */
  turnRate: 7,
  /** 웨이포인트끼리 이보다 가까우면 하나만 둔다. */
  waypointSpacing: 1.6,
  /** 다음 목표는 지금 자리에서 이 거리 사이에서 고른다. */
  nextMin: 3,
  nextMax: 22
} as const;

/** 대화로 끊긴 일을 대화가 끝나면 이어 가기 위해 beginTalk 때 잡아 두는 것. */
export type TalkResume =
  /** 벤치·낚시·물주기·취미·숨 고르기 중이었다: 자세·소품·남은 시간을 그대로 두고 시간만 멈춘다. */
  | { kind: "hold" }
  /** 조깅 달리기 중이었다: 대화 동안은 서서 숨을 고르고(jogRun을 지금으로 당김), 끝나면 원래 달리기 시간으로 되돌린다. */
  | { kind: "jog"; jogRun: number }
  /** 벤치·활동 자리로 걸어가던 중이었다: 남은 길과 가려던 곳을 잡아 둔다. */
  | { kind: "walk"; path: FloorPoint[]; goal: number };

export interface Roamer {
  readonly id: NeighborId;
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
  stuckTime: number;
  /** 플레이어가 계속 밀어 뒤로 밀려나는 중이면 밀려 갈 자리와 남은 시간(초). 아니면 null(shove). */
  nudge: { x: number; z: number; left: number } | null;
}

type Rect = readonly [number, number, number, number];
const key = (c: number, r: number) => `${c},${r}`;
const twoPi = Math.PI * 2;
const wrap = (a: number) => ((((a + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;

/** 각도 a에서 b로 rate만큼 감쇠해 돈다. */
function turn(a: number, b: number, dt: number, rate: number): number {
  const diff = wrap(b - a);
  if (Math.abs(diff) < 1e-3) return b;
  return wrap(a + diff * (1 - Math.exp(-rate * dt)));
}

/** 마을 장소(건물 문 앞·우체통)의 서는 자리들. */
export function doorApproaches(data: VillageData): FloorPoint[] {
  return Object.values(data.places).flatMap((place) => (place ? place.approach : []));
}

/** 산책 이웃이 걷지 않는 칸: 마을의 막힌 칸(건물·나무·분수·가로등·벤치·바위·해안선 밖) + 모든 문 앞 구역. 같은 데이터면 같은 Set이다. */
const solidCache = new WeakMap<VillageData, ReadonlySet<string>>();
export function roamingSolidTiles(data: VillageData): ReadonlySet<string> {
  const cached = solidCache.get(data);
  if (cached) return cached;
  const solid = new Set(data.solidTiles);
  const r = ROAM.doorClearance;
  for (const p of doorApproaches(data)) {
    for (let c = Math.floor(p.x - r); c <= Math.floor(p.x + r); c += 1) {
      for (let row = Math.floor(p.z - r); row <= Math.floor(p.z + r); row += 1) {
        if (Math.hypot(c + 0.5 - p.x, row + 0.5 - p.z) <= r) solid.add(key(c, row));
      }
    }
  }
  solidCache.set(data, solid);
  return solid;
}

/** 산책 이웃이 그 자리에 설 수 있는지(문 앞 구역 포함). */
export function roamerFree(data: VillageData, x: number, z: number): boolean {
  return isFree(x, z, roamingSolidTiles(data), data.size);
}

function roamerCanMove(data: VillageData, from: FloorPoint, x: number, z: number): boolean {
  return roamerFree(data, x, z) && (data.size.canTravel?.(from.x, from.z, x, z, BODY_RADIUS) ?? true);
}

/** 그 자리가 문 앞 서는 자리에서 within 안인지. */
export function nearDoor(data: VillageData, p: FloorPoint, within: number): boolean {
  return doorApproaches(data).some((a) => Math.hypot(a.x - p.x, a.z - p.z) < within);
}

/**
 * 산책 이웃이 멈춰 쉬는 자리: 길(paths)을 따라 3칸마다, 중앙 광장 포장 위, 광장 분수 둘레, 벤치 앞, 각 집 옆(문 앞은 피해 양옆).
 * 장애물 없이 설 수 있고(둘레까지) 문 앞 서는 자리에서 stopClearance 넘게 떨어진 곳만 남긴다. 배치(10채 등)에 따라 자동으로 바뀐다.
 */
const waypointCache = new WeakMap<VillageData, readonly FloorPoint[]>();
export function roamingWaypoints(data: VillageData): readonly FloorPoint[] {
  const cached = waypointCache.get(data);
  if (cached) return cached;
  const { layout } = data;
  const candidates: FloorPoint[] = [];
  for (const [x0, z0, x1, z1] of layout.paths as readonly Rect[]) {
    const w = x1 - x0;
    const d = z1 - z0;
    if (w >= d) for (let x = x0 + 1; x < x1; x += 3) candidates.push({ x, z: (z0 + z1) / 2 });
    else for (let z = z0 + 1; z < z1; z += 3) candidates.push({ x: (x0 + x1) / 2, z });
  }
  // 중앙 광장 포장(시청 앞): 가장자리 안쪽을 3칸 간격으로(분수 둘레·시청 현관 앞은 아래 거름이 뺀다)
  const plaza = (layout as { plaza?: { rect: Rect } }).plaza;
  if (plaza) {
    const [px0, pz0, px1, pz1] = plaza.rect;
    for (let x = px0 + 2; x <= px1 - 2; x += 3) for (let z = pz0 + 2; z <= pz1 - 2; z += 3) candidates.push({ x, z });
  }
  const { fountain } = layout;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * twoPi;
    candidates.push({ x: fountain.x + Math.sin(a) * (fountain.radius + 1.7), z: fountain.z + Math.cos(a) * (fountain.radius + 1.7) });
  }
  for (const bench of layout.benches) {
    const sideways = Math.abs(bench.rot) === 90;
    for (const s of [-1, 1]) candidates.push(sideways ? { x: bench.x + s * 1.3, z: bench.z } : { x: bench.x, z: bench.z + s * 1.3 });
  }
  for (const b of data.buildings) {
    for (const s of [-1, 1]) candidates.push({ x: b.doorX + s * 3, z: b.rect[3] + 2 });
  }
  for (const ramp of data.terrain?.spec.terraces?.inclines ?? []) {
    candidates.push({ x: ramp.x + 2, z: ramp.z + 2 });
  }
  const out: FloorPoint[] = [];
  const clear = (p: FloorPoint) =>
    roamerFree(data, p.x, p.z) && roamerFree(data, p.x + 0.35, p.z) && roamerFree(data, p.x - 0.35, p.z) &&
    roamerFree(data, p.x, p.z + 0.35) && roamerFree(data, p.x, p.z - 0.35);
  for (const p of candidates) {
    if (!clear(p) || nearDoor(data, p, ROAM.stopClearance)) continue;
    if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < ROAM.waypointSpacing)) continue;
    out.push({ x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 });
  }
  waypointCache.set(data, out);
  return out;
}

/** 이웃이 앉는 벤치: 가운데·정면 방향(heading, 라디안)과 앉으러 서는 자리(정면 benchApproach). 서는 자리가 막힌 벤치는 뺀다. */
export interface RoamBench {
  index: number;
  x: number;
  z: number;
  heading: number;
  approach: FloorPoint;
}
const benchCache = new WeakMap<VillageData, readonly RoamBench[]>();
export function roamingBenches(data: VillageData): readonly RoamBench[] {
  const cached = benchCache.get(data);
  if (cached) return cached;
  const out: RoamBench[] = [];
  data.layout.benches.forEach((bench, index) => {
    // 벤치 회전(도): 0이면 +z, 90이면 +x를 본다(village-baked의 BenchSpot). heading도 atan2(dx, dz)라 같은 값이다
    const heading = (bench.rot * Math.PI) / 180;
    const approach = { x: bench.x + Math.sin(heading) * ROAM.benchApproach, z: bench.z + Math.cos(heading) * ROAM.benchApproach };
    if (data.size.canTravel && !data.size.canTravel(bench.x, bench.z, approach.x, approach.z, BODY_RADIUS)) return;
    if (!roamerFree(data, approach.x, approach.z) || nearDoor(data, approach, ROAM.doorClearance)) return;
    out.push({ index, x: bench.x, z: bench.z, heading, approach });
  });
  benchCache.set(data, out);
  return out;
}

export interface VillageRoamingOptions {
  random?: () => number;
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
  /** 플레이어와 대화 중이거나 대화하러 다가오는 이웃(제자리에서 플레이어와 마주 본다). */
  talkTarget: NeighborId | null = null;
  /** 플레이어가 수다를 엿듣는 두 이웃(누른 이웃 tapped와 그 상대 partner). 엿듣는 중이 아니면 null. */
  overhear: { tapped: NeighborId; partner: NeighborId } | null = null;
  private readonly random: () => number;
  private readonly waypoints: readonly FloorPoint[];
  private readonly benches: readonly RoamBench[];
  /** 활동 자리(낚시·조깅 시작·물주기). */
  readonly spots: Readonly<Record<Exclude<RoamActivity, "bench">, readonly ActivitySpot[]>>;
  /** 마지막 update의 플레이어 자리(벤치가 차 있는지 볼 때 쓴다). */
  private player: FloorPoint | null = null;
  /** 비가 오는 중: 젖은 벤치에 앉지 않고, 우산을 접어야 하는 취미 동작도 하지 않는다. */
  private rainy = false;

  constructor(readonly data: VillageData, ids: readonly NeighborId[], options: VillageRoamingOptions = {}) {
    this.random = options.random ?? Math.random;
    this.rainy = options.rainy ?? false;
    this.waypoints = roamingWaypoints(data);
    this.benches = roamingBenches(data);
    this.spots = roamingActivitySpots(data);
    const taken: FloorPoint[] = options.avoid ? [options.avoid] : [];
    for (const id of ids) {
      const start = this.spawnPoint(taken);
      if (!start) continue;
      taken.push(start);
      const roamer: Roamer = {
        id, x: start.x, z: start.z, heading: this.random() * twoPi - Math.PI,
        state: "idle", stateTime: 0, stateDuration: 0, motionSeq: 0, socialLead: false, talkGreet: false, partner: null,
        bench: -1, benchCooldown: 0, sitMode: "daydream", activity: null, activitySpot: null, activityCooldown: 0,
        jogAngle: 0, jogDir: 1, jogRun: 0, hobbyFace: null, chatter: null, talkResume: null,
        speed: ROAM.speedMin + (ROAM.speedMax - ROAM.speedMin) * this.random(),
        jogSpeed: ACTIVITY.jogSpeedMin + (ACTIVITY.jogSpeedMax - ACTIVITY.jogSpeedMin) * this.random(),
        path: [], goal: this.waypoints.indexOf(start), socialCooldown: ROAM.socialCooldown * this.random(),
        stuckFrom: { x: start.x, z: start.z }, stuckTime: 0, nudge: null
      };
      this.rest(roamer, 0.5 + this.random() * 2, false);
      this.roamers.push(roamer);
    }
    if (options.initialActivities && !this.rainy) this.seedActivities(options.avoid);
  }

  /**
   * 마을에 들어설 때 이웃마다 initialChance로 이미 활동 중인 모습으로 둔다(가중치로 활동을 고르고 그 자리에 바로 선다).
   * 아무도 활동 중이 아니면 한 명은 꼭 활동 중이게 한다. 활동 자리는 서로·플레이어 나타나는 곳에서 떨어진다.
   */
  private seedActivities(avoid?: FloorPoint): void {
    const tryStart = (r: Roamer) => {
      const kinds = this.activityKinds(r);
      while (kinds.length > 0) {
        const kind = this.pickWeighted(r, kinds);
        kinds.splice(kinds.indexOf(kind), 1);
        const spot = this.pickSpot(r, kind, avoid, true);
        if (!spot) continue;
        r.x = spot.x;
        r.z = spot.z;
        r.heading = spot.heading;
        r.goal = -1;
        if (kind === "bench") {
          this.sit(r, this.benchOf(spot.index!)!);
        } else {
          r.activity = kind;
          r.activitySpot = spot;
          this.startActivity(r);
        }
        // 다 같이 막 시작한 것처럼 보이지 않게 조금 지난 때로 둔다
        r.stateTime = Math.min(r.stateDuration * 0.4, this.random() * 12);
        return true;
      }
      return false;
    };
    let any = false;
    for (const r of this.roamers) if (this.random() < ACTIVITY.initialChance && tryStart(r)) any = true;
    for (const r of this.roamers) {
      if (any) break;
      any = tryStart(r);
    }
  }

  /** 지금 할 수 있는 활동(가중치가 있고 자리가 있다). 벤치는 쿨다운이 끝났을 때만. */
  private activityKinds(r: Roamer): RoamActivity[] {
    const weights = ACTIVITY_WEIGHTS[r.id];
    return (["bench", "fish", "jog", "water"] as const).filter((k) => {
      if (weights[k] <= 0) return false;
      if (k === "bench") return r.benchCooldown <= 0 && this.benches.length > 0;
      return this.spots[k].length > 0;
    });
  }

  private pickWeighted(r: Roamer, kinds: readonly RoamActivity[]): RoamActivity {
    const weights = ACTIVITY_WEIGHTS[r.id];
    const total = kinds.reduce((sum, k) => sum + weights[k], 0);
    let roll = this.random() * total;
    for (const k of kinds) {
      roll -= weights[k];
      if (roll <= 0) return k;
    }
    return kinds[kinds.length - 1];
  }

  /** 다른 이웃이 하고 있거나 가는 활동 자리(벤치 포함)인지. */
  private spotTaken(r: Roamer, p: FloorPoint): boolean {
    return this.roamers.some((o) => {
      if (o === r) return false;
      if (o.activitySpot && Math.hypot(o.activitySpot.x - p.x, o.activitySpot.z - p.z) < ACTIVITY.spotGap) return true;
      if (o.state === "fish" || o.state === "water" || o.state === "sit") return Math.hypot(o.x - p.x, o.z - p.z) < ACTIVITY.spotGap;
      return false;
    });
  }

  /**
   * 활동하러 갈 자리: 빈 자리 가운데 가까운 몇 곳(nearestPool)에서 하나. spawn이면 거리와 관계없이 고르고, 피할 곳(avoid)과 다른 이웃에게서 떨어진다.
   * 벤치는 index를 단 자리(서는 자리·정면)로 돌려준다.
   */
  private pickSpot(r: Roamer, kind: RoamActivity, avoid: FloorPoint | undefined, spawn = false): (ActivitySpot & { index?: number }) | null {
    const list: (ActivitySpot & { index?: number })[] = kind === "bench"
      ? this.benches.filter((b) => this.benchFree(b.index, r)).map((b) => ({ x: b.approach.x, z: b.approach.z, heading: b.heading, index: b.index }))
      : [...this.spots[kind]];
    const free = list.filter((p) => !this.spotTaken(r, p) && (!avoid || Math.hypot(avoid.x - p.x, avoid.z - p.z) >= 5) &&
      (!spawn || this.roamers.every((o) => o === r || Math.hypot(o.x - p.x, o.z - p.z) >= 5)) &&
      (spawn || Math.hypot(p.x - r.x, p.z - r.z) >= ROAM.nextMin));
    if (free.length === 0) return null;
    if (spawn) return free[Math.min(free.length - 1, Math.floor(this.random() * free.length))];
    free.sort((a, b) => Math.hypot(a.x - r.x, a.z - r.z) - Math.hypot(b.x - r.x, b.z - r.z));
    const pool = free.slice(0, ACTIVITY.nearestPool);
    return pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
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
    r.activity = null;
    r.activitySpot = null;
    r.activityCooldown = ACTIVITY.activityCooldown;
    this.enter(r, "idle", pause);
  }

  /** 활동(낚시·조깅·물주기)하러 가거나 빈 벤치로 간다. 갈 곳이 없으면 false. */
  private walkToActivity(r: Roamer): boolean {
    if (this.rainy || r.activityCooldown > 0) return false;
    const kinds = this.activityKinds(r);
    const solid = roamingSolidTiles(this.data);
    while (kinds.length > 0) {
      const kind = this.pickWeighted(r, kinds);
      kinds.splice(kinds.indexOf(kind), 1);
      if (kind === "bench") {
        if (this.walkToBench(r)) return true;
        continue;
      }
      const spot = this.pickSpot(r, kind, undefined);
      if (!spot || Math.hypot(spot.x - r.x, spot.z - r.z) > ROAM.nextMax * 1.5) continue;
      const path = findPath({ x: r.x, z: r.z }, [{ x: spot.x, z: spot.z }], solid, this.data.size);
      if (!path || path.length === 0) continue;
      this.walkPath(r, path, -1);
      r.activity = kind;
      r.activitySpot = spot;
      return true;
    }
    return false;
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
      const blocked = !roamerCanMove(this.data, r, next.x, next.z) ||
        this.roamers.some((o) => o !== r && Math.hypot(o.x - next.x, o.z - next.z) < ROAM.separation) ||
        (this.player !== null && Math.hypot(this.player.x - next.x, this.player.z - next.z) < ROAM.separation);
      if (!blocked) {
        const heading = Math.atan2(next.x - r.x, next.z - r.z);
        r.x = next.x;
        r.z = next.z;
        r.jogAngle = angle;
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
  setRainy(rainy: boolean): void {
    if (this.rainy === rainy) return;
    this.rainy = rainy;
    if (!rainy) return;
    for (const r of this.roamers) {
      if (r.state === "sit") this.standUp(r);
      else if (r.state === "hobby") {
        r.hobbyFace = null;
        this.enter(r, "idle", ROAM.standUp + this.random());
      } else if (r.state === "fish" || r.state === "jog" || r.state === "water") this.endActivity(r);
      else if (r.state === "walk") {
        // 활동하러 가던 길이면 그 활동은 하지 않는다(도착하면 우산을 쓰고 쉰다)
        r.activity = null;
        r.activitySpot = null;
      }
    }
  }

  roamer(id: NeighborId): Roamer | undefined {
    return this.roamers.find((r) => r.id === id);
  }

  private spawnPoint(taken: readonly FloorPoint[]): FloorPoint | null {
    const far = this.waypoints.filter((p) => taken.every((t) => Math.hypot(t.x - p.x, t.z - p.z) >= 5));
    // Start walking neighbors around the plaza, within a short walk of the benches and one another.
    const plaza = this.data.layout.boundary;
    const central = far.filter(p => Math.hypot(p.x - plaza.x, p.z - plaza.z) < ROAM.nextMax);
    const pool = central.length ? central : far.length ? far : this.waypoints;
    if (pool.length === 0) return null;
    return pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
  }

  private enter(r: Roamer, state: RoamState, duration: number): void {
    r.state = state;
    r.stateTime = 0;
    r.stateDuration = duration;
    r.motionSeq += 1;
    if (state === "walk") {
      r.stuckFrom = { x: r.x, z: r.z };
      r.stuckTime = 0;
    }
  }

  /**
   * 도착(또는 대화를 마침)해 쉰다: Idle이거나 두리번거리기. 도착해 쉬는 때(duration을 주지 않음)는 취미 동작을 하기도 한다
   * (나무·분수 곁이나 광장 안이면 더 자주).
   */
  private rest(r: Roamer, duration?: number, hobby = duration === undefined): void {
    r.path = [];
    r.partner = null;
    r.bench = -1;
    r.activity = null;
    r.activitySpot = null;
    r.hobbyFace = null;
    r.chatter = null;
    if (hobby && !this.rainy) {
      const spot = this.hobbySpot(r);
      if (this.random() < (spot ? ROAM.hobbySpotChance : ROAM.hobbyChance)) {
        // 헤이즐은 식물(나무·분수)을 들여다본다
        r.hobbyFace = r.id === "hazel" && spot && spot !== true ? spot : null;
        this.enter(r, "hobby", ROAM.hobbyMin + (ROAM.hobbyMax - ROAM.hobbyMin) * this.random());
        return;
      }
    }
    const rest = duration ?? ROAM.restMin + (ROAM.restMax - ROAM.restMin) * this.random();
    this.enter(r, this.random() < ROAM.fidgetChance ? "fidget" : "idle", rest);
  }

  /** 취미하기 좋은 곳: 가까운 나무·분수 자리, 광장 안이면 true, 아니면 null. */
  private hobbySpot(r: Roamer): FloorPoint | true | null {
    const { layout } = this.data;
    let best: FloorPoint | null = null;
    let bestD: number = ROAM.hobbySpotRadius;
    for (const [x, z] of layout.trees) {
      const d = Math.hypot(x - r.x, z - r.z);
      if (d < bestD) {
        bestD = d;
        best = { x, z };
      }
    }
    const f = layout.fountain;
    if (Math.hypot(f.x - r.x, f.z - r.z) - f.radius < bestD) best = { x: f.x, z: f.z };
    if (best) return best;
    const plaza = (layout as { plaza?: { rect: Rect } }).plaza;
    if (plaza) {
      const [x0, z0, x1, z1] = plaza.rect;
      if (r.x >= x0 && r.x <= x1 && r.z >= z0 && r.z <= z1) return true;
    }
    return null;
  }

  /** 그 벤치가 비었는지: 다른 이웃이 가는 중·앉은 벤치가 아니고, 플레이어가 곁에 서 있지 않다. */
  benchFree(index: number, me?: Roamer): boolean {
    const bench = this.benches.find((b) => b.index === index);
    if (!bench) return false;
    if (this.roamers.some((o) => o !== me && o.bench === index)) return false;
    const p = this.player;
    return !p || Math.hypot(p.x - bench.x, p.z - bench.z) > ROAM.benchPlayerRadius;
  }

  /** 벤치 차례로 벤치 자료(가운데·정면·서는 자리). */
  benchOf(index: number): RoamBench | undefined {
    return this.benches.find((b) => b.index === index);
  }

  /** 빈 벤치로 가는 길을 찾아 걷는다. 갈 수 있는 벤치가 없으면 false. */
  private walkToBench(r: Roamer): boolean {
    if (this.rainy || r.benchCooldown > 0) return false;
    const solid = roamingSolidTiles(this.data);
    // 방금 일어난 벤치(바로 앞)는 다시 고르지 않는다
    const free = this.benches.filter((b) => {
      const d = Math.hypot(b.approach.x - r.x, b.approach.z - r.z);
      return this.benchFree(b.index, r) && d >= ROAM.nextMin && d <= ROAM.nextMax * 1.5;
    });
    if (free.length === 0) return false;
    const pick = free[Math.min(free.length - 1, Math.floor(this.random() * free.length))];
    const path = findPath({ x: r.x, z: r.z }, [pick.approach], solid, this.data.size);
    if (!path) return false;
    this.walkPath(r, path, -1);
    r.bench = pick.index;
    return true;
  }

  /** 쉬고 있는 다른 이웃 곁으로 수다를 떨러 간다(둘 다 쿨다운이 거의 끝났을 때). 갈 곳이 없으면 false. */
  private walkToMeet(r: Roamer): boolean {
    if (r.socialCooldown > 2) return false;
    const solid = roamingSolidTiles(this.data);
    const resting = this.roamers.filter((o) => o !== r && o.socialCooldown <= 2 && o.id !== this.talkTarget &&
      (o.state === "idle" || o.state === "fidget" || o.state === "hobby" || this.chattyActivity(o, 10)) && Math.hypot(o.x - r.x, o.z - r.z) <= ROAM.meetRange);
    for (const o of resting) {
      const d = Math.hypot(r.x - o.x, r.z - o.z) || 1;
      const spot = { x: o.x + ((r.x - o.x) / d) * ROAM.meetDistance, z: o.z + ((r.z - o.z) / d) * ROAM.meetDistance };
      if (!roamerFree(this.data, spot.x, spot.z)) continue;
      const path = findPath({ x: r.x, z: r.z }, [spot], solid, this.data.size);
      if (!path || path.length === 0) continue;
      this.walkPath(r, path, -1);
      return true;
    }
    return false;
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
    r.sitMode = this.random() < READ_CHANCE[r.id] ? "read" : "daydream";
    this.enter(r, "sit", ROAM.sitMin + (ROAM.sitMax - ROAM.sitMin) * this.random());
  }

  /** 앉아 있던 이웃이 일어난다(잠깐 서 있다가 산책을 이어 간다). */
  private standUp(r: Roamer): void {
    r.bench = -1;
    r.benchCooldown = ROAM.benchCooldown;
    r.activityCooldown = ACTIVITY.activityCooldown;
    this.enter(r, "idle", ROAM.standUp);
  }

  /** 다음 웨이포인트를 골라 걷는다(가끔 활동·빈 벤치로, 가끔 쉬는 이웃 곁으로). 길을 찾지 못하면 조금 더 쉰다. */
  private walkOn(r: Roamer): void {
    // 수다 쿨다운이 끝났으면 쉬거나 활동 중인 이웃을 먼저 찾아가 본다(섬이 넓어 활동 자리끼리 멀어도 수다가 자주 있게)
    if (this.random() < ROAM.meetChance && this.walkToMeet(r)) return;
    if (this.random() < ACTIVITY.activityChance && this.walkToActivity(r)) return;
    const others = this.roamers.filter((o) => o !== r);
    const near = this.waypoints
      .map((p, i) => ({ p, i, d: Math.hypot(p.x - r.x, p.z - r.z) }))
      .filter(({ i, d, p }) => i !== r.goal && d >= ROAM.nextMin && d <= ROAM.nextMax &&
        others.every((o) => o.goal !== i && Math.hypot(o.x - p.x, o.z - p.z) > 2));
    const pool = near.length > 0 ? near : this.waypoints.map((p, i) => ({ p, i, d: 0 })).filter(({ i }) => i !== r.goal);
    const solid = roamingSolidTiles(this.data);
    for (let tries = 0; tries < 6 && pool.length > 0; tries += 1) {
      const at = Math.min(pool.length - 1, Math.floor(this.random() * pool.length));
      const pick = pool.splice(at, 1)[0];
      const path = findPath({ x: r.x, z: r.z }, [pick.p], solid, this.data.size);
      if (!path || path.length === 0) continue;
      this.walkPath(r, path, pick.i);
      return;
    }
    this.rest(r, 1.5);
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
    const partner = r.partner ? this.roamer(r.partner) : undefined;
    if (partner && partner.state === "social") this.rest(partner, 1 + this.random());
    // 하던 활동은 취소하지 않는다: 앉은·낚시·물주기·숨 고르기는 그 자세로 시간만 멈추고, 활동하러 가던 길은 잡아 두었다가 대화가 끝나면 이어 간다
    r.talkResume = r.talkResume ?? this.captureResume(r);
    const resume = r.talkResume;
    r.partner = null;
    r.talkGreet = false;
    if (resume?.kind === "hold" || resume?.kind === "jog") return spot;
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
    if (r.state === "sit" || r.state === "fish" || r.state === "water" || r.state === "hobby") return { kind: "hold" };
    if ((r.state === "walk" || r.state === "greetPlayer") && ((r.activity && r.activitySpot) || r.bench >= 0)) {
      return { kind: "walk", path: r.path, goal: r.goal };
    }
    return null;
  }

  /** 대화를 마친 이웃이 하던 활동을 이어 간다. 이을 수 없으면(비가 오거나 이미 다른 상태) false. */
  private resumeAfterTalk(r: Roamer, resume: TalkResume): boolean {
    if (resume.kind === "walk") {
      if (r.state !== "talking") return false;
      if (this.rainy) return false;
      r.path = resume.path;
      r.goal = resume.goal;
      this.enter(r, "walk", Infinity);
      return true;
    }
    if (!ACTIVITY_STATES.includes(r.state) && r.state !== "hobby") return false;
    if (this.rainy) {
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
    r.talkResume = null;
    if (resume) {
      const resumed = this.resumeAfterTalk(r, resume);
      if (resumed) r.socialCooldown = Math.max(r.socialCooldown, 6);
      // 이을 수 없게 된 길(비 등)이면 잡아 둔 활동도 버리고 쉰다
      if (resumed || r.state !== "talking") return;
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
    if (r.id === this.talkTarget || r.nudge) return false;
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
  update(dt: number, player: FloorPoint | null): void {
    const step = Math.min(Math.max(0, dt), 0.1);
    if (step <= 0) return;
    this.player = player;
    for (const r of this.roamers) {
      // 말을 건 상대가 하던 활동(앉기·낚시·물주기·숨 고르기)은 대화 동안 시간이 흐르지 않는다
      if (!this.heldActivity(r)) r.stateTime += step;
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
        if (this.data.size.canTravel && !this.data.size.canTravel(a.x, a.z, b.x, b.z, BODY_RADIUS)) continue;
        const duration = ROAM.socialMin + (ROAM.socialMax - ROAM.socialMin) * this.random();
        // 둘 다 활동 중이면(벤치·낚시·물주기) 각자 하던 일을 한다
        if (this.chattyActivity(a) && this.chattyActivity(b)) continue;
        for (const [me, other, lead] of [[a, b, true], [b, a, false]] as const) {
          // 활동하던 쪽은 소품을 치우고(그리기가 상태로 안다) 일어나며, 한동안 다시 앉거나 활동하지 않는다
          if (me.state === "sit") me.benchCooldown = ROAM.benchCooldown;
          if (this.chattyActivity(me)) me.activityCooldown = ACTIVITY.activityCooldown;
          me.path = [];
          me.bench = -1;
          me.activity = null;
          me.activitySpot = null;
          me.partner = other.id;
          me.socialLead = lead;
          this.enter(me, "social", duration);
        }
      }
    }
    for (const r of this.roamers) this.step(r, step, player);
  }

  /** 수다를 받아 줄 만큼 활동(벤치·낚시·물주기)을 즐겼는지. left를 주면 활동이 그만큼은 남아 있어야 한다. */
  private chattyActivity(r: Roamer, left = 0): boolean {
    return (r.state === "sit" || r.state === "fish" || r.state === "water") && r.stateTime >= ACTIVITY.socialAfter &&
      r.stateDuration - r.stateTime >= left;
  }

  private canSocial(r: Roamer, player: FloorPoint | null): boolean {
    if (r.socialCooldown > 0 || r.id === this.talkTarget) return false;
    if (this.overhear && (r.id === this.overhear.tapped || r.id === this.overhear.partner)) return false;
    if (r.state !== "walk" && r.state !== "idle" && r.state !== "fidget" && r.state !== "hobby" && !this.chattyActivity(r)) return false;
    // 플레이어가 곁에 있으면 플레이어에게 인사하는 쪽이 먼저다
    return !player || Math.hypot(player.x - r.x, player.z - r.z) > ROAM.greetEnter;
  }

  /** 말을 건 상대가 하던 활동 자세 그대로 대화를 기다리는 중인지(비가 오면 활동을 접으니 아니다). */
  private heldActivity(r: Roamer): boolean {
    return r.id === this.talkTarget && r.talkResume !== null && r.talkResume.kind !== "walk" &&
      (ACTIVITY_STATES.includes(r.state) || r.state === "hobby");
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
    else this.endActivity(r);
  }

  private step(r: Roamer, dt: number, player: FloorPoint | null): void {
    // 밀려나는 동안은 걷지 않는다(밀려난 뒤 하던 일을 이어 간다)
    if (this.stepNudge(r, dt) && r.state === "walk") return;
    const toPlayer = player ? Math.hypot(player.x - r.x, player.z - r.z) : Infinity;
    if (r.id === this.talkTarget) {
      if (this.heldActivity(r)) {
        this.holdActivity(r, dt, player, toPlayer);
        return;
      }
      if (r.state !== "talking") this.enter(r, "talking", Infinity);
      if (player && toPlayer > 1e-3) r.heading = turn(r.heading, Math.atan2(player.x - r.x, player.z - r.z), dt, ROAM.turnRate);
      return;
    }
    switch (r.state) {
      case "walk":
      case "idle":
      case "fidget":
      case "hobby":
        // 플레이어가 다가오면 하던 취미도 풀고 인사한다(그리기가 자세를 부드럽게 푼다)
        if (player && toPlayer <= ROAM.greetEnter) {
          r.hobbyFace = null;
          this.enter(r, "greetPlayer", Infinity);
          break;
        }
        if (r.state === "walk") this.walk(r, dt, player);
        else {
          if (r.hobbyFace) r.heading = turn(r.heading, Math.atan2(r.hobbyFace.x - r.x, r.hobbyFace.z - r.z), dt, ROAM.turnRate);
          if (r.stateTime >= r.stateDuration) this.walkOn(r);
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
      case "water": {
        // 바다(낚시)·나무(물주기)를 본 채로 느긋하게 한다(플레이어가 곁에 와도 하던 일을 하고, 그리기가 고개만 돌린다)
        if (r.activitySpot) r.heading = turn(r.heading, r.activitySpot.heading, dt, ROAM.turnRate);
        if (!r.activitySpot || r.stateTime >= r.stateDuration) this.endActivity(r);
        return;
      }
      case "jog": {
        // 달리는 중에 플레이어가 다가오면 멈춰 인사한다(숨 고르기 중이면 하던 대로 쉰다)
        if (player && toPlayer <= ROAM.jogGreetEnter && r.stateTime < r.jogRun) {
          r.activity = null;
          r.activitySpot = null;
          r.activityCooldown = ACTIVITY.activityCooldown;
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
        if (!player || toPlayer > ROAM.greetExit) {
          if (r.path.length > 0) this.enter(r, "walk", Infinity);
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

  private walk(r: Roamer, dt: number, player: FloorPoint | null): void {
    let target = r.path[0];
    while (target && Math.hypot(target.x - r.x, target.z - r.z) < 0.06) {
      r.path.shift();
      target = r.path[0];
    }
    if (!target) {
      // 벤치 앞에 왔으면(아직 비었으면) 앉고, 활동 자리에 왔으면(다른 이웃이 차지하지 않았으면) 활동을 시작한다
      const bench = r.bench >= 0 ? this.benchOf(r.bench) : undefined;
      const spot = r.activitySpot;
      if (bench && !this.rainy && this.benchFree(bench.index, r) && Math.hypot(bench.approach.x - r.x, bench.approach.z - r.z) < 0.3) this.sit(r, bench);
      else if (spot && r.activity && !this.rainy && !this.spotTaken(r, spot) && Math.hypot(spot.x - r.x, spot.z - r.z) < 0.3) this.startActivity(r);
      else this.rest(r);
      return;
    }
    const dx = target.x - r.x;
    const dz = target.z - r.z;
    const dist = Math.hypot(dx, dz);
    let dirX = dx / dist;
    let dirZ = dz / dist;
    // 다른 이웃·플레이어와 겹치지 않게 밀어낸다(가까울수록 세게). 앞을 막고 있으면 느려진다
    let pushX = 0;
    let pushZ = 0;
    const bodies: FloorPoint[] = this.roamers.filter((o) => o !== r);
    if (player) bodies.push(player);
    for (const o of bodies) {
      const ox = r.x - o.x;
      const oz = r.z - o.z;
      const d = Math.hypot(ox, oz);
      if (d >= ROAM.separation || d < 1e-4) continue;
      const k = (ROAM.separation - d) / ROAM.separation;
      pushX += (ox / d) * k;
      pushZ += (oz / d) * k;
    }
    const push = Math.hypot(pushX, pushZ);
    if (push > 0) {
      const mx = dirX + pushX * ROAM.separationWeight;
      const mz = dirZ + pushZ * ROAM.separationWeight;
      const m = Math.hypot(mx, mz);
      if (m > 1e-4) {
        dirX = mx / m;
        dirZ = mz / m;
      }
    }
    const speed = r.speed * (1 - Math.min(0.6, push * 0.6));
    const move = Math.min(dist, speed * dt);
    const free = (x: number, z: number) => roamerCanMove(this.data, r, x, z) && bodies.every((o) =>
      Math.hypot(x - o.x, z - o.z) >= Math.min(2 * BODY_RADIUS, Math.hypot(r.x - o.x, r.z - o.z)));
    let nx = r.x + dirX * move;
    let nz = r.z + dirZ * move;
    if (!free(nx, nz)) {
      // 밀어낸 방향이 막혔으면 길 방향으로만
      nx = r.x + (dx / dist) * move;
      nz = r.z + (dz / dist) * move;
      if (!free(nx, nz)) {
        nx = r.x;
        nz = r.z;
      }
    }
    if (nx !== r.x || nz !== r.z) {
      r.x = nx;
      r.z = nz;
      r.heading = turn(r.heading, Math.atan2(dirX, dirZ), dt, ROAM.turnRate);
    }
    // 막힘: stuckSeconds 동안 stuckDistance도 못 갔으면 새 목표를 고른다
    r.stuckTime += dt;
    if (r.stuckTime >= ROAM.stuckSeconds) {
      const moved = Math.hypot(r.x - r.stuckFrom.x, r.z - r.stuckFrom.z);
      r.stuckFrom = { x: r.x, z: r.z };
      r.stuckTime = 0;
      if (moved < ROAM.stuckDistance) this.walkOn(r);
    }
  }
}

/** 조깅 중 달리는 때인지(숨 고르기 전). */
export function jogRunning(r: Pick<Roamer, "state" | "stateTime" | "jogRun">): boolean {
  return r.state === "jog" && r.stateTime < r.jogRun;
}

/** 산책 이웃의 활동 자리(낚시·조깅 시작·물주기). 같은 데이터면 같은 자료다. */
const spotCache = new WeakMap<VillageData, Readonly<Record<Exclude<RoamActivity, "bench">, readonly ActivitySpot[]>>>();
export function roamingActivitySpots(data: VillageData): Readonly<Record<Exclude<RoamActivity, "bench">, readonly ActivitySpot[]>> {
  const cached = spotCache.get(data);
  if (cached) return cached;
  const free = (x: number, z: number) => roamerFree(data, x, z);
  const spots = {
    fish: fishingSpots(data, free),
    jog: joggingSpots(data, free),
    water: wateringSpots(data, free, (p) => nearDoor(data, p, ROAM.stopClearance))
  };
  spotCache.set(data, spots);
  return spots;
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
