import * as THREE from "three";
import { worldCurveActive, worldCurveDrop, worldCurveSlope, sceneCurve, type WorldCurveValue } from "@/lib/lobby3d/world-curve";

// 둥근 지평선의 시야 판정. three는 평평한 자리의 감싸는 공으로 그릴지 정하는데, 곡률로 내려간 먼 건물·나무는 평평한 자리로는
// 화면 위로 벗어나 있어도 실제로는 지평선 위로 보인다(지평선에서 튀어나오듯 깜빡인다). 그래서 메시마다 감싸는 공을
// 곡률로 내린 자리로 옮겨 둔다(Mesh.boundingSphere. three의 시야 판정·투명 정렬이 이 값을 먼저 쓴다. 누르기 판정은 도형의 공을 쓴다).
// 인스턴스·뼈대 메시는 three가 따로 공을 계산하므로 빼고(인스턴스는 InstanceCulling이 곡률을 본다), 직접 공을 둔 물체도 건드리지 않는다.

const OWN = new WeakSet<THREE.Sphere>();
const center = new THREE.Vector3();
const inverse = new THREE.Matrix4();

/** 공 하나를 곡률로 내린 자리로 옮기고, 공 안에서 곡률이 달라지는 만큼 키운다(세계 좌표). */
export function curvedSphere(world: THREE.Sphere, out: THREE.Sphere, c: WorldCurveValue = sceneCurve): THREE.Sphere {
  const r = world.radius;
  const { x, y, z } = world.center;
  const drop = worldCurveDrop(x, z, c);
  const grow = worldCurveSlope(x, z, c) * r + Math.max(c.x, c.y) * r * r;
  out.center.set(x, y - drop, z);
  out.radius = r + grow;
  return out;
}

function eligible(o: THREE.Object3D): o is THREE.Mesh {
  const mesh = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean; boundingSphere?: THREE.Sphere | null };
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh || !mesh.frustumCulled || !mesh.geometry) return false;
  return mesh.boundingSphere === undefined || (mesh.boundingSphere !== null && OWN.has(mesh.boundingSphere));
}

const worldSphere = new THREE.Sphere();
const curved = new THREE.Sphere();

/** 메시 하나의 감싸는 공을 지금 곡률에 맞춘다(곡률이 없으면 평평한 공을 둔다). */
export function updateCurvedBounds(mesh: THREE.Mesh, c: WorldCurveValue = sceneCurve): void {
  const geometry = mesh.geometry;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const base = geometry.boundingSphere;
  if (!base) return;
  const own = mesh as THREE.Mesh & { boundingSphere?: THREE.Sphere };
  let sphere = own.boundingSphere;
  if (!sphere) {
    sphere = new THREE.Sphere();
    OWN.add(sphere);
    own.boundingSphere = sphere;
  }
  if (!worldCurveActive(c)) {
    sphere.copy(base);
    return;
  }

  // 세계 공을 곡률로 옮긴 뒤 메시 좌표로 되돌린다(three가 판정할 때 세계 행렬을 다시 곱한다)
  const scale = mesh.matrixWorld.getMaxScaleOnAxis() || 1;
  worldSphere.copy(base).applyMatrix4(mesh.matrixWorld);
  curvedSphere(worldSphere, curved, c);
  inverse.copy(mesh.matrixWorld).invert();
  center.copy(curved.center).applyMatrix4(inverse);
  sphere.center.copy(center);
  sphere.radius = curved.radius / scale;
}

/** 곡률용으로 둔 공을 뗀다(직접 둔 공은 그대로). */
export function releaseCurvedBounds(o: THREE.Object3D): void {
  const mesh = o as THREE.Object3D & { boundingSphere?: THREE.Sphere | null };
  if (mesh.boundingSphere && OWN.has(mesh.boundingSphere)) delete mesh.boundingSphere;
}

/** 이만큼 프레임마다 곡률이 그대로여도 다시 맞춘다(새로 불러온 건물·움직인 문). */
const REFRESH_FRAMES = 30;

/**
 * 장면의 보이는 메시 감싸는 공을 곡률에 맞춘다. 곡률이 바뀐 프레임(카메라가 움직임)과 REFRESH_FRAMES마다 한 번 돈다.
 * 곡률이 꺼지면(실내) 한 번 장면 전체를 돌아 둔 공을 모두 뗀다(three가 다시 도형의 공을 쓴다. 실내에서 도형이 바뀌어도 어긋나지 않는다).
 */
export class WorldCurveCulling {
  private frames = 0;
  private wasActive = false;

  update(scene: THREE.Object3D, changed: boolean, c: WorldCurveValue = sceneCurve): void {
    const active = worldCurveActive(c);
    this.frames += 1;
    if (!active && !this.wasActive) return;
    if (!changed && this.frames < REFRESH_FRAMES) return;
    this.frames = 0;
    this.wasActive = active;
    if (!active) {
      scene.traverse(releaseCurvedBounds);
      return;
    }
    scene.traverseVisible((o) => {
      if (eligible(o)) updateCurvedBounds(o, c);
    });
  }
}
