import { useEffect, useMemo, useState } from "react";
import { VIEW_WIDTH_DEFAULT } from "@/lib/lobby3d/engine";
import { loadLobbyViewWidth } from "@/lib/lobby3d/view-storage";
import { createStore } from "./store";
import { type CameraDistance } from "./types";

export function useLobbyCamera() {
  const cameraDistance = useMemo(() => createStore<CameraDistance>({ viewWidth: VIEW_WIDTH_DEFAULT, editViewWidth: null }), []);

  // 꾸미기 중 위 줄 돋보기의 카메라 거리 판(꾸미기가 아닐 때는 옵션 메뉴 안에 있다)
  const [cameraOpen, setCameraOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadLobbyViewWidth().then((value) => {
      if (!alive) return;
      const current = cameraDistance.get();
      if (current.viewWidth !== value) cameraDistance.set({ ...current, viewWidth: value });
    });
    return () => {
      alive = false;
    };
  }, [cameraDistance]);
  return { cameraDistance, cameraOpen, setCameraOpen };
}
