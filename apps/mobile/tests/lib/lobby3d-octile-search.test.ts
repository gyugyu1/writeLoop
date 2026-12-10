import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { OctileSearch } from "@/lib/lobby3d/engine/octile-search";
import { findPath, isClearLine } from "@/lib/lobby3d/engine/pathfinding";

// 같은 8방향·모서리 규칙의 기준 탐색. 가중치가 없으면 예전 BFS의 발견 순서로 목표에서 끝낸다.
function reference(grid: Uint8Array, width: number, start: number, goal: number, weighted: boolean) {
  const queue = [start];
  const costs = new Map([[start, 0]]);
  let visited = 0;
  for (let head = 0; head < queue.length; head++) {
    if (weighted) {
      let best = head;
      for (let i = head + 1; i < queue.length; i++) if (costs.get(queue[i])! < costs.get(queue[best])!) best = i;
      [queue[head], queue[best]] = [queue[best], queue[head]];
    }
    const at = queue[head];
    visited++;
    const cost = costs.get(at)!;
    if (at === goal) return { cost, visited };
    for (const [dx, dz] of [[0,-1],[0,1],[-1,0],[1,0],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const x = at % width + dx;
      const next = at + dz * width + dx;
      if (x < 0 || x >= width || next < 0 || next >= grid.length || grid[next]) continue;
      if (dx && dz && (grid[at + dx] || grid[at + dz * width])) continue;
      const score = cost + (weighted ? (dx && dz ? 14 : 10) : 1);
      if (score >= (costs.get(next) ?? Infinity)) continue;
      if (!costs.has(next)) queue.push(next);
      costs.set(next, score);
      if (!weighted && next === goal) return { cost: score, visited };
    }
  }
  return { cost: Infinity, visited };
}

it("92×92 빈 격자에서 단일 목표 A*가 BFS의 1/20 미만만 확장하며 직선·대각선 비용이 정확하다", () => {
  const width = 92;
  const grid = new Uint8Array(width * width);
  const search = new OctileSearch(grid.length);
  for (const [x, z] of [[87, 0], [87, 87], [87, 53]]) {
    const goal = z * width + x;
    expect(search.run(grid, width, 0, goal)).toBe(true);
    expect(search.cost[goal]).toBe(10 * (x - z) + 14 * z);
    expect(search.visited).toBe(x + 1);
    expect(search.visited * 20).toBeLessThan(reference(grid, width, 0, goal, false).visited);
  }
});

it("장애물 우회 비용과 고립 판정이 Dijkstra와 일치하고 같은 작업 공간을 다시 쓴다", () => {
  const width = 14;
  const grid = new Uint8Array(width * width);
  const search = new OctileSearch(grid.length);
  for (let i = 0; i < grid.length; i++) grid[i] = (i * 31 % 43 < 10) ? 1 : 0;
  for (let goal = 1; goal < grid.length; goal++) {
    if (grid[goal]) continue;
    const expected = reference(grid, width, 0, goal, true).cost;
    expect(search.run(grid, width, 0, goal)).toBe(Number.isFinite(expected));
    if (Number.isFinite(expected)) expect(search.cost[goal]).toBe(expected);
  }
});

it("findPath가 막힌 모서리를 통과하지 않고, 열린 우회로를 직선화한 뒤 정확한 목표에서 끝난다", () => {
  const room = { width: 12, depth: 12 };
  const solid = new Set(["3,2", "2,3", "1,2", "2,1"]);
  const from = { x: 2.5, z: 2.5 };
  const goal = { x: 8.7, z: 8.5 };
  expect(findPath(from, [goal], solid, room)).toBeNull();
  const opened = new Set(["3,2", "2,3"]);
  const path = findPath(from, [goal], opened, room)!;
  expect(path[path.length - 1]).toEqual(goal);
  expect(path.length).toBeGreaterThan(1);
  path.forEach((p, i) => expect(isClearLine(i ? path[i - 1] : from, p, opened, room)).toBe(true));
  expect(findPath(from, [goal], new Set(), room)).toEqual([goal]);
});

it("기본 섬에서 집→시청 우회 비용이 Dijkstra와 같고 BFS보다 적게 확장한다", () => {
  const { size, places, solidTiles } = DEFAULT_VILLAGE_DATA;
  const { width, depth, originX, originZ } = size;
  const grid = Uint8Array.from({ length: width * depth }, (_, i) => {
    const x = originX + i % width, z = originZ + Math.floor(i / width);
    return Number(solidTiles.has(`${x},${z}`));
  });
  const index = (p: { x: number; z: number }) => (Math.floor(p.z) - originZ) * width + Math.floor(p.x) - originX;
  const start = index(places.home.approach[0]), goal = index(places.townHall.approach[0]);
  const search = new OctileSearch(grid.length);
  expect(search.run(grid, width, start, goal)).toBe(true);
  expect(search.cost[goal]).toBe(reference(grid, width, start, goal, true).cost);
  expect(search.visited * 10).toBeLessThan(reference(grid, width, start, goal, false).visited);
});

it("격자 밖에서 출발할 때 원본 장애물과 바깥 모서리를 지키고 같은 바깥 칸은 바로 도착한다", () => {
  const room = { width: 5, depth: 5, walkableAt: () => true };
  const from = { x: -.5, z: 2.5 }, goal = { x: 3.5, z: 1.5 };
  expect(findPath(from, [goal], new Set(), room)).toEqual([goal]);
  const fence = new Set(["0,2", "0,3", "-1,1"]);
  expect(findPath(from, [goal], fence, room)).toBeNull();
  expect(findPath(from, [from], fence, room)).toEqual([from]);
  expect(findPath(from, [{ x: -2, z: 2 }], fence, room)).toBeNull();
  expect(findPath(from, [goal], new Set(["3,1"]), room)).toBeNull();
});
