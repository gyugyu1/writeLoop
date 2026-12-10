import { StoryletHistory, type Condition, type StoryletFacts } from "../storylet-selector";
import { npcVisitTime } from "../npc-visit-context";
import type { DayPhase } from "./daylight";
import type { WeatherCondition } from "./weather";
import type { NeighborId } from "./neighbor-house";

// 마을 산책 이웃 둘이 마주 보고 수다를 떨 때 플레이어가 엿듣는 짧은 영어 대화(LLM 호출 없이 앱에 든 대본).
// 다섯 이웃(올리버 구름 우체부·헤이즐 버섯 온실 원예가·마일로 빵 굽는 먹보·루나 별과 음악·카일 캠핑과 여행)의
// 모든 2인 조합 10쌍 × 쌍당 2편 = 20편, 편마다 3~4턴. 성격·취미가 드러나는 일상 구어체 영어와 한국어 번역.
// 연속 학습 일수·오늘 학습 여부·레벨·퀘스트 같은 앱 시스템 이야기는 넣지 않는다(village-npc-neighbor 규칙).

export interface ChatterTurn {
  speaker: NeighborId;
  en: string;
  ko: string;
}

export interface ChatterEpisode {
  id: string;
  /** 대화하는 두 이웃(CHATTER_NEIGHBORS 차례). */
  pair: readonly [NeighborId, NeighborId];
  when?: Condition;
  fallback?: true;
  turns: readonly ChatterTurn[];
}

/** 수다를 떠는 이웃 다섯(쌍을 이 차례로 적는다). */
export const CHATTER_NEIGHBORS: readonly NeighborId[] = ["oliver", "hazel", "milo", "luna", "kyle"];

const t = (speaker: NeighborId, en: string, ko: string): ChatterTurn => ({ speaker, en, ko });

