import { BODY_RADIUS, findPath, isClearLine } from "@/lib/lobby3d/engine/pathfinding";
import { CameraSpring, dialogueCameraPose } from "@/lib/lobby3d/engine/camera";
import { DEFAULT_VILLAGE_DATA as village } from "@/lib/lobby3d/village";
import { ContextSteering, type Walker } from "@/lib/lobby3d/village-context-steering";
import { roamerFree, roamingSolidTiles, VillageRoaming } from "@/lib/lobby3d/village-roaming";

it("주민이 옥타일 경로의 두 계단을 따라 정상에 오르고 카메라와 대화 구도가 발 높이에 수렴한다", () => {
  const [lower, upper] = village.terrain!.spec.terraces!.inclines;
  const start = { x: lower.x - 1, z: lower.z + 2 };
  const goal = { x: upper.x + 2, z: upper.z - 2 };
  const solid = roamingSolidTiles(village);
  const path = findPath(start, [goal], solid, village.size);
  expect(path?.at(-1)).toEqual(goal);
  const scene = new VillageRoaming(village, ["oliver"], { random: () => .5 });
  const resident = scene.roamers[0];
  Object.assign(resident, start, { state: "walk", plan: null, path, steering: null, stuckFrom: start });
  const camera = new CameraSpring();
  const focus = { ...start, y: 0 };
  const heights = new Set<number>();
  const dt = 1 / 30;
  for (let frame = 0; frame < 1800 && Math.hypot(goal.x - resident.x, goal.z - resident.z) >= .06; frame++) {
    const before = { x: resident.x, z: resident.z };
    scene.update(dt, null);
    expect(isClearLine(before, resident, solid, village.size)).toBe(true);
    const y = village.getTerrainHeight(resident.x, resident.z);
    heights.add(Math.floor(y));
    camera.follow(focus, { x: resident.x, y, z: resident.z }, dt);
    expect(focus.y).toBeLessThanOrEqual(4);
  }
  expect(Math.hypot(goal.x - resident.x, goal.z - resident.z)).toBeLessThan(.06);
  expect(heights).toEqual(new Set([0, 1, 2, 3, 4]));
  for (let i = 0; i < 90; i++) camera.follow(focus, { ...goal, y: 4 }, dt);
  expect(focus.y).toBeCloseTo(4, 5);
  const npc = { ...goal, x: goal.x + 1, y: 4 };
  const talk = dialogueCameraPose(focus, npc, 1);
  const base = { ...talk, lookAt: focus };
  camera.transition(base, null, dt, false);
  expect(camera.transition(base, talk, dt, false).lookAt.y).toBeGreaterThan(focus.y);
  for (let i = 0; i < 90; i++) camera.transition(base, talk, dt, false);
  expect(camera.transition(base, talk, dt, false).lookAt.y).toBeCloseTo(talk.lookAt.y);
  for (let i = 0; i < 90; i++) camera.transition(base, null, dt, false);
  expect(camera.active).toBe(false);
});

it("절벽 바로 위 주민은 아래의 플레이어에게 인사하지 않고 같은 단에서만 인사한다", () => {
  const lower = village.terrain!.spec.terraces!.inclines[0];
  const x = lower.x + 21, edge = lower.z + 14;
  const above = { x, z: edge - .65 }, below = { x, z: edge + .65 };
  expect(village.getTerrainHeight(x, above.z) - village.getTerrainHeight(x, below.z)).toBe(2);
  const scene = new VillageRoaming(village, ["oliver"], { random: () => .5 });
  const resident = scene.roamers[0];
  Object.assign(resident, above, { state: "idle", stateDuration: 20 });
  scene.update(.05, below);
  expect(resident.greetingExit).toBeNull();
  scene.update(.05, { x: x - 1.3, z: above.z });
  expect(resident.state).toBe("greetPlayer");
});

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
