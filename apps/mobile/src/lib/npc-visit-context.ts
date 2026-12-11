import type { DayPhase } from "./lobby3d/daylight";
import type { WeatherCondition } from "./lobby3d/weather";
import type { RoamState } from "./lobby3d/village-roaming";
import type { SitMode } from "./lobby3d/village-activities";

// 이웃에게 말을 걸 때 서버(GET /api/npc-missions/{npc}/today)에 알리는 지금 상황(2026-12-06, NPC 상황 기반 자연 오프닝).
// 서버(NpcVisitContext)는 대문자 정확 일치로 읽고 알 수 없는 값은 무시한다. 모든 값은 선택이라 옛 호출은 그대로 동작한다.

export const NPC_VISIT_WEATHERS = ["CLEAR", "CLOUDY", "RAIN", "SNOW", "THUNDERSTORM"] as const;
export const NPC_VISIT_TIMES = ["MORNING", "DAY", "EVENING", "NIGHT"] as const;
export const NPC_VISIT_LOCATIONS = ["HOME", "VILLAGE"] as const;
export const NPC_VISIT_ACTIVITIES = ["IDLE", "WALK", "BENCH_READ", "BENCH_DAYDREAM", "FISH", "JOG", "WATER", "SOCIAL"] as const;

export const NPC_VISIT_PLACE_TAGS = ["BENCH", "FOUNTAIN", "TREE", "FLOWERS", "ROCK", "BEACH", "WATERFRONT", "PIER", "HOUSE", "SHOP", "MAILBOX"] as const;
export type NpcVisitPlaceTag = (typeof NPC_VISIT_PLACE_TAGS)[number];

export type NpcVisitWeather = (typeof NPC_VISIT_WEATHERS)[number];
export type NpcVisitTime = (typeof NPC_VISIT_TIMES)[number];
export type NpcVisitLocation = (typeof NPC_VISIT_LOCATIONS)[number];
export type NpcVisitActivity = (typeof NPC_VISIT_ACTIVITIES)[number];

/** 이웃 대화를 시작할 때의 상황. 빠진 값은 서버가 기본값(장소 HOME, 시간대 서울 시각)으로 채운다. */
export interface NpcVisitContext {
  weather?: NpcVisitWeather;
  timeOfDay?: NpcVisitTime;
  location?: NpcVisitLocation;
  /** 마을 야외(VILLAGE)에서만 뜻이 있다. 집 안이면 보내지 않는다. */
  activity?: NpcVisitActivity;
  placeTag?: NpcVisitPlaceTag;
  /**
   * 방금 엿들은 이웃 수다 항목 id(village-npc-chatter의 id). 수다를 듣고 '<이웃>에게 말 걸기'로 넘어온 마을 야외 대화에서만,
   * 함께 수다 떨던 상대(chatterPartner)와 짝으로 보낸다. 서버는 아는 항목만 오프닝 맥락으로 쓰고 모르는 값은 조용히 버린다(2026-12-11 L2)
   */
  chatterId?: string;
  /** 함께 수다 떨던 상대 이웃 id */
  chatterPartner?: string;
}

/** 마을 날씨(7종)를 서버 날씨(5종)로 옮긴다. 약간 흐림은 맑음으로, 흐림·안개는 흐림으로 본다. */
export function npcVisitWeather(condition: WeatherCondition | null | undefined): NpcVisitWeather | undefined {
  switch (condition) {
    case "CLEAR":
    case "PARTLY_CLOUDY":
      return "CLEAR";
    case "OVERCAST":
    case "FOG":
      return "CLOUDY";
    case "RAIN":
    case "SNOW":
    case "THUNDERSTORM":
      return condition;
    default:
      return undefined;
  }
}

/** 하루의 때 8단계를 서버 시간대 4종으로 옮긴다(서버 기준: 아침 05시, 낮 12시, 저녁 17시, 밤 21시부터). */
export function npcVisitTime(phase: DayPhase | null | undefined): NpcVisitTime | undefined {
  switch (phase) {
    case "dawn":
    case "morning":
      return "MORNING";
    case "day":
      return "DAY";
    case "golden_hour":
    case "sunset":
    case "dusk":
      return "EVENING";
    case "predawn":
    case "night":
      return "NIGHT";
    default:
      return undefined;
  }
}

/**
 * 산책 이웃이 말을 걸린 직전에 하던 일을 서버 활동으로 옮긴다.
 * 걷기(인사하러 멈춘 때 포함) WALK, 벤치 책 읽기·멍 때리기, 낚시·조깅·물주기, 이웃과 수다 SOCIAL, 쉬기·두리번·취미 동작 IDLE.
 * 이미 대화 중(talking)이라 직전 활동을 알 수 없으면 undefined(서버가 IDLE로 본다).
 */
