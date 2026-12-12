import type { KeyboardHintItem, KeyboardHintTab } from "@/components/loop-card/keyboard-hint-strip";
import type { NowInEnglishAiReflection } from "@/lib/now-in-english";
import type { NowInEnglishCoachFeedbackResponse } from "@/lib/types";
import { hasUsefulCoachSuggestion, normalizeExpressionKey } from "./now-helpers";

const seoulHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "numeric", hourCycle: "h23" });

function getTimeStarters(hour: number) {
  if (hour >= 5 && hour < 11) return ["On my way to ...", "Starting the day with ...", "I woke up feeling ..."];
  if (hour >= 11 && hour < 14) return ["Grabbing lunch at ...", "Taking a break from ...", "So far today, I ..."];
  if (hour >= 14 && hour < 18) return ["Just finished ...", "I'm working on ...", "Taking a moment to ..."];
  if (hour >= 18 && hour < 22) return ["Heading home from ...", "I'm making ... for dinner.", "The best part of today was ..."];
  return ["Winding down with ...", "Before I go to bed, ...", "Tomorrow, I'd like to ..."];
}

export function getNowWritingHints(reflection: NowInEnglishAiReflection | null, now: Date): KeyboardHintTab[] {
  const items = new Map<string, KeyboardHintItem>();
  for (const { expression, meaningKo } of reflection?.expressions ?? []) {
    const key = normalizeExpressionKey(expression);
    if (key && !items.has(key)) items.set(key, { phrase: expression.trim(), meaningKo });
  }
  const example = reflection?.nextActionExampleEn?.trim();
  if (example) {
    const key = normalizeExpressionKey(example);
    items.set(key, { phrase: example, meaningKo: items.get(key)?.meaningKo, isSentence: true });
  }

  const tabs: KeyboardHintTab[] = [];
  if (items.size) tabs.push({ id: "yesterday", label: "어제 표현", items: [...items.values()] });
  tabs.push({
    id: "now",
    label: "지금 말하기",
    items: getTimeStarters(Number(seoulHour.format(now))).map((phrase) => ({ phrase, isSentence: true }))
  });
  return tabs;
}

export function getNowPolishingHints(
  feedback: NowInEnglishCoachFeedbackResponse | null,
  originalText: string
): KeyboardHintTab[] {
  if (!feedback) return [];

  const tabs: KeyboardHintTab[] = [];
  const expression = feedback.expression.trim();
  const suggestion = feedback.suggestionEn.trim();
  if (expression) {
    tabs.push({
      id: "expression",
      label: "추천 표현",
      items: [{ phrase: expression, meaningKo: feedback.expressionMeaningKo }]
    });
  }
  if (hasUsefulCoachSuggestion(originalText, suggestion)) {
    tabs.push({ id: "suggestion", label: "고쳐 볼 문장", items: [{ phrase: suggestion, isSentence: true }] });
  }
  return tabs;
}
