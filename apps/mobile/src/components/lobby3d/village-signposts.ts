import * as THREE from "three";
import { NPC_DIALOGUE_COLORS } from "@/lib/npc-dialogue";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { neighborSignHouse, type NeighborSignId, type NeighborSignSpot } from "@/lib/lobby3d/village";

// 이웃 집 앞 나무 표지판(2026-12-06, 동물의 숲처럼 집 앞에 꽂힌 팻말). GLB 없이 짓는 저폴리 프로시저럴 메시이고,
// 표지판 하나가 꼭짓점 색 메시 하나(64삼각형)다: 땅에 꽂힌 육각 나무 기둥 + 나무 팻말 틀 + 박공 지붕 캡(두 판·삼각판) + 크림색 앞면 명판 +
// 이웃 시그니처 색(NPC_DIALOGUE_COLORS) 띠와 점 + 앞면 글씨 줄 장식 두 줄. 정면은 +Z(카메라 쪽)다.
// 재질은 마을 건물과 같은 램버트(꼭짓점 색) 하나를 다섯 표지판이 함께 쓴다. 누르기는 보이지 않는 넉넉한 상자(pick)가 받는다.
// 마을을 나가면(dispose) 도형·재질을 모두 버린다.

const WOOD = 0xb07a4c;
const WOOD_DARK = 0x7a4b2c;
const CREAM = 0xfff1d6;
const INK = 0x6b4a32;
/** 박공 지붕 기울기(라디안). */
const ROOF_SLOPE = 0.25;

/** 표지판 치수(칸, 기둥 밑이 땅 y = 0). */
export const SIGNPOST = {
  /** 기둥은 팻말 아랫변 조금 위까지 올라가 팻말 안에서 끝난다(팻말 앞면을 뚫고 나오지 않게 팻말 두께보다 가늘다). */
  postHeight: 0.74,
  postRadius: 0.042,
  boardWidth: 0.86,
  boardHeight: 0.5,
  boardDepth: 0.1,
  /** 팻말 가운데 높이. */
  boardY: 0.92,
  /** 누르기 상자(보이지 않음): 가로·높이·깊이. 손가락으로 누르기 쉽게 표지판보다 넉넉하다. */
  pickWidth: 1.3,
  pickHeight: 1.8,
  pickDepth: 1.1
} as const;

/** 누른 표지판(누르기 상자의 userData). */
export interface SignpostPickData {
  villageSign?: NeighborSignId;
}

