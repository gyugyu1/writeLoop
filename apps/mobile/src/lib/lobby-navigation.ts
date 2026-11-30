import { router } from "expo-router";

/**
 * 로비(홈)로 돌아간다. 쌓임 아래에 홈이 있으면 그 위 화면을 모두 치우고 그 홈으로 돌아가, 로비가 있던 구역(방·마을·가게)과 자리를 지킨다.
 * 홈이 없을 때만(바로 열었거나 앞 화면을 바꿔 온 경우) 지금 화면을 홈으로 바꾼다.
 * router.replace("/")는 아래에 있던 홈을 두고 새 홈을 하나 더 쌓아, 새 로비가 늘 방에서 시작한다(2026-11-30 수정).
 */
export function goToLobby() {
  router.dismissTo("/");
}
