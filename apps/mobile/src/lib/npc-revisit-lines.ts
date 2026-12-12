import type { ShopNpcId } from "@/lib/lobby3d/shop-chatter";
import type { DialogueNpcId } from "@/lib/npc-dialogue";
import { isNeighborId, type NeighborId } from "@/lib/lobby3d/neighbor-house";
import type { NpcVisitLocation, NpcVisitTime } from "@/lib/npc-visit-context";
import { villageRevisitPool } from "@/lib/village-dialogue-pack";

/**
 * 오늘 이미 이야기를 나눈 이웃에게 대화창을 다시 열었을 때 첫 인사.
 * 아까 한 마지막 답장을 되풀이하지 않고, 동물의 숲처럼 "어, 또 왔네?" 하는 가벼운 인사로 시작한다.
 * 이웃 5명 각자의 성격 × 친밀도 단계(낯선 1~2 · 단골 3 · 친한 4~5) × 변주 3가지다.
 * 친밀도는 숫자나 게이지가 아니라 호칭·말투·거리감으로만 드러낸다. 영어는 60자 이내(한 페이지),
 * 연속 학습 일수·레벨·점수·미션 같은 앱 메타 표현은 넣지 않는다. 추가 LLM 호출 없이 클라이언트에서 고른다.
 */
export type NpcRevisitLine = { en: string; ko: string };

/** 내장 대사 한 줄. 집 안에서만 말이 되는 초대 대사는 야외에서 대신 할 말(outdoor)을 함께 둔다 */
export type NpcRevisitHomeLine = NpcRevisitLine & { outdoor?: NpcRevisitLine };

/** 집 안(초대·화롯가·온실·앉으라는 권유)에서만 말이 되는 표현. 서버 대사 팩에도 같은 기준을 쓴다 */
const INDOOR_EN = /\bcome (?:on )?in\b|make yourself at home|by the fire|greenhouse|mind the mushrooms|warm here|\bcome (?:and )?sit\b|\bsit (?:down|with me|by me|here)\b|\bsit, sit\b|\b(?:grab|have|take) a seat\b|\bpull up a chair\b/i;
const INDOOR_KO = /들어와|들어오|들어가자|모닥불 옆|온실|와서 앉아|옆에 앉아|여기 앉아|앉아, 앉아|자리에 앉아/;

export function isIndoorRevisitLine(line: NpcRevisitLine): boolean {
  return INDOOR_EN.test(line.en) || INDOOR_KO.test(line.ko);
}

export type NpcRevisitTier = "new" | "regular" | "close";

export const NPC_REVISIT_TIERS: readonly NpcRevisitTier[] = ["new", "regular", "close"];

/** 우정 단계(1~5)를 말투 단계로 옮긴다. 모르거나 범위 밖이면 가장 낯선 단계로 본다 */
export function npcRevisitTier(level: number | null | undefined): NpcRevisitTier {
  if (typeof level !== "number" || !Number.isFinite(level)) return "new";
  if (level >= 4) return "close";
  if (level >= 3) return "regular";
  return "new";
}

/** 서버 대사 팩의 단계 이름: 낯선 Lv.1~2 · 단골 Lv.3 · 친한 Lv.4~5 */
const REVISIT_PACK_TIER: Record<NpcRevisitTier, string> = { new: "tier_1", regular: "tier_2", close: "tier_3" };

