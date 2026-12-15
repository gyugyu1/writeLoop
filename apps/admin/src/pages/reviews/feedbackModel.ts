// 검수 화면이 읽는 피드백 모델. visibleFeedback(학습자 화면 스냅숏)을 우선하고 빠진 필드는 feedbackPayload(원본 응답)에서 채운다.
// 표시 규칙은 모바일 앱(practice-feedback/feedback-view.ts, feedback-helpers.tsx, lib/feedback-slot-ui.ts,
// lib/refinement-recommendations.ts)을 옮긴 것이다. 옛 기록은 모양이 제각각일 수 있어 모든 값을 검사해서 읽는다.
import type { LanguageCorrection, PreviousMissionResult, SessionAttempt } from "../../api/types";
import { parseJson } from "../../lib/format";

export type Json = Record<string, unknown>;

export function asObject(value: unknown): Json | null {
  const parsed = parseJson(value);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Json) : null;
}

export function asArray(value: unknown): unknown[] {
  const parsed = parseJson(value);
  if (Array.isArray(parsed)) return parsed;
  return parsed === null || parsed === undefined || parsed === "" ? [] : [parsed];
}

export function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

export function textList(value: unknown): string[] {
  return asArray(value)
    .map((item) => (typeof item === "object" && item !== null ? JSON.stringify(item) : text(item)))
    .filter(Boolean);
}

function isMissing(value: unknown) {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && !value.trim()) ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** primary를 우선하고, primary에 없는 필드만 fallback에서 채운다. */
function merge(primary: Json | null, fallback: Json | null): Json {
  const merged: Json = { ...fallback };
  for (const [key, value] of Object.entries(primary ?? {})) {
    if (!isMissing(value)) merged[key] = value;
  }
  return merged;
}

export interface Phrase {
  phrase: string;
  meaningKo: string;
  example: string;
}

function phrases(value: unknown): Phrase[] {
  return asArray(value).flatMap((raw) => {
    if (typeof raw === "string") return raw.trim() ? [{ phrase: raw.trim(), meaningKo: "", example: "" }] : [];
    const item = asObject(raw);
    const phrase = text(item?.phrase);
    return item && phrase
      ? [{ phrase, meaningKo: text(item.meaningKo), example: text(item.exampleEn ?? item.example) }]
      : [];
  });
}

export function corrections(value: unknown): LanguageCorrection[] {
  return asArray(value).flatMap((raw) => {
    const item = asObject(raw);
    if (!item) return [];
    const correction = {
      kind: text(item.kind),
      label: text(item.label),
      before: text(item.before),
      after: text(item.after),
      reason: text(item.reason)
    };
    return correction.before || correction.after || correction.reason ? [correction] : [];
  });
}

const DIRECT_CORRECTION_TYPES = [
  "MICRO_FIX",
  "LANGUAGE_FIX",
  "STRUCTURE_FIX",
  "GRAMMAR",
  "GRAMMAR_FIX",
  "LOCAL_GRAMMAR",
  "FIX_LOCAL_GRAMMAR",
  "BLOCKING_GRAMMAR",
  "FIX_BLOCKING_GRAMMAR",
  "EXPRESSION",
  "EXPRESSION_POLISH"
];

const FOCUS_CORRECTION_KINDS = ["GRAMMAR_BLOCKING", "STRUCTURE"];

function splitCorrections(all: LanguageCorrection[], focusType: string) {
  if (!DIRECT_CORRECTION_TYPES.includes(focusType)) return { focus: [], other: all };
  if (focusType === "LANGUAGE_FIX") return { focus: all, other: [] };
  const focus = all.filter((item) => FOCUS_CORRECTION_KINDS.includes(item.kind ?? ""));
  if (focus.length === 0) return { focus: all, other: [] };
  return { focus, other: all.filter((item) => !FOCUS_CORRECTION_KINDS.includes(item.kind ?? "")) };
}

function deferredNote(coach: Json, focusType: string, visibleCount: number) {
  const fixCount = Number(coach.deferredLanguageFixCount ?? 0);
  if (focusType === "LANGUAGE_FIX" && fixCount > 0 && visibleCount > 0) {
    return `먼저 핵심 ${visibleCount}곳부터 고쳐 봐요 · 나머지 ${fixCount}곳은 다음 단계에서 이어서 봐요`;
  }
  const grammarCount = Number(coach.deferredGrammarCount ?? 0);
  if (focusType === "SLOT" && grammarCount > 0) {
    return `먼저 내용을 채워 볼까요? 문법 ${grammarCount}곳은 다음 단계에서 함께 다듬어 드릴게요.`;
  }
  return "";
}

