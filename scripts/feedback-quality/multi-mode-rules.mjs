// 문답·일기·지금 영어로·코치·회고 응답의 구조 규칙. LLM을 부르지 않고 응답 객체만 검사한다.
import { KNOWN_TARGET_SLOTS, containsHangul, isNonBlank } from "./rules.mjs";

export const MODES = ["qa", "diary", "now", "coach", "reflection"];

export const LEARNING_TAG_CODES = [
  "ARTICLE", "VERB_TENSE", "VERB_FORM", "SUBJECT_VERB_AGREEMENT", "NOUN_NUMBER", "PREPOSITION",
  "WORD_ORDER", "SENTENCE_CORE", "CLAUSE_LINK", "WORD_CHOICE", "COLLOCATION", "IDIOMATIC_PHRASING",
  "REASON_SUPPORT", "SPECIFIC_DETAIL", "TASK_REQUIREMENT"
];
export const DIARY_BANDS = [
  "DIARY_TOO_SHORT", "DIARY_NOT_ENGLISH", "DIARY_GRAMMAR_BLOCKING",
  "DIARY_FLOW_THIN", "DIARY_CLEAR_BASIC", "DIARY_NATURAL_COMPLETE"
];
// ACTION·REASON처럼 영어 낱말과 겹치는 슬롯 이름은 영어 예문에도 대문자로는 거의 안 나와 함께 막는다.
const INTERNAL_CODES = [
  ...LEARNING_TAG_CODES, ...DIARY_BANDS, ...KNOWN_TARGET_SLOTS,
  "LANGUAGE_FIX", "TASK_RESET", "GRAMMAR_BLOCKING", "GRAMMAR_LOCAL", "SENTENCE_FORM", "NATURAL_ALTERNATIVE"
];
const INTERNAL_CODE_PATTERN = new RegExp(`(?<![A-Za-z0-9_])(${INTERNAL_CODES.join("|")})(?![A-Za-z0-9_])`);

// 일기에서 고친 낱말을 이유에 쓰면 안 되는 종류. 낱말 선택·자연스러움은 뜻 설명이 필요하다.
const DIARY_NO_REVEAL_KINDS = ["GRAMMAR", "SENTENCE_FORM", "FLOW"];

// 합쇼체: 받침 ㅂ 글자 + 니다/니까(합니다, 입니다, 습니까), 또는 십시오. "아니다"는 걸리지 않는다.
export function hasFormalTone(text) {
  const value = String(text ?? "");
  if (value.includes("십시오")) return true;
  for (const match of value.matchAll(/([가-힣])니[다까]/g)) {
    if ((match[1].charCodeAt(0) - 0xac00) % 28 === 17) return true;
  }
  return false;
}

export function findInternalCode(text) {
  return String(text ?? "").match(INTERNAL_CODE_PATTERN)?.[1] ?? null;
}

const englishWords = text => (String(text ?? "").match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? [])
  .map(word => word.toLowerCase());

// 고친 문장에 새로 생긴 낱말 중 이유 설명에 그대로 나온 것.
export function revealedAnswerWords(original, revised, reason) {
  const before = new Set(englishWords(original));
  const inReason = new Set(englishWords(reason));
  return [...new Set(englishWords(revised))].filter(word => !before.has(word) && inReason.has(word));
}

const foldText = text => String(text ?? "")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
const comparable = text => foldText(text).toLowerCase().replace(/[.!?]+$/, "");
const list = value => Array.isArray(value) ? value : [];
const length = value => [...String(value ?? "")].length;

function collector() {
  const failures = [];
  const fail = (code, message) => failures.push({ code, message });
  // 학습자에게 보이는 한국어 칸. 번역·뜻풀이는 영어 문장의 말투를 따르므로 tone:false로 말투 검사를 뺀다.
  const korean = (path, value, { tone = true } = {}) => {
    if (!isNonBlank(value)) return;
    if (tone && hasFormalTone(value)) fail("formal_tone", `${path} must use 해요체: ${value}`);
    const code = findInternalCode(value);
    if (code) fail("internal_code", `${path} exposes internal code ${code}`);
  };
  const required = (path, value) => {
    if (!isNonBlank(value)) fail("missing_field", `${path} is required`);
  };
  const maxLength = (path, value, max) => {
    if (length(value) > max) fail("too_long", `${path} is longer than ${max}`);
  };
  const reason = (path, original, revised, value) => {
    const words = revealedAnswerWords(original, revised, value);
    if (words.length) fail("answer_revealed", `${path} reveals the answer word(s): ${words.join(", ")}`);
  };
  return { failures, fail, korean, required, maxLength, reason };
}