export const NPC_REVISIT_LINES: Record<NeighborId, Record<NpcRevisitTier, readonly NpcRevisitHomeLine[]>> = {
  // 구름 우체부: 차분하고 정중한 말씨
  oliver: {
    new: [
      { en: "Hmm, back again. Left something behind?", ko: "음, 다시 왔네. 뭘 두고 갔나?" },
      { en: "Ah, back again. How are you getting on?", ko: "아, 또 왔네. 잘 지내고 있나?" },
      { en: "Ah, hello again. Anything on your mind?", ko: "아, 또 보네. 마음에 걸리는 일이라도 있나?" }
    ],
    regular: [
      { en: "Come in, then. Fancy a chat?", ko: "들어와 봐. 잠시 얘기나 나눌까?",
        outdoor: { en: "Ah, there you are. Fancy a chat?", ko: "아, 여기 있었네. 잠시 얘기나 나눌까?" } },
      { en: "Back already? I was sorting bits and bobs.", ko: "벌써 왔나? 자잘한 것들을 정리하던 참이네." },
      { en: "Splendid timing! I was just thinking of you.", ko: "마침 잘 왔네! 안 그래도 네 생각을 하던 참이야." }
    ],
    close: [
      { en: "I daresay I'd know those footsteps anywhere.", ko: "이젠 어디서든 네 발소리는 알아듣겠네." },
      { en: "What's on your mind, my friend?", ko: "무슨 생각을 하고 있나, 친구?" },
      { en: "How lovely to have another chat with you.", ko: "너랑 또 도란도란 얘기하니 참 좋네." }
    ]
  },
  // 버섯 온실 원예가: 조용하고 다정한 말씨
  hazel: {
    new: [
      { en: "Oh, you're back. Everything all right?", ko: "어머, 다시 왔구나. 별일 없지?" },
      { en: "Oh, come in. How have you been?", ko: "어머, 들어와. 어떻게 지냈어?",
        outdoor: { en: "Oh, hello again. How have you been?", ko: "어머, 또 만났네. 어떻게 지냈어?" } },
      { en: "How sweet of you to stop by again.", ko: "어머, 또 들러 주니 참 고맙네." }
    ],
    regular: [
      { en: "Aw, back again. How are you holding up?", ko: "어머, 또 왔구나. 좀 괜찮아?" },
      { en: "Back so soon? It's nice and warm here.", ko: "벌써 왔구나? 여긴 따뜻해서 좋더라구.",
        outdoor: { en: "Back so soon? It's nice to see your smile.", ko: "벌써 왔구나? 웃는 얼굴 보니 좋네." } },
      { en: "The greenhouse feels cozier with you here.", ko: "네가 오니 온실이 한결 포근해졌어.",
        outdoor: { en: "This little spot feels cozier with you here.", ko: "네가 오니 여기가 한결 포근해졌어." } }
    ],
    close: [
      { en: "Aw, love, it's good to see you again.", ko: "어머, 우리 또 보니 참 좋다." },
      { en: "Make yourself at home, love. Tired at all?", ko: "집처럼 편히 있어. 피곤하진 않아?",
        outdoor: { en: "Aw, love, are you getting enough rest?", ko: "요새 잘 쉬고 있어?" } },
      { en: "There you are, love. Want to talk about anything?", ko: "왔구나. 하고 싶은 얘기 있어?" }
    ]
  },
  // 빵 굽는 먹보: 들뜨고 수다스러운 말씨
  milo: {
    new: [
      { en: "Ooh, you're back! What's new?", ko: "우와, 또 왔네! 무슨 소식 있어?" },
      { en: "Back for another chat? Awesome!", ko: "수다 더 떨러 왔어? 신난다!" },
      { en: "Hey again! What's been the best part of your day?", ko: "또 만났네! 오늘 뭐가 제일 재밌었어?" }
    ],
    regular: [
      { en: "Ooh, tell me everything! What's going on?", ko: "우와, 다 얘기해 줘! 무슨 일이야?" },
      { en: "You're back! I was just hoping we'd get to talk!", ko: "또 왔구나! 마침 너랑 얘기하고 싶었잖아!" },
      { en: "Hey, anything fun happen since we last talked?", ko: "있잖아, 아까 얘기한 뒤로 뭐 재밌는 일 있었어?" }
    ],
    close: [
      { en: "There's my favorite person to chat with!", ko: "내가 제일 좋아하는 수다 친구잖아!" },
      { en: "Ooh, I was just thinking about what you said!", ko: "우와, 방금 네가 한 얘기 생각하고 있었잖아!" },
      { en: "You're back! I'm so happy to see you again!", ko: "또 왔네! 다시 보니까 진짜 좋다!" }
    ]
  },
  // 별과 음악을 좋아하는 이웃: 힘을 뺀 짧은 말씨
  luna: {
    new: [
      { en: "Huh. Back already?", ko: "음. 벌써 왔어?" },
      { en: "Hey again. What's up?", ko: "또 보네. 무슨 일이야?" },
      { en: "Back for a chat? Cool.", ko: "얘기하러 왔어? 괜찮네." }
    ],
    regular: [
      { en: "You again. Kinda nice.", ko: "또 너네. 은근 반갑다." },
      { en: "Hey. How's it going now?", ko: "왔네. 지금은 좀 어때?" },
      { en: "Back again. Something on your mind?", ko: "또 보네. 무슨 생각 해?" }
    ],
    close: [
      { en: "Low-key missed your voice.", ko: "네 목소리 은근 그리웠어." },
      { en: "Huh. Talking to you is kinda easy.", ko: "음. 너랑은 얘기하기 은근 편해." },
      { en: "Hey, you. Got a minute?", ko: "왔네. 잠깐 시간 돼?" }
    ]
  },
  // 캠핑과 여행을 즐기는 이웃: 시원시원하고 활기찬 말씨
  kyle: {
    new: [
      { en: "Hey, back for another chat?", ko: "어이, 또 수다 떨러 왔어?" },
      { en: "No way, back already! What's up?", ko: "대박, 벌써 왔네! 무슨 일이야?" },
      { en: "Good to see you again! How's it going?", ko: "또 보니까 좋네! 어떻게 지내?" }
    ],
    regular: [
      { en: "Whoa, that was fast!", ko: "대박, 엄청 빨리 왔네!" },
      { en: "More time to chat? I'm in!", ko: "더 얘기할 시간 있어? 난 좋지!" },
      { en: "Hey, got any good stories?", ko: "어이, 뭐 재밌는 얘기 있어?" }
    ],
    close: [
      { en: "Stoked you're back, buddy!", ko: "친구야, 또 보니까 완전 신나!" },
      { en: "Hey, buddy, I've always got time for you!", ko: "야, 너랑 얘기할 시간은 언제든 있지!" },
      { en: "Dude, I was just thinking about you!", ko: "야, 마침 네 생각 하고 있었어!" }
    ]
  }
};

