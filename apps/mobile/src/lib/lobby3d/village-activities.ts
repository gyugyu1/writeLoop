import type { FloorPoint } from "./engine/types";
import type { NeighborId } from "./neighbor-house";
import type { VillageData } from "./village";
import { islandShoreDistance, islandZoneAt, shoreFrameAt } from "./village-island";

// 마을 이웃의 느긋한 활동(2026-12-06): 벤치(멍 때리기·책 읽기), 해변 낚시, 해변가 조깅, 나무 물주기.
// 활동 자리(낚시·조깅·물주기)는 배치·섬 모양에서 계산한다(3D 그리기와 떨어져 있어 테스트에서 바로 부른다).
// 해변 자리는 섬 해안선 식(village-island의 shoreRadiusAt: 섬 가운데에서 각도 atan2(dz, dx)마다의 반지름)을 그대로 쓴다.
//   걸을 수 있는 끝은 해안선에서 1칸 안쪽(ISLAND_WALK_INSET)이라, 낚시는 해안선에서 FISH_SHORE_INSET 안쪽 젖은 모래에 서서
//   바다 바깥(섬 가운데에서 먼 쪽)을 보고, 찌는 그 앞 바다(해안선 밖)에 떨어진다. 조깅은 모래사장 가운데쯤(JOG_SHORE_INSET 안쪽) 호를 달린다.

/** warm: 돌 화덕 앞에서 불 쬐기(야외 소품 1단계). */
export type RoamActivity = "bench" | "fish" | "jog" | "water" | "warm";
/** 벤치에 앉아 하는 일: 멍 때리기·책 읽기. */
export type SitMode = "daydream" | "read";

/** 활동 수치(거리는 칸, 시간은 초). */
export const ACTIVITY = {
  /** 낚시·물주기 시간. 물주기는 느긋하되 한 그루에 너무 오래 서 있지 않게 짧은 쪽이다. */
  fishMin: 35,
  fishMax: 90,
  waterMin: 35,
  waterMax: 50,
  /** 불 쬐기 시간(화덕 앞에 서서 손을 내밀어 비빈다). */
  warmMin: 25,
  warmMax: 45,
  /** 조깅: 이만큼 달린 뒤 숨 고르기·스트레칭을 이만큼 한다(합쳐 35~69초). */
  jogRunMin: 30,
  jogRunMax: 60,
  jogBreatheMin: 5,
  jogBreatheMax: 9,
  /** 조깅 빠르기(칸/초). 걷기(1.1~1.35)의 두 배 가까이. */
  jogSpeedMin: 2.2,
  jogSpeedMax: 2.5,
  /** 낚시 자리는 해안선에서 이만큼 안쪽(걸을 수 있는 끝 1칸보다 조금 더 안), 찌는 서는 자리 앞 이만큼(해안선 밖 바다)에 뜬다. */
  fishShoreInset: 1.7,
  bobberDistance: 3.6,
  /** 조깅 호는 해안선에서 이만큼 안쪽(모래사장 가운데쯤, 풀밭 가장자리보다 바깥). */
  jogShoreInset: 4.5,
  /** 해안 자리는 둘레를 이만큼 나눠 후보를 만들고, 자리끼리 이만큼 띄운다. */
  shoreSamples: 72,
  fishSpacing: 7,
  jogSpacing: 10,
  /** 물주기: 나무에서 이만큼 떨어져 나무를 보고 선다. */
  waterDistance: 1.3,
  /** 활동을 마친 뒤 이만큼은 다른 활동을 하러 가지 않는다(걷기·수다도 섞이게). */
  activityCooldown: 20,
  /** 활동하러 갈 자리는 가까운 몇 곳 가운데에서 고른다(섬 반대편까지 걸어가지 않게). */
  nearestPool: 4,
  /** 벤치·낚시·물주기를 이만큼 즐긴 이웃에게는 산책하던 이웃이 다가가 수다를 걸 수 있다(둘 다 활동 중이면 걸지 않는다, 조깅은 제외). */
  socialAfter: 8,
  /** 말을 건 이웃이 하던 활동을 대화 뒤에 이어 갈 때 최소한 남겨 주는 시간(초). 곧 끝날 활동이 대화 직후 끊기지 않게 한다. */
  talkResumeMin: 8,
  /** 마을에 들어설 때 이웃마다 이미 활동 중일 비율(최소 1명은 늘 활동 중). */
  initialChance: 0.6,
  /** 낚시 찌 입질 간격과 길이(초). */
  biteMin: 10,
  biteMax: 18,
  biteLength: 1.6
} as const;

