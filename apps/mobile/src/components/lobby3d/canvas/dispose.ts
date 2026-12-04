import * as THREE from "three";
import type { World } from "./world";

// Three.js 리소스(도형·재질·그림) 해제를 한 곳에 모은다. 장면 부분이 버려질 때 여기서만 정리한다.

/** 메시 하나의 도형·재질·재질 그림을 해제한다(메시가 아니면 아무것도 하지 않는다). */
export function disposeMesh(o: THREE.Object3D) {
  if (o instanceof THREE.Mesh) {
    o.geometry.dispose();
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    materials.forEach((m) => {
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    });
  }
}

/**
 * 방 껍데기·가구·그림자의 GPU 자원을 해제한다. 방 안의 JSX 모델 묶음(keep)은 각자 정리하므로 건드리지 않는다.
 */
export function disposeWorld(world: World, keep: THREE.Object3D) {
  for (const child of world.room.children) {
    if (child !== keep) child.traverse(disposeMesh);
  }
  disposeMesh(world.shadow);
  world.kit.gradient.dispose();
}

/** 편집 격자의 선 도형·재질을 해제한다. */
export function disposeEditGrid(grid: THREE.Object3D) {
  grid.traverse((o) => {
    if (o instanceof THREE.LineSegments) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
}

/** 칠한 칸 묶음의 자식을 모두 해제하고 비운다. */
export function clearMarkGroup(group: THREE.Group) {
  for (const child of [...group.children]) {
    const m = child as THREE.Mesh;
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
    group.remove(m);
  }
}