function checkQa(response, context, check) {
  const coachMove = response?.coachMove ?? {};
  for (const key of ["focus", "why", "instruction"]) check.korean(`coachMove.${key}`, coachMove[key]);
  // 3번째 이후 도움 단계(scaffoldTier 3+)에서는 정답 낱말을 알려줄 수 있다.
  const mayReveal = (context.scaffoldTier ?? 1) >= 3;
  list(coachMove.languageCorrections).forEach((item, index) => {
    const path = `coachMove.languageCorrections[${index}]`;
    check.korean(`${path}.label`, item?.label);
    check.korean(`${path}.reason`, item?.reason);
    if (!mayReveal) check.reason(`${path}.reason`, item?.before, item?.after, item?.reason);
  });
  list(response?.completion?.minorTips).forEach((item, index) =>
    check.korean(`completion.minorTips[${index}].reason`, item?.reason));
}

function checkDiary(response, context, check) {
  const { expect = {} } = context;
  const band = response?.diaryAnswerBand;
  const fixPoints = list(response?.fixPoints);
  const ideas = list(response?.rewriteIdeas);
  const mission = response?.nextDiaryMission ?? {};

  if (!DIARY_BANDS.includes(band)) check.fail("unknown_band", `diaryAnswerBand is unknown: ${band}`);
  else if (expect.bands && !expect.bands.includes(band)) {
    check.fail("unexpected_band", `diaryAnswerBand ${band} is not in ${expect.bands.join(", ")}`);
  }
  check.required("summaryKo", response?.summaryKo);
  check.required("nextDiaryMission.instructionKo", mission.instructionKo);
  check.korean("summaryKo", response?.summaryKo);
  list(response?.strengths).forEach((value, index) => check.korean(`strengths[${index}]`, value));
  check.korean("nextDiaryMission.titleKo", mission.titleKo);
  check.korean("nextDiaryMission.instructionKo", mission.instructionKo);

  const maxIdeas = band === "DIARY_NATURAL_COMPLETE" ? 1 : 2;
  if (fixPoints.length > 3) check.fail("too_many_fix_points", `fixPoints has ${fixPoints.length} items`);
  if (ideas.length > maxIdeas) check.fail("too_many_ideas", `rewriteIdeas has ${ideas.length} items`);
  if (expect.minFixPoints != null && fixPoints.length < expect.minFixPoints) {
    check.fail("too_few_fix_points", `fixPoints needs at least ${expect.minFixPoints}`);
  }
  if (expect.maxFixPoints != null && fixPoints.length > expect.maxFixPoints) {
    check.fail("too_many_fix_points", `fixPoints allows at most ${expect.maxFixPoints}`);
  }
  if (expect.minRewriteIdeas != null && ideas.length < expect.minRewriteIdeas) {
    check.fail("too_few_ideas", `rewriteIdeas needs at least ${expect.minRewriteIdeas}`);
  }
  if (expect.requiresStarter && !isNonBlank(mission.starterEn)) {
    check.fail("missing_field", "nextDiaryMission.starterEn is required");
  }

  const source = foldText(context.source);
  fixPoints.forEach((point, index) => {
    const path = `fixPoints[${index}]`;
    const original = foldText(point?.originalText);
    if (!original || !source.includes(original)) {
      check.fail("ungrounded_original", `${path}.originalText is not in the learner's entry`);
    }
    if (original === foldText(point?.revisedText)) check.fail("unchanged_fix", `${path} changes nothing`);
    check.korean(`${path}.title`, point?.title);
    check.korean(`${path}.reasonKo`, point?.reasonKo);
    if (DIARY_NO_REVEAL_KINDS.includes(point?.kind)) {
      check.reason(`${path}.reasonKo`, point?.originalText, point?.revisedText, point?.reasonKo);
    }
  });
  ideas.forEach((idea, index) => {
    check.korean(`rewriteIdeas[${index}].title`, idea?.title);
    check.korean(`rewriteIdeas[${index}].noteKo`, idea?.noteKo);
  });
  list(response?.diaryExpressions).forEach((item, index) => {
    check.korean(`diaryExpressions[${index}].meaningKo`, item?.meaningKo, { tone: false });
    check.korean(`diaryExpressions[${index}].usageTipKo`, item?.usageTipKo);
  });
}

