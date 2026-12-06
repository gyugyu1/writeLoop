import * as THREE from "three";
import { CORRIDOR_SLAB_TUCK, type ExitCorridor } from "@/lib/lobby3d/exit-corridor";
import type { PlaceId } from "@/lib/lobby3d/engine";

// 실내 출구 앞 돌출 현관 통로의 3D 발판(exit-corridor). 라룹이 집 입구 발판처럼 바닥 앞끝에서 카메라 쪽으로 튀어나온 나무 발판이고,
// 윗면은 바닥 높이라 걸어 들어가도 발이 뜨거나 묻히지 않는다. 방 쪽 끝은 GLB 바닥 밑으로 조금 들어가 틈이 없다.
// 발판 = 어두운 받침 + 받침보다 조금 높은 널판 여러 장(널판 사이 틈으로 받침이 보인다) + 양옆 낮은 턱.
// 면이 같은 높이로 겹치지 않게 높이를 나눠 번갈아 그려지지 않는다.

/** 발판 두께(윗면에서 아래로). */
export const CORRIDOR_SLAB_THICKNESS = 0.22;
/** 널판 수와 널판 사이 틈. */
const PLANKS = 5;
const PLANK_GAP = 0.025;
/** 받침 윗면이 널판 윗면보다 낮은 정도(널판 틈으로 보인다). */
const BASE_DROP = 0.012;
/** 양옆 턱의 폭·높이(윗면 위로). 걷는 발 영역(몸 반지름 안쪽)에는 닿지 않는다. */
const CURB_WIDTH = 0.07;
const CURB_HEIGHT = 0.05;
/** 널판·턱이 받침 앞·옆면보다 나온 거리(같은 면에서 번갈아 그려지지 않게). */
const NOSE = 0.004;

export interface BuiltExitCorridor {
  group: THREE.Group;
  /** 누르기 판정을 받을 메시(누르면 출구 장소). */
  meshes: THREE.Mesh[];
  dispose(): void;
}

function shade(tone: number, k: number): THREE.Color {
  return new THREE.Color(tone).multiplyScalar(k);
}

/**
 * 통로 발판을 짓는다. offset은 넣을 부모의 세계 자리(가구점·옷집처럼 부모가 오프셋에 놓이면 그 값, 아니면 0)다.
 * place를 주면 모든 메시의 userData.shopPlace에 그 출구 장소를 적는다(누르면 통로 안 서는 자리로 걸어간다).
 */
export function buildExitCorridor(corridor: ExitCorridor, options: { offsetX?: number; offsetZ?: number; place?: PlaceId | null } = {}): BuiltExitCorridor {
  const ox = options.offsetX ?? 0;
  const oz = options.offsetZ ?? 0;
  const { slab, top, tone } = corridor;
  const width = slab.x1 - slab.x0;
  const length = slab.z1 - slab.z0;
  const cx = (slab.x0 + slab.x1) / 2 - ox;
  const cz = (slab.z0 + slab.z1) / 2 - oz;
  const group = new THREE.Group();
  group.name = "exit-corridor";
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const meshes: THREE.Mesh[] = [];
  const box = (w: number, h: number, d: number, color: THREE.Color, x: number, y: number, z: number, name: string) => {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const material = new THREE.MeshLambertMaterial({ color });
    geometries.push(geometry);
    materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    group.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  // 받침: 널판보다 조금 낮은 윗면, 앞쪽 잘린 면이 발판 두께로 보인다
  const baseTop = top - BASE_DROP;
  box(width, CORRIDOR_SLAB_THICKNESS - BASE_DROP, length, shade(tone, 0.62), cx, baseTop - (CORRIDOR_SLAB_THICKNESS - BASE_DROP) / 2, cz, "exit-corridor-base");
  // 널판: 통로 방향(z)으로 길게, 사이 틈
  const plankWidth = (width - PLANK_GAP * (PLANKS + 1)) / PLANKS;
  const plankHeight = 0.05;
  // 널판은 앞끝이 받침보다 NOSE만큼 나와 받침 앞면과 같은 면에 겹치지 않는다
  const plankZ0 = slab.z0 + PLANK_GAP;
  const plankZ1 = slab.z1 + NOSE;
  for (let i = 0; i < PLANKS; i += 1) {
    const x = slab.x0 - ox + PLANK_GAP + plankWidth / 2 + i * (plankWidth + PLANK_GAP);
    // 널판마다 결 색을 조금씩 다르게
    const k = 1 - (0.05 * ((i * 3) % PLANKS)) / (PLANKS - 1);
    box(plankWidth, plankHeight, plankZ1 - plankZ0, shade(tone, k), x, top - plankHeight / 2, (plankZ0 + plankZ1) / 2 - oz, `exit-corridor-plank-${i + 1}`);
  }
  // 양옆 턱: 통로 가장자리를 또렷하게(ㅗ자 통로 밖은 허공이다). GLB 바닥이 끝나는 곳부터, 바깥면·앞면은 받침·널판보다 조금 밖이다
  const curbZ0 = slab.z0 + CORRIDOR_SLAB_TUCK;
  const curbZ1 = slab.z1 + NOSE * 2;
  for (const side of [-1, 1]) {
    const x = cx + side * (width / 2 + NOSE - CURB_WIDTH / 2);
    const name = side < 0 ? "exit-corridor-curb-left" : "exit-corridor-curb-right";
    box(CURB_WIDTH, CURB_HEIGHT + 0.03, curbZ1 - curbZ0, shade(tone, 0.78), x, top + CURB_HEIGHT / 2 - 0.015, (curbZ0 + curbZ1) / 2 - oz, name);
  }
  if (options.place !== undefined) {
    for (const mesh of meshes) (mesh.userData as { shopPlace?: PlaceId | null }).shopPlace = options.place;
  }
  return {
    group,
    meshes,
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    }
  };
}
