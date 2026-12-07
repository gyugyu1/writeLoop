// 동물의 숲처럼 긴 NPC 대사를 대화창 한 화면에 잘리지 않는 분량의 페이지로 나눈다.
// 문장 경계를 먼저 지키고, 한 문장이 한도보다 길면 쉼표·절 경계를 우선해 단어 경계에서 자른다(연결어·관사·전치사 끝은 피한다).

/** 한 페이지의 영어 글자 수 한도. 대화창 글자 크기 18에서 두 줄 남짓(한 줄 약 33자)이라 머리 줄이 긴 이웃 대화창에서도 잘리지 않는다. */
export const DIALOGUE_PAGE_MAX_CHARS = 60;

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
  // 단어 하나가 한도보다 길면 글자 단위로 자른다
  const words = sentence.split(" ").flatMap((word) => (word.length > max ? (word.match(new RegExp(`.{1,${max}}`, "gsu")) ?? [word]) : [word]));
  const cost = [0];
  const start = [0];
  for (let end = 1; end <= words.length; end += 1) {
    const penalty = end < words.length ? breakPenalty(words[end - 1], words[end]) : 0;
    cost[end] = Infinity;
    let length = -1;
    for (let from = end - 1; from >= 0; from -= 1) {
      length += words[from].length + 1;
      if (length > max && from < end - 1) break;
      const short = Math.max(0, max - length) / max;
      const total = cost[from] + 10 + 8 * short * short + penalty;
      if (total < cost[end]) { cost[end] = total; start[end] = from; }
    }
  }
  const chunks: string[] = [];
  for (let end = words.length; end > 0; end = start[end]) chunks.unshift(words.slice(start[end], end).join(" "));
  return chunks;
}

/** 긴 문장의 첫 조각을 앞 페이지에 붙여도 되는 짧은 감탄·인사("Oh!", "Hi there!")의 글자 수 */
const SHORT_LEAD_CHARS = 15;

