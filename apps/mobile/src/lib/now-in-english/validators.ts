import type {
  NowInEnglishAiReflection,
  NowInEnglishAiReflectionExpression,
  NowInEnglishEntry
} from "./types";

export function isNowInEnglishEntry(value: unknown): value is NowInEnglishEntry {
  if (!value || typeof value !== "object") {
    return false;
  }

  const entry = value as Partial<NowInEnglishEntry>;
  return (
    typeof entry.id === "string" &&
    typeof entry.text === "string" &&
    typeof entry.createdAt === "string" &&
    typeof entry.dateKey === "string"
  );
}

function isNowInEnglishAiReflectionExpression(
  value: unknown
): value is NowInEnglishAiReflectionExpression {
  if (!value || typeof value !== "object") {
    return false;
  }

  const expression = value as Partial<NowInEnglishAiReflectionExpression>;
  return (
    typeof expression.expression === "string" &&
    typeof expression.meaningKo === "string" &&
    typeof expression.usageTip === "string" &&
    typeof expression.example === "string"
  );
}

export function isNowInEnglishAiReflection(value: unknown): value is NowInEnglishAiReflection {
  if (!value || typeof value !== "object") {
    return false;
  }

  const reflection = value as Partial<NowInEnglishAiReflection>;
  return (
    typeof reflection.dateKey === "string" &&
    typeof reflection.entryCount === "number" &&
    typeof reflection.entrySignature === "string" &&
    typeof reflection.headlineKo === "string" &&
    typeof reflection.summaryKo === "string" &&
    Array.isArray(reflection.highlightsKo) &&
    reflection.highlightsKo.every((item) => typeof item === "string") &&
    typeof reflection.patternKo === "string" &&
    typeof reflection.gentleCorrectionKo === "string" &&
    typeof reflection.nextActionKo === "string" &&
    typeof reflection.nextActionExampleEn === "string" &&
    Array.isArray(reflection.expressions) &&
    reflection.expressions.every(isNowInEnglishAiReflectionExpression) &&
    typeof reflection.closingKo === "string" &&
    typeof reflection.createdAt === "string"
  );
}