/** 재회 한마디의 때: 아침·낮은 하루를 잘 보내라고, 저녁·밤은 쉬라고 한다 */
export type NpcReunionPhase = "day" | "night";

/** 말을 건 때의 시간대(visit.timeOfDay). 모르면 지금 시각으로 본다(05~17시가 낮) */
export function npcReunionPhase(timeOfDay: NpcVisitTime | null | undefined, hour = new Date().getHours()): NpcReunionPhase {
  if (timeOfDay) return timeOfDay === "MORNING" || timeOfDay === "DAY" ? "day" : "night";
  return hour >= 5 && hour < 17 ? "day" : "night";
}

/**
 * 오늘 대화(3턴)를 다 나눈 이웃에게 다시 말을 걸었을 때의 짧은 재회 한마디. 더 건넬 선택지가 없으므로 묻지 않고,
 * 만남 약속 없이 반가움과 때에 맞는 인사만 건넨다. 60자 이내 한 페이지, 번역은 반말이다.
 */
export const NPC_REUNION_LINES: Record<NeighborId, Record<NpcReunionPhase, readonly NpcRevisitLine[]>> = {
  oliver: {
    day: [
      { en: "Rather enjoyed our chat. Have a splendid day.", ko: "아까 얘기 참 좋더군. 오늘 하루 잘 보내!" },
      { en: "Still thinking about our chat. Enjoy the rest of your day.", ko: "아까 얘기가 자꾸 생각나네. 남은 하루도 잘 보내!" },
      { en: "A lovely little catch-up. Have a fine day.", ko: "오붓하게 얘기하니 좋더군. 오늘 하루 잘 보내!" }
    ],
    night: [
      { en: "Time for a spot of rest. Sleep well.", ko: "이젠 쉴 때인가 보네. 푹 쉬어!" },
      { en: "Rather peaceful now. Rest well, my friend.", ko: "이제 제법 고요하군. 친구야, 푹 쉬어!" },
      { en: "I'm getting rather sleepy. Sleep well.", ko: "나도 슬슬 졸리네. 푹 쉬어!" }
    ]
  },
  hazel: {
    day: [
      { en: "Aw, you're back. Have a lovely day.", ko: "어머, 또 왔구나. 오늘 하루 잘 보내!" },
      { en: "Mind yourself, love. Enjoy the rest of your day.", ko: "몸 잘 챙기고, 남은 하루도 잘 보내!" },
      { en: "That was so sweet. Have a lovely day.", ko: "참 다정한 얘기였어. 오늘 하루 잘 보내!" }
    ],
    night: [
      { en: "Aw, love, get cozy and rest well.", ko: "어머, 따뜻하게 하고 푹 쉬어!" },
      { en: "Go easy on yourself. Sleep tight.", ko: "너무 애쓰지 말고 푹 쉬어!" },
      { en: "Time to curl up. Rest well, love.", ko: "이젠 포근히 이불 덮고 푹 쉬어!" }
    ]
  },
  milo: {
    day: [
      { en: "Ooh, you're back! Have a great day!", ko: "우와, 또 왔네! 오늘 하루 잘 보내!" },
      { en: "I loved our chat! Enjoy your day!", ko: "너랑 얘기해서 진짜 좋았잖아! 오늘 하루 잘 보내!" },
      { en: "That was seriously fun! Enjoy the rest of your day!", ko: "수다 진짜 재밌었어! 남은 하루도 잘 보내!" }
    ],
    night: [
      { en: "Ooh, I'm getting sleepy! Rest up!", ko: "우와, 나 슬슬 졸려! 푹 쉬어!" },
      { en: "I'm so glad we got to talk! Sleep tight!", ko: "너랑 얘기해서 정말 좋았어! 푹 쉬어!" },
      { en: "You're back! Hope you sleep well!", ko: "또 왔잖아! 푹 쉬어!" }
    ]
  },
  luna: {
    day: [
      { en: "Nice vibe. Have a chill day.", ko: "분위기 괜찮네. 오늘 하루 잘 보내!" },
      { en: "Kinda liked that chat. Enjoy your day.", ko: "아까 수다, 은근 좋았어. 오늘 하루 잘 보내!" },
      { en: "Good talk. Enjoy the rest of your day.", ko: "얘기 꽤 괜찮았어. 남은 하루도 잘 보내!" }
    ],
    night: [
      { en: "Time to relax. Rest up.", ko: "이제 좀 느긋하게 푹 쉬어!" },
      { en: "Quiet now. Sleep well.", ko: "이제 조용하네. 푹 쉬어!" },
      { en: "Low-key sleepy. Get some rest.", ko: "은근 졸리네. 푹 쉬어!" }
    ]
  },
  kyle: {
    day: [
      { en: "That chat rocked! Have an awesome day!", ko: "수다 완전 최고였어! 오늘 하루 잘 보내!" },
      { en: "Stoked we talked! Enjoy the rest of your day!", ko: "얘기하니까 신난다! 남은 하루도 잘 보내!" },
      { en: "What a boost! Have a great day!", ko: "힘이 팍 솟네! 오늘 하루 잘 보내!" }
    ],
    night: [
      { en: "Time to recharge! Rest up!", ko: "이젠 충전할 때지! 푹 쉬어!" },
      { en: "That was a blast! Sleep tight!", ko: "완전 신났어! 푹 쉬어!" },
      { en: "I'm wiped! Get some sleep!", ko: "나 완전 지쳤어! 푹 쉬어!" }
    ]
  }
};

