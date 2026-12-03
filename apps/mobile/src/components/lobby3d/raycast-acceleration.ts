import * as THREE from "three";
import { CENTER, MeshBVH, acceleratedRaycast } from "three-mesh-bvh";

// 누르기 판정 가속. three.js의 기본 광선 판정은 메시의 삼각형을 하나씩 보아서, 삼각형이 많은 메시는 휴대폰(Hermes)에서
// 한 번에 수십 ms가 걸린다. 메시 모양에 가속 구조(BVH)를 한 번 만들어 두고 그 메시의 광선 판정을 가속 판정으로 바꾼다.
// 맞는 물체·자리·거리 순서는 기본 판정과 같다. 모양(삼각형 순서)은 바꾸지 않는다(indirect).
// 모프 타깃이 있는 모양은 가속 구조가 움직인 모양을 따르지 못하므로 그대로 둔다.
// 가속 구조는 만드는 데 드는 시간(휴대폰에서 건물 하나에 수 초)을 줄이려고 CENTER 나누기·큰 잎(16)으로 가볍게 만들고,
// 모양(geometry)에 붙여 둔다. 마을을 나가도 버리지 않는다: 가속 구조는 모양 안쪽 좌표라서 마을 배치(시드·계정)가 바뀌어
// 메시가 놓이는 자리가 달라져도(세계 행렬이 바뀌어도) 그대로 맞고, 다시 들어올 때 다시 만들지 않는다.

type BvhGeometry = THREE.BufferGeometry & { boundsTree?: MeshBVH };

/** 가속 구조 설정: 가운데 나누기(SAH보다 훨씬 빨리 만든다) + 잎마다 삼각형 16개까지. */
const BVH_OPTIONS = { indirect: true, strategy: CENTER, targetLeafSize: 16 } as const;

/** mesh의 광선 판정을 가속한다(모양에 가속 구조가 없으면 만든다). 가속하지 못하면 기본 판정을 그대로 둔다. */
export function accelerateRaycast(mesh: THREE.Mesh): void {
  const geometry = mesh.geometry as BvhGeometry | undefined;
  if (!geometry || !geometry.getAttribute("position")) return;
  if (geometry.morphAttributes && Object.keys(geometry.morphAttributes).length > 0) return;
  try {
    geometry.boundsTree ??= new MeshBVH(geometry, BVH_OPTIONS);
    mesh.raycast = acceleratedRaycast as typeof mesh.raycast;
  } catch (error) {
    console.warn("[lobby3d] 누르기 판정 가속 구조를 만들지 못했습니다", error);
  }
}

/** accelerateRaycast로 만든 가속 구조를 버리고 기본 판정으로 되돌린다(모양을 아주 버릴 때만 쓴다. 마을을 나갈 때는 부르지 않는다). */
export function releaseRaycast(mesh: THREE.Mesh): void {
  const geometry = mesh.geometry as BvhGeometry | undefined;
  if (geometry?.boundsTree) delete geometry.boundsTree;
  if (mesh.raycast === (acceleratedRaycast as unknown) || mesh.raycast === boxRaycast) delete (mesh as { raycast?: unknown }).raycast;
}

const inverse = new THREE.Matrix4();
const localRay = new THREE.Ray();
const localHit = new THREE.Vector3();
const worldHit = new THREE.Vector3();

/** 메시 모양의 경계 상자(모양 안쪽 좌표)를 세계 행렬로 놓은 상자 하나와 광선을 견주는 가벼운 판정. 맞은 자리는 상자 표면이다. */
function boxRaycast(this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]): void {
  const geometry = this.geometry;
  if (!geometry) return;
  if (geometry.boundingBox === null) geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box || box.isEmpty()) return;
  inverse.copy(this.matrixWorld).invert();
  localRay.copy(raycaster.ray).applyMatrix4(inverse);
  if (localRay.intersectBox(box, localHit) === null) return;
  worldHit.copy(localHit).applyMatrix4(this.matrixWorld);
  const distance = raycaster.ray.origin.distanceTo(worldHit);
  if (distance < raycaster.near || distance > raycaster.far) return;
  intersects.push({ distance, point: worldHit.clone(), object: this });
}

/**
 * 삼각형이 아주 많은 메시(별도 상세 건물)는 가속 구조를 만들 시간이 길어, 메시 모양의 경계 상자 하나로 누르기를 판정한다.
 * 맞는 물체는 그대로이고 맞은 자리만 상자 표면이다(건물 누르기는 건물 이름·맞은 땅 자리만 쓴다).
 */
export function applyBoxRaycast(mesh: THREE.Mesh): void {
  mesh.raycast = boxRaycast;
}
