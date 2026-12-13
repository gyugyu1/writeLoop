// 서버는 지금 영어로 기록을 최근 것부터 120개까지만 내려 준다(GET /api/now-in-english/entries). 전체 누적 개수 필드는 없다.
// 그래서 받은 배열 길이가 이 값에 닿으면 정확한 누적 수가 아니라 '최소 이만큼'이라는 뜻으로 보인다.
export const NOW_IN_ENGLISH_SERVER_LIST_LIMIT = 120;

// 홈 학습 일지에 보일 지금 영어로 기록 수: 120개 이상이면 '120+'처럼 이상(+)을 붙여 전체 수로 오해하지 않게 한다.
export function formatNowInEnglishCount(loadedCount: number) {
  const formatted = loadedCount.toLocaleString("ko-KR");
  return loadedCount >= NOW_IN_ENGLISH_SERVER_LIST_LIMIT ? `${formatted}+` : formatted;
}