// 모바일 lib/feedback-slot-ui.ts: [미션 제목, 문장 틀, 문장 틀 뜻]
const SLOT_COPY: Record<string, [string, string, string]> = {
  ACTION: ["질문에 맞는 행동부터 답해보기", "I usually ____.", "저는 보통 ____해요."],
  CHOICE: ["내 선택부터 답해보기", "I would choose ____.", "저는 ____을 선택할 거예요."],
  GOAL: ["목표부터 답해보기", "My goal is to ____.", "제 목표는 ____하는 거예요."],
  PROBLEM: ["어려운 점부터 답해보기", "One challenge is ____.", "한 가지 어려운 점은 ____예요."],
  OPINION: ["내 생각부터 답해보기", "I think ____.", "저는 ____라고 생각해요."],
  PLAN: ["실행 계획 붙여보기", "To reach this goal, I plan to ____.", "이 목표를 이루기 위해 ____할 계획이에요."],
  SOLUTION: ["해결 방법 붙여보기", "To handle this, I ____.", "이 문제를 해결하려고 저는 ____해요."],
  ADVANTAGE: ["좋은 점 붙여보기", "One advantage is ____.", "한 가지 좋은 점은 ____예요."],
  DISADVANTAGE: ["반대쪽도 붙여보기", "One drawback is ____.", "한 가지 아쉬운 점은 ____예요."],
  BEFORE_STATE: ["예전 모습 붙여보기", "I used to ____.", "예전에는 ____하곤 했어요."],
  NOW_STATE: ["지금 모습도 붙여보기", "Now, I ____.", "지금은 ____해요."],
  CHANGE_CAUSE: ["바뀐 계기 붙여보기", "This changed because ____.", "이렇게 바뀐 이유는 ____이기 때문이에요."],
  ADDITIONAL_ACTION: ["다른 행동 하나 더 붙여보기", "I also ____.", "저는 또 ____해요."],
  SPECIFIC_TIME: ["언제인지 붙여보기", "I usually do this ____.", "저는 보통 ____에 이 일을 해요."],
  PLACE: ["어디에서인지 붙여보기", "I do this at ____.", "저는 ____에서 이 일을 해요."],
  REASON: ["이유 붙여보기", "I do this because ____.", "저는 ____해서 이렇게 해요."],
  DETAIL: ["구체적인 정보 붙여보기", "More specifically, ____.", "더 구체적으로 말하면, ____예요."],
  EXAMPLE: ["예시 하나 붙여보기", "For example, ____.", "예를 들면, ____예요."],
  FEELING: ["느낌 붙여보기", "I feel ____.", "저는 ____한 기분이 들어요."],
  RESULT: ["그 결과 붙여보기", "As a result, ____.", "그 결과, ____해요."]
};

export interface Coach {
  title: string;
  focus: string;
  focusType: string;
  targetSlot: string;
  why: string;
  before: string;
  after: string;
  instruction: string;
  skeletonEn: string;
  skeletonKo: string;
  phrases: Phrase[];
  successCheck: string;
  focusCorrections: LanguageCorrection[];
  otherCorrections: LanguageCorrection[];
  deferredNote: string;
  /** 교정 미션은 학습자 화면에서 문장 틀·표현을 숨긴다 */
  isDirectCorrection: boolean;
  /** 고칠 문장 → 고친 문장을 답 자리에 비교해 보이는 미션인지 */
  isComparison: boolean;
}

function coachOf(raw: Json, rewriteChallenge: string, loopHeadline: string): Coach | null {
  const focusType = text(raw.focusType).toUpperCase();
  const targetSlot = text(raw.targetSlot).toUpperCase();
  const all = corrections(raw.languageCorrections);
  const suggested = phrases(raw.suggestedPhrases);
  const before = text(raw.before);
  const after = text(raw.after);
  const focus = text(raw.focus);
  const why = text(raw.why);
  const instruction = text(raw.instruction);
  const skeletonEn = text(raw.skeletonEn);
  const hasContent = [focus, why, before, after, instruction, skeletonEn].some(Boolean) || all.length || suggested.length;
  if (!hasContent && !rewriteChallenge) return null;

  const isDirectCorrection = DIRECT_CORRECTION_TYPES.includes(focusType);
  const slot = SLOT_COPY[targetSlot];
  const split = splitCorrections(all, focusType);
  return {
    title: slot?.[0] || focus || loopHeadline || "오늘은 이것 하나만 적용해 볼게요.",
    focus,
    focusType,
    targetSlot,
    why,
    before,
    after,
    instruction: instruction || rewriteChallenge,
    skeletonEn: skeletonEn || (isDirectCorrection ? "" : (slot?.[1] ?? "")),
    skeletonKo: text(raw.skeletonKo) || (isDirectCorrection ? "" : (slot?.[2] ?? "")),
    phrases: suggested,
    successCheck: text(raw.successCheck),
    focusCorrections: split.focus,
    otherCorrections: split.other,
    deferredNote: deferredNote(raw, focusType, all.length),
    isDirectCorrection,
    isComparison: Boolean(before && after) && (!focusType || isDirectCorrection)
  };
}

export interface Enrichment {
  focus: string;
  why: string;
  instruction: string;
  skeletonEn: string;
  skeletonKo: string;
  phrases: Phrase[];
}

