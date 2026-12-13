import { getSavedExpressions } from "./api";

let sharedRequest: ReturnType<typeof getSavedExpressions> | null = null;

/** 작성 화면에서 같은 때에 저장 표현을 읽는 곳들('내 표현' 탭, 저장됨 표시)이 요청 하나를 함께 쓴다 */
export function loadSavedExpressions() {
  if (sharedRequest) return sharedRequest;
  const request = getSavedExpressions();
  sharedRequest = request;
  // queueMicrotask는 Jest 가짜 타이머가 가로채므로 프로미스로 비운다
  void Promise.resolve().then(() => {
    sharedRequest = null;
  });
  return request;
}
