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
  // 구름 우체부: 차분하고 정중한 말씨, 편지와 구름 이야기
  oliver: {
    new: [
      { en: "Oh, hello again! Did you forget something?", ko: "어, 또 왔네! 두고 간 게 생각났어?" },
      { en: "Back so soon? The clouds are in no hurry, so go ahead.", ko: "벌써 돌아왔구나. 구름도 서두르지 않는데, 편하게 얘기해." },
      { en: "Welcome back! Is there something on your mind?", ko: "어서 와! 마음에 걸리는 게 있어?" }
    ],
    regular: [
      { en: "Oh, it's you again! Come in, come in. What's up?", ko: "어, 또 왔구나! 들어와 봐. 무슨 일이야?",
        outdoor: { en: "Oh, it's you again! Good to see you. What's up?", ko: "어, 또 만났구나! 반갑다. 무슨 일이야?" } },
      { en: "Hey, back already? I was just sorting my letters.", ko: "어, 벌써 왔어? 마침 편지를 정리하던 참이야." },
      { en: "Perfect timing! I was just thinking of you.", ko: "딱 맞춰 왔네! 마침 네 생각 하고 있었어." }
    ],
    close: [
      { en: "There you are! I had a feeling you'd stop by.", ko: "왔구나! 네가 들를 것 같은 느낌이 들었어." },
      { en: "Hmm, my friend. What has been on your mind lately?", ko: "음, 반가워. 요즘 어떤 생각을 자주 해?" },
      { en: "Back again? I'm glad. Tell me anything!", ko: "또 왔네? 반갑다. 뭐든 말해 봐!" }
    ]
  },
  // 버섯 온실 원예가: 조용하고 다정한 말씨, 식물과 온실 이야기
  hazel: {
    new: [
      { en: "Oh, you're back. Did you need something?", ko: "아, 다시 왔네. 필요한 게 있어?" },
      { en: "Hello again. Mind the mushrooms, please.", ko: "또 만났네. 발치에 버섯이 자랐으니 살살 걸어 줘.",
        outdoor: { en: "Hello again. Mind the little flowers, please.", ko: "또 만났네. 작은 꽃은 조심해 줘, 알았지?" } },
      { en: "Welcome back. What brings you here?", ko: "어서 와. 오늘은 어떻게 지냈어?" }
    ],
    regular: [
      { en: "Oh, hi again! Something on your mind?", ko: "어, 또 왔네! 무슨 일 있어?" },
      { en: "Back so soon? Come in, it's nice and warm here.", ko: "벌써 왔네? 들어와, 여기 따뜻해.",
        outdoor: { en: "Back so soon? It's nice to see your face again.", ko: "벌써 왔네? 얼굴 또 보니까 좋다." } },
      { en: "Hey, you! The greenhouse is quiet, so stay a while.", ko: "어, 너구나! 온실이 조용하니까 잠깐 있다 가.",
        outdoor: { en: "Hey, you! It's a quiet spot, so stay a while.", ko: "어, 너구나! 여기 조용하니까 잠깐 있다 가." } }
    ],
    close: [
      { en: "Oh, it's you! I'm happy you came back.", ko: "어, 너구나! 다시 와 줘서 기뻐." },
      { en: "Hi, friend. Come on in, make yourself at home.", ko: "안녕, 친구. 어서 들어와, 편하게 있어.",
        outdoor: { en: "Hi, friend. I'm always glad to run into you.", ko: "안녕, 친구. 이렇게 마주치면 늘 반가워." } },
      { en: "You're back! Tell me, what's going on?", ko: "또 왔네! 얘기해 봐, 무슨 일이야?" }
    ]
  },
  // 빵 굽는 먹보: 느긋하고 수다스러운 말씨, 빵과 간식 이야기
  milo: {
    new: [
      { en: "Oh, hi again! Did you smell the bread?", ko: "어, 또 왔네! 빵 냄새 맡았어?" },
      { en: "Ooh, you're back! That crust smells amazing, doesn't it?", ko: "오, 또 왔어! 빵 껍질 굽는 냄새 진짜 대박이지?" },
      { en: "Hey there! What's your favorite snack?", ko: "안녕! 넌 무슨 간식을 제일 좋아해?" }
    ],
    regular: [
      { en: "Oh, you again! Perfect, I'm taking a snack break.", ko: "어, 또 너야! 잘됐다, 마침 간식 시간이야." },
      { en: "Hey! Back already? Want to chat while I eat?", ko: "어이! 벌써 왔어? 내가 먹는 동안 얘기할래?" },
      { en: "Ooh, you're back! What's going on?", ko: "오, 또 왔네! 무슨 일이야?" }
    ],
    close: [
      { en: "You're back! Wait till you hear about my latest bake!", ko: "왔구나! 오늘 빵 굽다가 무슨 일이 있었는지 알아?" },
      { en: "Ooh, my favorite snack expert! Sweet or salty today?", ko: "오, 내 간식 단짝! 오늘은 단 게 당겨, 짭짤한 게 당겨?" },
      { en: "Oh, it's my favorite visitor! Hungry or just chatty?", ko: "오, 제일 반가운 손님이네! 배고파, 아니면 수다 떨러 왔어?" }
    ]
  },
  // 별과 음악을 좋아하는 이웃: 몽글몽글하고 느린 말씨, 노래와 밤하늘 이야기
  luna: {
    new: [
      { en: "Oh, hello again. Were you humming something?", ko: "어, 또 만났네. 뭔가 흥얼거리고 있었어?" },
      { en: "You came back. Is there something you want to say?", ko: "다시 왔네. 하고 싶은 말 있어?" },
      { en: "Hi again. I was just listening to the quiet.", ko: "또 만났네. 조용해서 잠깐 귀 기울이던 참이야." }
    ],
    regular: [
      { en: "Hey, you're back. Got a song stuck in your head?", ko: "어, 또 왔네. 요즘 귀에 맴도는 곡 있어?" },
      { en: "Hey, again! The stars can wait. What's up?", ko: "어, 또 왔네! 별은 기다려 줄 거야. 무슨 일이야?" },
      { en: "You're here! I was just about to hum a song.", ko: "왔구나! 마침 노래를 흥얼거리려던 참이야." }
    ],
    close: [
      { en: "You came back! My day just got a bit brighter.", ko: "다시 왔구나! 내 하루가 조금 더 환해졌어." },
      { en: "Hey, you. What is on your mind?", ko: "어, 왔네. 무슨 생각 해?" },
      { en: "I hoped you'd come by. Tell me everything!", ko: "네가 와 주길 바랐어. 다 얘기해 줘!" }
    ]
  },
  // 캠핑과 여행을 즐기는 이웃: 시원시원하고 활기찬 말씨, 길과 모닥불 이야기
  kyle: {
    new: [
      { en: "Hey, you're back! Need directions or something?", ko: "어이, 또 왔네! 길 안내라도 필요해?" },
      { en: "Oh, hi again! Just packing my bag. What's up?", ko: "오, 또 만났네! 짐 싸던 중이야. 무슨 일이야?" },
      { en: "Welcome back! Anything I can help with?", ko: "어서 와! 내가 도울 일이라도 있어?" }
    ],
    regular: [
      { en: "Hey, again! Perfect, I need a break. What's up?", ko: "어, 또 왔네! 잘됐다, 쉬려던 참이야. 무슨 일이야?" },
      { en: "Hey! Do you like the smell of a campfire too?", ko: "어이! 너도 모닥불 냄새 좋아해?" },
      { en: "Back already? Good, I've got a story for you.", ko: "벌써 왔어? 좋아, 들려줄 얘기가 있어." }
    ],
    close: [
      { en: "There's my buddy! I was hoping you'd drop by.", ko: "내 친구 왔다! 네가 들르길 바라고 있었어." },
      { en: "Hey, buddy! Perfect timing. Any news?", ko: "어이, 친구! 딱 잘 왔어. 뭐 새로운 일 있어?" },
      { en: "You're back! Let's talk. I've got all day!", ko: "또 왔네! 얘기하자. 난 시간 많아!" }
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
      { en: "We meet again! I enjoyed our talk, so have a nice day.", ko: "오늘 또 만났네. 아까 얘기 즐거웠어, 오늘 하루 잘 보내!" },
      { en: "Your words are still floating in my head. Enjoy your day!", ko: "또 보네! 네가 해 준 말이 아직 머릿속에 둥둥 떠 있어. 오늘 하루 잘 보내!" },
      { en: "Our chat felt like a nice letter. Have a lovely day.", ko: "어, 너구나. 아까 얘기는 반가운 편지 같았어. 오늘 하루 잘 보내!" }
    ],
    night: [
      { en: "We meet again! I enjoyed our talk, so rest well.", ko: "오늘 또 만났네. 아까 얘기 즐거웠어, 푹 쉬어!" },
      { en: "Your words are still floating in my head. Rest well.", ko: "또 보네! 네가 해 준 말이 아직 머릿속에 둥둥 떠 있어. 푹 쉬어!" },
      { en: "Our chat felt like a nice letter. Rest up, friend.", ko: "어, 너구나. 아까 얘기는 반가운 편지 같았어. 푹 쉬어!" }
    ]
  },
  hazel: {
    day: [
      { en: "Oh, love, you again! I liked our chat, so enjoy your day.", ko: "어머, 또 보네! 아까 얘기 참 좋았어. 오늘 하루 잘 보내!" },
      { en: "Our talk still feels warm, love. Have a gentle day.", ko: "또 만났네. 아까 나눈 얘기가 아직도 따뜻해. 오늘 하루 잘 보내!" },
      { en: "Twice today, how sweet. Enjoy the rest of your day!", ko: "오늘 두 번이나 보다니 좋다. 남은 하루도 잘 보내!" }
    ],
    night: [
      { en: "Oh, love, you again! I liked our chat, so rest well.", ko: "어머, 또 보네! 아까 얘기 참 좋았어. 푹 쉬어!" },
      { en: "Our talk still feels warm, love. Take it easy tonight.", ko: "또 만났네. 아까 나눈 얘기가 아직도 따뜻해. 푹 쉬어!" },
      { en: "Twice today, how sweet. Don't wear yourself out, okay?", ko: "오늘 두 번이나 보다니 좋다. 무리하지 말고 푹 쉬어!" }
    ]
  },
  milo: {
    day: [
      { en: "Hey, you again, that chat was tasty! Have a great day!", ko: "어, 또 너네! 아까 얘기 진짜 꿀맛이었어. 오늘 하루 잘 보내!" },
      { en: "Oh, twice today! Still smiling, so enjoy your day.", ko: "오, 오늘 두 번째네! 아까 얘기 때문에 아직도 웃음이 나. 오늘 하루 잘 보내!" },
      { en: "Our chat was as nice as warm bread. Have a tasty day!", ko: "또 왔네! 아까 수다는 갓 구운 빵만큼 좋았어. 오늘 하루 잘 보내!" }
    ],
    night: [
      { en: "Hey, you again! That tasty chat earned you a good rest.", ko: "어, 또 너네! 아까 얘기 진짜 꿀맛이었어. 가서 푹 쉬어!" },
      { en: "Oh, twice today! Still smiling, so sleep tight.", ko: "오, 오늘 두 번째네! 아까 얘기 때문에 아직도 웃음이 나. 푹 쉬어!" },
      { en: "Our chat was as nice as warm bread. Go relax!", ko: "또 왔네! 아까 수다는 갓 구운 빵만큼 좋았어. 푹 쉬어!" }
    ]
  },
  luna: {
    day: [
      { en: "Oh, we meet again. Our talk still hums, so enjoy today.", ko: "또 만났네. 아까 얘기가 아직도 내 안에서 흥얼거려. 오늘 하루 잘 보내!" },
      { en: "I liked our chat so much. Have a soft day, okay?", ko: "또 보네. 아까 얘기 정말 좋았어. 오늘 하루 잘 보내!" },
      { en: "You again today, how lovely. Enjoy your day!", ko: "오늘 또 너를 보다니 좋다. 오늘 하루 잘 보내!" }
    ],
    night: [
      { en: "Oh, we meet again. Our talk still hums, so rest well.", ko: "또 만났네. 아까 얘기가 아직도 내 안에서 흥얼거려. 푹 쉬어!" },
      { en: "I liked our chat so much. Rest softly, okay?", ko: "또 보네. 아까 얘기 정말 좋았어. 푹 쉬어!" },
      { en: "You again today, how lovely. Let your heart rest.", ko: "오늘 또 너를 보다니 좋다. 마음도 푹 쉬어!" }
    ]
  },
  kyle: {
    day: [
      { en: "Hey, twice today! Great talk earlier, so have a good one.", ko: "어이, 오늘 두 번째네! 아까 얘기 최고였어. 오늘 하루 잘 보내!" },
      { en: "You again! I had a blast chatting, so enjoy your day.", ko: "오, 또 너구나! 아까 수다 진짜 신났어. 오늘 하루 잘 보내!" },
      { en: "Look who's back! That was fun, now go enjoy today.", ko: "이게 누구야! 아까 얘기 재밌었어. 오늘 하루 잘 보내!" }
    ],
    night: [
      { en: "Hey, twice today! Great talk earlier, so get some rest.", ko: "어이, 오늘 두 번째네! 아까 얘기 최고였어. 푹 쉬어!" },
      { en: "You again! I had a blast chatting, so take it easy.", ko: "오, 또 너구나! 아까 수다 진짜 신났어. 푹 쉬어!" },
      { en: "Look who's back! That was fun, now rest those legs.", ko: "이게 누구야! 아까 얘기 재밌었어. 다리 뻗고 푹 쉬어!" }
    ]
  }
};

const SHOP_REVISIT: Record<ShopNpcId, NpcRevisitLine> = {
  arthur: { en: "Welcome back. I love the scent of this wood.", ko: "또 오셨네요. 이 나무 향이 참 좋아요." },
  chloe: { en: "Good to see you again among all these colors.", ko: "알록달록한 옷들 사이에서 다시 뵈니 반가워요." },
  leo: { en: "Welcome back. It's quiet in the salon today.", ko: "다시 오셨네요. 오늘은 미용실이 조용해요." },
  celine: { en: "Oh, hello again. The light is lovely here today.", ko: "또 뵙네요. 오늘은 여기 빛이 참 예뻐요." },
  bruno: { en: "Nice to see you back in the workshop.", ko: "공방에서 다시 뵈니 반가워요." }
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