export const VILLAGE_CHATTER: readonly ChatterEpisode[] = [
  {
    id: "oliver-hazel-1",
    when: { timeSlots: ["MORNING"] },
    pair: ["oliver", "hazel"],
    turns: [
      t("oliver", "Morning, Hazel! I spotted a cloud shaped like a mushroom on my route.", "좋은 아침, 헤이즐! 배달 길에 버섯 모양 구름을 봤어."),
      t("hazel", "Really? Was it a round one with a little stem? Those are my favorite.", "정말? 동그랗고 작은 기둥이 달린 거? 내가 제일 좋아하는 모양이야."),
      t("oliver", "Exactly like that! I almost dropped a letter looking at it.", "딱 그렇게 생겼어! 쳐다보다가 편지를 떨어뜨릴 뻔했지 뭐야."),
      t("hazel", "Ha! Next time, take a picture for me, okay?", "하하! 다음엔 나 보여 주게 사진 찍어 줘, 알았지?")
    ]
  },
  {
    id: "oliver-hazel-2",
    fallback: true,
    pair: ["oliver", "hazel"],
    turns: [
      t("hazel", "Oliver, could you take these seeds to Milo for me?", "올리버, 이 씨앗 좀 마일로한테 전해 줄 수 있어?"),
      t("oliver", "Of course! What kind of seeds are they?", "물론이지! 무슨 씨앗인데?"),
      t("hazel", "Herb seeds. He wants fresh rosemary for his bread.", "허브 씨앗이야. 빵에 넣을 싱싱한 로즈메리가 필요하대."),
      t("oliver", "Then I'll handle them gently. Bread is serious business.", "그럼 살살 다뤄야겠다. 빵은 중요한 일이니까.")
    ]
  },
  {
    id: "oliver-milo-1",
    when: { phases: ["morning", "day", "golden_hour", "sunset", "dusk"] },
    pair: ["oliver", "milo"],
    turns: [
      t("milo", "Oliver! You look hungry. Want a warm cinnamon roll?", "올리버! 배고파 보여. 따끈한 시나몬 롤 하나 먹을래?"),
      t("oliver", "I'd love one. I've been walking since sunrise.", "좋지. 해 뜰 때부터 계속 걸었거든."),
      t("milo", "Here you go. Careful, the icing is still melting.", "자, 여기. 조심해, 아이싱이 아직 녹고 있어."),
      t("oliver", "Mmm, this tastes like a fluffy cloud. Thank you!", "음, 폭신한 구름 맛이 나. 고마워!")
    ]
  },
  {
    id: "oliver-milo-2",
    fallback: true,
    pair: ["oliver", "milo"],
    turns: [
      t("oliver", "Milo, a package came for you. It smells like... butter?", "마일로, 소포가 왔어. 냄새가... 버터 같은데?"),
      t("milo", "That's my new butter from the farm! I've been waiting all week.", "농장에서 온 새 버터야! 일주일 내내 기다렸어."),
      t("oliver", "No wonder it felt so heavy and happy.", "어쩐지 묵직하고 행복한 느낌이더라."),
      t("milo", "Come by tomorrow. I'll bake you a butter croissant.", "내일 들러. 버터 크루아상 구워 줄게.")
    ]
  },
  {
    id: "oliver-luna-1",
    pair: ["oliver", "luna"],
    turns: [
      t("luna", "Oliver, do you ever think about the moon on your route?", "올리버, 배달하다가 달을 떠올릴 때도 있어?"),
      t("oliver", "I do! I remember humming a tune about it on a long walk.", "그럼! 오래 걷던 날 달 노래를 흥얼거렸던 게 생각나."),
      t("luna", "I wrote a little song about that moon.", "나 그 달에 대한 짧은 노래를 하나 썼어."),
      t("oliver", "Will you sing it for me sometime? I'll bring a cup of cocoa.", "언제 한 번 불러 줄래? 코코아 한 잔 가져갈게.")
    ]
  },
  {
    id: "oliver-luna-2",
    fallback: true,
    pair: ["oliver", "luna"],
    turns: [
      t("oliver", "Luna, I have a letter for you. It has a star sticker on it.", "루나, 편지 왔어. 별 스티커가 붙어 있네."),
      t("luna", "Oh, it must be from my pen pal! She lives by the sea.", "아, 펜팔 친구한테서 온 거겠다! 바닷가에 살거든."),
      t("oliver", "Does she like stars as much as you do?", "그 친구도 너만큼 별을 좋아해?"),
      t("luna", "Even more! We draw the same constellations and compare them.", "나보다 더! 같은 별자리를 그려서 서로 비교해 봐.")
    ]
  },
  {
    id: "oliver-kyle-1",
    fallback: true,
    pair: ["oliver", "kyle"],
    turns: [
      t("kyle", "Oliver, which road has the best view? I want to go for a hike.", "올리버, 어느 길이 경치가 제일 좋아? 하이킹 가고 싶어."),
      t("oliver", "I like a trail with a view of the village.", "난 마을이 내려다보이는 오솔길이 좋아."),
      t("kyle", "Sounds nice. What do you take along?", "좋겠다. 걸으러 갈 땐 뭘 챙겨?"),
      t("oliver", "Water and a snack. I like to stop and enjoy the view.", "물이랑 간식. 잠깐 쉬면서 경치를 즐기면 좋거든.")
    ]
  },
  {
    id: "oliver-kyle-2",
    when: { requiredFlags: ["afterMorningToday"] },
    pair: ["oliver", "kyle"],
    turns: [
      t("oliver", "My feet are a little sore from walking all morning.", "아침 내내 걸었더니 발이 좀 아프네."),
      t("kyle", "Try this stretch. Lift your toes and roll your ankles slowly.", "이 스트레칭 해 봐. 발가락을 들고 발목을 천천히 돌려."),
      t("oliver", "Oh, that feels much better already.", "오, 벌써 훨씬 나아졌어."),
      t("kyle", "See? A good stretch makes every trip easier.", "거봐. 스트레칭을 잘하면 어떤 여행이든 편해져.")
    ]
  },
  {
    id: "hazel-milo-1",
    fallback: true,
    pair: ["hazel", "milo"],
    turns: [
      t("milo", "Hazel, do mushrooms taste good on bread?", "헤이즐, 버섯은 빵이랑 먹으면 맛있어?"),
      t("hazel", "Some do! Button mushrooms are great with cheese.", "어떤 건 맛있지! 양송이는 치즈랑 정말 잘 어울려."),
      t("milo", "A mushroom cheese toast... that sounds amazing.", "버섯 치즈 토스트라... 끝내주겠는데."),
      t("hazel", "Just don't pick wild ones. Ask me first, okay?", "산에서 아무거나 따면 안 돼. 먼저 나한테 물어봐, 알았지?")
    ]
  },
  {
    id: "hazel-milo-2",
    pair: ["hazel", "milo"],
    turns: [
      t("hazel", "Something smells sweet. Did you bake again, Milo?", "뭔가 달콤한 냄새가 나. 또 빵 구웠어, 마일로?"),
      t("milo", "Strawberry muffins! I used the berries from your garden.", "딸기 머핀! 네 정원에서 난 딸기를 넣었어."),
      t("hazel", "Then I have to try one. For science.", "그럼 하나 먹어 봐야겠다. 연구를 위해서."),
      t("milo", "Ha ha, for science! Take two, then.", "하하, 연구를 위해서! 그럼 두 개 가져가.")
    ]
  },
  {
    id: "hazel-luna-1",
    when: { timeSlots: ["EVENING", "NIGHT"] },
    pair: ["hazel", "luna"],
    turns: [
      t("luna", "Hazel, you told me about a flower that opens at night.", "헤이즐, 밤에 피는 꽃이 있다고 했지?"),
      t("hazel", "Yes! My moonflowers open after the sun goes down.", "응! 내 달맞이꽃은 해가 지면 피어."),
      t("luna", "A flower that loves the night, just like me.", "밤을 좋아하는 꽃이라니, 나랑 똑같네."),
      t("hazel", "I'll give you a few seeds. You can plant them by your window.", "씨앗 몇 개 줄게. 창가에 심어 봐.")
    ]
  },
  {
    id: "hazel-luna-2",
    fallback: true,
    pair: ["hazel", "luna"],
    turns: [
      t("hazel", "Luna, do plants like music? I read that somewhere.", "루나, 식물도 음악을 좋아할까? 어디서 읽었는데."),
      t("luna", "I think so! Maybe something soft, like a lullaby.", "그럴 것 같아! 자장가처럼 부드러운 거면 좋겠다."),
      t("hazel", "Would you play your guitar in my greenhouse sometime?", "언제 내 온실에서 기타 연주해 줄래?"),
      t("luna", "I'd love to. A concert for the mushrooms!", "좋지. 버섯들을 위한 콘서트야!")
    ]
  },
  {
    id: "hazel-kyle-1",
    fallback: true,
    pair: ["hazel", "kyle"],
    turns: [
      t("kyle", "Hazel, I'm going camping. Which plants should I stay away from?", "헤이즐, 나 캠핑 가. 어떤 식물을 조심해야 해?"),
      t("hazel", "Watch out for leaves in groups of three. They can make you itchy.", "잎이 세 장씩 난 건 조심해. 가려워질 수 있어."),
      t("kyle", "Groups of three. Got it. Anything else?", "세 장씩이라. 알겠어. 또 있어?"),
      t("hazel", "Don't eat berries you don't know. Bring snacks from Milo instead.", "모르는 열매는 먹지 마. 대신 마일로 간식을 챙겨 가.")
    ]
  },
  {
    id: "hazel-kyle-2",
    pair: ["hazel", "kyle"],
    turns: [
      t("hazel", "Kyle, did you find anything on your walk?", "카일, 산책길에 뭐 찾은 거 있어?"),
      t("kyle", "I picked up a leaf on the forest trail. Here, take a look.", "숲길에서 잎 하나를 주웠어. 여기, 한번 봐."),
      t("hazel", "Wait, this one is rare. Can I keep it for my collection?", "잠깐, 이거 귀한 건데. 내 수집용으로 가져도 돼?"),
      t("kyle", "Sure! I'll look for more on my next trip.", "물론! 다음 여행 때 더 찾아볼게.")
    ]
  },
  {
    id: "milo-luna-1",
    fallback: true,
    pair: ["milo", "luna"],
    turns: [
      t("luna", "Milo, what do you eat when you can't sleep?", "마일로, 잠이 안 올 땐 뭐 먹어?"),
      t("milo", "Warm milk and a honey biscuit. Works every time.", "따뜻한 우유랑 꿀 비스킷. 매번 효과 있어."),
      t("luna", "That sounds cozy. I usually just look at the stars.", "아늑하다. 난 보통 그냥 별을 봐."),
      t("milo", "Then do both! Stars look even better with biscuits.", "그럼 둘 다 해! 별은 비스킷이랑 보면 더 예뻐.")
    ]
  },
  {
    id: "milo-luna-2",
    pair: ["milo", "luna"],
    turns: [
      t("milo", "Luna, can you write a song about bread?", "루나, 빵에 대한 노래 써 줄 수 있어?"),
      t("luna", "Bread? Hmm... \"Rising slowly in the warm oven light\"?", "빵? 음... '따뜻한 오븐 불빛 속에 천천히 부풀어'?"),
      t("milo", "Yes! That's exactly how dough feels!", "그래! 반죽 기분이 딱 그래!"),
      t("luna", "Okay, I'll finish it if you bring snacks to rehearsal.", "좋아, 리허설에 간식 가져오면 끝까지 써 줄게.")
    ]
  },
  {
    id: "milo-kyle-1",
    fallback: true,
    pair: ["milo", "kyle"],
    turns: [
      t("kyle", "Milo, I need snacks for a two-day hike. Any ideas?", "마일로, 이틀짜리 하이킹에 가져갈 간식이 필요해. 뭐 없을까?"),
      t("milo", "Trail bars! Oats, nuts, and a little honey.", "트레일 바! 귀리, 견과류, 꿀 조금."),
      t("kyle", "Won't they get squished in my backpack?", "배낭에서 찌그러지지 않을까?"),
      t("milo", "Not if you wrap them well. I'll pack them for you.", "잘 싸면 괜찮아. 내가 싸 줄게.")
    ]
  },
  {
    id: "milo-kyle-2",
    when: { timeSlots: ["MORNING"] },
    pair: ["milo", "kyle"],
    turns: [
      t("milo", "Kyle, how do you have so much energy?", "카일, 넌 어떻게 그렇게 기운이 넘쳐?"),
      t("kyle", "I stretch every morning and walk a lot. You should join me!", "매일 아침 스트레칭하고 많이 걸어. 너도 같이 하자!"),
      t("milo", "Can we stop at a bakery on the way?", "가는 길에 빵집 들러도 돼?"),
      t("kyle", "Deal. A short walk, then a big breakfast.", "좋아. 짧게 걷고, 아침은 든든하게.")
    ]
  },
  {
    id: "luna-kyle-1",
    fallback: true,
    pair: ["luna", "kyle"],
    turns: [
      t("kyle", "Luna, want to go stargazing at the campsite this weekend?", "루나, 이번 주말에 캠핑장에서 별 보러 갈래?"),
      t("luna", "Yes! The sky is so much darker away from the town lights.", "응! 마을 불빛에서 멀어지면 하늘이 훨씬 어둡거든."),
      t("kyle", "I'll set up the tent. You bring the star map.", "텐트는 내가 칠게. 넌 별자리 지도 가져와."),
      t("luna", "And my guitar. We can sing by the campfire.", "기타도. 모닥불 옆에서 노래하자.")
    ]
  },
  {
    id: "luna-kyle-2",
    pair: ["luna", "kyle"],
    turns: [
      t("luna", "Kyle, you're always somewhere new. Don't you get tired?", "카일, 넌 늘 새로운 곳에 가잖아. 안 피곤해?"),
      t("kyle", "Sometimes. But every place has a different sky.", "가끔. 그래도 곳곳마다 하늘이 달라."),
      t("luna", "Different how?", "어떻게 다른데?"),
      t("kyle", "In the mountains, the stars look close enough to touch.", "산에서는 별이 손에 닿을 것처럼 가까워 보여.")
    ]
  }
];

