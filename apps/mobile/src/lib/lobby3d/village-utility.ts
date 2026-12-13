import type { NeighborId } from "./neighbor-house";
import { ACTIVITY_WEIGHTS, READ_CHANCE } from "./village-activities";
import { hashSeed, seededRandom, type VillageTimeSlot } from "./village-roaming-schedule";

/** warm: 화덕 앞에서 불 쬐기(2026-12-13, 야외 소품 1단계). */
export type Interaction = "read" | "daydream" | "fish" | "jog" | "water" | "warm" | "observe" | "hobby" | "stand" | "stroll" | "social";
type Effect = Interaction | "breathe";
/** yard: 집·가게 마당의 생활 소품(일기장·소포·자전거·사과 통·입간판·오리), campfire: 화덕. */
export type Zone = "bench" | "plaza" | "path" | "tree" | "flower" | "rock" | "beach" | "waterfront" | "pier" | "home" | "shop" | "mailbox" | "resident"
  | "yard" | "campfire";
const axes = ["rest", "movement", "social", "interest"] as const;
export type Needs = Record<(typeof axes)[number], number>;
const levels = (rest: number, movement: number, social: number, interest: number): Needs => ({ rest, movement, social, interest });
const decay = levels(8, 12, 10, 14);
const clamp = (v: number) => Math.min(100, Math.max(0, v));

interface Profile {
  decay: Needs;
  signature: keyof Needs;
  sociability: number;
  speed: number;
  hobby: number;
  zones: readonly Zone[];
  times: readonly VillageTimeSlot[];
}

export const PROFILES: Record<NeighborId, Profile> = {
  oliver: { decay: levels(1.2, .8, .9, 1.1), signature: "rest", sociability: .9, speed: 1.12, hobby: 1.4,
    zones: ["bench", "mailbox", "waterfront", "beach"], times: ["morning", "evening"] },
  hazel: { decay: levels(1, .9, 1.1, 1.3), signature: "interest", sociability: 1.1, speed: 1.15, hobby: 1.5,
    zones: ["tree", "flower", "home"], times: ["day"] },
  milo: { decay: levels(1, 1.1, 1.4, 1.2), signature: "social", sociability: 1.4, speed: 1.27, hobby: 1.3,
    zones: ["plaza", "shop", "flower", "resident", "campfire"], times: ["day", "evening"] },
  luna: { decay: levels(1, .8, .7, 1.4), signature: "interest", sociability: .75, speed: 1.10, hobby: 1.5,
    zones: ["bench", "waterfront", "pier", "campfire"], times: ["evening", "night"] },
  kyle: { decay: levels(.85, 1.5, 1.1, 1), signature: "movement", sociability: 1.1, speed: 1.35, hobby: 1.4,
    zones: ["beach", "tree", "path", "campfire"], times: ["morning"] }
};

const effects: Record<Effect, Needs> = {
  read: levels(24, -4, 0, 22), daydream: levels(24, -4, 0, 0),
  fish: levels(0, 0, 0, 22), jog: levels(-14, 32, 0, 0), breathe: levels(30, 0, 0, 0),
  water: levels(0, 0, 0, 18), warm: levels(18, 0, 0, 14), observe: levels(8, 0, 0, 36), hobby: levels(0, 0, 0, 36),
  stand: levels(8, 0, 0, 0), stroll: levels(0, 8, 0, 0), social: levels(0, 0, 60, 0)
};
// 점수를 비교할 때의 대표 지속 시간(초). 실제 적립은 화면에서 활동한 시간만 사용한다.
const seconds: Record<Interaction, number> = {
  read: 82.5, daydream: 82.5, fish: 62.5, jog: 45, water: 42.5, warm: 40, observe: 7, hobby: 7, stand: 6, stroll: 18, social: 10
};

/** 불 쬐기 시간대 가중치. */
const WARM_TIME_WEIGHT: Record<VillageTimeSlot, number> = { morning: 1, day: 0.6, evening: 1.6, night: 1.6 };

export interface UtilityMemory {
  needs: Needs;
  recent: Interaction | null;
  activityCooldown: number;
  benchCooldown: number;
}
export type UtilitySession = Map<string, UtilityMemory>;
export const villageUtilitySession: UtilitySession = new Map();

export function initialMemory(village: string, schedule: string, id: NeighborId): UtilityMemory {
  const random = seededRandom(hashSeed(`${village}:${schedule}:${id}`));
  const draw = () => 35 + 40 * random();
  const needs = levels(draw(), draw(), draw(), draw());
  needs[PROFILES[id].signature] -= 10;
  return { needs, recent: null, activityCooldown: 0, benchCooldown: 0 };
}

export function advanceNeeds(needs: Needs, id: NeighborId, action: Effect | null, dt: number): void {
  const rates = PROFILES[id].decay;
  for (const n of axes) {
    needs[n] = clamp(needs[n] + dt * ((action ? effects[action][n] / 60 : 0) - decay[n] * rates[n] / 3600));
  }
}

export function acceptsRain(action: Interaction): boolean {
  return action === "stroll" || action === "stand" || action === "observe" || action === "social";
}

export function preference(id: NeighborId, action: Interaction): number {
  if (action === "read" || action === "daydream") {
    const chance = READ_CHANCE[id];
    return ACTIVITY_WEIGHTS[id].bench * (action === "read" ? chance : 1 - chance);
  }
  if (action === "fish" || action === "jog" || action === "water" || action === "warm") return ACTIVITY_WEIGHTS[id][action];
  if (action === "social") return PROFILES[id].sociability;
  if (action === "hobby") return PROFILES[id].hobby;
  return 1;
}

export function utilityScore(id: NeighborId, memory: UtilityMemory, action: Interaction, zone: Zone,
  time: VillageTimeSlot, rainy: boolean, distance: number): number {
  const profile = PROFILES[id];
  const favored = profile.zones.includes(zone);
  const zoneWeight = favored ? 1.4 : 1;
  const timeWeight = favored && profile.times.includes(time) ? 1.25 : 1;
  const weather = rainy ? (acceptsRain(action) ? 1 : 0) : 1;
  // 불 쬐기는 저녁·밤에 더 끌리고 한낮에도 가끔 한다(비 오는 날은 위 weather에서 뺀다)
  const fireside = action === "warm" ? WARM_TIME_WEIGHT[time] : 1;
  let value = 0;
  for (const n of axes) {
    const level = memory.needs[n];
    const deficit = 1 - level / 100;
    const delta = effects[action][n] * seconds[action] / 60;
    value += delta >= 0 ? deficit ** 2 * Math.min(delta, 100 - level) : -deficit * Math.min(-delta, level);
  }
  return Math.max(0, value) * preference(id, action) * zoneWeight * timeWeight * weather * fireside /
    (1 + distance / 12) * (action === memory.recent ? .45 : 1);
}

/** 점수순 후보 중 상위 셋에서 비례 추첨한다. 길/예약 실패 때 호출자가 실패한 후보를 제외하고 다시 뽑는다. */
export function pickTopThree<T extends { score: number }>(ranked: readonly T[], random: () => number): T | undefined {
  const top = ranked.slice(0, 3);
  let roll = random() * top.reduce((total, choice) => total + choice.score, 0);
  for (const choice of top) {
    roll -= choice.score;
    if (roll <= 0) return choice;
  }
  return top[top.length - 1];
}
