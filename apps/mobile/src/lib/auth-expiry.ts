// 로그인 만료 알림. api(lib/api.ts)가 인증이 끝난 것을 알게 되면(토큰 갱신 거절, 로그인 상태 확인 401, 토큰 없이 로그인이
// 필요한 쓰기를 하려 함) 알리고, 세션(lib/session.tsx)이 듣고 사용자를 비워 쓰기 화면이 로그인 화면으로 보내게 한다.
// api와 세션이 서로를 부르지 않게 따로 둔다.

const listeners = new Set<(generation: number) => void>();

/**
 * 로그인 만료를 듣는다. 듣는 쪽은 알림에 붙은 세대(만료로 넘어간 세대)가 지금 세대일 때만 적용한다.
 * 그사이 다른 계정이 로그인했으면 그 알림은 새 세대에 적용하지 않는다. 돌려준 함수를 부르면 그만 듣는다
 */
export function onAuthSessionExpired(listener: (generation: number) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyAuthSessionExpired(generation: number) {
  listeners.forEach((listener) => {
    try {
      listener(generation);
    } catch {
      // 듣는 쪽의 오류가 요청 처리를 막지 않게 한다
    }
  });
}

// ---------- 로그인 세대 ----------
// 로그인·로그아웃(만료 포함)할 때마다 올라가는 번호(2026-11-30 사용자 승인). 요청·토큰 갱신·피드백 제출·초안 저장은 시작할
// 때의 세대를 기억하고, 끝났을 때 세대가 바뀌었으면(그사이 계정이 바뀜) 토큰 저장·삭제, 만료 알림, 다시 보내기, 이어 쓰기
// 상태·초안·차수 기록 저장을 하지 않는다. 같은 로그인 안에서 토큰만 갱신하면 세대는 그대로다.

// 세대마다 취소 신호를 하나 둔다(2026-11-30 사용자 승인). 세대가 올라가면 이전 세대의 신호를 취소해 그 세대에서 시작한
// 요청(api 요청, 토큰 갱신, 다시 보내기)이 모두 끝나게 한다.
let authGeneration = 0;
let authController = new AbortController();

export function currentAuthGeneration() {
  return authGeneration;
}

/** 지금 세대의 취소 신호. 세대가 올라가면 취소된다 */
export function currentAuthSignal() {
  return authController.signal;
}

/** 로그인(새 토큰 묶음을 받음)·로그아웃·만료 때 부른다. 이전 세대의 요청을 모두 취소한다 */
export function advanceAuthGeneration() {
  authGeneration += 1;
  const previous = authController;
  authController = new AbortController();
  previous.abort();
}