function enrichmentOf(value: unknown): Enrichment | null {
  const raw = asObject(value);
  if (!raw) return null;
  const enrichment = {
    focus: text(raw.focus),
    why: text(raw.why),
    instruction: text(raw.instruction),
    skeletonEn: text(raw.skeletonEn),
    skeletonKo: text(raw.skeletonKo),
    phrases: phrases(raw.suggestedPhrases)
  };
  return Object.values(enrichment).some((item) => item.length > 0) ? enrichment : null;
}

export interface Refinement {
  expression: string;
  meaningKo: string;
  guidance: string;
  example: string;
  exampleKo: string;
  meta: string[];
  /** 학습자 화면이 이 표현을 거른 이유. 보였으면 빈 문자열 */
  hiddenReason: string;
}

const PLACEHOLDER = /\[[^[\]\r\n]{1,24}\]/;

function comparable(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function refinementsOf(value: unknown, answer: string, revisedAnswer: string): Refinement[] {
  const seen = new Set<string>();
  const learner = comparable(answer);
  const revised = comparable(revisedAnswer);
  return asArray(value).flatMap((raw) => {
    const item = asObject(raw);
    const expression = text(item?.expression);
    if (!item || !expression) return [];
    const meaningKo = text(item.meaningKo);
    const guidance = text(item.guidanceKo) || text(item.guidance);
    const example = text(item.exampleEn) || text(item.example);
    const key = comparable(expression);
    let hiddenReason = "";
    if (item.displayable === false) hiddenReason = "표시 안 함 처리";
    else if ([expression, meaningKo, guidance, example].some((part) => PLACEHOLDER.test(part))) hiddenReason = "자리표시자 남음";
    else if (!key || seen.has(key)) hiddenReason = "중복";
    else if (learner.includes(key) || revised.includes(key)) hiddenReason = "답에 이미 있음";
    seen.add(key);

    const meta = [
      ["종류", text(item.type)],
      ["출처", text(item.source)],
      ["뜻 유형", text(item.meaningType)],
      ["예문 출처", text(item.exampleSource)],
      ["품질", [...textList(item.quality), ...textList(item.qualityFlags)].join(", ")]
    ]
      .filter(([, detail]) => detail)
      .map(([label, detail]) => `${label}: ${detail}`);
    return [{ expression, meaningKo, guidance, example, exampleKo: text(item.exampleKo), meta, hiddenReason }];
  });
}

export function deriveReviewFeedback(attempt: SessionAttempt) {
  const visible = asObject(attempt.visibleFeedback);
  const payload = asObject(attempt.feedbackPayload);
  const merged = merge(visible, payload);
  const coachRaw = merge(asObject(visible?.coachMove), asObject(payload?.coachMove));
  const completionRaw = merge(asObject(visible?.completion), asObject(payload?.completion));
  const loop = asObject(payload?.loop);

  const state = text(visible?.state);
  const revisedAnswer = text(payload?.revisedAnswer ?? payload?.correctedAnswer);
  const hasCompletion = Object.keys(completionRaw).length > 0;
  const coach = coachOf(coachRaw, text(payload?.rewriteChallenge), text(loop?.headline));
  const ready =
    state === "READY_TO_FINISH" ||
    payload?.loopComplete === true ||
    loop?.nextAction === "finish" ||
    loop?.status === "READY_TO_FINISH" ||
    // 상태가 남지 않은 옛 기록은 내용으로 가른다
    (!state && hasCompletion && !coach);
  const rewrite = !ready && (state === "NEEDS_REWRITE" || Boolean(coach));

  const visibleStrength = text(visible?.strength);
  const previous = asObject(attempt.previousMissionResult) ?? asObject(merged.previousMissionResult);
  const practice = asObject(payload?.savedExpressionPractice);

  return {
    hasData: Boolean(visible || payload),
    fromPayloadOnly: !visible && Boolean(payload),
    legacy: merged.legacy === true,
    ready,
    rewrite,
    answerKo: text(attempt.answerKo) || text(merged.answerKo),
    revisedAnswer,
    strengths: visibleStrength ? [visibleStrength] : textList(payload?.strengths),
    previous: previous ? (previous as unknown as PreviousMissionResult) : null,
    coach,
    completion: {
      headline: text(completionRaw.headline),
      improvedPoint: text(completionRaw.improvedPoint),
      message: text(payload?.completionMessage),
      encouragement: text(completionRaw.encouragement),
      nextTinyGoal: text(completionRaw.nextTinyGoal),
      minorTips: corrections(completionRaw.minorTips)
    },
    enrichment: enrichmentOf(completionRaw.enrichment),
    refinements: refinementsOf(merged.refinementExpressions, attempt.answerText, revisedAnswer),
    modelAnswer: text(merged.modelAnswer),
    modelAnswerKo: text(merged.modelAnswerKo),
    summary: text(payload?.summary),
    scaffoldTier: typeof payload?.scaffoldTier === "number" ? payload.scaffoldTier : null,
    softCompletable: payload?.softCompletable === true,
    practicedExpressions: asArray(practice?.expressions)
      .map((item) => text(asObject(item)?.expression))
      .filter(Boolean)
  };
}

export type ReviewFeedback = ReturnType<typeof deriveReviewFeedback>;
