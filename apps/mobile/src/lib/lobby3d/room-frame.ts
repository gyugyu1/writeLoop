import { useFrame } from "@react-three/fiber/native";

/** 방을 떠나면 이 구독만 해제하고, 콜백이 사용하는 모델·재질·렌더 타깃은 보존한다. */
export function RoomFrame({ update }: { update: Parameters<typeof useFrame>[0] }) {
  useFrame(update);
  return null;
}
