import { DIALOGUE_PAGE_MAX_CHARS, paginateDialogue, splitDialoguePages } from "@/lib/dialogue-pages";
import { UNKNOWN_SHOP_CHATTER, shopChatterLine, type ShopChatterState, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";

const HAZEL =
  "Hello, neighbor! I'm Hazel, and I'm glad to meet you. This little seed glows in the dark. Where shall we plant it first? " +
  "Maybe by the mossy log, or maybe under the biggest mushroom in the whole greenhouse.";

test("짧은 대사는 한 페이지다(빈 대사도 빈 페이지 하나)", () => {
  expect(splitDialoguePages("Hi there!")).toEqual(["Hi there!"]);
  expect(splitDialoguePages("   ")).toEqual([""]);
});

test("긴 대사는 문장 경계에서 나뉘고 마지막 긴 문장도 한 페이지에 들어간다", () => {
  const pages = splitDialoguePages(HAZEL);
  expect(pages).toHaveLength(4);
  expect(pages.join(" ")).toBe(HAZEL);
  // 문장 경계를 먼저 지킨다: 첫 페이지는 두 문장
  expect(pages[0]).toBe("Hello, neighbor! I'm Hazel, and I'm glad to meet you.");
  // 한도 안에 든 문장은 쪼개지 않는다: 둘째 페이지는 한 문장이 통째로(다음 문장까지 붙이면 한도를 넘는다)
  expect(pages[1]).toBe("This little seed glows in the dark.");
  expect(pages[2]).toBe("Where shall we plant it first?");
  expect(pages[3]).toBe("Maybe by the mossy log, or maybe under the biggest mushroom in the whole greenhouse.");
});

test("두 문장을 합친 길이가 60자면 붙이고 61자면 나눈다", () => {
  const first = "The morning sun is shining.";
  const red = "The garden is full of red roses.";
  const blue = "The garden is full of blue roses.";
  expect(splitDialoguePages(`${first} ${red}`)).toEqual([`${first} ${red}`]);
  expect(splitDialoguePages(`${first} ${blue}`)).toEqual([first, blue]);
});

test.each([
  "Hmm, the sea seems to hold a different mood in every picture.",
  "I can draw a quick map to help you find the way back—what landmark should I sketch?",
  "I remember the first time I walked through the forest with a bag of warm bread for my neighbor."
])("61~95자 한 문장은 한 페이지에 그대로 표시한다 — %s", (sentence) => {
  expect(splitDialoguePages(sentence)).toEqual([sentence]);
});

test.each(["—", "–"])("공백 없는 %s 뒤에서 끊고 같은 페이지의 대시와 하이픈은 그대로 둔다", (dash) => {
  const first = `Look${dash}this easy-breezy little walk takes us all the way back${dash}`;
  const second = "what landmark should I sketch near the old bridge?";
  const ko = "산책로가 돌아오는 길까지 이어지는데 어떤 곳을 그릴까?";
  expect(first).toHaveLength(60);
  expect(splitDialoguePages(first + second)).toEqual([first, second]);
  expect(paginateDialogue(`${first}${second} Thanks!`, `${ko} 고마워!`)).toEqual([
    { en: first, ko }, { en: `${second} Thanks!`, ko: `${ko} 고마워!` }
  ]);
});

test("한 문장이 한도보다 길면 쉼표·공백 경계에서 자르고 단어를 쪼개지 않는다", () => {
  const long = "When the morning light touches the glass roof, every little mushroom in the greenhouse wakes up, stretches its cap, and starts to hum a quiet tune just for you.";
  const pages = splitDialoguePages(long);
  expect(pages.length).toBeGreaterThan(1);
  for (const page of pages) expect(page.length).toBeLessThanOrEqual(DIALOGUE_PAGE_MAX_CHARS);
  expect(pages.join(" ")).toBe(long);
  expect(pages.some((page) => page.endsWith(","))).toBe(true);
});

test("공백이 없는 아주 긴 단어도 한도 안으로 자른다", () => {
  const word = "a".repeat(DIALOGUE_PAGE_MAX_CHARS * 2 + 5);
  const pages = splitDialoguePages(word);
  expect(pages.length).toBe(3);
  for (const page of pages) expect(page.length).toBeLessThanOrEqual(DIALOGUE_PAGE_MAX_CHARS);
  expect(pages.join("")).toBe(word);
});

const DANGLING_END = /\b(a|an|the|of|to|and|but|or|with|in|on|at|for|from|that|which|so|about|as|my|your)$/i;

test.each([
  "Oh, love, there's something so comforting about a scent that lingers softly in the air, isn't there?",
  "Oh, love, there's something so comforting about a scent that slowly wraps around the whole room and stays with you.",
  "I remember the first time I walked through the forest with a basket of warm bread for my neighbor.",
  "She told me that the little shop at the end of the road is the best place to find a map of the hills.",
  "Sometimes I like to sit by the window and listen to the rain while the soup is cooking on the stove."
])("긴 한 문장은 연결어·관사·전치사 끝에서 끊지 않는다 — %s", (sentence) => {
  const pages = splitDialoguePages(sentence);
  expect(pages.join(" ")).toBe(sentence);
  for (const page of pages) {
    expect(page.length).toBeLessThanOrEqual(DIALOGUE_PAGE_MAX_CHARS);
    expect(page).not.toMatch(DANGLING_END);
  }
});

test("95자를 넘으면 쉼표 절 경계에서 끊고 짧은 문장도 사용자 지정 한도를 지킨다", () => {
  const first = "When the soup is finally ready on the stove,";
  const second = "I will sit by the window and rest until the rain stops.";
  expect(splitDialoguePages(`${first} ${second}`)).toEqual([first, second]);
  const shorter = "I will sit by the window and rest.";
  expect(splitDialoguePages(`${first} ${shorter}`, 45)).toEqual([first, shorter]);
});

test("앞 문장이 끝난 뒤의 긴 문장은 새 페이지에서 시작한다(문장 경계 우선)", () => {
  const lead = "Lemon comes first.";
  const first = "Then the sweet plum slowly follows it,";
  const second = "and the whole room feels warm in the soft afternoon light.";
  expect(splitDialoguePages(`${lead} ${first} ${second}`)).toEqual([lead, first, second]);
});

test("번역은 영어 문장 수와 같으면 문장끼리 그대로 짝을 맞춘다", () => {
  const en = "Hello, neighbor! I'm Hazel, and I'm glad to meet you. This little seed glows in the dark. Where shall we plant it?";
  const ko = "안녕, 이웃! 난 헤이즐이야, 만나서 반가워. 이 작은 씨앗은 어둠 속에서 빛나. 어디에 심을까?";
  const pages = paginateDialogue(en, ko);
  expect(pages.map((page) => page.en)).toEqual(splitDialoguePages(en));
  expect(pages.map((page) => page.ko).join(" ")).toBe(ko);
  expect(pages[0].ko).toBe("안녕, 이웃! 난 헤이즐이야, 만나서 반가워.");
  // 번역이 없으면 null, 한 페이지면 번역 전체
  expect(paginateDialogue("Hi!", null)).toEqual([{ en: "Hi!", ko: null }]);
  expect(paginateDialogue("Hi!", "안녕!")).toEqual([{ en: "Hi!", ko: "안녕!" }]);
});

/** 페이지마다 번역이 있고(빈 페이지 없음), 잇달아 같은 것을 한 번만 세어 이어 붙이면 번역 원문 그대로다(누락·밀림 없음) */
function expectSynced(en: string, ko: string) {
  const pages = paginateDialogue(en, ko);
  expect(pages.map((page) => page.en)).toEqual(splitDialoguePages(en));
  for (const page of pages) expect(page.ko).toBeTruthy();
  expect(pages.map((page) => page.ko).filter((part, index, all) => part !== all[index - 1]).join(" ")).toBe(ko);
  return pages;
}

describe("영어 페이지와 번역 페이지 1:1 맞추기(문장 수가 달라도)", () => {
  test("실기기 헤이즐 대사: 영어 3페이지 ↔ 번역 문장 5~6개가 페이지마다 정확히 나뉜다(번역 전체가 통째로 붙지 않는다)", () => {
    const en = "Hello, neighbor! I'm Hazel, and I'm glad to meet you. This little seed glows in the dark. Where shall we plant it—perhaps in the park?";
    const ko = "안녕하세요, 이웃님! 저는 헤이즐이에요. 만나서 반가워요. 이 작은 씨앗은 어둠 속에서 빛난답니다. 어디에 심을까요? 공원은 어떨까요?";
    const pages = expectSynced(en, ko);
    expect(pages).toEqual([
      { en: "Hello, neighbor! I'm Hazel, and I'm glad to meet you.", ko: "안녕하세요, 이웃님! 저는 헤이즐이에요. 만나서 반가워요." },
      { en: "This little seed glows in the dark.", ko: "이 작은 씨앗은 어둠 속에서 빛난답니다." },
      { en: "Where shall we plant it—perhaps in the park?", ko: "어디에 심을까요? 공원은 어떨까요?" }
    ]);
  });

  test("번역 문장이 영어보다 적으면(2페이지 ↔ 1문장) 쉼표 절 경계에서 나눠 맞춘다", () => {
    const en = "I watered every mushroom in the greenhouse this morning. Now the tiny glowing ones are finally starting to sprout!";
    const ko = "오늘 아침에 온실 버섯에 다 물을 줬더니, 이제 작게 빛나는 버섯들이 드디어 싹을 틔우기 시작했어!";
    const pages = expectSynced(en, ko);
    expect(pages.map((page) => page.ko)).toEqual(["오늘 아침에 온실 버섯에 다 물을 줬더니,", "이제 작게 빛나는 버섯들이 드디어 싹을 틔우기 시작했어!"]);
  });

  test("쉼표도 없으면 번역 문장을 자르지 않고 두 페이지 모두에 전체를 보인다", () => {
    const en = "I watered every mushroom in the greenhouse this morning. Now the tiny glowing ones are finally starting to sprout!";
    const ko = "아침에 물 준 온실 버섯들이 이제 드디어 싹을 틔우기 시작했어!";
    const pages = expectSynced(en, ko);
    expect(pages.map((page) => page.ko)).toEqual([ko, ko]);
  });

  test("번역 문장이 더 많아도(2페이지 ↔ 4문장) 분량 비율에 가장 가깝게 묶는다", () => {
    const en = "The cloud post office opens at dawn every single day. Bring your letters before noon!";
    const ko = "구름 우체국은 매일 새벽에 열어. 하루도 빠짐없이. 편지는 정오 전에 가져와! 꼭이야.";
    const pages = expectSynced(en, ko);
    expect(pages.map((page) => page.ko)).toEqual(["구름 우체국은 매일 새벽에 열어. 하루도 빠짐없이.", "편지는 정오 전에 가져와! 꼭이야."]);
  });

  test("한도보다 긴 한 문장이 여러 페이지로 잘리면 그 문장의 번역 전체를 페이지마다 보인다", () => {
    const en = "When the morning light touches the glass roof, every little mushroom in the greenhouse wakes up, stretches its cap, and starts to hum a quiet tune just for you.";
    const ko = "아침 햇살이 유리 지붕에 닿으면, 온실의 작은 버섯들이 모두 깨어나, 갓을 쭉 펴고, 너만을 위해 조용한 노래를 흥얼거리기 시작해.";
    expect(splitDialoguePages(en).length).toBeGreaterThan(2);
    for (const page of expectSynced(en, ko)) expect(page.ko).toBe(ko);
  });

  test("짧은 1페이지 대사는 번역 전체를 그대로 붙인다", () => {
    expect(paginateDialogue("Hi there!", "안녕! 반가워. 잘 지냈어?")).toEqual([{ en: "Hi there!", ko: "안녕! 반가워. 잘 지냈어?" }]);
  });

  test("아주 짧은 번역은 자르지 않고 모든 페이지에 보인다", () => {
    const en = "Hello, neighbor! I'm Hazel, and I'm glad to meet you. This little seed glows in the dark.";
    const pages = paginateDialogue(en, "응!");
    expect(pages).toHaveLength(2);
    expect(pages.map((page) => page.ko)).toEqual(["응!", "응!"]);
  });

  test("가게 NPC 4명의 대사(시간대·상태·차례별 전부)가 페이지마다 맞는 번역만 갖는다", () => {
    const states: ShopChatterState[] = [UNKNOWN_SHOP_CHATTER];
    const named = [{ en: "orange cap", ko: "주황 야구모자" }, { en: "red sneakers", ko: "빨강 운동화" }];
    for (const hour of [7, 13, 19, 23]) {
      for (const wornCount of [0, 3, 7]) {
        for (const furnitureCount of [0, 5, 30]) {
          states.push({ ...UNKNOWN_SHOP_CHATTER, hour, wornCount, furnitureCount });
        }
      }
      // 날씨와 아이템 이름을 아는 상태
      for (const weather of ["clear", "cloudy", "rain", "snow"] as const) {
        states.push({ ...UNKNOWN_SHOP_CHATTER, hour, weather, wornCount: 2, wornItemNames: named, furnitureCount: 9, furnitureNames: named });
      }
    }
    const npcs: ShopNpcId[] = ["arthur", "chloe", "leo", "celine"];
    const seen = new Set<string>();
    for (const npc of npcs) {
      for (const state of states) {
        for (let turn = 0; turn < 48; turn += 1) {
          const line = shopChatterLine(npc, state, turn);
          if (seen.has(line.en)) continue;
          seen.add(line.en);
          expectSynced(line.en, line.ko.replace(/\s+/g, " ").trim());
        }
      }
    }
    expect(seen.size).toBeGreaterThan(8);
  });
});

// 2026-12-07 부자연스러움 감사 3-1의 실패 사례(실제 응답). 한국어는 문장 중간에서 끊기지 않고, 뒤 문장 번역이 앞으로 밀리지 않는다
describe("감사 3-1 회귀: 영어·한국어 문장 맞춤", () => {
  /** [영어, 한국어, 페이지별 [영어, 번역]] */
  const cases: [string, string, [string, string][]][] = [
    ["Hmm, the sea seems to hold a different mood in every picture. Does your grandma prefer calm water or crashing waves?",
      "안녕, 바다는 사진마다 다른 분위기를 품고 있더라. 할머니는 잔잔한 바다와 거세게 부서지는 파도 중 어느 쪽을 더 좋아하셔?",
      [["Hmm, the sea seems to hold a different mood in every picture.", "안녕, 바다는 사진마다 다른 분위기를 품고 있더라."],
        ["Does your grandma prefer calm water or crashing waves?", "할머니는 잔잔한 바다와 거세게 부서지는 파도 중 어느 쪽을 더 좋아하셔?"]]],
    ["Those little yellow heads seem to have a quiet kind of courage. What else gives you that feeling?",
      "작은 노란 꽃송이들에 조용한 용기가 깃든 것 같아. 또 어떤 걸 볼 때 그런 느낌이 들어?",
      [["Those little yellow heads seem to have a quiet kind of courage.", "작은 노란 꽃송이들에 조용한 용기가 깃든 것 같아."],
        ["What else gives you that feeling?", "또 어떤 걸 볼 때 그런 느낌이 들어?"]]],
    ["It’s easy for a turn signal to slip your mind when nerves take over. How are you feeling about it now?",
      "긴장하면 방향지시등 같은 것도 깜빡할 수 있더라구. 지금은 기분이 좀 어때?",
      [["It’s easy for a turn signal to slip your mind when nerves take over.", "긴장하면 방향지시등 같은 것도 깜빡할 수 있더라구."],
        ["How are you feeling about it now?", "지금은 기분이 좀 어때?"]]],
    // 작별 문장이 붙어도 한 칸씩 밀리지 않는다
    ["Ooh, that crust sounds like a real workout for a bread knife! Baking can be a stubborn beast. Ooh, one more twist in the dough might do it. Later!",
      "오, 그 빵 껍질은 빵칼도 진땀 빼겠는걸! 빵 굽기는 참 만만치 않아. 아, 반죽을 한 번 더 꼬면 되겠다. 또 봐!",
      [["Ooh, that crust sounds like a real workout for a bread knife!", "오, 그 빵 껍질은 빵칼도 진땀 빼겠는걸!"],
        ["Baking can be a stubborn beast.", "빵 굽기는 참 만만치 않아."],
        ["Ooh, one more twist in the dough might do it. Later!", "아, 반죽을 한 번 더 꼬면 되겠다. 또 봐!"]]]
  ];

  test.each(cases)("%s", (en, ko, expected) => {
    expect(paginateDialogue(en, ko).map((page) => [page.en, page.ko])).toEqual(expected);
  });

  test.each([
    ["Hmm, a postcard for your grandma could have a little bit of sky on it. What picture would you choose for the front?",
      "음, 할머니께 보낼 엽서에 하늘 한 조각이 담겨도 좋겠네. 앞면에는 어떤 그림을 고르고 싶어?"],
    ["Oh, love, is there a flower or leaf that catches your eye on a walk?", "안녕, 산책할 때 눈길이 가는 꽃이나 잎이 있어?"],
    ["Oh, love, those narrow cracks can cradle such sunny little blooms. Do they make your walks feel brighter?",
      "어머, 좁은 틈에서도 햇살 같은 작은 꽃이 피어나더라구. 그 꽃을 보면 산책길이 좀 더 환해져?"],
    ["Oh, love, here’s a small potted plant with a tiny new shoot—does it make you smile? Oh, love, those little yellow faces can brighten a grey day. What do you like most about them?",
      "작은 화분에 새싹이 살짝 돋았더라구, 너한테 주고 싶었어. 안녕, 얘야. 그 작고 노란 얼굴들은 흐린 날도 환하게 밝혀 주더라구. 어떤 점이 제일 좋아?"],
    ["Hello. Hmm, there’s no need to hurry; what would you like to talk about?", "안녕. 음, 서두르지 않아도 돼. 무슨 이야기를 하고 싶어?"]
  ])("한국어 페이지는 늘 온전한 문장이고 '음,'·'안녕,'만 남지 않는다 — %s", (en, ko) => {
    for (const page of paginateDialogue(en, ko)) {
      expect(page.ko).toMatch(/[.!?]$/);
      expect(ko).toContain(page.ko!);
    }
  });

  test("번역 문장이 적어 절로 나눌 때도 '아,' 같은 짧은 말만 따로 떼지 않는다", () => {
    const en = "The crust sounds like a real workout for that knife. One more twist in the dough might do it.";
    const ko = "아, 빵 껍질도 만만치 않지만 반죽을 한 번 더 꼬면 되겠다.";
    expect(paginateDialogue(en, ko).map((page) => page.ko)).toEqual([ko, ko]);
  });
});