/** 두 이웃 쌍의 이름(CHATTER_NEIGHBORS 차례로 정렬). */
export function chatterPairKey(a: NeighborId, b: NeighborId): string {
  const [x, y] = CHATTER_NEIGHBORS.indexOf(a) <= CHATTER_NEIGHBORS.indexOf(b) ? [a, b] : [b, a];
  return `${x}-${y}`;
}

/** 그 두 이웃의 수다 대본들. */
export function chatterEpisodes(a: NeighborId, b: NeighborId): readonly ChatterEpisode[] {
  const key = chatterPairKey(a, b);
  return VILLAGE_CHATTER.filter((e) => chatterPairKey(e.pair[0], e.pair[1]) === key);
}

export function chatterFacts(phase: DayPhase | null, hour: number | null, weather: WeatherCondition | null): StoryletFacts {
  const timeSlot = npcVisitTime(phase);
  let afterMorningToday: boolean | null = null;
  if (timeSlot === "NIGHT") {
    if (hour != null && hour >= 0 && hour < 24) afterMorningToday = hour >= 12;
  } else if (timeSlot) {
    afterMorningToday = timeSlot === "DAY" || timeSlot === "EVENING";
  }
  return { timeSlot, phase, weather, flags: { afterMorningToday } };
}

export function previewChatter(a: NeighborId, b: NeighborId, facts: StoryletFacts, history: StoryletHistory) {
  const episodes = chatterEpisodes(a, b);
  const fallback = episodes.find(episode => episode.fallback);
  if (!fallback) return null;
  return history.preview(facts, episodes.map(payload => ({ id: payload.id, payload, when: payload.when })),
    { id: fallback.id, payload: fallback }, chatterPairKey(a, b)).payload;
}
