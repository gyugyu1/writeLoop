import type { VillageLayout } from "./village";

// 중앙 광장 돌 포장의 모양(그림을 그리지 않는 계산). 3D 그리기(components/lobby3d/village-plaza-mesh)와 테스트가 함께 쓴다.
// 광장은 배치 파일 plaza(사각형 rect, 모서리 반지름 corner)의 둥근 사각형이다. 둘레는 짙은 돌 테두리(PLAZA_CURB)로 마감하고,
// 안쪽은 따뜻한 벽돌을 엇갈려(반 장씩 밀려) 깐다. 분수 둘레는 밝은 크림 돌 고리, 시청 문에서 분수까지는 붉은 벽돌 길로 결을 낸다.
// 좌표는 마을 칸 단위(x 왼쪽→오른쪽, z 뒤→앞). 늘 같은 결과다.

export type PlazaPoint = readonly [number, number];

/** 둘레 돌 테두리 폭(칸). */
export const PLAZA_CURB = 0.45;
/** 벽돌 한 장(가로 길이·세로 폭, 칸)과 사이 줄눈(칸). */
export const PAVER_LENGTH = 1;
export const PAVER_WIDTH = 0.5;
export const PAVER_GAP = 0.06;
/** 분수 둘레 밝은 돌 고리 폭(칸, 분수 둘레에서 바깥으로). */
export const FOUNTAIN_RING_WIDTH = 1.2;
/** 시청 문에서 분수까지 붉은 벽돌 길의 반폭(칸). */
export const ENTRY_AXIS_HALF = 1.25;

/** 벽돌 색 종류: 바탕(따뜻한 사암 넷), 분수 고리(크림), 시청 앞 길(테라코타). */
export type PaverTone = "warm" | "ring" | "axis";

/** 화면 색(sRGB 16진). 바탕은 벽돌마다 넷 가운데 하나를 고르게 섞는다. */
export const PLAZA_COLORS = {
  warm: [0xd2ad88, 0xc99f7c, 0xdcb995, 0xc4987a],
  ring: [0xeadbc0, 0xe2d0b2],
  axis: [0xc0866a, 0xb87d62],
  /** 벽돌 사이 줄눈(포장 바탕). */
  mortar: 0xa08672,
  /** 둘레 테두리 돌. */
  curb: 0x8d7a6b
} as const;

export interface PlazaPaver {
  /** 벽돌 네 귀퉁이 [x0, z0, x1, z1]. */
  rect: readonly [number, number, number, number];
  tone: PaverTone;
  /** 이 종류의 색 목록에서 고른 차례. */
  shade: number;
}

/**
 * 둥근 사각형 둘레 고리(반시계가 아니라 마을 위에서 보아 x→z 차례로 돈다). inset만큼 안쪽으로 줄인 같은 모양을 준다.
 * 모서리마다 arcSegments + 1개 점이라, inset이 달라도 점 수가 같다(띠를 이을 수 있다).
 */
export function plazaLoop(layout: Pick<VillageLayout, "plaza">, inset = 0, arcSegments = 8): PlazaPoint[] {
  const [x0, z0, x1, z1] = layout.plaza.rect;
  const r = Math.max(0, layout.plaza.corner - inset);
  const ax0 = x0 + inset + r;
  const az0 = z0 + inset + r;
  const ax1 = x1 - inset - r;
  const az1 = z1 - inset - r;
  // 모서리 가운데와 그 모서리 호가 시작하는 각(라디안). x 오른쪽, z 앞(아래) 기준으로 돈다
  const corners: [number, number, number][] = [
    [ax1, az0, -Math.PI / 2],
    [ax1, az1, 0],
    [ax0, az1, Math.PI / 2],
    [ax0, az0, Math.PI]
  ];
  const loop: PlazaPoint[] = [];
  for (const [cx, cz, start] of corners) {
    for (let i = 0; i <= arcSegments; i += 1) {
      const a = start + (i / arcSegments) * (Math.PI / 2);
      loop.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }
  return loop;
}

/** 점이 광장의 안쪽(테두리 inset만큼 줄인 둥근 사각형) 안인지. */
function insideRounded(layout: Pick<VillageLayout, "plaza">, x: number, z: number, inset: number): boolean {
  const [x0, z0, x1, z1] = layout.plaza.rect;
  const r = Math.max(0, layout.plaza.corner - inset);
  const lx0 = x0 + inset;
  const lz0 = z0 + inset;
  const lx1 = x1 - inset;
  const lz1 = z1 - inset;
  if (x < lx0 || x > lx1 || z < lz0 || z > lz1) return false;
  const cx = Math.min(Math.max(x, lx0 + r), lx1 - r);
  const cz = Math.min(Math.max(z, lz0 + r), lz1 - r);
  return Math.hypot(x - cx, z - cz) <= r + 1e-9;
}

/** 0~1 고른 값(자리로 정하는 해시). */
function hash01(i: number, j: number): number {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * 광장 벽돌들. 줄마다 가로로 길게 엇갈려 깔고, 네 귀퉁이가 모두 테두리 안쪽에 드는 벽돌만 둔다(남는 틈은 줄눈 색 바탕이 메운다).
 * 분수 돌 수조 아래의 벽돌은 빼고, 분수 둘레 고리는 크림 돌, 시청 문 가운데에서 분수까지의 띠는 테라코타 벽돌이다.
 */
export function plazaPavers(layout: Pick<VillageLayout, "plaza" | "fountain" | "townHall">): PlazaPaver[] {
  const [x0, z0, x1, z1] = layout.plaza.rect;
  const inset = PLAZA_CURB + PAVER_GAP;
  const { x: fx, z: fz, radius } = layout.fountain;
  const door = layout.townHall.door;
  const axisEnd = fz - radius;
  const pavers: PlazaPaver[] = [];
  const rows = Math.floor((z1 - z0) / PAVER_WIDTH);
  for (let row = 0; row < rows; row += 1) {
    const bz0 = z0 + row * PAVER_WIDTH + PAVER_GAP / 2;
    const bz1 = bz0 + PAVER_WIDTH - PAVER_GAP;
    // 한 줄 걸러 반 장씩 민다(엇갈려 쌓기)
    const shift = row % 2 === 0 ? 0 : PAVER_LENGTH / 2;
    const cols = Math.ceil((x1 - x0) / PAVER_LENGTH) + 1;
    for (let col = -1; col < cols; col += 1) {
      const bx0 = x0 + col * PAVER_LENGTH + shift + PAVER_GAP / 2;
      const bx1 = bx0 + PAVER_LENGTH - PAVER_GAP;
      if (![[bx0, bz0], [bx1, bz0], [bx0, bz1], [bx1, bz1]].every(([x, z]) => insideRounded(layout, x, z, inset))) continue;
      const cx = (bx0 + bx1) / 2;
      const cz = (bz0 + bz1) / 2;
      const d = Math.hypot(cx - fx, cz - fz);
      if (d < radius - 0.1) continue;
      const tone: PaverTone = d <= radius + FOUNTAIN_RING_WIDTH ? "ring" : Math.abs(cx - door) <= ENTRY_AXIS_HALF && cz < axisEnd ? "axis" : "warm";
      const choices = PLAZA_COLORS[tone].length;
      pavers.push({ rect: [bx0, bz0, bx1, bz1], tone, shade: Math.floor(hash01(row, col + 1000) * choices) % choices });
    }
  }
  return pavers;
}
