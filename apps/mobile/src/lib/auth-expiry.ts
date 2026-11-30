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
