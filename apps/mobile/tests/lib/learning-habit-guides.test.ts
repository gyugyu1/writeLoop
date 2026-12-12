import { getLearningHabitGuide, type LearningTag } from "@/lib/learning-habit-guides";

const tags = [
  "ARTICLE", "VERB_TENSE", "VERB_FORM", "SUBJECT_VERB_AGREEMENT", "NOUN_NUMBER",
  "PREPOSITION", "WORD_ORDER", "SENTENCE_CORE", "CLAUSE_LINK", "WORD_CHOICE",
  "COLLOCATION", "IDIOMATIC_PHRASING", "REASON_SUPPORT", "SPECIFIC_DETAIL", "TASK_REQUIREMENT"
] satisfies LearningTag[];

it.each(tags)("%s에는 판단 기준과 대비 예문이 있는 가이드가 있다", (tag) => {
  const guide = getLearningHabitGuide(tag);
  expect(guide.title).toMatch(/^.+ \(.+\)$/);
  expect(guide.summary).toMatch(/요\.$/);
  expect(guide.rules.length).toBeGreaterThanOrEqual(2);
  expect(guide.rules.length).toBeLessThanOrEqual(3);
  expect(guide.examples).toHaveLength(2);
  for (const { wrong, right, note } of guide.examples) {
    expect(wrong).toBeTruthy();
    expect(right).toBeTruthy();
    expect(right).not.toBe(wrong);
    expect(note).toBeTruthy();
  }
  expect(guide.quickTip).toMatch(/요\.$/);
});

it.each(["NEW_TAG", "toString", "__proto__"])("%s에 기본 가이드를 보여 준다", (tag) => {
  expect(getLearningHabitGuide(tag).title).toBe("글 한 번 더 살펴보기");
});
