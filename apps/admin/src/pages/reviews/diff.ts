// 낱말 단위 비교(모바일 lib/answer-diff.ts와 같은 방식). 문장부호는 낱말과 떼어 비교한다.
export interface DiffPart {
  text: string;
  changed: boolean;
}

const TOKEN = /(\s*)([.,!?;:"“”()[\]{}…]|[^\s.,!?;:"“”()[\]{}…]+)/g;
// 비교 표(n×m)가 지나치게 커지는 긴 글은 표시 없이 그대로 보인다.
const MAX_CELLS = 400_000;

function tokens(value: string) {
  return Array.from(value.trim().matchAll(TOKEN), (match) => ({ space: match[1], word: match[2] }));
}

function group(items: { space: string; word: string; changed: boolean }[]): DiffPart[] {
  const parts: DiffPart[] = [];
  for (const { space, word, changed } of items) {
    const last = parts.at(-1);
    if (last && last.changed === changed) {
      last.text += space + word;
      continue;
    }
    // 띄어쓰기는 표시 밖에 둔다
    if (space) {
      if (last && !last.changed) last.text += space;
      else parts.push({ text: space, changed: false });
    }
    const tail = parts.at(-1);
    if (!changed && tail && !tail.changed) tail.text += word;
    else parts.push({ text: word, changed });
  }
  return parts;
}

export function diffWords(before: string, after: string): { before: DiffPart[]; after: DiffPart[] } {
  const a = tokens(before);
  const b = tokens(after);
  if (a.length * b.length > MAX_CELLS) {
    return { before: [{ text: before, changed: false }], after: [{ text: after, changed: false }] };
  }
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] = a[i].word === b[j].word ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const left = a.map((token) => ({ ...token, changed: true }));
  const right = b.map((token) => ({ ...token, changed: true }));
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i].word === b[j].word) {
      left[i].changed = false;
      right[j].changed = false;
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) i += 1;
    else j += 1;
  }
  return { before: group(left), after: group(right) };
}

const WORD = /[^\s.,!?;:"“”()[\]{}…]/;

/** 문장부호를 빼고도 남은 낱말이 있는지. 전체를 갈아 끼운 비교(번역 등)는 칠하지 않는다. */
export function keepsSomeWord(parts: DiffPart[]): boolean {
  return parts.some((part) => !part.changed && WORD.test(part.text));
}
