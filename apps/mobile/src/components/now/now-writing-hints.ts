import type { KeyboardHintItem, KeyboardHintTab } from "@/components/loop-card/keyboard-hint-strip";
import type { NowInEnglishAiReflection } from "@/lib/now-in-english";
import type { NowInEnglishCoachFeedbackResponse } from "@/lib/types";
import { hasUsefulCoachSuggestion, normalizeExpressionKey } from "./now-helpers";

const seoulHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "numeric", hourCycle: "h23" });

function getTimeStarters(hour: number) {
  if (hour >= 5 && hour < 11) return [
    { phrase: "On my way to ...", meaningKo: "~에 가는 길이에요" },
    { phrase: "Starting the day with ...", meaningKo: "~로 하루를 시작해요" },
    { phrase: "I woke up feeling ...", meaningKo: "일어나니 기분이 ...했어요" }
  ];
  if (hour >= 11 && hour < 14) return [
    { phrase: "Grabbing lunch at ...", meaningKo: "~에서 간단히 점심을 먹어요" },
    { phrase: "Taking a break from ...", meaningKo: "~을 잠시 쉬고 있어요" },
    { phrase: "So far today, I ...", meaningKo: "오늘은 지금까지 ...했어요" }
  ];
  if (hour >= 14 && hour < 18) return [
    { phrase: "Just finished ...", meaningKo: "방금 ~을 끝냈어요" },
    { phrase: "I'm working on ...", meaningKo: "~을 하고 있어요" },
    { phrase: "Taking a moment to ...", meaningKo: "잠깐 시간을 내서 ~해요" }
  ];
  if (hour >= 18 && hour < 22) return [
    { phrase: "Heading home from ...", meaningKo: "~에서 집으로 가는 길이에요" },
    { phrase: "I'm making ... for dinner.", meaningKo: "저녁으로 ~을 만들고 있어요" },
    { phrase: "The best part of today was ...", meaningKo: "오늘 가장 좋았던 건 ~였어요" }
  ];
  return [
    { phrase: "Winding down with ...", meaningKo: "~하면서 하루를 마무리하는 중이에요" },
    { phrase: "Before I go to bed, ...", meaningKo: "자기 전에, ..." },
    { phrase: "Tomorrow, I'd like to ...", meaningKo: "내일은 ~하고 싶어요" }
  ];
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
    label: "첫 문장",
    items: getTimeStarters(Number(seoulHour.format(now))).map((item) => ({ ...item, isSentence: true }))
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
    tabs.push({
      id: "suggestion",
      label: "고쳐 볼 문장",
      items: [{ phrase: suggestion, meaningKo: feedback.suggestionTranslationKo, isSentence: true }]
    });
  }
  return tabs;
}
