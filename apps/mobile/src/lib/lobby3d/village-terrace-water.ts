import type { CompiledTerraces, Facing, TerrainCell, TerrainWater } from "./village-terraces";

// 3단 지형의 물길 마감(2026-12-08, 지형 키트 v1.2 깊은 물 규격 v2): 폭포(cliff-waterfall)·물웅덩이(waterfall-pool-connector)는
// compileTerraces가 놓고, 그 사이 수로·샘머리·강 합류부는 여기서 정한다(그림을 그리지 않는 계산).
// - 수로 칸(channel)·샘 칸(spring): 키트와 같은 단면의 수로 조각(water-channel)을 칸 가운데에, 흐름 방향(facing)으로 돌려 놓는다.
// - 위쪽 끝이 물에 이어지지 않으면(샘 칸, 끊긴 수로) 그 끝을 샘머리 조각(spring-head)으로 닫는다. 아래쪽 끝도 이어지지 않으면 거꾸로 돌려 닫는다.
// - 1단(땅 높이) 수로의 아래쪽 끝이 강 줄기의 첫 표본과 만나면 강 합류 조각(river-inlet)이 키트 단면을 강 단면으로 바꿔 잇는다.
//   이때 강은 시작 반원 마개를 그리지 않는다(village-water).
// 좌표는 평평한 세계(마을 칸). 칸 (x, z)는 [x, x + 2] × [z, z + 2]다. 흐름 방향 각은 three rotation.y(남 0, 동 π/2, 북 π, 서 3π/2).

const FACES: readonly Facing[] = ["south", "east", "north", "west"];
const DIRECTIONS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
/** 강 첫 표본이 수로 아래쪽 끝 가운데에서 이만큼(칸) 안이면 이어진 것으로 본다. */
const INLET_REACH = 0.3;

export type TerraceWaterPieceKind = "water-channel" | "spring-head" | "river-inlet";

export interface TerraceWaterPiece {
  kind: TerraceWaterPieceKind;
  /** 조각 뿌리 자리(칸 가운데, y는 조각 기준 높이). */
  position: { x: number; y: number; z: number };
  rotationY: number;
  /** 물이 흐르는 걷는 높이 단(0·1·2). */
  tier: number;
  cell: TerrainCell;
}

export interface RiverStartLike {
  x: number;
  z: number;
}

const cellKey = (x: number, z: number) => `${x},${z}`;

export function facingDirection(facing: Facing): readonly [number, number] {
  return DIRECTIONS[FACES.indexOf(facing)];
}

export function facingRotation(facing: Facing): number {
  return (FACES.indexOf(facing) * Math.PI) / 2;
}

/** 수로 칸의 아래쪽(흐름 쪽) 끝 가운데. */
export function downstreamEdge(w: TerrainWater): { x: number; z: number } {
  const [dx, dz] = facingDirection(w.facing);
  return { x: w.x + 1 + dx, z: w.z + 1 + dz };
}

/**
 * 강 줄기 첫 표본(start)과 만나는 1단 수로 칸. 없으면 null.
 * 강은 첫 표본에서 흐름 방향(다음 표본 쪽)으로 흐르므로, 수로 아래쪽 끝 가운데가 첫 표본과 거의 같은 자리여야 한다.
 */
export function riverInletCell(terraces: CompiledTerraces | undefined, start: RiverStartLike | undefined): TerrainWater | null {
  if (!terraces || !start) return null;
  for (const w of terraces.water) {
    if (w.kind !== "channel" || w.tier !== 0) continue;
    const [dx, dz] = facingDirection(w.facing);
    if (terraces.waterAt(w.x + 1 + dx * 2, w.z + 1 + dz * 2)) continue;
    const edge = downstreamEdge(w);
    if (Math.hypot(edge.x - start.x, edge.z - start.z) <= INLET_REACH) return w;
  }
  return null;
}

/** 수로 칸의 위쪽 끝이 같은 단의 물(웅덩이 출구·수로·샘)에 이어지는지. */
function upstreamConnected(terraces: CompiledTerraces, w: TerrainWater): boolean {
  const [dx, dz] = facingDirection(w.facing);
  const up = terraces.waterAt(w.x + 1 - dx * 2, w.z + 1 - dz * 2);
  return !!up && up.tier === w.tier && up.kind !== "fall" && up.facing === w.facing;
}