/** 이미 있는 도형을 비색인으로 바꿔 꼭짓점 색 하나를 칠한다. */
function paint(geometry: THREE.BufferGeometry, hex: number | string): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  g.deleteAttribute("uv");
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < pos.count; i += 1) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** 비색인 도형들(position·normal·color)을 하나로 합치고 원본은 버린다. */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const names = ["position", "normal", "color"] as const;
  const total = parts.reduce((n, g) => n + g.getAttribute("position").count, 0);
  const merged = new THREE.BufferGeometry();
  for (const name of names) {
    const out = new Float32Array(total * 3);
    let at = 0;
    for (const g of parts) {
      const attr = g.getAttribute(name);
      for (let i = 0; i < attr.count; i += 1) out.set([attr.getX(i), attr.getY(i), attr.getZ(i)], (at + i) * 3);
      at += attr.count;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  for (const g of parts) g.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** 표지판 하나의 도형(지역 좌표: 기둥 밑 가운데가 원점, 정면 +Z). accent는 이웃 시그니처 색. */
export function signpostGeometry(accent: string): THREE.BufferGeometry {
  const s = SIGNPOST;
  const front = s.boardDepth / 2;
  const top = s.boardY + s.boardHeight / 2;
  const parts: THREE.BufferGeometry[] = [];
  // 기둥: 옆면만 있는 육각 원기둥(위는 팻말이, 밑은 땅이 가린다) 12삼각형
  parts.push(paint(new THREE.CylinderGeometry(s.postRadius, s.postRadius * 1.15, s.postHeight, 6, 1, true).translate(0, s.postHeight / 2, 0), WOOD_DARK));
  // 팻말 틀(나무 판) 12삼각형
  parts.push(paint(new THREE.BoxGeometry(s.boardWidth, s.boardHeight, s.boardDepth).translate(0, s.boardY, 0), WOOD));
  // 박공 지붕 캡: 꼭대기에서 양쪽으로 비스듬히 내려오는 얇은 판 둘(각 12삼각형). 처마 끝이 팻말 윗변에 닿아 앞면 띠를 가리지 않는다
  const roofHalf = s.boardWidth / 2 + 0.06;
  const rise = roofHalf * Math.tan(ROOF_SLOPE);
  for (const side of [-1, 1] as const) {
    const roof = new THREE.BoxGeometry(roofHalf / Math.cos(ROOF_SLOPE), 0.045, s.boardDepth + 0.08)
      .translate((side * roofHalf) / 2, 0, 0)
      .rotateZ(-side * ROOF_SLOPE)
      .translate(0, top + rise, 0);
    parts.push(paint(roof, WOOD_DARK));
  }
  // 박공 삼각판(지붕 밑 팻말 위의 빈 곳): 앞·뒤 한 장씩 2삼각형
  const gable = new THREE.BufferGeometry();
  const w = s.boardWidth / 2;
  const peak = top + rise;
  gable.setAttribute("position", new THREE.Float32BufferAttribute([
    -w, top, front, w, top, front, 0, peak, front,
    w, top, -front, -w, top, -front, 0, peak, -front
  ], 3));
  parts.push(paint(gable, WOOD));
  // 크림색 앞면 명판 2삼각형
  parts.push(paint(new THREE.PlaneGeometry(s.boardWidth - 0.12, s.boardHeight - 0.12).translate(0, s.boardY, front + 0.002), CREAM));
  // 시그니처 색 띠(명판 위쪽) 2삼각형 + 점(명판 왼쪽 아래, 육각) 6삼각형
  parts.push(paint(new THREE.PlaneGeometry(s.boardWidth - 0.12, 0.07).translate(0, s.boardY + s.boardHeight / 2 - 0.06 - 0.035, front + 0.004), accent));
  parts.push(paint(new THREE.CircleGeometry(0.045, 6).translate(-0.27, s.boardY - 0.09, front + 0.004), accent));
  // 글씨 줄 장식 두 줄(가는 진갈색 띠) 각 2삼각형
  parts.push(paint(new THREE.PlaneGeometry(0.42, 0.026).translate(0.04, s.boardY + 0.01, front + 0.004), INK));
  parts.push(paint(new THREE.PlaneGeometry(0.3, 0.026).translate(0.02, s.boardY - 0.08, front + 0.004), INK));
  return merge(parts);
}

/** 도형의 삼각형 수. */
export function signpostTriangles(geometry: THREE.BufferGeometry): number {
  return (geometry.index ? geometry.index.count : geometry.getAttribute("position").count) / 3;
}

export interface VillageSignposts {
  /** 장면에 넣을 표지판 묶음(표지판 메시 + 보이지 않는 누르기 상자). */
  group: THREE.Group;
  /** 누르기 상자(userData.villageSign). 마을 누르기 대상에 넣는다. */
  pick: THREE.Mesh[];
  dispose(): void;
}

/** 이웃 집 앞 표지판들을 짓는다(마을 데이터 signs 자리마다 하나). */
export function buildVillageSignposts(signs: readonly NeighborSignSpot[], height: (x: number, z: number) => number = () => 0): VillageSignposts {
  const group = new THREE.Group();
  group.name = "village-signposts";
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const pickMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const pickGeometry = new THREE.BoxGeometry(SIGNPOST.pickWidth, SIGNPOST.pickHeight, SIGNPOST.pickDepth).translate(0, SIGNPOST.pickHeight / 2, 0);
  const geometries: THREE.BufferGeometry[] = [pickGeometry];
  const pick: THREE.Mesh[] = [];
  for (const sign of signs) {
    const neighbor = neighborSignHouse(sign.id).replace(/House$/, "") as NeighborId;
    const geometry = signpostGeometry(NPC_DIALOGUE_COLORS[neighbor]);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `signpost-${sign.id}`;
    mesh.position.set(sign.x, height(sign.x, sign.z), sign.z);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // 누르기는 보이지 않는 상자가 받는다(표지판 메시는 판정하지 않는다)
    mesh.raycast = () => {};
    const hit = new THREE.Mesh(pickGeometry, pickMaterial);
    hit.name = `signpost-pick-${sign.id}`;
    hit.position.set(sign.x, height(sign.x, sign.z), sign.z);
    hit.userData = { villageSign: sign.id } satisfies SignpostPickData;
    group.add(mesh, hit);
    pick.push(hit);
  }
  group.updateMatrixWorld(true);
  return {
    group,
    pick,
    dispose() {
      for (const g of geometries) g.dispose();
      material.dispose();
      pickMaterial.dispose();
    }
  };
}
