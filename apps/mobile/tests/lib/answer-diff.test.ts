import { buildAnswerComparison, type AnswerDiffSegment } from "@/lib/answer-diff";

function changedTexts(segments: AnswerDiffSegment[]) {
  return segments.filter((segment) => segment.changed).map((segment) => segment.text);
}

describe("buildAnswerComparison", () => {
  it("같은 낱말 뒤에 붙은 문장부호만 달라지면 그 낱말은 바뀐 낱말로 칠하지 않는다", () => {
    const comparison = buildAnswerComparison("I like movies.", "I like movies and books.");

    expect(comparison).not.toBeNull();
    expect(changedTexts(comparison!.initialSegments)).toEqual([]);
    expect(changedTexts(comparison!.finalSegments)).toEqual(["and", "books"]);
  });

  it("문장 끝에 이유를 더하면 더한 낱말만 새 낱말이고 마침표는 그대로다", () => {
    const comparison = buildAnswerComparison(
      "I usually watch YouTube after dinner.",
      "I usually watch YouTube after dinner, because it helps me relax."
    );

    expect(changedTexts(comparison!.initialSegments)).toEqual([]);
    expect(changedTexts(comparison!.finalSegments)).toEqual([",", "because", "it", "helps", "me", "relax"]);
  });

  it("낱말을 바꾸면 지운 낱말과 새 낱말이 칠해진다", () => {
    const comparison = buildAnswerComparison("I go school.", "I go to school by bus.");

    expect(changedTexts(comparison!.initialSegments)).toEqual([]);
    expect(changedTexts(comparison!.finalSegments)).toEqual(["to", "by", "bus"]);
  });

  it("어포스트로피와 하이픈은 낱말 안에 둔다", () => {
    const comparison = buildAnswerComparison("I don't like well-known songs.", "I don't like well-known old songs!");

    expect(changedTexts(comparison!.initialSegments)).toEqual(["."]);
    expect(changedTexts(comparison!.finalSegments)).toEqual(["old", "!"]);
  });

  it("조각을 띄어쓰기 정보대로 이으면 원래 답이 된다", () => {
    const initial = "Hi, I'm Mina. I like movies.";
    const final = "Hi! I'm Mina, and I like movies (a lot).";
    const comparison = buildAnswerComparison(initial, final)!;
    const join = (segments: AnswerDiffSegment[]) =>
      segments.map((segment, index) => (index > 0 && segment.spaceBefore ? " " : "") + segment.text).join("");

    expect(join(comparison.initialSegments)).toBe(initial);
    expect(join(comparison.finalSegments)).toBe(final);
  });

  it("어느 한쪽이 비었거나 띄어쓰기만 다르면 null", () => {
    expect(buildAnswerComparison("", "I like movies.")).toBeNull();
    expect(buildAnswerComparison("I like movies.", null)).toBeNull();
    expect(buildAnswerComparison("I like  movies.", " I like movies. ")).toBeNull();
  });
});
