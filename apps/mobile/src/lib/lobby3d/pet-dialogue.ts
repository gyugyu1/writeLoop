import { DialogueRotation, type PetDialogueData, type ScanKey, type ScoutKey, type SlangKey } from "../laroop-dialogue";
import type { FloorPoint, LobbyArea } from "./engine";
import type { LearningStatus } from "./lobby-greeting";
import { PET_TIPS, petStatusLine } from "./pet-lines";
import { StoryletHistory } from "../storylet-selector";
import type { PetSpeech } from "./pet";
import { NEIGHBOR_IDS, isNeighborId, type NeighborId } from "./neighbor-house";
import { shopDayTime, type ShopNpcId } from "./shop-chatter";
import type { WeatherCondition } from "./weather";

type NpcId = NeighborId | ShopNpcId;
type Weather = "clear" | "cloudy" | "rain" | "snow";
export function scanWeather(condition: WeatherCondition | null): Weather | null {
  if (!condition) return null;
  if (condition === "CLEAR") return "clear";
  if (condition === "SNOW") return "snow";
  if (condition === "RAIN" || condition === "THUNDERSTORM") return "rain";
  return "cloudy";
}

export interface PetContext {
  today: string;
  area: LobbyArea;
  data?: PetDialogueData;
  status: LearningStatus | null;
  postcard: "unopened" | "opened" | null;
  balance: number | null;
  furniture: number | null;
  weather: Weather | null;
  hour: number;
}

function todayMission(c: PetContext, npc: NeighborId) {
  const mission = c.data?.missions[npc];
  return mission?.missionDate === c.today ? mission : null;
}

export function scoutKey(c: PetContext): ScoutKey | null {
  if (c.area === "room") {
    return c.status?.ready && c.status.today === c.today && c.status.answerSessions !== null &&
      !c.status.completedToday ? "writing_not_started" : null;
  }
  if (c.area !== "village" || !c.postcard) return null;
  if (c.postcard === "unopened") return "postcard_unopened";
  for (const npc of NEIGHBOR_IDS) {
    const mission = todayMission(c, npc);
    if (mission?.status === "ACTIVE" || (!mission && c.data?.recordsDate === c.today)) return `mission_${npc}`;
  }
  if (NEIGHBOR_IDS.every((npc) => todayMission(c, npc)?.status === "CLEARED") &&
      (c.balance ?? 0) >= 100) return "loops_plentiful";
  return null;
}

const scoutFallback: Record<ScoutKey, string> = {
  postcard_unopened: "저기 우체통 봐. 네 이름이 적힌 엽서야!",
  mission_oliver: "올리버네 불 켜졌다. 오늘은 무슨 부탁일까?",
  mission_hazel: "온실 쪽 좀 봐. 헤이즐이 널 기다리나 봐!",
  mission_milo: "어디서 빵 냄새가 나! 마일로가 널 부르나 봐.",
  mission_luna: "루나네 창가에 불이 켜졌어. 한번 들러 볼까?",
  mission_kyle: "카일한테 물어보자. 오늘은 어떤 부탁이 있을까?",
  writing_not_started: "저 팻말에 오늘의 질문이 있어. 한 문장 써 볼래?",
  loops_plentiful: "오늘 할 일 끝! 주머니도 묵직한데 가게 한 바퀴 돌까?"
};
const slangFallback: Record<SlangKey, string> = {
  idle_still: "나도 옆에 앉을래. Just chilling.",
  shop_linger: "아직 고르는 중? Take your time.",
  late_night: "우리 둘 다 올빼미네. Night owls!",
  rain: "비 온다! 이런 날엔 stay cozy.",
  snow: "고글에 눈송이 붙었다. Let it snow!",
  walking_circles: "어라, 여기 아까 왔는데? Going in circles!",
  wall_blocked: "거긴 막다른 길이야. Dead end!"
};