export function npcVisitActivity(state: RoamState | null | undefined, sitMode?: SitMode): NpcVisitActivity | undefined {
  switch (state) {
    case "walk":
    case "greetPlayer":
      return "WALK";
    case "idle":
    case "fidget":
    case "hobby":
      return "IDLE";
    case "sit":
      return sitMode === "read" ? "BENCH_READ" : "BENCH_DAYDREAM";
    case "fish":
      return "FISH";
    case "jog":
      return "JOG";
    case "water":
      return "WATER";
    case "social":
      return "SOCIAL";
    default:
      return undefined;
  }
}

interface BuildInput {
  weather?: WeatherCondition | null;
  phase?: DayPhase | null;
}

/** 이웃 집 안 대화. 날씨·시간대와 장소 HOME만 보낸다(활동은 보내지 않는다). */
export function homeNpcVisit({ weather, phase }: BuildInput): NpcVisitContext {
  return compact({ weather: npcVisitWeather(weather), timeOfDay: npcVisitTime(phase), location: "HOME" });
}

/** 엿들은 이웃 수다 한 편: 항목 id와 함께 수다 떨던 상대 이웃 */
export interface NpcVisitChatter {
  id: string;
  partner: string;
}

/**
 * 마을 야외 대화. 날씨·시간대와 장소 VILLAGE, 이웃이 직전에 하던 활동(모르면 생략)을 보낸다.
 * 방금 엿들은 수다(chatter)가 있으면 그 항목 id와 상대 이웃도 함께 싣는다.
 */
export function villageNpcVisit({ weather, phase, activity, placeTag, chatter }: BuildInput & Pick<NpcVisitContext, "activity" | "placeTag">
  & { chatter?: NpcVisitChatter | null }): NpcVisitContext {
  return compact({ weather: npcVisitWeather(weather), timeOfDay: npcVisitTime(phase), location: "VILLAGE", activity, placeTag: activity === "SOCIAL" ? undefined : placeTag,
    chatterId: chatter?.id, chatterPartner: chatter?.partner });
}

function compact(context: NpcVisitContext): NpcVisitContext {
  return Object.fromEntries(Object.entries(context).filter(([, value]) => value !== undefined)) as NpcVisitContext;
}

const ALLOWED: Record<Exclude<keyof NpcVisitContext, "chatterId" | "chatterPartner">, readonly string[]> = {
  weather: NPC_VISIT_WEATHERS,
  timeOfDay: NPC_VISIT_TIMES,
  location: NPC_VISIT_LOCATIONS,
  activity: NPC_VISIT_ACTIVITIES,
  placeTag: NPC_VISIT_PLACE_TAGS
};
const QUERY_ORDER = ["weather", "timeOfDay", "location", "activity", "placeTag"] as const;
/** 수다 항목 id(소문자·숫자를 하이픈으로 이은 짧은 키, 예: oliver-hazel-1)와 이웃 id(소문자)의 모양. 값의 뜻은 서버가 화이트리스트로 확인한다 */
const CHATTER_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CHATTER_PARTNER = /^[a-z]+$/;
const CHATTER_MAX_LENGTH = 64;

function chatterQuery(context: NpcVisitContext): string[] {
  const { chatterId, chatterPartner, location } = context;
  if (location !== "VILLAGE" || typeof chatterId !== "string" || typeof chatterPartner !== "string") return [];
  if (chatterId.length > CHATTER_MAX_LENGTH || chatterPartner.length > CHATTER_MAX_LENGTH) return [];
  if (!CHATTER_ID.test(chatterId) || !CHATTER_PARTNER.test(chatterPartner)) return [];
  return [`chatterId=${encodeURIComponent(chatterId)}`, `chatterPartner=${encodeURIComponent(chatterPartner)}`];
}

/**
 * 쿼리 문자열(앞의 '?' 포함, 보낼 값이 없으면 빈 문자열). 서버가 허용하는 대문자 값만 싣고 나머지는 버린다.
 * 활동은 장소가 VILLAGE일 때만 싣는다. 엿들은 수다(chatterId·chatterPartner)는 마을 야외에서 둘 다 모양이 맞을 때만 짝으로 싣는다.
 */
export function npcVisitQuery(context?: NpcVisitContext | null): string {
  if (!context) return "";
  const parts: string[] = [];
  for (const key of QUERY_ORDER) {
    const value = context[key];
    if (typeof value !== "string" || !ALLOWED[key].includes(value)) continue;
    if (key === "placeTag" && context.activity === "SOCIAL") continue;
    if ((key === "activity" || key === "placeTag") && context.location !== "VILLAGE") continue;
    parts.push(`${key}=${encodeURIComponent(value)}`);
  }
  parts.push(...chatterQuery(context));
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}
