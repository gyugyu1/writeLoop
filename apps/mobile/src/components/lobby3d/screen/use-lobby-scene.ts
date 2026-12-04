import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { afterNextPaint, LobbyStartupReady } from "@/components/launch-loading";
import { type LobbyArea } from "@/lib/lobby3d/engine";
import { SCENE_RETRY_DELAY_MS, RETURN_SETTLE_LIMIT_MS } from "./constants";

export function useLobbyScene({ paused, layoutReady, area }: { paused: boolean; layoutReady: boolean; area: LobbyArea }) {
  // 3D 방은 처음 지을 배치가 정해진 뒤 그린다. 정해진 배치를 먼저 적용하고(위 효과) 다음 그리기에서 짓게 해, 기본 배치로 먼저 짓지 않는다
  const [roomReady, setRoomReady] = useState(layoutReady);
  useEffect(() => {
    if (layoutReady) setRoomReady(true);
  }, [layoutReady]);
  // 현재 구역이 보였는지(3D 그림판이 알린다). 그 전에는 준비 표시를 띄우고 이름표·장소 안내·말풍선을 숨긴다. 한 번 보이면 배치를 바꿔 다시 지어도 다시 띄우지 않는다.
  // 다만 3D 그림판이 장면 전체를 새로 지으면(다른 화면에서 돌아와 GL 화면이 새로 생김) 새 장면이 그려질 때까지 다시 띄운다.
  // 그러지 않으면 새 장면을 짓는 몇 초 동안 검은 3D 위에 이름표·말풍선만 떠 있다
  const [sceneStatus, setSceneStatus] = useState<"preparing" | "slow" | "shown">("preparing");
  const [canvasKey, setCanvasKey] = useState(0);
  const roomShown = sceneStatus === "shown";
  // 첫 방은 준비 신호 뒤에도 크림 페이드가 끝나야 HUD를 연다. 이후 GL 재생성은 새 준비 신호만 기다린다.
  const [launchDismissed, setLaunchDismissed] = useState(false);
  const dismissLaunch = useCallback(() => setLaunchDismissed(true), []);
  const showRoomCover = area === "room" && (!roomShown || !launchDismissed);
  const startup = useContext(LobbyStartupReady);
  const villagePreloadStarted = useRef(false);
  useEffect(() => {
    if (!roomShown || !startup?.preloadVillageModels || villagePreloadStarted.current) return;
    const preload = startup.preloadVillageModels;
    return afterNextPaint(() => {
      villagePreloadStarted.current = true;
      preload();
    });
  }, [roomShown, startup]);
  const showRoom = useCallback(() => setSceneStatus("shown"), []);
  const restartScene = useCallback(() => setSceneStatus("preparing"), []);
  // GL 프레임이 멎어도 RN 타이머와 버튼은 동작한다. 느린 기기는 기다리는 동안에도 준비를 마칠 수 있다.
  useEffect(() => {
    if (paused || !roomReady || sceneStatus !== "preparing") return;
    const timer = setTimeout(() => {
      setSceneStatus((status) => status === "preparing" ? "slow" : status);
    }, SCENE_RETRY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [paused, roomReady, sceneStatus, canvasKey]);
  const retryScene = () => {
    restartScene();
    setCanvasKey((key) => key + 1);
  };
  // 꾸미기 '완료'로 나온 뒤 방이 부드럽게 그려질 때까지 띄우는 작은 로딩 표시. 3D 그리기가 settleKey가 바뀐 뒤 부드러운 프레임을 세어 알리고,
  // 알리지 못해도 늦어도 RETURN_SETTLE_LIMIT_MS 뒤에는 내린다. 떠 있는 동안 이름표·장소 안내·말풍선을 숨긴다
  const [returning, setReturning] = useState(false);
  const [settleKey, setSettleKey] = useState(0);
  const returnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleRoom = useCallback(() => {
    if (returnTimer.current) clearTimeout(returnTimer.current);
    returnTimer.current = null;
    setReturning(false);
  }, []);
  const startReturning = () => {
    setReturning(true);
    setSettleKey((key) => key + 1);
    if (returnTimer.current) clearTimeout(returnTimer.current);
    returnTimer.current = setTimeout(settleRoom, RETURN_SETTLE_LIMIT_MS);
  };
  useEffect(
    () => () => {
      if (returnTimer.current) clearTimeout(returnTimer.current);
    },
    []
  );
  return {
    roomReady,
    sceneStatus,
    canvasKey,
    roomShown,
    dismissLaunch,
    showRoomCover,
    showRoom,
    restartScene,
    retryScene,
    returning,
    settleKey,
    settleRoom,
    startReturning
  };
}
