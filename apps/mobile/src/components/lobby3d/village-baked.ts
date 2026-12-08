import * as THREE from "three";

// 마을 모델 파일(lobby-village.glb)은 예전 배치(2026-12-05 시청·중앙 광장 개편 전의 village-layout.json)로 구웠다.
// 구운 꼭짓점은 그때의 자리를 세계 좌표로 쓰므로, 앱이 지금 배치(시드 마을·광장)로 옮긴다:
// - 집·가구점·옷집: 묶음(bld-<id>)을 땅 차이만큼 옮긴다(lobby3d-village의 translateBakedBuildings).
// - 벤치 둘: 소품 묶음(props, 바위와 한 메시)의 꼭짓점 가운데 구운 벤치 둘레의 것만 새 자리·방향으로 옮긴다(relocateBakedBenches).
// 모델을 다시 구우면(scripts/lobby3d/build-village.py) 이 값도 그때의 배치로 고친다.

/** 구울 때의 건물 땅 [x0, z0, x1, z1]. */
export const BAKED_VILLAGE_LOTS = {
  home: [33, 7.8, 38, 12],
  furnitureShop: [8, 25, 14, 31],
  clothingShop: [44, 16, 50, 22]
} as const satisfies Record<string, readonly [number, number, number, number]>;

export interface BenchSpot {
  y?: number;
  x: number;
  z: number;
  /** 위에서 본 회전(도). 0이면 가로(x)로 길고 앞(+z)을 보며, 90이면 +x, -90이면 -x를 본다. */
  rot: number;
}

/** 구울 때의 벤치 자리(차례대로 지금 배치의 benches와 짝짓는다). */
export const BAKED_VILLAGE_BENCHES: readonly BenchSpot[] = [
  { x: 32, z: 22.5, rot: 0 },
  { x: 39, z: 22.5, rot: 0 }
];

/** 구운 벤치 꼭짓점을 고르는 둘레(가운데에서 가로·깊이 반폭, 칸). 벤치(1.71 × 0.69를 1.3배)보다 조금 넉넉하고 바위(46, 12)와는 멀다. */
const BENCH_PICK_HALF = { x: 1.6, z: 1.0 } as const;

const relocated = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry>>();

/** 구운 벤치 i의 둘레에 든 점이면 그 벤치 차례, 아니면 -1. */
export function bakedBenchAt(x: number, z: number): number {
  return BAKED_VILLAGE_BENCHES.findIndex((b) => Math.abs(x - b.x) <= BENCH_PICK_HALF.x && Math.abs(z - b.z) <= BENCH_PICK_HALF.z);
}

/**
 * 소품 메시 도형에서 구운 벤치 꼭짓점만 지금 벤치 자리로 옮긴 도형(옮길 것이 없으면 그대로). matrixWorld는 그 메시의 세계 행렬이다.
 * 원본 도형은 불러온 모델과 함께 쓰므로 고치지 않고 복제한다. 같은 원본·같은 자리면 같은 도형을 돌려준다(합친 도형·판정 가속 캐시가 이어진다).
 */
export function relocateBakedBenches(geometry: THREE.BufferGeometry, matrixWorld: THREE.Matrix4, benches: readonly BenchSpot[]): THREE.BufferGeometry {
  const key = `${matrixWorld.elements.join(",")}|${benches.map((b) => `${b.x},${b.z},${b.rot},${b.y ?? 0}`).join(";")}`;
  const bucket = relocated.get(geometry) ?? new Map<string, THREE.BufferGeometry>();
  relocated.set(geometry, bucket);
  const cached = bucket.get(key);
  if (cached) return cached;
  const pos = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const inverse = matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  let out: THREE.BufferGeometry | null = null;
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i).applyMatrix4(matrixWorld);
    const which = bakedBenchAt(v.x, v.z);
    const to = benches[which];
    if (which < 0 || !to) continue;
    const from = BAKED_VILLAGE_BENCHES[which];
    // 구운 자리 그대로면 옮기지 않는다(원본 도형을 그대로 쓴다)
    if (to.x === from.x && to.z === from.z && to.rot === from.rot && !to.y) continue;
    const turn = ((to.rot - from.rot) * Math.PI) / 180;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    if (!out) out = geometry.clone();
    // 위(+y) 축으로 turn만큼 돌린다(three 회전과 같다: +z를 보던 앞이 90°에서 +x를 본다)
    const dx = v.x - from.x;
    const dz = v.z - from.z;
    v.set(to.x + dx * cos + dz * sin, v.y + (to.y ?? 0), to.z - dx * sin + dz * cos).applyMatrix4(inverse);
    out.getAttribute("position").setXYZ(i, v.x, v.y, v.z);
    if (normal) {
      const nx = normal.getX(i);
      const nz = normal.getZ(i);
      out.getAttribute("normal").setXYZ(i, nx * cos + nz * sin, normal.getY(i), -nx * sin + nz * cos);
    }
  }
  const result = out ?? geometry;
  if (out) {
    out.computeBoundingBox();
    out.computeBoundingSphere();
  }
  bucket.set(key, result);
  return result;
}