/**
 * 이웃별 활동 가중치(클수록 자주). 0이면 하지 않는다.
 * 루나·올리버·헤이즐은 책을 좋아하고, 올리버·마일로·루나는 낚시, 카일(최우선)·마일로(가끔)는 조깅, 헤이즐(최우선)·마일로(가끔)는 물주기.
 * 불 쬐기는 카일·루나·마일로가 좋아하고(각자 대표 활동보다는 낮게), 올리버·헤이즐은 가끔.
 */
export const ACTIVITY_WEIGHTS: Record<NeighborId, Record<RoamActivity, number>> = {
  oliver: { bench: 1, fish: 1.1, jog: 0, water: 0.15, warm: 0.35 },
  hazel: { bench: 0.8, fish: 0, jog: 0, water: 1.8, warm: 0.35 },
  milo: { bench: 0.6, fish: 0.9, jog: 0.5, water: 0.5, warm: 0.85 },
  luna: { bench: 1, fish: 0.8, jog: 0, water: 0.15, warm: 0.9 },
  kyle: { bench: 0.35, fish: 0, jog: 1.8, water: 0, warm: 1.3 }
};

/** 벤치에서 책을 읽을 비율(나머지는 멍 때리기). 루나·올리버·헤이즐은 책을 좋아한다. */
export const READ_CHANCE: Record<NeighborId, number> = { luna: 0.8, oliver: 0.75, hazel: 0.7, milo: 0.3, kyle: 0.25 };

/** 활동 자리: 서는 곳과 볼 방향(heading, atan2(dx, dz)). 해변 자리는 섬 가운데에서의 각도(angle, atan2(dz, dx))도 둔다. */
export interface ActivitySpot extends FloorPoint {
  heading: number;
  angle?: number;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
const twoPi = Math.PI * 2;

/** 섬 가운데 각도 a의 해안선 점에서 물가에 수직으로(해안선 법선을 따라) inset 안쪽 점. 반도 옆·하구 홈에서도 물가에서 inset 떨어진다. */
export function shorePoint(data: VillageData, angle: number, inset: number): FloorPoint {
  const f = shoreFrameAt(angle, data.shape);
  return { x: f.x - f.nx * inset, z: f.z - f.nz * inset };
}

/** 각도 a 해안선에서 바다 쪽(물가에 수직)을 보는 heading. */
export function seaHeading(data: VillageData, angle: number): number {
  const f = shoreFrameAt(angle, data.shape);
  return Math.atan2(f.nx, f.nz);
}

type Free = (x: number, z: number) => boolean;
/** 몸 둘레(±0.35)까지 설 수 있는지. */
const clearAround = (free: Free, p: FloorPoint) =>
  free(p.x, p.z) && free(p.x + 0.35, p.z) && free(p.x - 0.35, p.z) && free(p.x, p.z + 0.35) && free(p.x, p.z - 0.35);

/**
 * 해변 낚시 자리: 해안선 둘레를 나눈 각도마다 해안선에서 fishShoreInset 안쪽 모래(설 수 있고 둘레도 비었다)에 서서 바다를 본다.
 * 찌 자리(앞 bobberDistance)는 바다여야 하고, 자리끼리 fishSpacing 넘게 띄운다. 섬이 아닌 마을이면 없다.
 */
export function fishingSpots(data: VillageData, free: Free): ActivitySpot[] {
  if (!data.island) return [];
  const c = data.shape;
  const out: ActivitySpot[] = [];
  for (let i = 0; i < ACTIVITY.shoreSamples; i += 1) {
    const angle = (i / ACTIVITY.shoreSamples) * twoPi - Math.PI;
    const p = shorePoint(data, angle, ACTIVITY.fishShoreInset);
    if (islandZoneAt(p.x, p.z, c) !== "sand" || !clearAround(free, p)) continue;
    // 물가 바로 안쪽이어야 한다(만·반도 목처럼 해안선이 휜 곳은 법선을 따라 들어가도 물가에서 멀어질 수 있다)
    const fromShore = islandShoreDistance(p.x, p.z, c);
    if (fromShore < 1.1 || fromShore > 2.4) continue;
    const f = shoreFrameAt(angle, c);
    const bobber = { x: p.x + f.nx * ACTIVITY.bobberDistance, z: p.z + f.nz * ACTIVITY.bobberDistance };
    if (islandZoneAt(bobber.x, bobber.z, c) !== "sea") continue;
    // 찌와 낚싯줄 사이(앞 1~3칸)도 바다·모래여야 한다(반도 끝·하구 홈 너머 땅에 걸리지 않게)
    if ([0.35, 0.65].some((k) => islandZoneAt(p.x + f.nx * ACTIVITY.bobberDistance * k, p.z + f.nz * ACTIVITY.bobberDistance * k, c) === "grass")) continue;
    if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < ACTIVITY.fishSpacing)) continue;
    out.push({ x: round(p.x), z: round(p.z), heading: Math.atan2(f.nx, f.nz), angle });
  }
  return out;
}

