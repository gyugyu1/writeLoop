import { DIALOGUE_PAGE_MAX_CHARS, paginateDialogue, splitDialoguePages } from "@/lib/dialogue-pages";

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

test("번역은 영어 문장 수와 같으면 페이지에 맞춰 나뉘고, 다르면 번역 전체를 모든 페이지에 붙인다", () => {
  const en = "Hello, neighbor! I'm Hazel, and I'm glad to meet you. This little seed glows in the dark. Where shall we plant it?";
  const ko = "안녕, 이웃! 난 헤이즐이야, 만나서 반가워. 이 작은 씨앗은 어둠 속에서 빛나. 어디에 심을까?";
  const pages = paginateDialogue(en, ko);
  expect(pages.map((page) => page.en)).toEqual(splitDialoguePages(en));
  expect(pages.map((page) => page.ko).join(" ")).toBe(ko);
  expect(pages[0].ko).toBe("안녕, 이웃! 난 헤이즐이야, 만나서 반가워.");
  // 문장 수가 다르면 번역을 자르지 않고 그대로 모든 페이지에 둔다
  const mismatched = paginateDialogue(en, "안녕! 반가워.");
  expect(mismatched.length).toBe(pages.length);
  for (const page of mismatched) expect(page.ko).toBe("안녕! 반가워.");
  // 번역이 없으면 null, 한 페이지면 번역 전체
  expect(paginateDialogue("Hi!", null)).toEqual([{ en: "Hi!", ko: null }]);
  expect(paginateDialogue("Hi!", "안녕!")).toEqual([{ en: "Hi!", ko: "안녕!" }]);
});
