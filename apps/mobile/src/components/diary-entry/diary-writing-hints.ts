import type { KeyboardHintItem, KeyboardHintTab } from "@/components/loop-card/keyboard-hint-strip";
import type { DiaryFeedback } from "@/lib/types";
import { MOOD_OPTIONS, normalizeExpressionKey, trimText, type DiaryStep } from "./diary-entry-helpers";

const HAPPY_PHRASE = { phrase: "be in a good mood", meaningKo: "기분이 좋다" };
const MOOD_PHRASES: Partial<Record<string, KeyboardHintItem>> = {
  calm: { phrase: "feel at ease", meaningKo: "마음이 편하다" },
  happy: HAPPY_PHRASE,
  grateful: { phrase: "feel thankful for ...", meaningKo: "~에 감사하다" },
  excited: { phrase: "look forward to ...", meaningKo: "~이 기대되다" },
  proud: { phrase: "feel proud of myself", meaningKo: "스스로가 뿌듯하다" },
  relaxed: { phrase: "take it easy", meaningKo: "느긋하게 쉬다" },
  focused: { phrase: "stay on task", meaningKo: "하던 일에 계속 집중하다" },
  hopeful: { phrase: "feel hopeful about ...", meaningKo: "~이 잘될 것 같다" },
  refreshed: { phrase: "feel like myself again", meaningKo: "원래의 나로 돌아온 기분이다" },
  tired: { phrase: "feel worn out", meaningKo: "기운이 쭉 빠지다" },
  sleepy: { phrase: "have trouble keeping my eyes open", meaningKo: "졸려서 눈을 뜨기 힘들다" },
  busy: { phrase: "have a lot on my plate", meaningKo: "할 일이 산더미처럼 많다" },
  stressed: { phrase: "feel under pressure", meaningKo: "부담감을 느끼다" },
  worried: { phrase: "have something on my mind", meaningKo: "마음에 걸리는 일이 있다" },
  sad: { phrase: "feel a little down", meaningKo: "기분이 조금 가라앉다" },
  lonely: { phrase: "miss having someone around", meaningKo: "곁에 누군가 있었으면 싶다" }
};

const DEFAULT_MOOD_PHRASES = [
  HAPPY_PHRASE,
  { phrase: "feel a little tired", meaningKo: "조금 피곤하다" },
  { phrase: "have mixed feelings", meaningKo: "마음이 복잡하다" }
];
const STARTERS = [
  { phrase: "Today I ...", meaningKo: "오늘은 ...했어요" },
  { phrase: "One thing that stood out today was ...", meaningKo: "오늘 특히 기억에 남는 건 ~였어요" },
  { phrase: "Earlier today, I ...", meaningKo: "오늘 조금 전에 ...했어요" },
  { phrase: "At first I felt ..., but ...", meaningKo: "처음엔 ...했지만, ..." }
].map((item) => ({ ...item, isSentence: true }));
const TRANSITIONS = [
  { phrase: "After that,", meaningKo: "그 뒤에," },
  { phrase: "On top of that,", meaningKo: "게다가," },
  { phrase: "Looking back,", meaningKo: "돌아보면," },
  { phrase: "To be honest,", meaningKo: "솔직히 말하면," },
  { phrase: "In the end,", meaningKo: "결국," }
];

function buildRewriteIdeaHints(feedback: DiaryFeedback | null): KeyboardHintItem[] {
  const unique = new Map<string, KeyboardHintItem>();
  for (const idea of feedback?.rewriteIdeas ?? []) {
    const title = trimText(idea?.title);
    const meaning = trimText(idea?.meaningKo);
    const note = trimText(idea?.noteKo);
    const example = trimText(idea?.exampleEn);
    const phrase = example || title || meaning || note;
    if (!phrase) continue;
    const detail = example
      ? [title, note].filter(Boolean).join(" · ") || meaning
      : note && note !== phrase
        ? note
        : meaning && meaning !== phrase
          ? meaning
          : "";
    const key = normalizeExpressionKey(phrase);
    if (!unique.has(key)) {
      unique.set(key, {
        phrase,
        ...(detail ? { meaningKo: detail } : {}),
        isSentence: true
      });
    }
  }
  return [...unique.values()];
}

export function getDiaryWritingHints(
  step: DiaryStep,
  selectedMoodTags: readonly string[],
  feedback: DiaryFeedback | null
): KeyboardHintTab[] {
  if (step === "rewrite" || (step === "feedback" && feedback)) {
    const tabs: KeyboardHintTab[] = [];
    const expressions = (feedback?.diaryExpressions ?? [])
      .map(({ expression, meaningKo }) => ({ phrase: trimText(expression), meaningKo }))
      .filter(({ phrase }) => phrase);
    const starter = trimText(feedback?.nextDiaryMission?.starterEn);
    const ideas = buildRewriteIdeaHints(feedback);
    if (expressions.length) tabs.push({ id: "expressions", label: "써 볼 표현", items: expressions });
    if (starter) tabs.push({ id: "mission", label: "시작 문장", items: [{ phrase: starter, isSentence: true }] });
    if (ideas.length) tabs.push({ id: "ideas", label: "아이디어", items: ideas });
    return tabs;
  }

  const moodPhrases = MOOD_OPTIONS
    .filter((tag) => selectedMoodTags.includes(tag))
    .flatMap((tag) => MOOD_PHRASES[tag] ?? []);
  const uniqueMoods = new Map<string, KeyboardHintItem>();
  for (const item of [...moodPhrases, ...DEFAULT_MOOD_PHRASES]) {
    uniqueMoods.set(normalizeExpressionKey(item.phrase), item);
  }
  return [
    { id: "mood", label: "기분 표현", items: [...uniqueMoods.values()] },
    { id: "starter", label: "첫 문장", items: STARTERS },
    { id: "transition", label: "이어쓰기", items: TRANSITIONS }
  ];
}