/** 영어 대사를 페이지 배열로 나눈다. 비어 있어도 빈 페이지 하나는 돌려준다. */
export function splitDialoguePages(text: string, max = DIALOGUE_PAGE_MAX_CHARS): string[] {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return [""];
  const pages: string[] = [];
  for (const sentence of sentencesOf(flat)) {
    const units = sentence.length > max ? chunksOfLongSentence(sentence, max) : [sentence];
    units.forEach((unit, index) => {
      const last = pages.length - 1;
      // 문장 경계 우선: 긴 문장의 첫 조각은 앞 문장 뒤에 붙이지 않고 새 페이지에서 시작한다
      const startsLong = units.length > 1 && index === 0 && last >= 0 && pages[last].length > SHORT_LEAD_CHARS;
      if (last >= 0 && !startsLong && `${pages[last]} ${unit}`.length <= max) pages[last] = `${pages[last]} ${unit}`;
      else pages.push(unit);
    });
  }
  return pages.length ? pages : [flat];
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

/** 쉼표·대시·세미콜론(절 경계) 뒤에서 구간을 더 나눈다 */
function clauseSpans(text: string, [from, to]: Span): Span[] {
  const spans: Span[] = [];
  let start = from;
  for (const match of text.slice(from, to).matchAll(/[,;—，]+/g)) {
    const end = from + (match.index ?? 0) + match[0].length;
    if (text.slice(start, end).trim() && text.slice(end, to).trim()) {
      spans.push([start, end]);
      start = end;
    }
  }
  spans.push([start, to]);
  return spans;
}

/** 공백이 있는 가장 긴 구간을 가운데에 가장 가까운 단어 경계에서 둘로 나눈다. 나눌 곳이 없으면 null */
function splitLongestAtWord(text: string, spans: Span[]): Span[] | null {
  let best = -1;
  for (let i = 0; i < spans.length; i += 1) {
    const [from, to] = spans[i];
    if (!/\S\s+\S/.test(text.slice(from, to))) continue;
    if (best < 0 || weightOf(text.slice(from, to)) > weightOf(text.slice(spans[best][0], spans[best][1]))) best = i;
  }
  if (best < 0) return null;
  const [from, to] = spans[best];
  const piece = text.slice(from, to);
  // 앞뒤 공백을 뺀 글의 가운데
  const middle = (piece.length - piece.trimStart().length + piece.trimEnd().length) / 2;
  let cut = -1;
  for (const match of piece.matchAll(/\s+/g)) {
    const at = match.index ?? 0;
    if (!piece.slice(0, at).trim() || !piece.slice(at).trim()) continue;
    if (cut < 0 || Math.abs(at - middle) < Math.abs(cut - middle)) cut = at;
  }
  if (cut < 0) return null;
  return [...spans.slice(0, best), [from, from + cut], [from + cut, to], ...spans.slice(best + 1)];
}

/**
 * 번역 조각(unitWeights)을 영어 페이지 수(pageWeights.length)만큼 연속 구간으로 나눈다. 경계마다 '번역 누적 분량 비율'과
 * '영어 페이지 누적 분량 비율'의 차이 합이 가장 작은 나눔을 고른다(동적 계획법). allowEmpty면 빈 묶음도 허용한다.
 * 돌려주는 값은 각 페이지의 끝 조각 번호(다음 페이지의 시작)다.
 */
function bestBoundaries(unitWeights: number[], pageWeights: number[], allowEmpty: boolean): number[] {
  const m = unitWeights.length;
  const n = pageWeights.length;
  const cumulative = (weights: number[]) => {
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    const sums = [0];
    for (const weight of weights) sums.push(sums[sums.length - 1] + weight);
    return sums.map((sum) => sum / total);
  };
  const unitCum = cumulative(unitWeights);
  const pageCum = cumulative(pageWeights);
  // cost[k][j]: 앞 k페이지에 앞 j조각을 나눴을 때의 최소 오차, from[k][j]: 그때 k번째 페이지의 시작 조각
  const cost = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(Infinity));
  const from = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(-1));
  cost[0][0] = 0;
  for (let k = 1; k <= n; k += 1) {
    for (let j = 0; j <= m; j += 1) {
      const edge = k < n ? Math.abs(unitCum[j] - pageCum[k]) : j === m ? 0 : Infinity;
      if (edge === Infinity) continue;
      for (let i = 0; i <= (allowEmpty ? j : j - 1); i += 1) {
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
 * 영어 대사와 한국어 번역을 같은 페이지로 나눠 페이지마다 그 페이지에 맞는 번역만 붙인다.
 * - 영어·한국어 문장 수가 같고 영어 문장이 한도 안이면 문장끼리 그대로 짝을 맞춘다.
 * - 아니면 번역 문장들을 영어 페이지 누적 분량 비율에 가장 가깝게 페이지 수만큼 연속 구간으로 나눈다.
 *   번역 문장이 페이지보다 적으면 쉼표·대시·세미콜론(절) 경계로, 그래도 모자라면 단어 경계로 더 나눈 뒤 맞춘다.
 *   단어 경계도 없을 만큼 짧으면 번역이 없는 페이지(null)가 생길 수 있다.
 */
export function paginateDialogue(en: string, ko: string | null | undefined, max = DIALOGUE_PAGE_MAX_CHARS): DialoguePage[] {
  const translation = ko?.replace(/\s+/g, " ").trim() || null;
  const enPages = splitDialoguePages(en, max);
  if (!translation) return enPages.map((page) => ({ en: page, ko: null }));
  if (enPages.length === 1) return [{ en: enPages[0], ko: translation }];
  const enSentences = sentencesOf(en.replace(/\s+/g, " ").trim());
  let units = sentenceSpans(translation);
  if (enSentences.length === units.length && enSentences.every((sentence) => sentence.length <= max)) {
    // 페이지마다 품은 영어 문장 수만큼 번역 문장을 차례로 붙인다
    let next = 0;
    return enPages.map((page) => {
      const count = sentencesOf(page).length;
      const span: Span = [units[next][0], units[next + count - 1][1]];
      next += count;
      return { en: page, ko: translation.slice(span[0], span[1]).trim() };
    });
  }
  const n = enPages.length;
  if (units.length < n) units = units.flatMap((span) => clauseSpans(translation, span));
  while (units.length < n) {
    const split = splitLongestAtWord(translation, units);
    if (!split) break;
    units = split;
  }
  const ends = bestBoundaries(units.map(([a, b]) => weightOf(translation.slice(a, b))), enPages.map(weightOf), units.length < n);
  return enPages.map((page, index) => {
    const first = index === 0 ? 0 : ends[index - 1];
    const last = ends[index];
    if (last <= first) return { en: page, ko: null };
    return { en: page, ko: translation.slice(units[first][0], units[last - 1][1]).trim() };
  });
}
