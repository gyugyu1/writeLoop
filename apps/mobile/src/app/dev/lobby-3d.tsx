import { Redirect } from "expo-router";
import { useContext } from "react";
import LaunchLoading, { LobbyStartupReady } from "@/components/launch-loading";

// 개발용 3D 로비 시험 화면. 운영 빌드에서는 그리지 않고 홈으로 바꿔 보낸다(뒤로 가기 기록을 남기지 않음).
export default function DevLobby3dRoute() {
  const ready = useContext(LobbyStartupReady);
  if (__DEV__) {
    if (!ready) return <LaunchLoading />;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { default: Lobby3dScreen } = require("@/components/lobby3d/lobby3d-screen") as typeof import("@/components/lobby3d/lobby3d-screen");
    return <Lobby3dScreen />;
  }
  return <Redirect href="/" />;
}