/** 수로 칸의 아래쪽 끝이 같은 단의 수로나 폭포(수로 뒤끝이 열려 있다)에 이어지는지. */
function downstreamConnected(terraces: CompiledTerraces, w: TerrainWater): boolean {
  const [dx, dz] = facingDirection(w.facing);
  const down = terraces.waterAt(w.x + 1 + dx * 2, w.z + 1 + dz * 2);
  return !!down && down.tier === w.tier && (down.kind === "channel" || down.kind === "fall") && down.facing === w.facing;
}

/**
 * 수로·샘 칸마다 놓을 조각. rivers는 강 줄기 첫 표본들(합류 칸을 찾는다).
 * 샘머리 조각은 폭포 조각과 같은 뿌리(아래 단 높이 = 물 단 높이 - 2)를 쓰고, 조각의 뒤끝(-Z)이 닫힌다.
 */
export function terraceWaterPieces(terraces: CompiledTerraces | undefined, rivers: readonly RiverStartLike[] = []): TerraceWaterPiece[] {
  if (!terraces) return [];
  const pieces: TerraceWaterPiece[] = [];
  const inlets = new Set<string>();
  for (const start of rivers) {
    const w = riverInletCell(terraces, start);
    if (w) inlets.add(cellKey(w.x, w.z));
  }
  for (const w of terraces.water) {
    if (w.kind !== "channel" && w.kind !== "spring") continue;
    const rot = facingRotation(w.facing);
    const center = { x: w.x + 1, z: w.z + 1 };
    const level = w.tier * 2;
    const cell: TerrainCell = { x: w.x, z: w.z, tier: w.tier };
    const isInlet = inlets.has(cellKey(w.x, w.z));
    pieces.push({ kind: isInlet ? "river-inlet" : "water-channel", position: { ...center, y: level }, rotationY: rot, tier: w.tier, cell });
    if (w.kind === "spring" || !upstreamConnected(terraces, w)) {
      pieces.push({ kind: "spring-head", position: { ...center, y: level - 2 }, rotationY: rot, tier: w.tier, cell });
    }
    if (!isInlet && !downstreamConnected(terraces, w)) {
      pieces.push({ kind: "spring-head", position: { ...center, y: level - 2 }, rotationY: rot + Math.PI, tier: w.tier, cell });
    }
  }
  return pieces;
}

/** 땅 판 구멍 칸 하나의 네 변 안쪽 여유(칸): + 안으로 줄임(조각 잔디 테두리가 땅을 덮는다), - 밖으로 넓힘(절벽 밑으로 숨는다), null 이웃도 구멍(이어짐). */
export interface GroundHoleEdges {
  cell: TerrainCell;
  /** 차례: 남(+z), 동(+x), 북(-z), 서(-x). */
  insets: readonly (number | null)[];
}

/** 구멍 끝이 키트 잔디 테두리(0.78 ~ 1.00) 밑에 숨도록 칸 변에서 안으로 줄이는 거리(칸). 강 땅 구멍(물가 거리 -0.17, 반폭 0.92)과 같다. */
export const GROUND_HOLE_INSET = 0.08;
/** 절벽 쪽 변은 절벽 발치 밑으로 이만큼 넓힌다(웅덩이 뒷벽 위 땅 띠가 남지 않게). */
export const GROUND_HOLE_UNDER_CLIFF = 0.1;

/** 땅 판(1단 풀밭)에 뚫을 구멍 칸과 변마다의 여유. */
export function groundHoleEdges(terraces: CompiledTerraces | undefined): GroundHoleEdges[] {
  if (!terraces) return [];
  const holes = new Set(terraces.groundHoles.map((c) => cellKey(c.x, c.z)));
  return terraces.groundHoles.map((cell) => ({
    cell,
    insets: DIRECTIONS.map(([dx, dz]) => {
      const nx = cell.x + dx * 2;
      const nz = cell.z + dz * 2;
      if (holes.has(cellKey(nx, nz))) return null;
      return terraces.tierAt(nx + 1, nz + 1) > 0 ? -GROUND_HOLE_UNDER_CLIFF : GROUND_HOLE_INSET;
    })
  }));
}

/**
 * 구멍 칸 하나가 점 (x, z)에 주는 안쪽 거리(칸): + 구멍 안, - 밖. 이어진 변(null)은 1칸 더 넓혀 이웃 구멍 칸과 겹친다.
 * 축에 나란한 변까지의 거리라 0.5칸 지도에 구워 선형 보간해도 경계가 그대로다.
 */
export function groundHoleDistance(hole: GroundHoleEdges, x: number, z: number): number {
  const { cell, insets } = hole;
  const pad = (i: number) => insets[i] ?? -1;
  return Math.min(cell.z + 2 - z - pad(0), cell.x + 2 - x - pad(1), z - cell.z - pad(2), x - cell.x - pad(3));
}
