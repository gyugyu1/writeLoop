// 실내 출구 앞의 돌출 현관 통로(2026-12-06): 출구가 있는 실내(라룹이 집, 가구점, 옷집 1층, 이웃 다섯 집, 점원 가게 셋)마다
// 바닥 앞끝 출구 자리에서 카메라 쪽(+z)으로 튀어나온 사각 발판을 둔다. 라룹이는 이 통로 안까지 걸어 들어갈 수 있고,
// 통로 안(방 바닥 앞끝 너머)에 들어섰을 때만 '마을로 나갈까? [나가기]'가 뜬다. 방 안 바닥과 들어온 직후 자리에서는 뜨지 않는다.
// 이동 가능 영역은 방 바닥과 통로를 합친 ㅗ자 모양이고, 통로 좌우 바깥(허공)으로는 나가지 못한다.
// 좌표는 엔진과 같다(바닥 한 칸 = 1, x는 왼쪽→오른쪽, z는 뒷벽→앞). 엔진·3D 어느 쪽도 가져오지 않아 실내 데이터 파일이 바로 부른다.

export interface CorridorRect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface ExitCorridor {
  /** 3D 발판 윗면(GLB 바닥이 끝나는 곳에서 통로 끝까지). 방 쪽 끝은 GLB 바닥 밑으로 조금 들어가 틈이 없다. */
  slab: CorridorRect;
  /** 발판 윗면 높이. GLB 바닥보다 아주 조금 낮아 겹치는 곳에서 번갈아 그려지지 않는다. */
  top: number;
  /** 발판 색(그 실내 바닥 톤). */
  tone: number;
  /** 발 중심이 설 수 있는 사각형: 통로에서 몸 둘레를 뺀 안쪽. 방 쪽으로는 방 바닥과 조금 겹쳐 이어진다. */
  walk: CorridorRect;
  /** '나가기'가 뜨는 사각형: 방 바닥 앞끝 너머의 통로 안. 방 안에서는 이 사각형에 닿지 않는다. */
  trigger: CorridorRect;
  /** 출구를 누르면 걸어가 서는 자리(발판 가운데). */
  stand: { x: number; z: number };
  /** 통로에 서서 바라볼 곳(통로 끝 너머, 마을 쪽). */
  faceTo: { x: number; z: number };
}

/** 통로가 GLB 바닥 끝(또는 방 앞끝)에서 앞으로 나온 길이(칸). 라룹이(몸 반지름 0.32)가 안에 들어가 설 만큼 길다. */
export const CORRIDOR_LENGTH = 1.3;
/** 라룹이 몸 반지름(엔진 길 찾기의 BODY_RADIUS와 같다. 테스트가 본다). 통로 옆 가장자리에서 발 중심까지 이만큼 떨어진다. */
export const CORRIDOR_BODY_RADIUS = 0.32;
/** 몸 앞쪽 여유(엔진 isFree가 발 앞으로 보는 거리 0.15와 같다)에 조금 더 둔 거리. 통로 끝에서 발 중심까지. */
const FRONT_MARGIN = 0.2;
/** 통로 발 영역이 방 바닥 안쪽으로 겹치는 깊이. 방 바닥 앞끝 바로 안에서 통로로 끊김 없이 걸어 들어간다. */
const JOIN_DEPTH = 0.4;
/** 방 바닥 앞끝에서 이만큼 나가야 '나가기'가 뜬다(방 안 걷기 경계에서 떨어진 거리). */
export const CORRIDOR_TRIGGER_GAP = 0.05;
/** 발판이 GLB 바닥 밑으로 들어가는 깊이와, 윗면이 GLB 바닥보다 낮은 정도. */
export const CORRIDOR_SLAB_TUCK = 0.02;
const SLAB_DROP = 0.002;

export interface ExitCorridorInput {
  /** 통로 가운데 가로 자리(출구 문 가운데). */
  x: number;
  /** 통로 폭. */
  width: number;
  /** 방 안 걷기 경계의 앞끝 z(방 바닥이 끝나 통로가 시작하는 곳). */
  frontEdge: number;
  /** 그 실내 GLB 바닥(받침)이 앞으로 끝나는 z. 발판은 여기서부터 그린다(없으면 frontEdge). */
  outerFace?: number;
  /** 바닥 윗면 높이(없으면 0). */
  floorY?: number;
  tone: number;
  length?: number;
}

/** 출구 자리와 바닥 앞끝으로 통로를 만든다. */
export function makeExitCorridor(input: ExitCorridorInput): ExitCorridor {
  const { x, width, frontEdge, tone } = input;
  const outerFace = Math.max(frontEdge, input.outerFace ?? frontEdge);
  const length = input.length ?? CORRIDOR_LENGTH;
  const end = outerFace + length;
  const x0 = x - width / 2;
  const x1 = x + width / 2;
  const walk = { x0: x0 + CORRIDOR_BODY_RADIUS, x1: x1 - CORRIDOR_BODY_RADIUS, z0: frontEdge - JOIN_DEPTH, z1: end - FRONT_MARGIN };
  const trigger = { x0, x1, z0: frontEdge + CORRIDOR_TRIGGER_GAP, z1: end };
  return {
    slab: { x0, x1, z0: outerFace - CORRIDOR_SLAB_TUCK, z1: end },
    top: (input.floorY ?? 0) - SLAB_DROP,
    tone,
    walk,
    trigger,
    // 발판 가운데(GLB 바닥이 끝난 곳에서 통로 끝까지의 가운데). 나가기 사각형과 발 영역 안이다
    stand: { x, z: outerFace + length / 2 },
    faceTo: { x, z: end + 1 }
  };
}

/** 점이 사각형 안(가장자리 포함)인지. */
export function inCorridorRect(rect: CorridorRect, x: number, z: number): boolean {
  return rect.x0 <= x && x <= rect.x1 && rect.z0 <= z && z <= rect.z1;
}

/**
 * 실내마다 통로 발판 색. 그 실내 바닥(나무 마루)과 어울리는 따뜻한 나무 톤으로 고른 값이다(실내 재질 이름·분위기 기준, 기기 화면 확인 뒤 조정할 수 있다).
 * 없는 실내는 DEFAULT_CORRIDOR_TONE.
 */
export const DEFAULT_CORRIDOR_TONE = 0x9a6a44;
export const CORRIDOR_TONES: Readonly<Record<string, number>> = {
  room: 0x9b6a43,
  shop: 0xa47d58,
  clothing1: 0xb39070,
  oliver: 0x9a6a44,
  hazel: 0x8f6c4c,
  milo: 0xa0703f,
  luna: 0x7d6a6e,
  kyle: 0x8b6240,
  leo: 0xa77a50,
  celine: 0xb08a78,
  bruno: 0xa27b55
};

export function corridorTone(key: string): number {
  return CORRIDOR_TONES[key] ?? DEFAULT_CORRIDOR_TONE;
}
