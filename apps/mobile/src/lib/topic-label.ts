const HANGUL = /[가-힣]/;

// 질문 주제 이름 중 화면에 보일 것만 돌려준다.
// 주제가 영어 내부 분류명(Intro Goals - Goals and Habits 등)이면 보이지 않도록 빈 문자열을 돌려주고, 한글 이름만 그대로 보인다.
export function getVisibleTopicLabel(topic: string | null | undefined) {
  const trimmed = topic?.trim() ?? "";
  return HANGUL.test(trimmed) ? trimmed : "";
}
