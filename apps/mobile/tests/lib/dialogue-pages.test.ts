import { DIALOGUE_PAGE_MAX_CHARS, paginateDialogue, splitDialoguePages } from "@/lib/dialogue-pages";
import { UNKNOWN_SHOP_CHATTER, shopChatterLine, type ShopChatterState, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";

const HAZEL =
  "Hello, neighbor! I'm Hazel, and I'm glad to meet you. This little seed glows in the dark. Where shall we plant it first? " +
  "Maybe by the mossy log, or maybe under the biggest mushroom in the whole greenhouse.";

test("짧은 대사는 한 페이지다(빈 대사도 빈 페이지 하나)", () => {
  expect(splitDialoguePages("Hi there!")).toEqual(["Hi there!"]);
  expect(splitDialoguePages("   ")).toEqual([""]);
});

test("긴 대사는 문장 경계에서 나뉘고 어느 페이지도 한도를 넘지 않으며, 이어 붙이면 원문과 같다", () => {
  const pages = splitDialoguePages(HAZEL);
  expect(pages.length).toBeGreaterThan(2);
  for (const page of pages) expect(page.length).toBeLessThanOrEqual(DIALOGUE_PAGE_MAX_CHARS);
  expect(pages.join(" ")).toBe(HAZEL);
  // 문장 경계를 먼저 지킨다: 첫 페이지는 두 문장
  expect(pages[0]).toBe("Hello, neighbor! I'm Hazel, and I'm glad to meet you.");
  // 한도 안에 든 문장은 쪼개지 않는다: 둘째 페이지는 한 문장이 통째로(다음 문장까지 붙이면 한도를 넘는다)
  expect(pages[1]).toBe("This little seed glows in the dark.");
  expect(pages[2]).toBe("Where shall we plant it first?");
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

test("쉼표 절 경계에 둘 수 있으면 거기서 끊는다", () => {
  expect(splitDialoguePages("When the soup is finally ready on the stove, I will sit by the window and rest."))
    .toEqual(["When the soup is finally ready on the stove,", "I will sit by the window and rest."]);
});

test("앞 문장이 끝난 뒤의 긴 문장은 새 페이지에서 시작한다(문장 경계 우선)", () => {
  const pages = splitDialoguePages("The lemon comes first. Then the sweet plum slowly follows it, and the whole room feels warm.");
  expect(pages[0]).toBe("The lemon comes first.");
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

/** 페이지마다 번역 조각이 있고(빈 페이지 없음), 이어 붙이면 번역 원문 그대로다. 어느 페이지에도 번역 전체가 통째로 붙지 않는다 */
function expectSynced(en: string, ko: string) {
  const pages = paginateDialogue(en, ko);
  expect(pages.map((page) => page.en)).toEqual(splitDialoguePages(en));
  for (const page of pages) expect(page.ko).toBeTruthy();
  expect(pages.map((page) => page.ko).join(" ")).toBe(ko);
  if (pages.length > 1) for (const page of pages) expect(page.ko).not.toBe(ko);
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

  test("쉼표도 없으면 가운데에 가까운 단어 경계에서 나눈다(단어는 쪼개지 않는다)", () => {
    const en = "I watered every mushroom in the greenhouse this morning. Now the tiny glowing ones are finally starting to sprout!";
    const ko = "아침에 물 준 온실 버섯들이 이제 드디어 싹을 틔우기 시작했어!";
    const pages = expectSynced(en, ko);
    expect(pages).toHaveLength(2);
    for (const page of pages) expect(ko.split(" ")).toEqual(expect.arrayContaining(page.ko!.split(" ")));
  });

  test("번역 문장이 더 많아도(2페이지 ↔ 4문장) 분량 비율에 가장 가깝게 묶는다", () => {
    const en = "The cloud post office opens at dawn every single day. Bring your letters before noon!";
    const ko = "구름 우체국은 매일 새벽에 열어. 하루도 빠짐없이. 편지는 정오 전에 가져와! 꼭이야.";
    const pages = expectSynced(en, ko);
    expect(pages.map((page) => page.ko)).toEqual(["구름 우체국은 매일 새벽에 열어. 하루도 빠짐없이.", "편지는 정오 전에 가져와! 꼭이야."]);
  });

  test("한도보다 긴 한 문장이 여러 페이지로 잘려도 번역을 페이지 수만큼 나눈다", () => {
    const en = "When the morning light touches the glass roof, every little mushroom in the greenhouse wakes up, stretches its cap, and starts to hum a quiet tune just for you.";
    const ko = "아침 햇살이 유리 지붕에 닿으면, 온실의 작은 버섯들이 모두 깨어나, 갓을 쭉 펴고, 너만을 위해 조용한 노래를 흥얼거리기 시작해.";
    expect(splitDialoguePages(en).length).toBeGreaterThan(2);
    expectSynced(en, ko);
  });

  test("짧은 1페이지 대사는 번역 전체를 그대로 붙인다", () => {
    expect(paginateDialogue("Hi there!", "안녕! 반가워. 잘 지냈어?")).toEqual([{ en: "Hi there!", ko: "안녕! 반가워. 잘 지냈어?" }]);
  });

  test("단어 경계도 없을 만큼 짧은 번역은 자르지 않고 한 페이지에만 둔다(나머지 페이지는 번역 없음)", () => {
    const en = "Hello, neighbor! I'm Hazel, and I'm glad to meet you. This little seed glows in the dark.";
    const pages = paginateDialogue(en, "응!");
    expect(pages).toHaveLength(2);
    expect(pages.filter((page) => page.ko !== null).map((page) => page.ko)).toEqual(["응!"]);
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
