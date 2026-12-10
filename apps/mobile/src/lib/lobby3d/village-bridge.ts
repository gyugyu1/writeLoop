import type { TerrainBridgeSpec } from "./village-terrain";

// 출렁다리(2026-12-08, village-bridge-rocks-v1 bridge-suspension.glb): 그림을 그리지 않는 계산(놓는 자리·배율·물속 기둥·다리 위 걷는 폭).
// 모델은 +X로 건너고 판자 스팬 6칸(x -3 ~ +3), 판자 걷는 폭 2.70(z ±1.35), 주 기둥 4개 (±2.15, ±1.48), 로프 z ±1.48이다.
// 다리 판(rect) 가운데에 놓고, z축으로 건너면 y축으로 90도 돌린다. 길이가 6칸이 아니면 건너는 방향으로만 늘린다(높이·폭은 그대로, 기둥 깊이 -1.75 유지).
// 판자 윗면은 bridgeArch(BRIDGE_RISE 0.28)와 같은 곡선이라 걷는 높이(terrainLift)는 그대로다.

export const BRIDGE_MODEL_SPAN = 6;
/** 주 기둥 자리(모델 좌표, 건너는 방향 ±, 가로 ±). */
export const BRIDGE_POST_ALONG = 2.15;
export const BRIDGE_POST_ACROSS = 1.48;
/** 판자 걷는 폭의 반(가로). 몸 반지름 0.32면 가운데 줄에서 1.03 안을 걷는다(로프를 뚫지 않는다). */
export const BRIDGE_PLANK_HALF = 1.35;

export interface BridgeKitPlacement {
  position: { x: number; y: number; z: number };
  rotationY: number;
  /** 건너는 방향 배율(길이 / 6). */
  scaleX: number;
}

/** 다리 판 가운데·건너는 길이·가로 가운데. */
function bridgeAxes(bridge: TerrainBridgeSpec) {
  const [x0, z0, x1, z1] = bridge.rect;
  const alongX = bridge.axis === "x";
  return { alongX, length: alongX ? x1 - x0 : z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
}

/** 다리 모델을 놓는 자리. baseY는 그 단의 걷는 높이(다리 양 끝 땅). */
export function bridgeKitPlacement(bridge: TerrainBridgeSpec, baseY = 0): BridgeKitPlacement {
  const { alongX, length, cx, cz } = bridgeAxes(bridge);
  return { position: { x: cx, y: baseY, z: cz }, rotationY: alongX ? 0 : Math.PI / 2, scaleX: length / BRIDGE_MODEL_SPAN };
}

/** 주 기둥 네 자리(세계 x, z): 물 판이 기둥 둘레에 거품을 그린다. */
export function bridgePostSpots(bridge: TerrainBridgeSpec): [number, number][] {
  const { alongX, length, cx, cz } = bridgeAxes(bridge);
  const along = (BRIDGE_POST_ALONG * length) / BRIDGE_MODEL_SPAN;
  const spots: [number, number][] = [];
  for (const s of [-1, 1]) {
    for (const c of [-1, 1]) spots.push(alongX ? [cx + s * along, cz + c * BRIDGE_POST_ACROSS] : [cx + c * BRIDGE_POST_ACROSS, cz + s * along]);
  }
  return spots;
}

/** 다리 판 위 가로 거리(가운데 줄에서, 칸). */
export function bridgeAcrossOffset(bridge: TerrainBridgeSpec, x: number, z: number): number {
  const { alongX, cx, cz } = bridgeAxes(bridge);
  return Math.abs(alongX ? z - cz : x - cx);
}

/** 다리 판 위에서 몸(반지름 radius)이 판자 폭 안에 드는지(물 위에서만 쓴다: 로프를 뚫지 않는다). */
export function bridgeWalkable(bridge: TerrainBridgeSpec, x: number, z: number, radius: number): boolean {
  return bridgeAcrossOffset(bridge, x, z) <= BRIDGE_PLANK_HALF - radius + 1e-9;
}
