// 완료 화면에서 처음 답과 마지막 답을 낱말 단위로 비교한다.

export type AnswerDiffSegment = {
  text: string;
  changed: boolean;
};

export type AnswerComparison = {
  initialSegments: AnswerDiffSegment[];
  finalSegments: AnswerDiffSegment[];
};

function normalizeAnswerForComparison(value?: string | null) {
  return (value?.trim() ?? "").replace(/\s+/g, " ");
}

function splitAnswerTokens(value: string) {
  return normalizeAnswerForComparison(value).split(/\s+/).filter(Boolean);
}

function buildDiffSegments(initialTokens: string[], finalTokens: string[]): AnswerComparison {
  const lcsTable = Array.from({ length: initialTokens.length + 1 }, () =>
    Array(finalTokens.length + 1).fill(0) as number[]
  );

  for (let initialIndex = initialTokens.length - 1; initialIndex >= 0; initialIndex -= 1) {
    for (let finalIndex = finalTokens.length - 1; finalIndex >= 0; finalIndex -= 1) {
      lcsTable[initialIndex][finalIndex] =
        initialTokens[initialIndex] === finalTokens[finalIndex]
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
      initialTokens[initialIndex] === finalTokens[finalIndex]
    ) {
      initialSegments.push({ text: initialTokens[initialIndex], changed: false });
      finalSegments.push({ text: finalTokens[finalIndex], changed: false });
      initialIndex += 1;
      finalIndex += 1;
      continue;
    }

    if (
      initialIndex < initialTokens.length &&
      (finalIndex >= finalTokens.length ||
        lcsTable[initialIndex + 1][finalIndex] >= lcsTable[initialIndex][finalIndex + 1])
    ) {
      initialSegments.push({ text: initialTokens[initialIndex], changed: true });
      initialIndex += 1;
      continue;
    }

    if (finalIndex < finalTokens.length) {
      finalSegments.push({ text: finalTokens[finalIndex], changed: true });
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