const npcLines: Record<NpcId, string> = {
  arthur: "아서네 가구점이야. 가구를 둘러볼 땐 “Just browsing.”",
  chloe: "클로이가 새 옷을 걸었네. 입어 보고 싶으면 “Can I try it on?”",
  leo: "레오한테 살짝만 잘라 달라고 해 봐. “Just a trim.”",
  celine: "셀린의 거울 보이지? 새 모습을 보곤 “That's so me!”",
  oliver: "올리버가 저기 있어. 반갑게 “What's up?” 해 볼까?",
  hazel: "헤이즐은 원예를 좋아해. 식물을 잘 키우는 사람은 “a green thumb”가 있대.",
  milo: "마일로는 빵 굽는 걸 좋아해. 맛있으면 “This is so good!” 해 봐.",
  luna: "루나는 음악 얘기를 좋아해. 취향을 물을 땐 “What are you into?”",
  kyle: "카일은 늘 새 도전 중이래. 응원할 땐 “You got this!”",
  bruno: "브루노 아저씨 손재주 봐! 멋진 걸 보면 “That's well made!”"
};

// 건물만 가까울 때는 실외 주민·점원의 위치나 눈에 보이는 행동을 단정하지 않는다.
const buildingLines: Record<NpcId, string> = {
  arthur: "아서네 가구점이야. 구경할 땐 “Just browsing.”",
  chloe: "클로이네 옷집이야. 옷을 입어 보고 싶으면 “Can I try it on?”",
  leo: "레오네 미용실이야. 조금만 다듬을 땐 “Just a trim.”",
  celine: "셀린네 메이크업 숍이야. 화장은 영어로 “makeup”이야.",
  bruno: "브루노네 공방이야. 공방은 영어로 “workshop”이야.",
  oliver: "올리버네 집이야. 편지를 보낼 땐 “send a letter”라고 해.",
  hazel: "헤이즐네 온실이야. 온실은 영어로 “greenhouse”야.",
  milo: "마일로네 집이야. 빵을 구울 땐 “bake bread”라고 해.",
  luna: "루나네 집이야. 기타를 친다는 말은 “play the guitar”야.",
  kyle: "카일네 집이야. 산책하러 갈 땐 “go for a walk”라고 해."
};

export class PetDialogue {
  private rotation = new DialogueRotation();
  private tips = new StoryletHistory();
  private taps = 0;
  private consideredExpression = false;
  private announced = new Map<LobbyArea, ScoutKey>();
  readonly changed = new Set<"hair_changed" | "makeup_changed" | "outfit_changed">();

  private line(c: PetContext, keys: readonly (ScoutKey | ScanKey | SlangKey)[]) {
    return this.rotation.next(c.data?.pack?.date === c.today ? c.data.pack : null, keys);
  }

  dismissScout(c: PetContext) {
    const key = scoutKey(c);
    if (key) this.announced.set(c.area, key);
  }

  scout(c: PetContext) {
    const key = scoutKey(c);
    if (c.area !== "village") this.consideredExpression = false;
    if (!key || this.announced.get(c.area) === key) {
      if (c.area !== "village" || this.consideredExpression) return null;
      this.consideredExpression = true;
      const expression = c.data?.unusedExpression?.();
      if (expression && Math.random() < 0.3) {
        return { key: "saved_expression", button: null, line: `전에 챙겨 둔 “${expression}”, 오늘 일기에 슬쩍 어울릴지도?` };
      }
      return null;
    }
    this.announced.set(c.area, key);
    const button: PetSpeech["button"] = key === "postcard_unopened" ? { kind: "postcard", label: "엽서 열기" } :
      key === "writing_not_started" ? petStatusLine(c.status).button : null;
    return { key, button, line: this.line(c, [key]) ?? scoutFallback[key] };
  }

  scan(c: PetContext, npc: NpcId | null, nearBuilding: NpcId | null = null) {
    const tipTurn = this.taps++ % 2 === 1;
    const status = petStatusLine(c.status);
    const fallback = tipTurn ? { ...status, action: "wave" as const } : status;
    if (!npc && nearBuilding) return { ...fallback, line: buildingLines[nearBuilding] };
    // 서버 대사 팩에 아직 근처 키가 없는 NPC(브루노)는 앱 대사를 바로 쓴다
    if (npc === "bruno") return { ...fallback, line: npcLines.bruno };
    const keys: ScanKey[] = [];
    if (npc) keys.push(`near_${npc}`);
    keys.push(...this.changed);
    if (c.area === "room" && c.furniture !== null) keys.push(c.furniture > 7 ? "room_furnished" : "room_sparse");
    if (c.area === "village") {
      if (c.weather) keys.push(`outdoor_${c.weather}`);
      const time = shopDayTime(c.hour);
      keys.push(time === "afternoon" ? "outdoor_day" : `outdoor_${time}`);
    }
    const target = isNeighborId(npc) ? todayMission(c, npc)?.targetExpressions?.[0] : null;
    let line = this.line(c, keys.length ? keys : ["scan_anywhere"]);
    if (line === null && !npc && tipTurn) {
      const tips = PET_TIPS.map(payload => ({ id: payload, payload }));
      const selected = this.tips.preview({}, tips, tips[0], "scanner-tips");
      this.tips.record(selected.id);
      line = selected.payload;
    }
    line ??= npc ? npcLines[npc] : fallback.line;
    return { ...fallback, line: target ? `${line}\n쉿, 오늘은 “${target}” 써 봐.` : line };
  }

