// 마을 야외 대화 카메라가 피해 가는 장애물(나무·건물)의 단순한 틀. 그림을 그리지 않는다.
// 대화 카메라(engine/camera의 dialogueCameraPose)는 기본 방향에서 카메라→두 사람 시선이 이 틀에 막히면 막히지 않는(덜 막히는) 옆 방향을 고른다.
// 나무는 잎(넓은 원기둥)과 줄기(가는 원기둥) 둘, 건물은 땅 rect × 지붕 꼭대기 높이 상자다. 평평한 세계 좌표다(대화 거리에서 곡률은 작다).
import { segmentHitsBox, type Vec3 } from "./occlusion-dither";
import type { VillageData } from "./village";
import { villageTreeSpots, type VillageTreeSpot } from "./village-trees";

/** 세로 원기둥(발 자리 x·z, 반지름, 아래·위 높이). */
export interface DialogueCylinder {
  kind: "cylinder";
  x: number;
  z: number;
  radius: number;
  bottom: number;
  top: number;
}

/** 축에 나란한 상자. */
export interface DialogueBox {
  kind: "box";
  min: Vec3;
  max: Vec3;
}

export type DialogueObstacle = DialogueCylinder | DialogueBox;

/**
 * 나무 모델(LOD1, 크기 1 기준) 틀. 잎은 A 반지름 0.9·높이 0.99~2.99, Pine 반지름 0.94·높이 0.97~3.25라 둘을 함께 감싸고,
 * 줄기는 잎 아래(땅~잎 밑)만 가는 원기둥으로 본다(잎 속 가지는 잎 원기둥이 덮는다).
 */
export const DIALOGUE_TREE_SHAPE = {
  canopyRadius: 0.95,
  canopyBottom: 0.97,
  canopyTop: 3.25,
  trunkRadius: 0.3
} as const;

/** 나무 한 그루의 틀(잎·줄기 원기둥 둘). */
export function treeDialogueObstacles(spot: Pick<VillageTreeSpot, "x" | "z" | "scale">, baseY = 0): DialogueCylinder[] {
  const t = DIALOGUE_TREE_SHAPE;
  const s = spot.scale;
  return [
    { kind: "cylinder", x: spot.x, z: spot.z, radius: t.canopyRadius * s, bottom: baseY + t.canopyBottom * s, top: baseY + t.canopyTop * s },
    { kind: "cylinder", x: spot.x, z: spot.z, radius: t.trunkRadius * s, bottom: baseY, top: baseY + t.canopyBottom * s }
  ];
}

const cache = new WeakMap<VillageData, readonly DialogueObstacle[]>();

/** 마을(섬 바깥 풀밭 포함) 나무와 건물의 대화 카메라 장애물. 마을 데이터마다 한 번 만든다. */
export function villageDialogueObstacles(data: VillageData): readonly DialogueObstacle[] {
  const cached = cache.get(data);
  if (cached) return cached;
  const obstacles: DialogueObstacle[] = [];
  for (const spot of villageTreeSpots(data)) obstacles.push(...treeDialogueObstacles(spot, data.getTerrainHeight(spot.x, spot.z)));
  for (const b of data.buildings) {
    const [x0, z0, x1, z1] = b.rect;
    obstacles.push({ kind: "box", min: { x: x0, y: b.baseY ?? 0, z: z0 }, max: { x: x1, y: (b.baseY ?? 0) + b.height, z: z1 } });
  }
  for (const { min, max } of data.terrain?.terraces?.cliffWallBoxes ?? []) obstacles.push({ kind: "box", min, max });
  cache.set(data, obstacles);
  return obstacles;
}

/** 선분 a→b가 (margin만큼 넓힌) 세로 원기둥을 지나는지. */
export function segmentHitsCylinder(a: Vec3, b: Vec3, c: DialogueCylinder, margin = 0): boolean {
  let t0 = 0;
  let t1 = 1;
  const dy = b.y - a.y;
  if (Math.abs(dy) < 1e-9) {
    if (a.y < c.bottom || a.y > c.top) return false;
  } else {
    let near = (c.bottom - a.y) / dy;
    let far = (c.top - a.y) / dy;
    if (near > far) [near, far] = [far, near];
    t0 = Math.max(t0, near);
    t1 = Math.min(t1, far);
    if (t0 > t1) return false;
  }
  const r = c.radius + margin;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const ox = a.x - c.x;
  const oz = a.z - c.z;
  const qa = dx * dx + dz * dz;
  const qc = ox * ox + oz * oz - r * r;
  if (qa < 1e-12) return qc <= 0;
  const qb = 2 * (ox * dx + oz * dz);
  const disc = qb * qb - 4 * qa * qc;
  if (disc < 0) return false;
  const root = Math.sqrt(disc);
  return Math.max(t0, (-qb - root) / (2 * qa)) <= Math.min(t1, (-qb + root) / (2 * qa));
}

/** 선분 a→b가 장애물을 지나는지. */
export function segmentHitsObstacle(a: Vec3, b: Vec3, o: DialogueObstacle, margin = 0): boolean {
  return o.kind === "cylinder" ? segmentHitsCylinder(a, b, o, margin) : segmentHitsBox(a, b, o, margin);
}

/** 점 p가 (margin만큼 넓힌) 장애물 안에 있는지. */
export function obstacleContains(p: Vec3, o: DialogueObstacle, margin = 0): boolean {
  return segmentHitsObstacle(p, p, o, margin);
}

/** 바닥 점 둘레 radius 안에 발이 걸치는 장애물만 고른다(대화 카메라 후보를 잴 때 먼 나무를 빼서 가볍게). */
export function obstaclesNear(obstacles: readonly DialogueObstacle[], at: { x: number; z: number }, radius: number): DialogueObstacle[] {
  return obstacles.filter((o) => {
    if (o.kind === "cylinder") return Math.hypot(o.x - at.x, o.z - at.z) <= radius + o.radius;
    const dx = Math.max(o.min.x - at.x, 0, at.x - o.max.x);
    const dz = Math.max(o.min.z - at.z, 0, at.z - o.max.z);
    return Math.hypot(dx, dz) <= radius;
  });
}