const SHOP_REVISIT: Record<ShopNpcId, NpcRevisitLine> = {
  arthur: { en: "Welcome back. It is a pleasure to see you again.", ko: "다시 오셨군요. 또 뵙게 되어 반갑네요." },
  chloe: { en: "Hey, welcome back! So happy to see you again!", ko: "또 오셨네요! 다시 뵈니까 너무 좋아요." },
  leo: { en: "Hey there, good to see you back at the salon!", ko: "오, 미용실에서 또 뵈니 반가워요." },
  celine: { en: "How lovely to see you again.", ko: "다시 뵈니 참 반갑네요." },
  bruno: { en: "Back again. Plans are on the desk.", ko: "또 오셨네요. 도면은 책상 위에 있어요." }
};

/** 이웃마다 몇 번째 재방문 인사를 했는지(앱을 켜 둔 동안). 같은 이웃에게 다시 말을 걸 때마다 다른 변주가 나오게 한다 */
const visitCounts = new Map<DialogueNpcId, number>();
/** 재회 한마디의 순번(재방문 인사와 따로 센다) */
const reunionCounts = new Map<NeighborId, number>();

/** 테스트용: 재방문 순번을 처음으로 돌린다 */
export function resetNpcRevisitCounters(): void {
  visitCounts.clear();
  reunionCounts.clear();
}

