import { OctileSearch } from "./octile-search";
import { RESIDENT_INTERIORS, isResidentInterior } from "../resident-interiors";
import { activeSize, activeSolid, clothingFloorOf, currentArea, currentSolidTilesVersion, solidTiles } from "./area";
import { CLOTHING_MARKS, MARKS, SHOP_MARKS, activeVillageMarks } from "./marks";
import type { AreaSize, FloorPoint } from "./types";

/** 라룹이 몸 반지름. 출구 통로의 발 영역(exit-corridor CORRIDOR_BODY_RADIUS)도 같은 값으로 뺀다. */
export const BODY_RADIUS = 0.32;
const tileKey = (c: number, r: number) => `${c},${r}`;
/** 바닥 길이를 격자 칸 수로(1칸 격자면 길이 그대로). */
const gridSize = (length: number, cell: number) => (cell === 1 ? length : Math.round(length / cell));
/** 바닥이 시작하는 칸 번호(열, 행). 마을 섬처럼 바닥이 음수 좌표에서 시작하면 음수다. */
const gridOrigin = (room: AreaSize, cell: number): [number, number] => [Math.round((room.originX ?? 0) / cell), Math.round((room.originZ ?? 0) / cell)];
/** 길 찾기 격자의 깊이(칸): 바닥 깊이, 출구 통로가 있으면 통로 끝까지. */
const gridDepth = (room: AreaSize, cell: number) =>
  room.corridor ? Math.max(gridSize(room.depth, cell), Math.ceil((room.corridor.z1 - (room.originZ ?? 0)) / cell)) : gridSize(room.depth, cell);
/** 출구 통로의 발 영역 안인지. */
const inCorridor = (room: AreaSize, x: number, z: number) =>
  room.corridor !== undefined && room.corridor.x0 <= x && x <= room.corridor.x1 && room.corridor.z0 <= z && z <= room.corridor.z1;

// 아래 길 찾기는 막힌 칸(solid)과 방(room)을 받을 수 있다. 주지 않으면 지금 배치의 막힌 칸과 지금 방이다
// (편집 모드는 편집 중인 배치의 칸을 주고, 방에 배치 맞추기는 새 방을 준다).

export function isBlocked(x: number, z: number, solid: ReadonlySet<string> = activeSolid(), room: AreaSize = activeSize()): boolean {
  const ox = room.originX ?? 0;
  const oz = room.originZ ?? 0;
  if (x < ox + 0.25 || x > ox + room.width - 0.25 || z < oz + 0.45 || z > oz + room.depth) return true;
  const cell = room.cell ?? 1;
  const c = Math.floor(x / cell);
  const r = Math.floor(z / cell);
  const cols = gridSize(room.width, cell);
  const rows = gridSize(room.depth, cell);
  const [oc, or] = gridOrigin(room, cell);
  // 방 안 칸은 막힌 칸 배열(캐시)로 본다(칸마다 글자 키를 만들지 않게). 방 끝(z = 깊이)처럼 배열 밖이면 목록에서 찾는다
  if (c >= oc && r >= or && c - oc < cols && r - or < rows) return blockedGrid(solid, cols, rows, oc, or)[(r - or) * cols + (c - oc)] === 1;
  return solid.has(tileKey(c, r));
}

/** 라이트루프가 그 자리에 설 수 있는지(몸 둘레까지 본다). */
export function isFree(x: number, z: number, solid: ReadonlySet<string> = activeSolid(), room: AreaSize = activeSize()): boolean {
  // 출구 앞 돌출 통로: 바닥과 합친 ㅗ자 모양. 통로 좌우 바깥은 바닥 검사로 막힌다
  if (inCorridor(room, x, z)) return true;
  if (room.canTravel && !room.canTravel(x, z, x, z, BODY_RADIUS)) return false;
  if (room.waterClear && !room.waterClear(x, z, BODY_RADIUS)) return false;
  if (room.walkableAt) return room.walkableAt(x, z);
  return (
    !isBlocked(x - BODY_RADIUS, z, solid, room) &&
    !isBlocked(x + BODY_RADIUS, z, solid, room) &&
    !isBlocked(x, z - BODY_RADIUS, solid, room) &&
    !isBlocked(x, z + 0.15, solid, room)
  );
}

export function isClearLine(a: FloorPoint, b: FloorPoint, solid: ReadonlySet<string> = activeSolid(), room: AreaSize = activeSize()): boolean {
  if (room.canTravel && !room.canTravel(a.x, a.z, b.x, b.z, BODY_RADIUS)) return false;
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.12);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    if (!isFree(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, solid, room)) return false;
  }
  return true;
}

