import { getLearningHabitGuide, type LearningTag } from "@/lib/learning-habit-guides";

const expectedTitles = {
  ARTICLE: "관사(a·an·the) 쓰기",
  VERB_TENSE: "동사 시제 맞추기",
  VERB_FORM: "동사 형태 맞추기",
  SUBJECT_VERB_AGREEMENT: "주어·동사 수일치",
  NOUN_NUMBER: "명사 단수·복수 쓰기",
  PREPOSITION: "전치사 쓰기",
  WORD_ORDER: "문장 어순 맞추기",
  SENTENCE_CORE: "주어·동사 문장 뼈대",
  CLAUSE_LINK: "접속사·문장 연결",
  WORD_CHOICE: "뜻에 맞는 단어 선택",
  COLLOCATION: "어울리는 표현(연어) 쓰기",
  IDIOMATIC_PHRASING: "자연스러운 일상 표현",
  REASON_SUPPORT: "내 생각에 이유 붙이기",
  SPECIFIC_DETAIL: "구체적인 예시·장면 덧붙이기",
  TASK_REQUIREMENT: "질문이 물은 부분에 답하기"
} satisfies Record<LearningTag, string>;

it.each(Object.entries(expectedTitles))("%s에는 지정된 제목과 판단 기준, 대비 예문이 있다", (tag, expectedTitle) => {
  const guide = getLearningHabitGuide(tag);
  expect(guide.title).toBe(expectedTitle);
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
