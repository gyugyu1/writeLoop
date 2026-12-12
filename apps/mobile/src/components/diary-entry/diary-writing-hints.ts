import type { KeyboardHintTab } from "@/components/loop-card/keyboard-hint-strip";
import type { DiaryFeedback } from "@/lib/types";
import { MOOD_OPTIONS, normalizeExpressionKey, trimText, type DiaryStep } from "./diary-entry-helpers";

const MOOD_PHRASES: Partial<Record<string, string>> = {
  calm: "feel at ease",
  happy: "be in a good mood",
  grateful: "feel thankful for ...",
  excited: "look forward to ...",
  proud: "feel proud of myself",
  relaxed: "take it easy",
  focused: "stay on task",
  hopeful: "feel hopeful about ...",
  refreshed: "feel like myself again",
  tired: "feel worn out",
  sleepy: "have trouble keeping my eyes open",
  busy: "have a lot on my plate",
  stressed: "feel under pressure",
  worried: "have something on my mind",
  sad: "feel a little down",
  lonely: "miss having someone around"
};

const DEFAULT_MOOD_PHRASES = ["be in a good mood", "feel a little tired", "have mixed feelings"];
const STARTERS = [
  "Today I ...",
  "One thing that stood out today was ...",
  "Earlier today, I ...",
  "At first I felt ..., but ..."
].map((phrase) => ({ phrase, isSentence: true }));
const TRANSITIONS = ["After that,", "On top of that,", "Looking back,", "To be honest,", "In the end,"]
  .map((phrase) => ({ phrase }));

export function getDiaryWritingHints(
  step: DiaryStep,
  selectedMoodTags: readonly string[],
  feedback: DiaryFeedback | null
): KeyboardHintTab[] {
  if (step === "rewrite") {
    const tabs: KeyboardHintTab[] = [];
    const expressions = (feedback?.diaryExpressions ?? [])
      .map(({ expression, meaningKo }) => ({ phrase: trimText(expression), meaningKo }))
      .filter(({ phrase }) => phrase);
    const starter = trimText(feedback?.nextDiaryMission?.starterEn);
    if (expressions.length) tabs.push({ id: "expressions", label: "써 볼 표현", items: expressions });
    if (starter) tabs.push({ id: "mission", label: "시작 문장", items: [{ phrase: starter, isSentence: true }] });
    return tabs;
  }

  const moodPhrases = MOOD_OPTIONS
    .filter((tag) => selectedMoodTags.includes(tag))
    .flatMap((tag) => MOOD_PHRASES[tag] ?? []);
  const uniqueMoods = new Map<string, string>();
  for (const phrase of [...moodPhrases, ...DEFAULT_MOOD_PHRASES]) {
    uniqueMoods.set(normalizeExpressionKey(phrase), phrase);
  }
  return [
    { id: "mood", label: "기분 표현", items: [...uniqueMoods.values()].map((phrase) => ({ phrase })) },
    { id: "starter", label: "첫 문장", items: STARTERS },
    { id: "transition", label: "이어쓰기", items: TRANSITIONS }
  ];
}
