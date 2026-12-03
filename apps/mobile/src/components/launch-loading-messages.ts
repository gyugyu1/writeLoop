// 앱을 열 때 로딩바 아래에 보이는 "~하는 중" 문구. 영어 글쓰기·라룹이·3D 방·마을·룹 세계관에서 가볍게 웃기게 쓴다.
// 문구는 모두 "중"으로 끝나게 쓴다(tests/components/launch-loading.test.tsx가 지킨다).
export const launchLoadingMessages = [
  "전치사 in, on, at 가위바위보 하는 중",
  "a랑 the 중에 눈치 보는 중",
  "I am a boy 말고 다른 문장 찾는 중",
  "번역기 손 안 대고 버티는 중",
  "문법 틀려도 당당한 표정 연습하는 중",
  "안 치운 방 급하게 정리하는 중",
  "옷장 문 안 닫혀서 무릎으로 미는 중",
  "라룹이 낮잠 깨워서 출근시키는 중",
  "라룹이 고글 김 서린 거 닦는 중",
  "이웃들한테 영어 잘하는 척 소문내는 중",
  "영어일기 첫 문장만 열 번 고치는 중",
  "오늘치 룹 동전 반짝이게 닦는 중",
  "동사 과거형 급하게 외우는 중",
  "스펠링 살짝 틀려도 눈 감아주는 중",
  "원어민인 척 자연스럽게 입장하는 중",
  "머릿속 영어 회로 예열하는 중",
  "마을 분수대 물 틀어놓는 중",
  "가구들 제자리에 눈치껏 세워두는 중",
  "방바닥 러그 모서리 펴는 중",
  "오늘 쓸 한 줄 핑계거리 찾는 중",
  "멋진 형용사 하나만 챙겨 나오는 중",
  "오늘 하루를 영어로 포장하는 중",
  "영어 사전 먼지 털어내는 중",
  "라룹이 간식 숨긴 데 찾는 중"
] as const;

/** 한 문구를 계속 보여 주다가 바꾸는 간격(ms). 2.2~2.5초 사이 */
export const launchLoadingMessageIntervalMs = 2400;

/** 직전 문구(previous)가 아닌 문구를 풀에서 무작위로 고른다. random은 [0, 1)을 돌려주는 함수(시험에서 바꿔 끼운다) */
export function pickLaunchMessage(previous: string | null, random: () => number = Math.random): string {
  const candidates = launchLoadingMessages.filter((message) => message !== previous);
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[index];
}

// 앱을 켠 동안(세션) 마지막으로 보여 준 문구. 로딩 화면이 다시 열려도 같은 문구가 연달아 나오지 않게 한다.
let lastShown: string | null = null;

/** 직전에 보여 준 문구(기본은 세션에서 마지막으로 보인 것)와 다른 문구를 골라 마지막으로 보인 문구로 기억한다 */
export function nextLaunchMessage(previous: string | null = lastShown): string {
  const message = pickLaunchMessage(previous);
  lastShown = message;
  return message;
}

export function currentLaunchMessage(): string {
  return lastShown ?? nextLaunchMessage();
}

/** 시험에서 세션 기억을 비운다 */
export function resetLaunchMessageHistory() {
  lastShown = null;
}