/** 조깅 호 위 각도 a의 자리(해안선에서 jogShoreInset 안쪽 모래사장). */
export function jogPoint(data: VillageData, angle: number): FloorPoint {
  return shorePoint(data, angle, ACTIVITY.jogShoreInset);
}

/** 조깅을 시작하는 자리(조깅 호 위, 설 수 있는 모래). 자리끼리 jogSpacing 넘게 띄운다. 섬이 아니면 없다. */
export function joggingSpots(data: VillageData, free: Free): ActivitySpot[] {
  if (!data.island) return [];
  const c = data.shape;
  const out: ActivitySpot[] = [];
  for (let i = 0; i < ACTIVITY.shoreSamples; i += 1) {
    const angle = (i / ACTIVITY.shoreSamples) * twoPi - Math.PI;
    const p = jogPoint(data, angle);
    if (islandZoneAt(p.x, p.z, c) !== "sand" || !clearAround(free, p)) continue;
    if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < ACTIVITY.jogSpacing)) continue;
    // 호를 따라 도는 쪽(각도가 느는 쪽, 물가 법선에 수직)을 처음 방향으로 둔다
    const f = shoreFrameAt(angle, c);
    out.push({ x: round(p.x), z: round(p.z), heading: Math.atan2(-f.nz, f.nx), angle });
  }
  return out;
}

/**
 * 물주기 자리: 마을 안 나무와 섬 바깥 풀밭 나무 둘레(네 방향 waterDistance)에서 설 수 있고 문 앞이 아닌 곳. 나무를 본다.
 * 나무마다 한 자리만 둔다(마을 가운데에 가까운 쪽 먼저).
 */
export function wateringSpots(data: VillageData, free: Free, nearDoor: (p: FloorPoint) => boolean): ActivitySpot[] {
  const trees: FloorPoint[] = [
    ...data.layout.trees.map(([x, z]) => ({ x, z })),
    ...data.grove.map((t) => ({ x: t.x, z: t.z }))
  ];
  const out: ActivitySpot[] = [];
  for (const tree of trees) {
    for (const [dx, dz] of [[0, 1], [1, 0], [-1, 0], [0, -1]] as const) {
      const p = { x: tree.x + dx * ACTIVITY.waterDistance, z: tree.z + dz * ACTIVITY.waterDistance };
      if (!clearAround(free, p) || nearDoor(p)) continue;
      if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.5)) continue;
      out.push({ x: round(p.x), z: round(p.z), heading: Math.atan2(-dx, -dz) });
      break;
    }
  }
  return out;
}

/** 낚시 찌가 톡톡 잠기는 정도(0~1): 입질은 periods 차례의 간격(biteMin~biteMax)마다 biteLength초 동안 두 번 잠긴다. */
export function fishingBite(t: number, periods: readonly number[]): number {
  if (periods.length === 0 || t <= 0) return 0;
  let at = 0;
  for (let i = 0; ; i += 1) {
    const next = at + periods[i % periods.length];
    if (t < next) return 0;
    if (t < next + ACTIVITY.biteLength) {
      const k = (t - next) / ACTIVITY.biteLength;
      // 두 번 톡톡: 0~0.5와 0.5~1에서 각각 한 번씩 잠겼다 떠오른다
      return Math.abs(Math.sin(k * Math.PI * 2));
    }
    at = next + ACTIVITY.biteLength;
  }
}

/** 이웃마다 다른 입질 간격(결정적, biteMin~biteMax). */
export function biteIntervals(id: NeighborId): number[] {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return [0, 1, 2, 3].map((k) => {
    const f = ((Math.sin(h * 0.37 + k * 2.17) + 1) / 2) % 1;
    return ACTIVITY.biteMin + (ACTIVITY.biteMax - ACTIVITY.biteMin) * f;
  });
}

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
  meetDistance: 1.6,
  meetRange: 90,
  /** 개인 취미 동작의 지속 시간. */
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
  /** 문맥 조향에서 이웃·플레이어에게 비워 둘 폭과 진행선 충돌 위험의 가중치. */
  separation: 1.1,
  separationWeight: 3,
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
} as const;
