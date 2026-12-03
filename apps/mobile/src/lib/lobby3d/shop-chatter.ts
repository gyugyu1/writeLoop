import { DEFAULT_APPEARANCE, type AppearanceValue } from "./appearance";

// 마을 상점 NPC 넷(가구점 아서, 옷집 클로이, 미용실 레오, 메이크업 숍 셀린)이 가게에 들어오거나 가까이 갈 때 하는 영어+한국어 한마디.
// 앱이 이미 가진 상태(입은 옷, 외모, 방 가구 수, 폰 시각, 오늘 학습 기록)만 읽는다. 서버 요청도 LLM 호출도 없고 그리기에도 부담이 없다.
// 상태를 모르면(null) 그 말은 건너뛰고, 아무것도 모르면 NPC마다 정해 둔 기본 인사로 돌아간다.

export type ShopNpcId = "arthur" | "chloe" | "leo" | "celine";
export type ShopDayTime = "morning" | "afternoon" | "evening" | "night";

export interface ShopLine {
  en: string;
  ko: string;
}

/** 말을 고를 때 보는 앱 상태. 모르는 값은 null(불러오기 전·손님·실패)이다. */
export interface ShopChatterState {
  /** 폰의 지금 시(0~23) */
  hour: number | null;
  /** 지금 입은 칸 수(모자·상의·하의·신발·얼굴·등·소품) */
  wornCount: number | null;
  /** 지금 외모(머리·눈·코·입·피부·머리색). null이면 모르는 것으로 보고 외모 말을 건너뛴다. 정하지 않은 사람은 부르는 쪽이 DEFAULT_APPEARANCE로 채워 넘긴다 */
  appearance: AppearanceValue | null;
  /** 방에 놓인 가구 수(고정 가구 포함) */
  furnitureCount: number | null;
  /** 오늘 작문·일기·이웃 미션을 마쳤는지 */
  writingDone: boolean | null;
  diaryDone: boolean | null;
  missionDone: boolean | null;
  /** 작문 연속 일수 */
  streakDays: number | null;
}

/** 홈이 넘기는 오늘 학습 상태(작문·일기·이웃 미션 완료와 연속 일수). */
export type ShopChatterProgress = Pick<ShopChatterState, "writingDone" | "diaryDone" | "missionDone" | "streakDays">;

/** 아무 상태도 모를 때 쓰는 빈 상태. */
export const UNKNOWN_SHOP_CHATTER: ShopChatterState = {
  hour: null, wornCount: null, appearance: null, furnitureCount: null,
  writingDone: null, diaryDone: null, missionDone: null, streakDays: null
};

const NAMES: Record<ShopNpcId, string> = { arthur: "아서", chloe: "클로이", leo: "레오", celine: "셀린" };

export function shopNpcName(npc: ShopNpcId): string {
  return NAMES[npc];
}

/** 구역(영역 이름)의 가게 NPC. 가게가 아니면 null. */
export function shopNpcOf(area: string): ShopNpcId | null {
  if (area === "shop") return "arthur";
  if (area === "clothing1") return "chloe";
  if (area === "hairSalon") return "leo";
  if (area === "makeupShop") return "celine";
  return null;
}

/** 말풍선 글: 영어 한 줄, 줄바꿈, 한국어 한 줄. */
export function formatShopLine(line: ShopLine): string {
  return `${line.en}\n${line.ko}`;
}

