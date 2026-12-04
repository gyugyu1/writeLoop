import * as THREE from "three";
import { ROOM, type FloorPoint } from "@/lib/lobby3d/engine";
import type { WallSide } from "@/lib/lobby3d/lobby-layout";
import type { EditMark, EditWallMark, EditZone } from "@/lib/lobby3d/lobby-edit";
import { clearMarkGroup } from "./dispose";

/** 모서리가 둥근 사각형(가운데가 원점, 가로 w·세로 h, 모서리 반지름 r). 칠한 칸에 쓴다. */
export function roundedRectGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const rr = Math.min(r, w / 2, h / 2);
  const x = -w / 2;
  const y = -h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + rr, y);
  shape.lineTo(x + w - rr, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + rr);
  shape.lineTo(x + w, y + h - rr);
  shape.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  shape.lineTo(x + rr, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - rr);
  shape.lineTo(x, y + rr);
  shape.quadraticCurveTo(x, y, x + rr, y);
  return new THREE.ShapeGeometry(shape, 6);
}

/**
 * 바닥의 장소 구역 모양: from을 중심으로 한 반지름 r 원이 to까지 이어진 길쭉한 모양(to가 없거나 같으면 원).
 * 바닥(y = 0)에 눕힐 모양이라 바닥 좌표 (x, z)를 모양 좌표 (x, −z)로 둔다(눕히면 −z가 다시 z가 된다).
 */
export function zoneGeometry(from: FloorPoint, to: FloorPoint | null, r: number): THREE.ShapeGeometry {
  const end = to ?? from;
  const dx = end.x - from.x;
  const dz = end.z - from.z;
  const angle = Math.atan2(dz, dx);
  const shape = new THREE.Shape();
  const at = (p: FloorPoint, a: number) => ({ x: p.x + Math.cos(a) * r, y: -(p.z + Math.sin(a) * r) });
  const steps = 16;
  // 끝(to) 쪽 반원, 시작(from) 쪽 반원 순서로 둘레를 잇는다
  for (let i = 0; i <= steps; i += 1) {
    const p = at(end, angle - Math.PI / 2 + (Math.PI * i) / steps);
    if (i === 0) shape.moveTo(p.x, p.y);
    else shape.lineTo(p.x, p.y);
  }
  for (let i = 0; i <= steps; i += 1) {
    const p = at(from, angle + Math.PI / 2 + (Math.PI * i) / steps);
    shape.lineTo(p.x, p.y);
  }
  return new THREE.ShapeGeometry(shape);
}

/**
 * 편집 모드 격자. 바닥은 칸 경계를 흰 실선으로 긋고,
 * 뒷벽·양옆 벽은 벽 가구를 맞추는 반 칸 간격으로 옅게 긋는다.
 */
export function buildEditGrid(): THREE.Group {
  const W = ROOM.width;
  const D = ROOM.depth;
  const H = ROOM.wallHeight;
  const group = new THREE.Group();
  const lines = (points: number[], material: THREE.LineBasicMaterial) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    const segments = new THREE.LineSegments(geometry, material);
    segments.raycast = () => {};
    segments.renderOrder = 1;
    group.add(segments);
  };
  const y = 0.012;
  const floor: number[] = [];
  for (let x = 0; x <= W; x += 1) floor.push(x, y, 0, x, y, D);
  for (let z = 0; z <= D; z += 1) floor.push(0, y, z, W, y, z);
  lines(floor, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
  const wall: number[] = [];
  const off = 0.008;
  for (let x = 0; x <= W; x += 0.5) wall.push(x, 0, off, x, H, off);
  for (let z = 0; z <= D; z += 0.5) wall.push(off, 0, z, off, H, z, W - off, 0, z, W - off, H, z);
  for (let h = 0.5; h <= H; h += 0.5) wall.push(0, h, off, W, h, off, off, h, 0, off, h, D, W - off, h, 0, W - off, h, D);
  lines(wall, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }));
  group.visible = false;
  return group;
}

/** 바닥 칸 칠의 높이(칸). 깔개 윗면(약 0.03칸)보다 높아야 깔개에 가려지지 않는다. */
export const MARK_LIFT = 0.045;

/** 칠한 칸 모서리 반지름과 장소 구역·서는 자리 색(칸). */
export const MARK_CORNER = 0.16;
export const ZONE_COLOR = 0xffd23f;