// Terrain belongs to a layout, independently of the solid set (resident door buffers differ).
// Cache sampled, adjacent grid edges for repeated A* and resident reachability searches.
type GridEdge = (x: number, z: number, nx: number, nz: number) => boolean;
const terrainEdges = new WeakMap<AreaSize, GridEdge>();
function gridEdge(room: AreaSize): GridEdge | undefined {
  if (!room.canTravel && !room.waterClear) return undefined;
  const cached = terrainEdges.get(room);
  if (cached) return cached;
  const cell = room.cell ?? 1;
  const [oc, or] = gridOrigin(room, cell);
  const width = gridSize(room.width, cell), depth = gridDepth(room, cell);
  const edges = new Uint8Array(width * depth * 9);
  const clear: GridEdge = (x, z, nx, nz) => {
    const inside = x >= 0 && x < width && z >= 0 && z < depth;
    const index = (z * width + x) * 9 + (nz - z + 1) * 3 + nx - x + 1;
    if (inside && edges[index]) return edges[index] === 1;
    const ax = (x + oc + 0.5) * cell, az = (z + or + 0.5) * cell;
    const dx = (nx - x) * cell, dz = (nz - z) * cell;
    let open = room.canTravel?.(ax, az, ax + dx, az + dz, BODY_RADIUS) ?? true;
    if (open && room.waterClear) {
      const steps = Math.ceil(Math.hypot(dx, dz) / 0.12);
      for (let i = 0; i <= steps; i++) {
        if (!room.waterClear(ax + dx * i / steps, az + dz * i / steps, BODY_RADIUS)) {
          open = false;
          break;
        }
      }
    }
    if (inside) edges[index] = open ? 1 : 2;
    return open;
  };
  terrainEdges.set(room, clear);
  return clear;
}

function smoothPath(from: FloorPoint, tiles: FloorPoint[], solid: ReadonlySet<string>, room: AreaSize): FloorPoint[] | null {
  const points: FloorPoint[] = [];
  let cur: FloorPoint = from;
  let i = 0;
  while (i < tiles.length) {
    let j = tiles.length - 1;
    while (j > i && !isClearLine(cur, tiles[j], solid, room)) j -= 1;
    if ((room.canTravel || room.waterClear) && j === i && !isClearLine(cur, tiles[j], solid, room)) {
      // An off-center start can graze a wall even when the BFS center-to-center edge is clear.
      const cell = room.cell ?? 1;
      const center = { x: (Math.floor(cur.x / cell) + 0.5) * cell, z: (Math.floor(cur.z / cell) + 0.5) * cell };
      if (i !== 0 || !isClearLine(cur, center, solid, room) || !isClearLine(center, tiles[j], solid, room)) return null;
      points.push(center);
    }
    points.push(tiles[j]);
    cur = tiles[j];
    i = j + 1;
  }
  return points;
}

const blockedGrids = new WeakMap<ReadonlySet<string>, { width: number; depth: number; oc: number; or: number; size: number; version: number; blocked: Uint8Array }>();

/**
 * 막힌 칸 목록을 칸 번호(r × 너비 + c)마다 1인 배열로 바꾼다. 길 찾기는 한 번 누를 때 여러 번 불리므로(설 자리 고르기)
 * 같은 목록·같은 크기면 만든 배열을 다시 쓴다. 방의 막힌 칸은 같은 Set을 고쳐 쓰므로 고칠 때 늘리는 번호로 가린다.
 */
function blockedGrid(solid: ReadonlySet<string>, width: number, depth: number, oc = 0, or = 0): Uint8Array {
  const version = solid === solidTiles ? currentSolidTilesVersion() : 0;
  const cached = blockedGrids.get(solid);
  if (cached && cached.width === width && cached.depth === depth && cached.oc === oc && cached.or === or && cached.size === solid.size && cached.version === version) return cached.blocked;
  const blocked = new Uint8Array(width * depth);
  for (const key of solid) {
    const comma = key.indexOf(",");
    const c = Number(key.slice(0, comma)) - oc;
    const r = Number(key.slice(comma + 1)) - or;
    if (Number.isInteger(c) && Number.isInteger(r) && c >= 0 && r >= 0 && c < width && r < depth) blocked[r * width + c] = 1;
  }
  blockedGrids.set(solid, { width, depth, oc, or, size: solid.size, version, blocked });
  return blocked;
}