  slang(c: PetContext, key: SlangKey) {
    return this.line(c, [key]) ?? slangFallback[key];
  }
}

interface Sample extends FloorPoint { at: number; blockedAt: number; }

/** 그리기와 독립적으로 0.5초마다 들어오는 위치 표본. 멈춤·구역·방해 상태가 바뀌면 해당 구간부터 다시 잰다. */
export class PetReactions {
  private samples: Sample[] = [];
  private area: LobbyArea | null = null;
  private entered = 0;
  private stillSince = 0;
  private idleSaid = false;
  private shopSaid = false;
  private nextSlang = 0;
  private nextAmbient = 0;

  suspend() {
    this.area = null;
    this.samples = [];
  }

  sample(c: PetContext, sample: Sample, moving: boolean, canSpeak: boolean): SlangKey | null {
    const { at, x, z } = sample;
    const last = this.samples[this.samples.length - 1];
    if (this.area !== c.area || !last || at - last.at > 2000) {
      this.area = c.area;
      this.entered = this.stillSince = at;
      this.idleSaid = this.shopSaid = false;
      this.nextAmbient = at + 4000;
      this.samples = [];
    } else if (moving || Math.hypot(x - last.x, z - last.z) > 0.08) {
      this.stillSince = at;
      this.idleSaid = false;
    }
    this.samples.push(sample);
    while (this.samples[0].at < at - 8000) this.samples.shift();
    if (!canSpeak || at < this.nextSlang) return null;
    const shop = ["shop", "clothing1", "clothing2", "hairSalon", "makeupShop", "interiorShop"].includes(c.area);
    let key: SlangKey | null = null;
    if (shop && !this.shopSaid && at - this.entered >= 20_000) {
      key = "shop_linger";
      this.shopSaid = true;
    } else if ((!shop || this.shopSaid) && !this.idleSaid && at - this.stillSince >= 12_000) {
      key = "idle_still";
      this.idleSaid = true;
    } else if (at >= this.nextAmbient) {
      this.nextAmbient = at + 3000;
      if (Math.random() < 0.3) {
        key = this.movementReaction();
        if (!key && c.area === "village" && (c.weather === "rain" || c.weather === "snow")) key = c.weather;
        if (!key && (c.hour >= 23 || c.hour < 5)) key = "late_night";
      }
    }
    if (key) this.nextSlang = at + 50_000;
    return key;
  }

  private movementReaction(): SlangKey | null {
    let collisions = 0;
    let heading: number | null = null;
    let turn = 0;
    for (let i = 1; i < this.samples.length; i++) {
      const prev = this.samples[i - 1], here = this.samples[i];
      if (here.blockedAt > prev.at && here.blockedAt !== prev.blockedAt) collisions++;
      const dx = here.x - prev.x, dz = here.z - prev.z;
      if (Math.hypot(dx, dz) < 0.12) continue;
      const angle = Math.atan2(dx, dz);
      if (heading !== null) {
        const delta = Math.atan2(Math.sin(angle - heading), Math.cos(angle - heading));
        // 한 길을 왕복하는 급격한 반전은 원을 그린 회전량으로 세지 않는다.
        turn = Math.abs(delta) > 2.4 ? 0 : turn + delta;
      }
      heading = angle;
    }
    if (collisions >= 3) return "wall_blocked";
    if (Math.abs(turn) >= 1.8 * Math.PI) return "walking_circles";
    return null;
  }
}