export function shopDayTime(hour: number): ShopDayTime {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

const line = (en: string, ko: string): ShopLine => ({ en, ko });

/** 아무것도 모를 때의 기본 인사. */
const DEFAULT_LINES: Record<ShopNpcId, ShopLine> = {
  arthur: line("Welcome! Take your time and look around.", "어서 와! 천천히 둘러봐."),
  chloe: line("Welcome! Feel free to try anything on.", "어서 와! 마음껏 입어 봐."),
  leo: line("Welcome! Take a seat. What style today?", "어서 와! 앉아 봐. 오늘은 어떤 스타일?"),
  celine: line("Welcome! Let's find a look you love.", "어서 와! 마음에 드는 모습을 찾아보자.")
};

const TIME_LINES: Record<ShopNpcId, Record<ShopDayTime, ShopLine>> = {
  arthur: {
    morning: line("Good morning! The sofas are extra fluffy today.", "좋은 아침! 오늘은 소파가 유난히 폭신해."),
    afternoon: line("Good afternoon! Perfect time to pick a new chair.", "좋은 오후야! 새 의자 고르기 딱 좋은 때지."),
    evening: line("Good evening! A lamp makes any room feel warm.", "좋은 저녁이야! 조명 하나면 방이 따뜻해져."),
    night: line("Working late? A cozy bed helps you rest well.", "늦게까지 일하네? 아늑한 침대가 푹 쉬게 해 줘.")
  },
  chloe: {
    morning: line("Good morning! Pick your outfit for the day.", "좋은 아침! 오늘 입을 옷을 골라 봐."),
    afternoon: line("Good afternoon! Sunny days need bright colors.", "좋은 오후야! 맑은 날엔 밝은 색이 어울려."),
    evening: line("Good evening! Dressing up for tonight?", "좋은 저녁이야! 오늘 밤 멋 내고 나가려고?"),
    night: line("Still shopping at night? I love your energy!", "밤에도 쇼핑이야? 그 열정 마음에 들어!")
  },
  leo: {
    morning: line("Fresh morning! Let's make your hair perfect.", "상쾌한 아침! 머리를 완벽하게 만들어 보자."),
    afternoon: line("Good afternoon! The light is great for new hair.", "좋은 오후야! 새 머리 하기 좋은 빛이네."),
    evening: line("Going out tonight? Let's style your hair!", "오늘 밤 외출해? 머리 멋지게 만져 줄게!"),
    night: line("A night visit? Good hair never sleeps.", "밤 손님이네? 멋진 머리는 잠들지 않아.")
  },
  celine: {
    morning: line("Morning glow! A little color brightens your day.", "아침 광채! 색 하나로 하루가 환해져."),
    afternoon: line("Good afternoon! Soft colors look lovely now.", "좋은 오후야! 지금은 부드러운 색이 예뻐."),
    evening: line("Evening look? Bold lips are perfect tonight.", "저녁 화장이야? 오늘 밤엔 진한 립이 딱이야."),
    night: line("Late night glam? Let's make you sparkle.", "밤의 화려한 변신? 반짝이게 해 줄게.")
  }
};

/** 라룹이 외모가 처음 모습에서 바뀌었는지(고른 것 중 하나라도 기본과 다르면 true). 모르면 null. */
function changedBetween(appearance: AppearanceValue | null, keys: readonly (keyof typeof DEFAULT_APPEARANCE)[]): boolean | null {
  if (!appearance) return null;
  return keys.some((key) => {
    const value = appearance[key];
    return typeof value === "string" && value !== DEFAULT_APPEARANCE[key];
  });
}

/** 이 NPC만의 말: 가구점은 방 가구, 옷집은 입은 옷, 미용실은 머리, 메이크업 숍은 얼굴. 알 수 없으면 null. */
function personalLine(npc: ShopNpcId, state: ShopChatterState): ShopLine | null {
  if (npc === "arthur") {
    const count = state.furnitureCount;
    if (count === null) return null;
    if (count <= 7) return line("Your room is neat and simple. Maybe one more chair?", "방이 깔끔하고 단출하네. 의자 하나 더 어때?");
    if (count <= 14) return line("Your room is getting cozy! I love what you've done.", "방이 점점 아늑해지네! 꾸민 솜씨가 마음에 들어.");
    return line("Wow, your room is full of style! A real decorator!", "와, 방이 멋으로 가득해! 진짜 인테리어 달인이야!");
  }
  if (npc === "chloe") {
    const worn = state.wornCount;
    if (worn === null) return null;
    if (worn === 0) return line("You're not wearing anything fancy yet. Try something on?", "아직 특별한 옷을 안 입었네. 한번 입어 볼래?");
    if (worn <= 2) return line("That outfit suits you! Add a hat to finish it.", "그 옷 잘 어울려! 모자를 더하면 딱이겠다.");
    return line("Ooh, a full outfit! You look like a model.", "우와, 풀 착장이네! 모델 같아.");
  }
  if (npc === "leo") {
    const changed = changedBetween(state.appearance, ["hair", "hairColor"]);
    if (changed === null) return null;
    return changed
      ? line("Nice hair! That style really suits you.", "머리 멋지다! 그 스타일 정말 잘 어울려.")
      : line("Your hair is classic. Want to try a new style?", "머리가 클래식하네. 새 스타일 해 볼래?");
  }
  const changed = changedBetween(state.appearance, ["eyes", "nose", "mouth", "skin"]);
  if (changed === null) return null;
  return changed
    ? line("Your look is lovely! So unique and fresh.", "네 모습 정말 예쁘다! 개성 있고 산뜻해.")
    : line("A natural face! Want to try a new look?", "자연스러운 얼굴이네! 새 모습 해 볼래?");
}

/** 오늘 작문·일기·이웃 미션과 연속 기록에 대한 응원(상태를 하나도 모르면 null). */
function progressLine(state: ShopChatterState): ShopLine | null {
  const { writingDone, diaryDone, missionDone, streakDays } = state;
  if (writingDone === null && diaryDone === null && missionDone === null && streakDays === null) return null;
  if (streakDays !== null && streakDays >= 2) {
    return writingDone
      ? line(`${streakDays} days in a row, and you wrote today too! Amazing!`, `${streakDays}일 연속에 오늘도 썼네! 대단해!`)
      : line(`${streakDays} days in a row! Keep the streak going today!`, `${streakDays}일 연속이야! 오늘도 이어 가자!`);
  }
  if (missionDone) return line("You finished a neighbor mission today. Great job!", "오늘 이웃 미션을 마쳤구나. 잘했어!");
  if (diaryDone) return line("I heard you wrote a diary today. Lovely!", "오늘 일기도 썼다며? 멋져!");
  if (writingDone) return line("You wrote today? Great work! Keep it up!", "오늘 글 썼구나? 잘했어! 계속 이렇게 해 보자!");
  return line("Have you written today? Even one sentence counts!", "오늘 글 썼어? 한 문장도 충분해!");
}

/** 이웃 간 소소한 안부(티키타카). 이웃 미션을 마쳤으면 그 소식을 섞는다. */
function neighborLines(npc: ShopNpcId, state: ShopChatterState): ShopLine[] {
  const pool: Record<ShopNpcId, ShopLine[]> = {
    arthur: [
      line("Oliver dropped by earlier. His postcards are the best!", "아까 올리버가 다녀갔어. 엽서 솜씨가 최고야!"),
      line("Chloe says new coats arrived. Peek next door!", "클로이네에 새 코트가 들어왔대. 옆 가게도 들러 봐!"),
      line("Hazel grew a mushroom as big as a table. Wow!", "헤이즐이 탁자만 한 버섯을 키웠대. 우와!")
    ],
    chloe: [
      line("Arthur's new chairs are so comfy. Try one!", "아서네 새 의자가 정말 편해. 앉아 봐!"),
      line("Leo says hi! He's got a brand-new hair dryer.", "레오가 안부 전하래! 새 드라이어가 생겼대."),
      line("Celine and I swap color tips every day.", "셀린이랑 나는 매일 색 조합 팁을 나눠.")
    ],
    leo: [
      line("Celine's makeup and my haircuts go perfectly together.", "셀린의 화장과 내 머리 손질은 찰떡궁합이야."),
      line("Oliver always shouts 'Good morning!' with the mail.", "올리버는 우편 돌 때마다 '좋은 아침!' 하고 외쳐."),
      line("Chloe's new hats make styling so fun!", "클로이네 새 모자 덕에 머리 손질이 더 재밌어!")
    ],
    celine: [
      line("Leo and I make a great team: hair first, then makeup!", "레오랑 나는 최고의 팀이야. 머리 먼저, 그다음 화장!"),
      line("Hazel gave me a flower for the shop. So sweet!", "헤이즐이 가게에 꽃을 선물했어. 너무 다정해!"),
      line("Arthur says my shop smells like spring.", "아서가 내 가게에서 봄 냄새가 난대.")
    ]
  };
  const lines = [...pool[npc]];
  if (state.missionDone) lines.push(line("Oliver and Hazel told me about your chats. So nice!", "올리버랑 헤이즐한테 너희 대화 얘기 들었어. 참 좋더라!"));
  return lines;
}

/**
 * 이번에 할 말. turn은 지금까지 한 말의 수(0부터, 가게에 들어오거나 가까이 갈 때마다 하나씩 는다).
 * 이 NPC만의 말 → 오늘 학습 응원 → 이웃 안부 → 시간대 순서로 돌고, 알 수 없는 말은 건너뛴다. 아무것도 없으면 기본 인사다.
 */
export function shopChatterLine(npc: ShopNpcId, state: ShopChatterState | null | undefined, turn = 0): ShopLine {
  const known = state ?? UNKNOWN_SHOP_CHATTER;
  const neighbors = neighborLines(npc, known);
  const neighbor = () => neighbors[Math.floor(Math.max(turn, 0) / 4) % neighbors.length];
  // 상태를 하나도 모르면 기본 인사와 이웃 안부만 번갈아 한다
  if (Object.values(known).every((value) => value === null)) {
    return Math.floor(Math.max(turn, 0)) % 2 === 0 ? DEFAULT_LINES[npc] : neighbor();
  }
  const slots: (() => ShopLine | null)[] = [
    () => personalLine(npc, known),
    () => progressLine(known),
    neighbor,
    () => (known.hour !== null && Number.isFinite(known.hour) ? TIME_LINES[npc][shopDayTime(known.hour)] : null)
  ];
  const start = Math.max(Math.floor(turn), 0) % slots.length;
  for (let i = 0; i < slots.length; i += 1) {
    const found = slots[(start + i) % slots.length]();
    if (found) return found;
  }
  return DEFAULT_LINES[npc];
}
