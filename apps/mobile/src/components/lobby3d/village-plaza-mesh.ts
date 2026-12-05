import * as THREE from "three";
import { subdivideForCurve } from "@/lib/lobby3d/curve-subdivide";
import { wetHex, type VillageSurfaceState } from "@/lib/lobby3d/village-surface";
import type { VillageLayout } from "@/lib/lobby3d/village";
import { PLAZA_COLORS, PLAZA_CURB, plazaLoop, plazaPavers, type PlazaPoint } from "@/lib/lobby3d/village-plaza";

// 중앙 광장 돌 포장 그리기(모양은 lib/lobby3d/village-plaza). 줄눈 바탕·벽돌·둘레 테두리를 메시 하나(정점 색, 그림 없음)로 짓는다.
// 높이: 흙길(VILLAGE_PATH_Y 0.008) 위에 줄눈 바탕, 그 위에 벽돌·테두리를 띄워 광장에 닿은 흙길 끝을 덮고,
// 라룹이 발밑 그림자(0.01)·밤 바닥 빛(0.03)보다는 아래라 둘 다 광장 위에 보인다.
// 둥근 지평선(world-curve)에 맞게 가로로 긴 변은 잘게 나누고(PLAZA_CURVE_EDGE), 비에 젖으면 흙길처럼 조금 깊은 톤이다.
// 안개·곡률·가림 디더는 전역 셰이더 조각이 그대로 적용한다. 누르기 대상이 아니다(땅 누르기는 굽은 땅 계산으로 한다).

/** 줄눈 바탕 높이와 벽돌·테두리 높이(칸). */
export const PLAZA_BASE_Y = 0.0086;
export const PLAZA_TOP_Y = 0.0093;
/** 둥근 지평선에서 판 가로 변 최대 길이(칸). 흙길과 같다. */
const PLAZA_CURVE_EDGE = 1.5;

export interface VillagePlazaMesh {
  mesh: THREE.Mesh;
  material: THREE.MeshLambertMaterial;
  setSurface(surface: VillageSurfaceState): void;
  dispose(): void;
}

/** 0~1 고른 값(자리로 정하는 해시). 테두리 돌 밝기를 조금씩 흔든다. */
function jitter(i: number): number {
  const h = Math.imul(i ^ 0x5bd1e995, 2654435761) >>> 0;
  return (h % 1000) / 1000;
}

/** 광장 포장 도형(위치·정점 색). 테스트가 꼭짓점·높이를 바로 본다. */
export function buildPlazaGeometry(layout: Pick<VillageLayout, "plaza" | "fountain" | "townHall">): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const color = new THREE.Color();
  const pushVertex = (x: number, y: number, z: number, c: THREE.Color) => {
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  // 줄눈 바탕: 테두리 안쪽 둥근 사각형을 가운데 점에서 부채꼴로 채운다(위 +y를 보게)
  const [x0, z0, x1, z1] = layout.plaza.rect;
  const inner = plazaLoop(layout, PLAZA_CURB);
  color.setHex(PLAZA_COLORS.mortar);
  const center = pushVertex((x0 + x1) / 2, PLAZA_BASE_Y, (z0 + z1) / 2, color);
  const ring = inner.map(([x, z]) => pushVertex(x, PLAZA_BASE_Y, z, color));
  ring.forEach((a, i) => index.push(center, ring[(i + 1) % ring.length], a));
  // 벽돌: 한 장에 네 꼭짓점
  for (const paver of plazaPavers(layout)) {
    const [bx0, bz0, bx1, bz1] = paver.rect;
    color.setHex(PLAZA_COLORS[paver.tone][paver.shade]);
    const a = pushVertex(bx0, PLAZA_TOP_Y, bz0, color);
    const b = pushVertex(bx1, PLAZA_TOP_Y, bz0, color);
    const c = pushVertex(bx1, PLAZA_TOP_Y, bz1, color);
    const d = pushVertex(bx0, PLAZA_TOP_Y, bz1, color);
    index.push(a, d, b, b, d, c);
  }
  // 둘레 테두리: 바깥 고리와 안쪽 고리 사이 띠. 마디마다 돌 밝기를 조금씩 바꾼다
  const outer: readonly PlazaPoint[] = plazaLoop(layout, 0);
  const curb = new THREE.Color(PLAZA_COLORS.curb);
  for (let i = 0; i < outer.length; i += 1) {
    const j = (i + 1) % outer.length;
    color.copy(curb).multiplyScalar(0.92 + jitter(i) * 0.16);
    const a = pushVertex(outer[i][0], PLAZA_TOP_Y, outer[i][1], color);
    const b = pushVertex(outer[j][0], PLAZA_TOP_Y, outer[j][1], color);
    const c = pushVertex(inner[j][0], PLAZA_TOP_Y, inner[j][1], color);
    const d = pushVertex(inner[i][0], PLAZA_TOP_Y, inner[i][1], color);
    // 고리는 위에서 보아 x→z 차례(시계 방향)로 돈다. 위(+y)를 보는 면이 되게 감는다
    index.push(a, c, b, a, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const curved = subdivideForCurve(geometry, PLAZA_CURVE_EDGE);
  if (curved !== geometry) geometry.dispose();
  return curved;
}

/** 중앙 광장 돌 포장 메시. 마을 땅(VillageNature) 묶음에 넣는다. */
export function buildVillagePlaza(layout: Pick<VillageLayout, "plaza" | "fountain" | "townHall">): VillagePlazaMesh {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(buildPlazaGeometry(layout), material);
  mesh.name = "village-plaza";
  mesh.raycast = () => {};
  let wet: boolean | null = null;
  return {
    mesh,
    material,
    setSurface(surface) {
      if (wet === surface.isWet) return;
      wet = surface.isWet;
      // 젖은 날은 흙길과 같은 깊은 톤(재질 색만 바꿔 셰이더를 다시 짓지 않는다). 눈이 와도 흙길처럼 돌 색 그대로다
      material.color.setHex(wetHex(0xffffff, surface.isWet));
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    }
  };
}