const corridorGrids = new WeakMap<Uint8Array, { corridor: AreaSize["corridor"]; depth: number; blocked: Uint8Array }>();

/**
 * 1칸 격자(방·마을)의 막힌 칸 배열. 출구 통로가 있으면 바닥 깊이 너머의 통로 줄을 덧붙인다:
 * 통로 줄은 칸 가운데에 설 수 있는 칸만 열린다(통로 좌우 바깥 칸은 막힌다). 바닥 줄은 막힌 칸 목록 그대로다.
 */
function cellGrid(solid: ReadonlySet<string>, room: AreaSize, width: number, depth: number, oc: number, or: number): Uint8Array {
  const floorRows = gridSize(room.depth, 1);
  const base = blockedGrid(solid, width, floorRows, oc, or);
  if (!room.corridor || depth <= floorRows) return base;
  const cached = corridorGrids.get(base);
  if (cached && cached.corridor === room.corridor && cached.depth === depth) return cached.blocked;
  const blocked = new Uint8Array(width * depth);
  blocked.set(base);
  for (let r = floorRows; r < depth; r += 1) {
    for (let c = 0; c < width; c += 1) {
      if (!isFree(c + oc + 0.5, r + or + 0.5, solid, room)) blocked[r * width + c] = 1;
    }
  }
  corridorGrids.set(base, { corridor: room.corridor, depth, blocked });
  return blocked;
}

const standGrids = new WeakMap<ReadonlySet<string>, { width: number; depth: number; cell: number; oc: number; or: number; corridor: AreaSize["corridor"]; blocked: Uint8Array }>();

/** 잘게 나눈 격자에서 칸 가운데에 라룹이가 설 수 없는 칸마다 1인 배열(막힌 칸 목록마다 한 번 만든다. 가구점 막힌 칸은 바뀌지 않는다). */
function standGrid(solid: ReadonlySet<string>, room: AreaSize, width: number, depth: number): Uint8Array {
  const cell = room.cell ?? 1;
  const [oc, or] = gridOrigin(room, cell);
  const cached = standGrids.get(solid);
  if (cached && cached.width === width && cached.depth === depth && cached.cell === cell && cached.oc === oc && cached.or === or && cached.corridor === room.corridor) return cached.blocked;
  const blocked = new Uint8Array(width * depth);
  for (let r = 0; r < depth; r += 1) {
    for (let c = 0; c < width; c += 1) {
      if (!isFree((c + oc + 0.5) * cell, (r + or + 0.5) * cell, solid, room)) blocked[r * width + c] = 1;
    }
  }
  standGrids.set(solid, { width, depth, cell, oc, or, corridor: room.corridor, blocked });
  return blocked;
}

/** 글자 키로 찾는 예전 방식(시작 칸이 방 밖일 때만 쓴다). goals는 설 수 있는 곳만 준다. */
function findPathByKeys(
  from: FloorPoint,
  goals: FloorPoint[],
  solid: ReadonlySet<string> = activeSolid(),
  room: AreaSize = activeSize()
): FloorPoint[] | null {
  const reachable = goals;
  const cell = room.cell ?? 1;
  const cols = gridSize(room.width, cell);
  const rows = gridDepth(room, cell);
  const [oc, or] = gridOrigin(room, cell);
  const sc = Math.floor(from.x / cell);
  const sr = Math.floor(from.z / cell);
  const start = tileKey(sc, sr);
  const goalByTile = new Map<string, FloorPoint>();
  reachable.forEach((g) => {
    const k = tileKey(Math.floor(g.x / cell), Math.floor(g.z / cell));
    if (!goalByTile.has(k)) goalByTile.set(k, g);
  });
  const edgeClear = gridEdge(room);
  let end = goalByTile.has(start) ? start : "";
  const prev = new Map<string, string>([[start, ""]]);
  const queue: [number, number][] = [[sc, sr]];
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (!end && queue.length) {
    const [c, r] = queue.shift()!;
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      const k = tileKey(nc, nr);
      if (nc < oc || nr < or || nc >= oc + cols || nr >= or + rows) continue;
      if (solid.has(k) || prev.has(k)) continue;
      if (dc !== 0 && dr !== 0 && (solid.has(tileKey(c + dc, r)) || solid.has(tileKey(c, r + dr)))) continue;
      if (edgeClear && !edgeClear(c - oc, r - or, nc - oc, nr - or)) continue;
      prev.set(k, tileKey(c, r));
      if (goalByTile.has(k)) {
        end = k;
        break;
      }
      queue.push([nc, nr]);
    }
  }
  if (!end) return null;
  const goal = goalByTile.get(end)!;
  const tiles: FloorPoint[] = [];
  let walk = end;
  while (walk && walk !== start) {
    const [c, r] = walk.split(",").map(Number);
    tiles.unshift({ x: (c + 0.5) * cell, z: (r + 0.5) * cell });
    walk = prev.get(walk) ?? "";
  }
  tiles.push({ x: goal.x, z: goal.z });
  return smoothPath(from, tiles, solid, room);
}

