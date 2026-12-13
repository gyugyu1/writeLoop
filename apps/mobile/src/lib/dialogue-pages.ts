// 동물의 숲처럼 긴 NPC 대사를 대화창 한 화면에 잘리지 않는 분량의 페이지로 나눈다.
// 문장 경계를 먼저 지키고, 한 문장이 한도보다 길면 쉼표·절 경계를 우선해 단어 경계에서 자른다(연결어·관사·전치사 끝은 피한다).
// 한국어 번역은 영어 문장 단위로 맞추고 문장 중간(어절 경계 포함)에서는 자르지 않는다.

/** 여러 문장을 합치거나 긴 문장을 나눌 때의 한도(두 줄 남짓). */
export const DIALOGUE_PAGE_MAX_CHARS = 60;
/** 한 문장은 세 줄까지 온전히 보여 준다. */
const SINGLE_SENTENCE_MAX_CHARS = 95;

export interface DialoguePage {
  en: string;
  /** 이 페이지에 맞춘 한국어 번역. 번역이 없으면 null */
  ko: string | null;
}

/** 문장 끝(. ? ! …)과 뒤따르는 닫는 따옴표·괄호까지를 한 문장으로 자른다. */
function sentencesOf(text: string): string[] {
  const found = text.match(/[^.!?…。]+(?:[.!?…。]+["'”’)\]]*)?/g) ?? [];
  return found.map((sentence) => sentence.trim()).filter(Boolean);
}

/** 페이지 끝에 두면 말이 뚝 끊기는 단어(관사·전치사·접속사·소유격·조동사 등). 뒤에 문장 부호가 붙으면 해당하지 않는다 */
const DANGLING_WORDS = new Set(("a an the of to in on at for from with without by about into onto over under between through as than like " +
  "and or but nor so because if when while where whether until since though although that which who whose what how " +
  "my your his her its our their this these those some any no every each very such too just " +
  "i i'm i've i'll it's that's there's we they he she is am are was were be been will would can could should may might must " +
  "do does did has have had not don't can't won't isn't").split(" "));
/** 이 단어 앞은 새 절·구가 시작해 끊기 자연스럽다 */
const PHRASE_STARTERS = new Set(("and or but so because if when while where until since though although that which who " +
  "to of in on at for from with without about into over under through as than like before after").split(" "));

const bare = (word: string) => word.toLowerCase().replace(/’/g, "'").replace(/^["'“‘([]+/, "");

/** word 뒤(next 앞)에서 페이지를 넘길 때의 어색함. 쉼표 절 경계 < 새 구 앞 < 단어 사이 < 연결어 끝(되도록 피한다) */
function breakPenalty(word: string, next: string): number {
  if (/[,;:—–-]["'”’)\]]*$/.test(word)) return 0;
  if (DANGLING_WORDS.has(bare(word))) return 100;
  return PHRASE_STARTERS.has(bare(next)) ? 2 : 6;
}

/**
 * 한도보다 긴 한 문장을 단어 경계에서 한도 이하의 조각으로 자른다.
 * 조각 수·끊는 자리의 어색함·너무 짧은 조각의 합이 가장 작은 나눔을 고른다(동적 계획법).
 */
function chunksOfLongSentence(sentence: string, max: number): string[] {
  // 긴 대시는 앞 단어에 붙이고 그 뒤를 경계로 둔다. 원문 위치로 길이와 조각을 구해 공백 유무를 지킨다.
  const words: { text: string; start: number; end: number }[] = [];
  for (const match of sentence.matchAll(/[^ —–]+[—–]*|[—–]+/g)) {
    const word = match[0];
    let offset = match.index;
    // 단어 하나가 한도보다 길면 글자 단위로 자른다.
    const parts = word.length > max ? (word.match(new RegExp(`.{1,${max}}`, "gsu")) ?? [word]) : [word];
    for (const text of parts) {
      words.push({ text, start: offset, end: offset + text.length });
      offset += text.length;
    }
  }
  const cost = [0];
  const start = [0];
  for (let end = 1; end <= words.length; end += 1) {
    const last = words[end - 1];
    const penalty = end < words.length ? breakPenalty(last.text, words[end].text) : 0;
    cost[end] = Infinity;
    for (let from = end - 1; from >= 0; from -= 1) {
      const length = last.end - words[from].start;
      if (length > max && from < end - 1) break;
      const short = Math.max(0, max - length) / max;
      const total = cost[from] + 10 + 8 * short * short + penalty;
      if (total < cost[end]) { cost[end] = total; start[end] = from; }
    }
  }
  const chunks: string[] = [];
  for (let end = words.length; end > 0; end = start[end]) {
    chunks.unshift(sentence.slice(words[start[end]].start, words[end - 1].end));
  }
  return chunks;
}

/** 긴 문장의 첫 조각을 앞 페이지에 붙여도 되는 짧은 감탄·인사("Oh!", "Hi there!")의 글자 수 */
const SHORT_LEAD_CHARS = 15;

/** 영어 페이지 한 장과, 그 페이지에 걸친 영어 문장 번호의 처음·끝 */
interface EnPage {
  en: string;
  first: number;
  last: number;
}

function layoutPages(flat: string, max: number): EnPage[] {
  const pages: EnPage[] = [];
  const singleMax = max === DIALOGUE_PAGE_MAX_CHARS ? SINGLE_SENTENCE_MAX_CHARS : max;
  sentencesOf(flat).forEach((sentence, number) => {
    const units = sentence.length > singleMax ? chunksOfLongSentence(sentence, max) : [sentence];
    units.forEach((unit, index) => {
      const page = pages[pages.length - 1];
      // 문장 경계 우선: 긴 문장의 첫 조각은 앞 문장 뒤에 붙이지 않고 새 페이지에서 시작한다
      const startsLong = units.length > 1 && index === 0 && page !== undefined && page.en.length > SHORT_LEAD_CHARS;
      if (page && !startsLong && `${page.en} ${unit}`.length <= max) {
        page.en = `${page.en} ${unit}`;
        page.last = number;
      } else pages.push({ en: unit, first: number, last: number });
    });
  });
  return pages.length ? pages : [{ en: flat, first: 0, last: 0 }];
}

/** 영어 대사를 페이지 배열로 나눈다. 비어 있어도 빈 페이지 하나는 돌려준다. */
export function splitDialoguePages(text: string, max = DIALOGUE_PAGE_MAX_CHARS): string[] {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return [""];
  return layoutPages(flat, max).map((page) => page.en);
}

/** 원문(번역)의 [start, end) 구간. 이어 붙일 때 원문 그대로의 공백·문장 부호를 지키려고 위치로 들고 다닌다. */
type Span = [number, number];

/** 공백을 뺀 글자 수(영어·한국어 분량을 비율로 견줄 때 쓴다) */
function weightOf(text: string): number {
  return Array.from(text.replace(/\s+/g, "")).length;
}

/** 문장 끝(. ? ! …) 경계의 구간들 */
function sentenceSpans(text: string): Span[] {
  const spans: Span[] = [];
  for (const match of text.matchAll(/[^.!?…。]+(?:[.!?…。]+["'”’)\]]*)?/g)) {
    const index = match.index ?? 0;
    if (match[0].trim()) spans.push([index, index + match[0].length]);
  }
  return spans;
}

/** 절로 떼어 보일 수 있는 최소 글자 수(공백 제외). "음,"·"안녕,"·"어머," 같은 짧은 말은 뒤 절에 붙여 둔다 */
const MIN_CLAUSE_CHARS = 6;

/** 쉼표·대시·세미콜론(절 경계) 뒤에서 구간을 더 나눈다. 너무 짧은 절은 혼자 두지 않는다 */
function clauseSpans(text: string, [from, to]: Span): Span[] {
  const spans: Span[] = [];
  let start = from;
  for (const match of text.slice(from, to).matchAll(/[,;—，]+/g)) {
    const end = from + (match.index ?? 0) + match[0].length;
    if (weightOf(text.slice(start, end)) >= MIN_CLAUSE_CHARS && weightOf(text.slice(end, to)) >= MIN_CLAUSE_CHARS) {
      spans.push([start, end]);
      start = end;
    }
  }
  spans.push([start, to]);
  return spans;
}

/**
 * 조각(unitWeights)을 묶음 수(groupWeights.length)만큼 빈 묶음 없는 연속 구간으로 나눈다(조각 수 ≥ 묶음 수).
 * 경계마다 '조각 누적 분량 비율'과 '묶음 누적 분량 비율'의 차이 합이 가장 작은 나눔을 고른다(동적 계획법).
 * 돌려주는 값은 각 묶음의 끝 조각 번호(다음 묶음의 시작)다.
 */
function bestBoundaries(unitWeights: number[], groupWeights: number[]): number[] {
  const m = unitWeights.length;
  const n = groupWeights.length;
  const cumulative = (weights: number[]) => {
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    const sums = [0];
    for (const weight of weights) sums.push(sums[sums.length - 1] + weight);
    return sums.map((sum) => sum / total);
  };
  const unitCum = cumulative(unitWeights);
  const groupCum = cumulative(groupWeights);
  // cost[k][j]: 앞 k묶음에 앞 j조각을 나눴을 때의 최소 오차, from[k][j]: 그때 k번째 묶음의 시작 조각
  const cost = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(Infinity));
  const from = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(-1));
  cost[0][0] = 0;
  for (let k = 1; k <= n; k += 1) {
    for (let j = 0; j <= m; j += 1) {
      const edge = k < n ? Math.abs(unitCum[j] - groupCum[k]) : j === m ? 0 : Infinity;
      if (edge === Infinity) continue;
      for (let i = 0; i < j; i += 1) {
        const total = cost[k - 1][i] + edge;
        if (total < cost[k][j]) { cost[k][j] = total; from[k][j] = i; }
      }
    }
  }
  const ends: number[] = new Array(n).fill(m);
  let j = m;
  for (let k = n; k >= 1; k -= 1) {
    ends[k - 1] = j;
    j = from[k][j];
  }
  return ends;
}

/**
 * 영어 문장마다 그 문장에 해당하는 번역 구간을 정한다. 번역 문장은 쪼개지 않는 것이 기본이다.
 * - 문장 수가 같으면 1:1.
 * - 번역 문장이 더 많으면 분량 비율에 가장 가깝게 영어 문장마다 번역 문장을 하나 이상 묶는다.
 * - 번역 문장이 더 적으면 번역 문장 하나가 이어진 영어 문장 여럿을 맡는다. 그 번역 문장에 절 경계(쉼표 등)가 충분하면
 *   절 단위로 나눠 맡기고, 아니면 맡은 영어 문장마다 번역 문장 전체를 보인다.
 */
function translationSpans(translation: string, enSentences: string[]): Span[] {
  const koSpans = sentenceSpans(translation);
  const enWeights = enSentences.map(weightOf);
  const koWeights = koSpans.map(([a, b]) => weightOf(translation.slice(a, b)));
  if (koSpans.length === enSentences.length) return koSpans;
  if (koSpans.length > enSentences.length) {
    const ends = bestBoundaries(koWeights, enWeights);
    return ends.map((end, index): Span => [koSpans[index === 0 ? 0 : ends[index - 1]][0], koSpans[end - 1][1]]);
  }
  const ends = bestBoundaries(enWeights, koWeights);
  return koSpans.flatMap((span, index): Span[] => {
    const covered = enWeights.slice(index === 0 ? 0 : ends[index - 1], ends[index]);
    const clauses = covered.length > 1 ? clauseSpans(translation, span) : [span];
    if (clauses.length < covered.length) return covered.map(() => span);
    const cuts = bestBoundaries(clauses.map(([a, b]) => weightOf(translation.slice(a, b))), covered);
    return cuts.map((end, k): Span => [clauses[k === 0 ? 0 : cuts[k - 1]][0], clauses[end - 1][1]]);
  });
}

/**
 * 영어 대사와 한국어 번역을 같은 페이지로 나눠 페이지마다 그 페이지의 영어 문장에 해당하는 번역만 붙인다.
 * 긴 영어 문장 하나가 여러 페이지로 잘리면 그 문장의 번역 전체를 각 페이지에 보인다: 한국어는 어순이 달라
 * 중간에서 자르면 엉뚱한 말이 붙고 뒤 문장 번역이 앞으로 밀린다.
 */
export function paginateDialogue(en: string, ko: string | null | undefined, max = DIALOGUE_PAGE_MAX_CHARS): DialoguePage[] {
  const translation = ko?.replace(/\s+/g, " ").trim() || null;
  const flat = en.replace(/\s+/g, " ").trim();
  if (!translation) return splitDialoguePages(en, max).map((page) => ({ en: page, ko: null }));
  const enSentences = sentencesOf(flat);
  const pages = flat ? layoutPages(flat, max) : [{ en: "", first: 0, last: 0 }];
  if (pages.length === 1 || enSentences.length === 0 || sentenceSpans(translation).length === 0) {
    return pages.map((page) => ({ en: page.en, ko: translation }));
  }
  const spans = translationSpans(translation, enSentences);
  return pages.map((page) => ({ en: page.en, ko: translation.slice(spans[page.first][0], spans[page.last][1]).trim() }));
}
