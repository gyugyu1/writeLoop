import type * as THREE from "three";
import { placementKey, type FurniturePlacement } from "@/lib/lobby3d/furniture-layout";
import { placeWallShadow, setStowed } from "./world";

/** 고른 가구를 띄우는 높이와 벽 가구를 벽에서 내미는 거리(칸), 출렁이는 폭(칸)과 한 번 오르내리는 시간(초). */
export const LIFT_HEIGHT = 0.6;
const LIFT_OUT = 0.35;
const BOB_AMPLITUDE = 0.06;
const BOB_SECONDS = 1.5;

/** 띄운 가구 하나: 띄우기 전 자리와 벽 가구인지. 매 프레임 이 자리에서 띄우고 출렁인다. */
export interface LiftedObject {
  object: THREE.Object3D;
  base: { x: number; y: number; z: number; rotY: number };
  wall: boolean;
}

/**
 * 가구(대체 모양과 가구 묶음)와 바닥 그림자를 placements 자리로 옮긴다. 편집 모드에서 방을 다시 만들지 않고 가구만 옮길 때 쓴다.
 * 의자는 '들어가기' 때 빼는 기준 자리도 옮긴다(매 프레임 그 자리에서 뺀다).
 * lifted 가구(의자는 책상을 따라)는 제자리에 두고 목록으로 돌려준다. 띄우기와 출렁임은 매 프레임 liftObjects가 한다.
 */
export function poseFurniture(scene: THREE.Object3D, placements: FurniturePlacement[], lifted: string | null = null): LiftedObject[] {
  const raised: LiftedObject[] = [];
  const byKey = new Map(placements.map((p) => [placementKey(p), p]));
  scene.traverse((o) => {
    const of = o.userData.furnitureOf as string | undefined;
    const shadowOf = o.userData.shadowOf as string | undefined;
    if (of === undefined && shadowOf === undefined) return;
    const place = byKey.get((of ?? shadowOf) as string);
    // 배치에 없는 가구(보관함)는 숨기고, 다시 놓이면 보인다
    if (!place) {
      if (!o.userData.stowed) setStowed(o, true);
      return;
    }
    if (o.userData.stowed) setStowed(o, false);
    if (of) {
      o.position.set(place.x, place.y, place.z);
      o.rotation.y = place.rotY;
      // 받침 가구를 띄우면 위의 소품도 함께 뜬다
      if (lifted !== null && (place.item === lifted || place.parent === lifted)) {
        raised.push({ object: o, base: { x: place.x, y: place.y, z: place.z, rotY: place.rotY }, wall: place.mount === "wall" });
      }
      if (place.companion) o.userData.chairBase = { x: place.x, z: place.z };
    } else if (o.userData.shadowWall) {
      placeWallShadow(o, place);
    } else {
      o.position.set(place.x, 0.006, place.z);
      o.rotation.set(-Math.PI / 2, place.rotY, 0, "YXZ");
    }
  });
  return raised;
}

/** 띄운 가구를 띄우고 출렁이게 한다. 바닥 가구는 위로, 벽 가구는 방 안쪽(앞면이 보는 쪽)으로 내민다. 의자의 x·z는 매 프레임 의자 빼기가 정한다. */
export function liftObjects(list: LiftedObject[], seconds: number, windowLift: { x: number; y: number; z: number }) {
  const bob = Math.sin((seconds / BOB_SECONDS) * Math.PI * 2) * BOB_AMPLITUDE;
  windowLift.x = 0;
  windowLift.y = 0;
  windowLift.z = 0;
  for (const { object, base, wall } of list) {
    const out = wall ? LIFT_OUT : 0;
    const offset = { x: Math.sin(base.rotY) * out, y: (wall ? 0 : LIFT_HEIGHT) + bob, z: Math.cos(base.rotY) * out };
    object.position.set(base.x + offset.x, base.y + offset.y, base.z + offset.z);
    // 창문이 뜨면 창밖 장면도 같은 만큼 옮긴다(lobby3d-furniture)
    if (object.userData.view) Object.assign(windowLift, offset);
  }
}
