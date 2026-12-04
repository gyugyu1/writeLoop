import { useEffect, useState, type MutableRefObject } from "react";
import { Text } from "react-native";
import { LobbySim, type ActionType } from "@/lib/lobby3d/engine";
import { styles } from "./styles";
import { ACTION_LABELS } from "./constants";

/**
 * 초당 프레임 수와 지금 동작(개발용 표시). 3D 화면이 1초마다 알리는 초당 프레임 수와, 화면이 sim을 읽을 때 알리는 동작을 받아
 * 이 글만 다시 그린다(로비 화면 전체를 다시 그리면 그때마다 프레임이 끊겼다).
 */
export function FpsText({
  fpsListener,
  actionListener,
  sim
}: {
  fpsListener: MutableRefObject<((fps: number) => void) | null>;
  actionListener: MutableRefObject<((type: ActionType | null) => void) | null>;
  sim: LobbySim;
}) {
  const [fps, setFps] = useState<number | null>(null);
  const [action, setAction] = useState<ActionType | null>(() => sim.snapshot(Date.now()).action?.type ?? null);
  useEffect(() => {
    fpsListener.current = (next) => setFps((prev) => (prev === next ? prev : next));
    actionListener.current = (next) => setAction((prev) => (prev === next ? prev : next));
    return () => {
      fpsListener.current = null;
      actionListener.current = null;
    };
  }, [fpsListener, actionListener]);
  return (
    <>
      <Text style={styles.fpsText}>FPS {fps ?? "-"}</Text>
      <Text style={styles.fpsText}>동작: {action ? ACTION_LABELS[action] : "없음"}</Text>
    </>
  );
}
