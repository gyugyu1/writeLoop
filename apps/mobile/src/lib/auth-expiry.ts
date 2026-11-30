// 로그인 만료 알림. api(lib/api.ts)가 인증이 끝난 것을 알게 되면(토큰 갱신 거절, 로그인 상태 확인 401, 토큰 없이 로그인이
// 필요한 쓰기를 하려 함) 알리고, 세션(lib/session.tsx)이 듣고 사용자를 비워 쓰기 화면이 로그인 화면으로 보내게 한다.
// api와 세션이 서로를 부르지 않게 따로 둔다.

const listeners = new Set<() => void>();

/** 로그인 만료를 듣는다. 돌려준 함수를 부르면 그만 듣는다 */
export function onAuthSessionExpired(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyAuthSessionExpired() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // 듣는 쪽의 오류가 요청 처리를 막지 않게 한다
    }
  });
}

// ---------- 로그인 세대 ----------
// 로그인·로그아웃(만료 포함)할 때마다 올라가는 번호(2026-11-30 사용자 승인). 요청·토큰 갱신·피드백 제출·초안 저장은 시작할
// 때의 세대를 기억하고, 끝났을 때 세대가 바뀌었으면(그사이 계정이 바뀜) 토큰 저장·삭제, 만료 알림, 다시 보내기, 이어 쓰기
// 상태·초안·차수 기록 저장을 하지 않는다. 같은 로그인 안에서 토큰만 갱신하면 세대는 그대로다.

let authGeneration = 0;

export function currentAuthGeneration() {
  return authGeneration;
}

/** 로그인(새 토큰 묶음을 받음)·로그아웃·만료 때 부른다 */
export function advanceAuthGeneration() {
  authGeneration += 1;
}