function checkNow(response, context, check) {
  const { expect = {} } = context;
  const caps = {
    headlineKo: 70, praiseKo: 120, suggestionEn: 180, suggestionTranslationKo: 140, suggestionKo: 120,
    nextQuestionKo: 120, expression: 80, expressionMeaningKo: 100, expressionExampleEn: 160
  };
  for (const [key, max] of Object.entries(caps)) check.maxLength(key, response?.[key], max);
  check.required("headlineKo", response?.headlineKo);
  for (const key of ["headlineKo", "praiseKo", "suggestionKo", "nextQuestionKo"]) check.korean(key, response?.[key]);
  for (const key of ["suggestionTranslationKo", "expressionMeaningKo"]) {
    check.korean(key, response?.[key], { tone: false });
  }

  const kind = response?.suggestionKind || "NONE";
  const suggestion = String(response?.suggestionEn ?? "").trim();
  if (!["NONE", "FIX", "NATURAL_ALTERNATIVE"].includes(kind)) {
    check.fail("unknown_suggestion_kind", `suggestionKind is unknown: ${kind}`);
  } else if (kind === "NONE") {
    if (suggestion || isNonBlank(response?.suggestionTranslationKo) || isNonBlank(response?.suggestionKo)) {
      check.fail("suggestion_mismatch", "suggestion fields must be empty without a suggestionKind");
    }
  } else if (!suggestion || comparable(suggestion) === comparable(context.text)) {
    check.fail("suggestion_mismatch", `${kind} needs a suggestionEn different from the original`);
  }
  if (expect.suggestionKinds && !expect.suggestionKinds.includes(kind)) {
    check.fail("unexpected_suggestion_kind", `suggestionKind ${kind} is not in ${expect.suggestionKinds.join(", ")}`);
  }
  const trio = ["expression", "expressionMeaningKo", "expressionExampleEn"].filter(key => isNonBlank(response?.[key]));
  if (trio.length !== 0 && trio.length !== 3) {
    check.fail("partial_expression", "expression, meaning and example must all be filled or all empty");
  }
}

function checkCoach(response, context, check) {
  check.required("coachReply", response?.coachReply);
  check.korean("coachReply", response?.coachReply);
  if (isNonBlank(response?.coachReply) && !containsHangul(response.coachReply)) {
    check.fail("not_korean", "coachReply must be Korean");
  }
  const expressions = list(response?.expressions);
  if (expressions.length < 1 || expressions.length > 5) {
    check.fail("expression_count", `expressions must have 1 to 5 items, got ${expressions.length}`);
  }
  expressions.forEach((item, index) => {
    const path = `expressions[${index}]`;
    for (const key of ["expression", "meaningKo", "usageTip", "example"]) check.required(`${path}.${key}`, item?.[key]);
    check.korean(`${path}.meaningKo`, item?.meaningKo, { tone: false });
    check.korean(`${path}.usageTip`, item?.usageTip);
  });
}

function checkReflection(response, context, check) {
  const { expect = {} } = context;
  const caps = {
    headlineKo: 32, summaryKo: 260, patternKo: 120, gentleCorrectionKo: 180, nextActionKo: 140,
    nextActionExampleEn: 160, closingKo: 90
  };
  for (const [key, max] of Object.entries(caps)) check.maxLength(key, response?.[key], max);
  for (const key of Object.keys(caps)) {
    if (key.endsWith("Ko")) check.korean(key, response?.[key]);
  }
  check.required("headlineKo", response?.headlineKo);
  check.required("summaryKo", response?.summaryKo);

  const highlights = list(response?.highlightsKo);
  const maxHighlights = Math.min(3, expect.maxHighlights ?? 3);
  if (highlights.length < 1 || highlights.length > maxHighlights) {
    check.fail("highlight_count", `highlightsKo must have 1 to ${maxHighlights} items, got ${highlights.length}`);
  }
  highlights.forEach((value, index) => {
    check.maxLength(`highlightsKo[${index}]`, value, 90);
    check.korean(`highlightsKo[${index}]`, value);
  });
  if ((expect.requiresPattern === false || context.entryCount < 2) && isNonBlank(response?.patternKo)) {
    check.fail("unexpected_pattern", "patternKo needs at least two entries");
  }
  const expressions = list(response?.expressions);
  if (expressions.length > 3) check.fail("expression_count", `expressions has ${expressions.length} items`);
  expressions.forEach((item, index) => {
    check.required(`expressions[${index}].expression`, item?.expression);
    check.korean(`expressions[${index}].meaningKo`, item?.meaningKo, { tone: false });
    check.korean(`expressions[${index}].usageTip`, item?.usageTip);
  });
}