const reachableTerrain = new WeakMap<Uint8Array, { room: AreaSize; seen: Uint8Array }>();

/**
 * goals 하나하나에 from에서 걸어갈 수 있는지(차례대로). findPath(from, [goal])가 null이 아닌지와 같은 답을 칸 단위 너비 우선 탐색 한 번으로 준다
 * (길을 펴지 않아 넓은 마을에서 여러 장소를 한꺼번에 볼 때 빠르다). 1칸 격자(방·마을)만 받는다. 시작 칸이 바닥 밖이면 goal마다 findPath로 본다.
 */
export function reachableGoals(
  from: FloorPoint,
  goals: readonly FloorPoint[],
  solid: ReadonlySet<string> = activeSolid(),
  room: AreaSize = activeSize()
): boolean[] {
  const width = room.width;
  const depth = gridDepth(room, 1);
  const [oc, or] = gridOrigin(room, 1);
  const inRoom = (c: number, r: number) => c >= oc && r >= or && c < oc + width && r < or + depth;
  const indexOf = (c: number, r: number) => (r - or) * width + (c - oc);
  const sc = Math.floor(from.x);
  const sr = Math.floor(from.z);
  if ((room.cell ?? 1) !== 1 || !inRoom(sc, sr)) return goals.map((g) => findPath(from, [g], solid, room) !== null);
  const edgeClear = gridEdge(room);
  const blocked = cellGrid(solid, room, width, depth, oc, or);
  const start = indexOf(sc, sr);
  const cached = reachableTerrain.get(blocked);
  let seen = cached?.room === room ? cached.seen : undefined;
  if (!seen?.[start]) {
    const isSolid = (c: number, r: number) => (inRoom(c, r) ? blocked[indexOf(c, r)] === 1 : solid.has(tileKey(c, r)));
    // findPath와 같은 규칙: 막힌 칸에는 들어가지 않고, 대각선은 옆 두 칸이 모두 비었을 때만 간다
    seen = new Uint8Array(width * depth);
    const queue = new Int32Array(width * depth);
    let head = 0;
    let tail = 0;
    seen[indexOf(sc, sr)] = 1;
    queue[tail++] = indexOf(sc, sr);
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (head < tail) {
      const at = queue[head++];
      const c = (at % width) + oc;
      const r = (at - (at % width)) / width + or;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (!inRoom(nc, nr)) continue;
        const k = indexOf(nc, nr);
        if (blocked[k] === 1 || seen[k] === 1) continue;
        if (dc !== 0 && dr !== 0 && (isSolid(c + dc, r) || isSolid(c, r + dr))) continue;
        if (edgeClear && !edgeClear(c - oc, r - or, nc - oc, nr - or)) continue;
        seen[k] = 1;
        queue[tail++] = k;
      }
    }
    // Terrain edges are reversible. Residents on the same island share this flood fill.
    // A blocked starting tile may have exits into two disconnected regions.
    if (edgeClear && !blocked[start]) reachableTerrain.set(blocked, { room, seen });
  }
  return goals.map((g) => {
    if (!isFree(g.x, g.z, solid, room)) return false;
    const c = Math.floor(g.x);
    const r = Math.floor(g.z);
    return inRoom(c, r) && seen[indexOf(c, r)] === 1;
  });
}

let singleSearch = new OctileSearch(0);

/**
 * from에서 goals 중 가장 가까운 곳까지 가는 길(꺾이는 점들). 마지막 점은 고른 goal 그대로다.
 * 칸 단위(대각선 포함)로 찾은 뒤, 막힘 없이 곧게 갈 수 있는 점은 건너뛰어 자연스럽게 편다.
 * 갈 수 없으면 null.
 */
