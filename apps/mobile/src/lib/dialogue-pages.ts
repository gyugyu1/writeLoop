// 동물의 숲처럼 긴 NPC 대사를 대화창 한 화면에 잘리지 않는 분량의 페이지로 나눈다.
// 문장 경계를 먼저 지키고, 한 문장이 한도보다 길면 쉼표·공백(단어) 경계에서 자른다.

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

/** 한도보다 긴 한 문장을 쉼표·공백 경계에서 한도 이하의 조각으로 자른다. */
function chunksOfLongSentence(sentence: string, max: number): string[] {
  const chunks: string[] = [];
  let words: string[] = [];
  const flush = (list: string[]) => {
    if (list.length) chunks.push(list.join(" "));
  };
  for (const word of sentence.split(" ")) {
    // 단어 하나가 한도보다 길면 글자 단위로 자른다
    const pieces = word.length > max ? (word.match(new RegExp(`.{1,${max}}`, "gsu")) ?? [word]) : [word];
    for (const piece of pieces) {
      if (words.length && [...words, piece].join(" ").length > max) {
        // 뒤쪽 절반 안에 쉼표 같은 쉼 자리가 있으면 거기서 끊고 나머지는 다음 조각으로 넘긴다
        let cut = words.length;
        for (let i = words.length - 1; i >= Math.floor(words.length / 2) && i >= 0; i -= 1) {
          if (/[,;:—–-]$/.test(words[i]) && i < words.length - 1) { cut = i + 1; break; }
        }
        flush(words.slice(0, cut));
        words = words.slice(cut);
      }
      words.push(piece);
    }
  }
  flush(words);
  return chunks;
}

/** 영어 대사를 페이지 배열로 나눈다. 비어 있어도 빈 페이지 하나는 돌려준다. */
export function splitDialoguePages(text: string, max = DIALOGUE_PAGE_MAX_CHARS): string[] {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return [""];
  const units = sentencesOf(flat).flatMap((sentence) => (sentence.length > max ? chunksOfLongSentence(sentence, max) : [sentence]));
  const pages: string[] = [];
  for (const unit of units) {
    const last = pages.length - 1;
    if (last >= 0 && `${pages[last]} ${unit}`.length <= max) pages[last] = `${pages[last]} ${unit}`;
    else pages.push(unit);
  }
  return pages.length ? pages : [flat];
}

/**
 * 영어 대사와 한국어 번역을 같은 페이지로 나눈다. 영어·한국어 문장 수가 같고 영어 문장이 한도 안이면
 * 영어 페이지가 품은 문장에 맞춰 번역도 나눠 짝을 맞추고, 아니면 번역 전체를 모든 페이지에 붙인다(읽히기만 하면 되는 대비책).
 */
export function paginateDialogue(en: string, ko: string | null | undefined, max = DIALOGUE_PAGE_MAX_CHARS): DialoguePage[] {
  const translation = ko?.replace(/\s+/g, " ").trim() || null;
  const enPages = splitDialoguePages(en, max);
  if (!translation) return enPages.map((page) => ({ en: page, ko: null }));
  if (enPages.length === 1) return [{ en: enPages[0], ko: translation }];
  const enSentences = sentencesOf(en.replace(/\s+/g, " ").trim());
  const koSentences = sentencesOf(translation);
  const paired = enSentences.length === koSentences.length && enSentences.every((sentence) => sentence.length <= max);
  if (!paired) return enPages.map((page) => ({ en: page, ko: translation }));
  const pages: DialoguePage[] = [];
  enSentences.forEach((sentence, index) => {
    const last = pages.length - 1;
    if (last >= 0 && `${pages[last].en} ${sentence}`.length <= max) {
      pages[last] = { en: `${pages[last].en} ${sentence}`, ko: `${pages[last].ko} ${koSentences[index]}` };
    } else {
      pages.push({ en: sentence, ko: koSentences[index] });
    }
  });
  return pages;
}
