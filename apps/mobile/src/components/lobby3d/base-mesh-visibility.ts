import type * as THREE from "three";

// 플레이어 기본 메시(기본 착장·얼굴 부위)를 잠시 숨기는 일. 옷(hide)과 외모 부품이 함께 쓴다.
// 여럿이 같은 메시를 숨기면 하나라도 숨기는 동안 숨는다(한쪽이 되돌려도 다른 쪽이 숨긴 것은 그대로다).

const HIDE_COUNTS = new WeakMap<THREE.Object3D, number>();

/** 메시들을 숨기고, 되돌리는 함수를 돌려준다. */
export function hideObjects(objects: readonly THREE.Object3D[]): () => void {
  for (const object of objects) {
    HIDE_COUNTS.set(object, (HIDE_COUNTS.get(object) ?? 0) + 1);
    object.visible = false;
  }
  return () => {
    for (const object of objects) {
      const left = (HIDE_COUNTS.get(object) ?? 1) - 1;
      HIDE_COUNTS.set(object, left);
      if (left <= 0) object.visible = true;
    }
  };
}