export function findPath(
  from: FloorPoint,
  goals: FloorPoint[],
  solid: ReadonlySet<string> = activeSolid(),
  room: AreaSize = activeSize()
): FloorPoint[] | null {
  const reachable = goals.filter((g) => isFree(g.x, g.z, solid, room));
  if (reachable.length === 0) return null;
  // 칸 번호(r × 너비 + c)와 숫자 배열로 찾는다. 칸마다 글자 키를 만들고 큐 앞을 당기면(shift) 마을처럼 넓은 곳에서
  // 휴대폰(Hermes)으로 수십 ms가 걸려 걷기 시작할 때 프레임이 끊겼다. 여러 목표 중 하나를 고를 때는 기존 너비 우선 순서를 유지한다.
  const cell = room.cell ?? 1;
  const width = gridSize(room.width, cell);
  const depth = gridDepth(room, cell);
  // 칸 번호는 바닥 시작 칸(oc, or)에서 잰다. 막힌 칸 열쇠와 좌표는 절대 칸 번호 그대로다
  const [oc, or] = gridOrigin(room, cell);
  const inRoom = (c: number, r: number) => c >= oc && r >= or && c < oc + width && r < or + depth;
  const indexOf = (c: number, r: number) => (r - or) * width + (c - oc);
  // 1칸 격자(방·마을)는 막힌 칸으로 찾는다(칸 가운데는 칸 끝에서 0.5라 몸 둘레가 들어간다).
  // 잘게 나눈 격자(가구점)는 칸 가운데에 라룹이가 설 수 없는 칸을 막힌 것으로 본다(막힌 칸 바로 옆 칸 가운데는 몸 둘레보다 가까울 수 있다)
  const sc = Math.floor(from.x / cell);
  const sr = Math.floor(from.z / cell);
  const edgeClear = gridEdge(room);
  const outside = !inRoom(sc, sr);
  if (outside && goals.length !== 1) return findPathByKeys(from, reachable, solid, room);
  // 격자 밖에서 진입할 때는 기존 글자 키 탐색처럼 solid 원본만 본다.
  const blocked = outside ? blockedGrid(solid, width, depth, oc, or) :
    cell === 1 ? cellGrid(solid, room, width, depth, oc, or) : standGrid(solid, room, width, depth);
  const startIndex = outside ? blocked.length : indexOf(sc, sr);
  let prev: Int32Array;
  let end: number;
  let goal: FloorPoint;
  if (goals.length === 1) {
    goal = reachable[0];
    const c = Math.floor(goal.x / cell);
    const r = Math.floor(goal.z / cell);
    if (!inRoom(c, r)) return outside && c === sc && r === sr ? [{ x: goal.x, z: goal.z }] : null;
    end = indexOf(c, r);
    if (outside && blocked[end]) return null;
    const capacity = blocked.length + (outside ? 1 : 0);
    if (singleSearch.parent.length < capacity) singleSearch = new OctileSearch(capacity);
    const entry = outside ? { x: sc - oc, z: sr - or, solid: (x: number, z: number) => solid.has(tileKey(x + oc, z + or)) } : undefined;
    if (!singleSearch.run(blocked, width, startIndex, end, entry, edgeClear)) return null;
    prev = singleSearch.parent;
  } else {
    const goalByTile = new Map<number, FloorPoint>();
    reachable.forEach((g) => {
      const c = Math.floor(g.x / cell);
      const r = Math.floor(g.z / cell);
      if (!inRoom(c, r)) return;
      const k = indexOf(c, r);
      if (!goalByTile.has(k)) goalByTile.set(k, g);
    });
    // prev: 그 칸에 처음 온 칸 번호 + 1(0은 아직 오지 않음). 시작 칸은 자기 자신 + 1
    prev = new Int32Array(width * depth);
    prev[startIndex] = startIndex + 1;
    end = goalByTile.has(startIndex) ? startIndex : -1;
    const queue = new Int32Array(width * depth);
    let head = 0;
    let tail = 0;
    queue[tail++] = startIndex;
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (end < 0 && head < tail) {
      const at = queue[head++];
      const c = (at % width) + oc;
      const r = (at - (at % width)) / width + or;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (!inRoom(nc, nr)) continue;
        const k = indexOf(nc, nr);
        // 설 수 있는 goal의 칸은 막혔어도 들어간다(잘게 나눈 격자에서 goal 칸 가운데가 몸 둘레에 걸릴 때. 1칸 격자에서는 그런 칸이 없다)
        if ((blocked[k] === 1 && !goalByTile.has(k)) || prev[k] !== 0) continue;
        if (dc !== 0 && dr !== 0 && (blocked[indexOf(c + dc, r)] || blocked[indexOf(c, r + dr)])) continue;
        if (edgeClear && !edgeClear(c - oc, r - or, nc - oc, nr - or)) continue;
        prev[k] = at + 1;
        if (goalByTile.has(k)) {
          end = k;
          break;
        }
        queue[tail++] = k;
      }
    }
    if (end < 0) return null;
    goal = goalByTile.get(end)!;
  }
  const tiles: FloorPoint[] = [];
  for (let walk = end; walk !== startIndex; walk = prev[walk] - 1) {
    const c = walk % width;
    tiles.unshift({ x: (c + oc + 0.5) * cell, z: ((walk - c) / width + or + 0.5) * cell });
  }
  tiles.push({ x: goal.x, z: goal.z });
  return smoothPath(from, tiles, solid, room);
}

