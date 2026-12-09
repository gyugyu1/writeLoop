import { useEffect, useMemo, useState } from "react";
// 홈 첫 화면이 이 파일을 바로 읽으므로 이웃 집 배치(neighbor-house의 JSON 다섯)를 끌어오지 않게 타입만 가져온다
import type { NeighborHouseArea, NeighborId } from "./neighbor-house";
import type { WeatherCondition } from "./weather";

/** 산책 로테이션에 드는 이웃(neighbor-house의 NEIGHBOR_IDS와 같은 차례, 테스트가 확인한다). */
export const ROAMING_NEIGHBOR_IDS: readonly NeighborId[] = ["oliver", "hazel", "milo", "luna", "kyle"];

// 마을 산책 로테이션(2026-12-05): 서울 날짜와 시간대(아침·낮·저녁·밤)로 정해지는 결정적 스케줄.
// 다섯 주민 가운데 늘 2~3명이 마을을 산책하고 나머지는 집에 있다. 같은 날 같은 시간대면 누가 밖에 있는지 늘 같다(기기·다시 켜기와 관계없이).
// 성격별 가중치: 아침은 올리버(우편)·카일(숲길 산책), 낮은 헤이즐(온실)·마일로(빵 배달), 저녁·밤은 루나(달 구경)와 마일로·올리버.

export type VillageTimeSlot = "morning" | "day" | "evening" | "night";

const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 서울 시각(UTC+9, 일광 절약 없음)의 날짜 열쇠(YYYY-MM-DD)와 시(0~23). */
function seoulParts(now: Date): { dateKey: string; hour: number } {
  const shifted = new Date(now.getTime() + SEOUL_OFFSET_MS);
  return { dateKey: shifted.toISOString().slice(0, 10), hour: shifted.getUTCHours() };
}