/** 화면을 누른 곳의 벽: 누른 광선이 방 안쪽 벽 면(뒷벽·양옆 벽, 바닥~벽 높이)에 닿는 가장 가까운 곳. 없으면 null. */
export function wallUnderRay(ray: THREE.Ray): { wall: WallSide; along: number } | null {
  const planes: { wall: WallSide; plane: THREE.Plane }[] = [
    { wall: "back", plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), 0) },
    { wall: "left", plane: new THREE.Plane(new THREE.Vector3(1, 0, 0), 0) },
    { wall: "right", plane: new THREE.Plane(new THREE.Vector3(-1, 0, 0), ROOM.width) }
  ];
  let best: { wall: WallSide; along: number; distance: number } | null = null;
  const at = new THREE.Vector3();
  for (const { wall, plane } of planes) {
    if (!ray.intersectPlane(plane, at)) continue;
    if (at.y < 0 || at.y > ROOM.wallHeight) continue;
    const along = wall === "back" ? at.x : at.z;
    if (along < 0 || along > (wall === "back" ? ROOM.width : ROOM.depth)) continue;
    const distance = at.distanceTo(ray.origin);
    if (!best || distance < best.distance) best = { wall, along, distance };
  }
  return best ? { wall: best.wall, along: best.along } : null;
}

/** 편집 중 바닥에 칠한 칸, 벽에 칠한 자리, 서는 자리를 markGroup에 다시 만든다(옛 것은 해제한다). */
export function drawEditMarks(
  markGroup: THREE.Group,
  editMarks: EditMark[] | undefined,
  editWallMarks: EditWallMark[] | undefined,
  zone: EditZone | null | undefined
) {
  clearMarkGroup(markGroup);
  for (const mark of editMarks ?? []) {
    const w = mark.maxX - mark.minX;
    const d = mark.maxZ - mark.minZ;
    const m = new THREE.Mesh(
      roundedRectGeometry(Math.max(0.1, w - 0.06), Math.max(0.1, d - 0.06), MARK_CORNER),
      new THREE.MeshBasicMaterial({ color: mark.ok ? 0x8fe3b0 : 0xff4a3d, transparent: true, opacity: 0.55, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    // 깔개 윗면(약 0.03칸)보다 위에 깐다(깔개 위의 가구 칸이 깔개에 가려지지 않게)
    // 탁상형 소품의 자리는 받침 가구 윗면에 칠한다
    m.position.set((mark.minX + mark.maxX) / 2, (mark.y ?? 0) + MARK_LIFT, (mark.minZ + mark.maxZ) / 2);
    m.raycast = () => {};
    m.renderOrder = 2;
    markGroup.add(m);
  }
  for (const mark of editWallMarks ?? []) {
    // 벽 가구가 걸린 높이 범위에서 위아래로 조금 넉넉하게 칠한다
    const y = (mark.bottom + mark.top) / 2;
    const height = mark.top - mark.bottom + 0.2;
    const m = new THREE.Mesh(
      roundedRectGeometry(Math.max(0.1, mark.to - mark.from), height, MARK_CORNER),
      new THREE.MeshBasicMaterial({ color: mark.ok ? 0x8fe3b0 : 0xff4a3d, transparent: true, opacity: 0.45, depthWrite: false })
    );
    const mid = (mark.from + mark.to) / 2;
    // 벽 안쪽 면 바로 앞, 방 안쪽을 보게 둔다
    if (mark.wall === "back") m.position.set(mid, y, 0.012);
    else if (mark.wall === "left") {
      m.position.set(0.012, y, mid);
      m.rotation.y = Math.PI / 2;
    } else {
      m.position.set(ROOM.width - 0.012, y, mid);
      m.rotation.y = -Math.PI / 2;
    }
    m.raycast = () => {};
    m.renderOrder = 2;
    markGroup.add(m);
  }
  if (zone) {
    // 서는 자리(노랑 점). 장소 구역은 칠하지 않는다(사용자 결정)
    for (const spot of zone.approach) {
      const dot = new THREE.Mesh(
        zoneGeometry(spot, null, 0.14),
        new THREE.MeshBasicMaterial({ color: ZONE_COLOR, transparent: true, opacity: 0.9, depthWrite: false })
      );
      dot.rotation.x = -Math.PI / 2;
      dot.position.y = MARK_LIFT + 0.006;
      dot.raycast = () => {};
      dot.renderOrder = 3;
      markGroup.add(dot);
    }
  }
}
