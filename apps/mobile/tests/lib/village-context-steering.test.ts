import { BODY_RADIUS, findPath } from "@/lib/lobby3d/engine/pathfinding";
import { DEFAULT_VILLAGE_DATA as village } from "@/lib/lobby3d/village";
import { ContextSteering, type Walker } from "@/lib/lobby3d/village-context-steering";
import { roamerFree, roamingSolidTiles, VillageRoaming } from "@/lib/lobby3d/village-roaming";

it.each([false, true])("마주 걷는 주민이 같은 목적지를 유지하고 서로 비켜 건넌다 (좁은 통로 %s)", narrow => {
  const bridge = village.terrain!.spec.bridges[0];
  const [x0, z0, x1, z1] = bridge.rect;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const horizontal = bridge.axis === "x";
  const ends = horizontal ? [{ x: x0 + .5, z: cz }, { x: x1 - .5, z: cz }]
    : [{ x: cx, z: z0 + .5 }, { x: cx, z: z1 - .5 }];
  // 같은 다리 위에 벽을 좁혀 주민 중심이 이동할 수 있는 폭을 1칸으로 제한한다.
  const data = narrow ? { ...village, size: { ...village.size, walkableAt: (x: number, z: number) =>
    roamerFree(village, x, z) && (!village.terrain!.bridgeAt(x, z) || Math.abs(horizontal ? z - cz : x - cx) <= .5) } } : village;
  const scene = new VillageRoaming(data, ["oliver", "hazel"], { now: new Date("2026-12-09T00:00:00Z"), random: () => 0.5 });
  const arrived = [false, false];
  const routes = scene.roamers.map((r, i) => {
    const path = findPath(ends[i], [ends[1 - i]], roamingSolidTiles(data), data.size);
    expect(path).not.toBeNull();
    Object.assign(r, ends[i], { state: "walk", path, stuckFrom: ends[i], socialCooldown: 99 });
    return path;
  });
  let minGap = Infinity;
  for (let i = 0; i < 600 && !arrived.every(Boolean); i++) {
    scene.update(1 / 30, null);
    const [a, b] = scene.roamers;
    minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.z - b.z));
    scene.roamers.forEach((r, j) => {
      expect(roamerFree(data, r.x, r.z)).toBe(true);
      if (arrived[j]) return;
      const goal = ends[1 - j];
      arrived[j] = Math.hypot(r.x - goal.x, r.z - goal.z) < .06;
      if (!arrived[j]) {
        expect(r.state).toBe("walk");
        expect(r.path).toBe(routes[j]);
      }
    });
  }
  expect(arrived).toEqual([true, true]);
  expect(minGap).toBeGreaterThanOrEqual(2 * BODY_RADIUS);
});


it("플레이어가 길 중앙에 서 있을 때 벽과 몸 반경을 지키며 지나간다", () => {
  const free = (x: number, z: number) => Math.abs(x) <= 1 && z >= 0 && z <= 6;
  const steering = new ContextSteering(free);
  const walker: Walker = { x: 0, z: 0, steering: null };
  const player = { x: 0, z: 3 };
  const goal = { x: 0, z: 6 };
  for (let i = 0; i < 600 && Math.hypot(goal.x - walker.x, goal.z - walker.z) >= .06; i++) {
    steering.walk(walker, goal, [walker], player, 1.3, 1 / 60);
    expect(free(walker.x, walker.z)).toBe(true);
    expect(Math.hypot(walker.x - player.x, walker.z - player.z)).toBeGreaterThanOrEqual(2 * BODY_RADIUS);
  }
  expect(Math.hypot(goal.x - walker.x, goal.z - walker.z)).toBeLessThan(.06);
});
