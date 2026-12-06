import { router } from "expo-router";

/** 쌓인 쓰기 화면을 닫고 홈으로 돌아간다. */
export function goToLobby() {
  router.dismissTo("/");
}