/**
 * from에서 가장 가까운, 설 수 있고 입구까지 걸어갈 수 있는 칸 가운데. 입구까지 갈 수 있는 칸이 없으면 설 수 있는 가장 가까운 칸, 그것도 없으면 null.
 */
export function nearestOpenSpot(from: FloorPoint): FloorPoint | null {
  // 입구: 방은 밖으로 나가는 발판 안쪽, 마을은 라룹이 집 문 앞, 가구점은 출입문 안쪽
  const area = currentArea();
  const floor = clothingFloorOf(area);
  const entry = isResidentInterior(area) ? RESIDENT_INTERIORS[area].exit.approach :
    area === "village"
      ? activeVillageMarks().home.approach
      : area === "shop"
        ? SHOP_MARKS.shopExit.approach
        : floor === 1
          ? CLOTHING_MARKS.clothingExit.approach
          : floor === 2
            ? CLOTHING_MARKS.clothingDown.approach
            : MARKS.door.approach;
  return firstOpenSpot(from, (spot) => findPath(spot, entry) !== null) ?? nearestFreeSpot(from);
}

/**
 * 지금 구역에서 설 수 있는 칸 가운데를 from에서 가까운 순으로 보며, accept가 처음 받아들이는 칸(없으면 null).
 * 순서는 거리순이고 같은 거리면 칸 순서(열, 행)다. 마을은 칸이 수천 개라 모두 줄 세우면 휴대폰에서 느려서,
 * 가까운 칸부터 하나씩 고르다가 많이 퇴짜 맞으면 그때 나머지를 줄 세운다.
 */
function firstOpenSpot(from: FloorPoint, accept: (spot: FloorPoint) => boolean): FloorPoint | null {
  const size = activeSize();
  const cell = size.cell ?? 1;
  const [oc, or] = gridOrigin(size, cell);
  const spots: FloorPoint[] = [];
  for (let c = oc; c < oc + gridSize(size.width, cell); c += 1) {
    for (let r = or; r < or + gridDepth(size, cell); r += 1) {
      const x = (c + 0.5) * cell;
      const z = (r + 0.5) * cell;
      if (isFree(x, z)) spots.push({ x, z });
    }
  }
  const distance = spots.map((spot) => Math.hypot(spot.x - from.x, spot.z - from.z));
  const used = new Uint8Array(spots.length);
  for (let tries = 0; tries < 24; tries += 1) {
    let best = -1;
    for (let i = 0; i < spots.length; i += 1) {
      if (used[i] === 0 && (best < 0 || distance[i] < distance[best])) best = i;
    }
    if (best < 0) return null;
    if (accept(spots[best])) return spots[best];
    used[best] = 1;
  }
  const order = spots.map((_, i) => i).filter((i) => used[i] === 0);
  order.sort((a, b) => distance[a] - distance[b]);
  for (const i of order) if (accept(spots[i])) return spots[i];
  return null;
}

/** 지금 구역에서 from에 가장 가까운 설 수 있는 칸 가운데(없으면 null). */
function nearestFreeSpot(from: FloorPoint): FloorPoint | null {
  return firstOpenSpot(from, () => true);
}

/** 마을에서 걸어갈 수 없는 곳을 눌렀을 때 갈 곳: point에서 가장 가까운, from에서 걸어갈 수 있는 칸 가운데. 없으면 null. */
export function nearestReachableSpot(from: FloorPoint, point: FloorPoint): FloorPoint | null {
  return firstOpenSpot(point, (spot) => findPath(from, [spot]) !== null);
}