/** 이 이웃의 다음 재회 한마디(말을 건 때의 시간대에 맞춘다) */
export function pickNpcReunionLine(npc: DialogueNpcId, timeOfDay?: NpcVisitTime | null, level?: number): NpcRevisitLine {
  if (!isNeighborId(npc)) return pickNpcRevisitLine(npc, level);
  const pool = NPC_REUNION_LINES[npc][npcReunionPhase(timeOfDay)];
  const index = reunionCounts.get(npc) ?? 0;
  reunionCounts.set(npc, index + 1);
  return pool[index % pool.length];
}

/**
 * 이웃(npc)과 우정 단계(level)에 맞는 재방문 인사를 고른다.
 * visit(0부터)를 주면 그 순번의 변주를, 없으면 이 이웃에게 한 인사 횟수를 하나 늘려 다음 변주를 돌려준다.
 * 마을 야외(VILLAGE)에서는 집 안 초대 대사를 내장 대체 대사로 바꾸고, 서버 팩의 초대 대사는 뺀다.
 */
export function pickNpcRevisitLine(npc: DialogueNpcId, level: number | null | undefined, visit?: number,
  location?: NpcVisitLocation | null): NpcRevisitLine {
  const tier = npcRevisitTier(level);
  const outdoor = location === "VILLAGE";
  // 서버 대사 팩에 이 이웃·단계의 유효 대사가 있으면 그 풀을, 없으면 내장 풀로 바로 돌아간다
  const packed = villageRevisitPool(npc, REVISIT_PACK_TIER[tier]).filter((line) => !outdoor || !isIndoorRevisitLine(line));
  const builtIn: readonly NpcRevisitHomeLine[] = isNeighborId(npc) ? NPC_REVISIT_LINES[npc][tier] : [SHOP_REVISIT[npc]];
  const pool: readonly NpcRevisitLine[] = packed.length > 0 ? packed : outdoor ? builtIn.map((line) => line.outdoor ?? line) : builtIn;
  let index = visit;
  if (index === undefined) {
    index = visitCounts.get(npc) ?? 0;
    visitCounts.set(npc, index + 1);
  }
  return pool[((Math.trunc(index) % pool.length) + pool.length) % pool.length];
}