const MODE_CHECKS = { qa: checkQa, diary: checkDiary, now: checkNow, coach: checkCoach, reflection: checkReflection };

export function checkModeResponse(mode, response, context = {}) {
  if (!MODE_CHECKS[mode]) throw new Error(`unknown mode: ${mode}`);
  const check = collector();
  MODE_CHECKS[mode](response, context, check);
  return check.failures;
}

// 케이스 파일(cases.diary/now/coach/reflection.json)의 형식 검사. 문제 설명 목록을 돌려준다.
export function validateModeCases(mode, cases) {
  if (!Array.isArray(cases) || cases.length === 0) return [`${mode}: cases must be a non-empty array`];
  const errors = [];
  const names = new Set();
  cases.forEach((item, index) => {
    const need = (ok, what) => { if (!ok) errors.push(`${mode}[${index}] ${item?.name ?? ""}: ${what}`); };
    for (const key of ["name", "category", "expectedBehavior", "badBehavior"]) need(isNonBlank(item?.[key]), `${key} is required`);
    need(!names.has(item?.name), "name is duplicated");
    names.add(item?.name);
    const expect = item?.expect;
    need(expect && typeof expect === "object", "expect is required");

    if (mode === "diary") {
      const bandsOk = value => Array.isArray(value?.bands) && value.bands.length > 0
        && value.bands.every(band => DIARY_BANDS.includes(band));
      need(isNonBlank(item.entry?.content) && /^\d{4}-\d{2}-\d{2}$/.test(item.entry?.entryDate ?? ""),
        "entry.content and entry.entryDate are required");
      need(bandsOk(expect), "expect.bands must list known bands");
      for (const rewrite of list(item.rewrites)) {
        need(isNonBlank(rewrite?.content) && bandsOk(rewrite?.expect), "rewrite needs content and expect.bands");
      }
      for (const tag of [...list(item.learnerProfile?.chronicWeakTags), ...list(item.learnerProfile?.recentlyImprovedTags)]) {
        need(LEARNING_TAG_CODES.includes(tag), `unknown learning tag ${tag}`);
      }
    } else if (mode === "now") {
      need(isNonBlank(item.input?.text) && isNonBlank(item.input?.createdAt), "input.text and input.createdAt are required");
      need(list(expect?.suggestionKinds).length > 0
        && expect.suggestionKinds.every(kind => ["NONE", "FIX", "NATURAL_ALTERNATIVE"].includes(kind)),
        "expect.suggestionKinds must list known kinds");
    } else if (mode === "coach") {
      need(isNonBlank(item.input?.promptId) && isNonBlank(item.input?.question)
        && length(item.input?.question) <= 300, "input.promptId and a question of at most 300 chars are required");
      need(["MEANING_LOOKUP", "IDEA_SUPPORT", "WRITING_SUPPORT"].includes(expect?.queryMode), "unknown expect.queryMode");
    } else if (mode === "reflection") {
      const entries = list(item.input?.entries);
      need(/^\d{4}-\d{2}-\d{2}$/.test(item.input?.dateKey ?? ""), "input.dateKey is required");
      need(entries.length >= 1 && entries.length <= 30, "input.entries must have 1 to 30 items");
      need(entries.every(entry => isNonBlank(entry?.text) && isNonBlank(entry?.createdAt)),
        "every entry needs text and createdAt");
      need(Number.isInteger(expect?.maxHighlights), "expect.maxHighlights is required");
    } else {
      need(false, "unknown mode");
    }
  });
  return errors;
}