/** 시간대: 아침 6~11시, 낮 11~17시, 저녁 17~21시, 밤 21~6시(서울). */
export function villageTimeSlot(now: Date): VillageTimeSlot {
  const { hour } = seoulParts(now);
  if (hour >= 6 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

/**
 * 스케줄 열쇠: 밤은 자정을 넘기므로 새벽(0~6시)은 전날 밤으로 본다(밤 동안 산책하는 이웃이 자정에 바뀌지 않게).
 */
export function villageRoamingKey(now: Date): string {
  const slot = villageTimeSlot(now);
  const { dateKey, hour } = seoulParts(now);
  if (slot === "night" && hour < 6) return `${seoulParts(new Date(now.getTime() - 6 * 60 * 60 * 1000)).dateKey}:night`;
  return `${dateKey}:${slot}`;
}

/** 시간대별 산책 가중치(클수록 그 시간대에 밖에 있기 쉽다). */
export const ROAMING_WEIGHTS: Record<VillageTimeSlot, Record<NeighborId, number>> = {
  morning: { oliver: 4, kyle: 4, hazel: 1, milo: 1.2, luna: 0.6 },
  day: { hazel: 4, milo: 4, oliver: 1.2, kyle: 1.2, luna: 0.8 },
  evening: { luna: 4, milo: 2.6, oliver: 2.6, hazel: 1, kyle: 1 },
  night: { luna: 4.5, milo: 2.4, oliver: 2.4, hazel: 0.7, kyle: 0.8 }
};

/** 글을 32비트 씨앗으로(FNV-1a). */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 씨앗으로 0~1 난수를 차례로 내는 함수(mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 지금(서울 날짜 + 시간대) 마을을 산책하는 이웃. 늘 2~3명이고, 같은 열쇠면 같은 결과다. 차례는 NEIGHBOR_IDS 순서다.
 */
export function villageRoamingNeighbors(now: Date): readonly NeighborId[] {
  const key = villageRoamingKey(now);
  const slot = villageTimeSlot(now);
  const random = seededRandom(hashSeed(`writeloop-village-roaming:${key}`));
  const count = random() < 0.5 ? 2 : 3;
  const pool = ROAMING_NEIGHBOR_IDS.map((id) => ({ id, weight: ROAMING_WEIGHTS[slot][id] }));
  const picked = new Set<NeighborId>();
  while (picked.size < count) {
    const total = pool.reduce((sum, p) => sum + (picked.has(p.id) ? 0 : p.weight), 0);
    let roll = random() * total;
    for (const p of pool) {
      if (picked.has(p.id)) continue;
      roll -= p.weight;
      if (roll <= 0) {
        picked.add(p.id);
        break;
      }
    }
    // 부동소수 끝자락으로 아무도 고르지 못했으면 남은 마지막을 고른다
    if (roll > 0) picked.add([...pool].reverse().find((p) => !picked.has(p.id))!.id);
  }
  return ROAMING_NEIGHBOR_IDS.filter((id) => picked.has(id));
}

/**
 * 날씨를 반영한 산책 이웃(2026-12-05): 좁은 섬에서 비를 맞으며 여럿이 돌아다니면 어색하므로 비 오는 날은 대폭 줄인다.
 * 맑음·흐림·눈 등은 스케줄 그대로(2~3명), 비는 0~1명(스케줄 안에서 시드로 고른다, 같은 스케줄이면 늘 같다), 천둥번개는 0명.
 */
export function villageRoamingForWeather(base: readonly NeighborId[], condition: WeatherCondition | null): readonly NeighborId[] {
  if (condition === "THUNDERSTORM") return NO_ONE;
  if (condition !== "RAIN" || base.length === 0) return base;
  const random = seededRandom(hashSeed(`writeloop-village-rain:${base.join(",")}`));
  if (random() < RAIN_NO_ROAMER_CHANCE) return NO_ONE;
  return [base[Math.min(base.length - 1, Math.floor(random() * base.length))]];
}

const NO_ONE: readonly NeighborId[] = [];
/** 비 오는 날 아무도 산책하지 않는 비율(나머지는 1명이 우산을 쓰고 조용히 산책한다). */
const RAIN_NO_ROAMER_CHANCE = 0.3;

/** 산책 중인 이웃의 집(마을 건물 id). */
export function awayHouses(roaming: readonly NeighborId[]): ReadonlySet<NeighborHouseArea> {
  return new Set(roaming.map((id) => `${id}House` as const));
}

/**
 * 마을 건물의 밤 창 불빛 세기(0~1): 하루의 때(천장 조명 세기 ceiling)를 따르고, 산책으로 비어 있는 이웃 집이면 밤에도 꺼 둔다
 * (지도에 표시하지 않고도 외출 중임을 자연스럽게 알 수 있게).
 */
export function villageWindowGlow(building: string | null, ceiling: number, away: ReadonlySet<string>): number {
  return building && away.has(building) ? 0 : ceiling;
}

/** 다음 시간대 경계까지 남은 밀리초(서울 6·11·17·21시). */
export function msUntilNextSlot(now: Date): number {
  const { hour } = seoulParts(now);
  const shifted = new Date(now.getTime() + SEOUL_OFFSET_MS);
  const minutesNow = hour * 60 + shifted.getUTCMinutes();
  const bounds = [6, 11, 17, 21, 30].map((h) => h * 60);
  const next = bounds.find((b) => b > minutesNow)!;
  const ms = (next - minutesNow) * 60_000 - shifted.getUTCSeconds() * 1000 - shifted.getUTCMilliseconds();
  return Math.max(1000, ms);
}

/**
 * 홈이 쓰는 지금 산책 이웃 목록. 시간대가 바뀌면 다시 정한다(같은 열쇠면 같은 배열을 그대로 돌려준다).
 * 로비 화면은 이 목록을 속성으로 받는다(주지 않으면 아무도 산책하지 않는다: 테스트·옛 화면이 시간대에 흔들리지 않게).
 */
export function useVillageRoamingNeighbors(): readonly NeighborId[] {
  const [key, setKey] = useState(() => villageRoamingKey(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setKey(villageRoamingKey(new Date()));
        schedule();
      }, msUntilNextSlot(new Date()));
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => villageRoamingNeighbors(new Date()), [key]);
}
