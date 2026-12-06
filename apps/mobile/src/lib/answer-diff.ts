// 완료 화면에서 처음 답과 마지막 답을 낱말 단위로 비교한다.
// 문장부호는 낱말과 떼어 따로 비교한다. 붙여 비교하면 그대로 둔 "movies."와 "movies"가 다른 낱말이 되어
// 고치지 않은 낱말까지 지운 낱말·새 낱말로 칠해진다. 어포스트로피(don't)와 하이픈(well-known)은 낱말 안에 둔다.

export type AnswerDiffSegment = {
  text: string;
  changed: boolean;
  /** 원래 답에서 이 조각 앞에 띄어쓰기가 있었는지. 조각을 이어 그릴 때 쓴다 */
  spaceBefore: boolean;
};

type AnswerToken = { text: string; spaceBefore: boolean };

const TOKEN_PATTERN = /[.,!?;:"“”()[\]{}…]|[^\s.,!?;:"“”()[\]{}…]+/g;

export type AnswerComparison = {
  initialSegments: AnswerDiffSegment[];
  finalSegments: AnswerDiffSegment[];
};

function normalizeAnswerForComparison(value?: string | null) {
  return (value?.trim() ?? "").replace(/\s+/g, " ");
}

function splitAnswerTokens(value: string): AnswerToken[] {
  const normalized = normalizeAnswerForComparison(value);
  return Array.from(normalized.matchAll(TOKEN_PATTERN), (match) => {
    const index = match.index ?? 0;
    return { text: match[0], spaceBefore: index > 0 && normalized[index - 1] === " " };
  });
}

function buildDiffSegments(initialTokens: AnswerToken[], finalTokens: AnswerToken[]): AnswerComparison {
  const lcsTable = Array.from({ length: initialTokens.length + 1 }, () =>
    Array(finalTokens.length + 1).fill(0) as number[]
  );

  for (let initialIndex = initialTokens.length - 1; initialIndex >= 0; initialIndex -= 1) {
    for (let finalIndex = finalTokens.length - 1; finalIndex >= 0; finalIndex -= 1) {
      lcsTable[initialIndex][finalIndex] =
        initialTokens[initialIndex].text === finalTokens[finalIndex].text
          ? lcsTable[initialIndex + 1][finalIndex + 1] + 1
          : Math.max(lcsTable[initialIndex + 1][finalIndex], lcsTable[initialIndex][finalIndex + 1]);
    }
  }

  const initialSegments: AnswerDiffSegment[] = [];
  const finalSegments: AnswerDiffSegment[] = [];
  let initialIndex = 0;
  let finalIndex = 0;

  while (initialIndex < initialTokens.length || finalIndex < finalTokens.length) {
    if (
      initialIndex < initialTokens.length &&
      finalIndex < finalTokens.length &&
      initialTokens[initialIndex].text === finalTokens[finalIndex].text
    ) {
      initialSegments.push({ ...initialTokens[initialIndex], changed: false });
      finalSegments.push({ ...finalTokens[finalIndex], changed: false });
      initialIndex += 1;
      finalIndex += 1;
      continue;
    }

    if (
      initialIndex < initialTokens.length &&
      (finalIndex >= finalTokens.length ||
        lcsTable[initialIndex + 1][finalIndex] >= lcsTable[initialIndex][finalIndex + 1])
    ) {
      initialSegments.push({ ...initialTokens[initialIndex], changed: true });
      initialIndex += 1;
      continue;
    }

    if (finalIndex < finalTokens.length) {
      finalSegments.push({ ...finalTokens[finalIndex], changed: true });
      finalIndex += 1;
    }
  }

  return { initialSegments, finalSegments };
}

/** 두 답이 다르면 낱말 비교 결과를, 어느 한쪽이 비었거나 같으면 null을 돌려준다 */
export function buildAnswerComparison(initialAnswer?: string | null, finalAnswer?: string | null) {
  const normalizedInitial = normalizeAnswerForComparison(initialAnswer);
  const normalizedFinal = normalizeAnswerForComparison(finalAnswer);

  if (!normalizedInitial || !normalizedFinal || normalizedInitial === normalizedFinal) {
    return null;
  }

  return buildDiffSegments(splitAnswerTokens(normalizedInitial), splitAnswerTokens(normalizedFinal));
}
