import { memo } from "react";
import Lobby3dCanvas, { type Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import { type Store, type CameraDistance } from "./types";
import { useStore } from "./store";

/**
 * 3D 화면. 로비 화면이 말풍선·안내 같은 화면 글 때문에 다시 그려질 때, 받는 값이 같으면 3D 장면 전체를 다시 그리지 않는다
 * (3D 장면을 다시 그리는 데 개발 빌드에서 40~55ms가 걸려, 그때마다 프레임이 끊겼다).
 */
export const LobbyCanvas = memo(function LobbyCanvas({ cameraDistance, ...props }: Omit<Lobby3dCanvasProps, "viewWidth"> & {
  cameraDistance: Store<CameraDistance>;
}) {
  const { viewWidth, editViewWidth } = useStore(cameraDistance);
  return <Lobby3dCanvas {...props} viewWidth={props.edit ? editViewWidth ?? viewWidth : viewWidth} />;
});
