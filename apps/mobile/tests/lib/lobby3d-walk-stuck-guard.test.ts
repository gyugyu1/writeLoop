// 2차 실기기 QA N-3(2026-12-06): 지도 자동 걷기(헤이즐 집 → 마일로 집)가 연못 가장자리에서 약 25초 멈췄고, 다른 곳을 눌러야 다시 움직였다.
// 걷는 길의 다음 점으로 가는 곧은 줄이 막힌 곳(물·건물 모서리)을 지나면, 가속으로 길에서 조금 벗어난 라룹이가 가장자리에 붙어
// x·z 어느 쪽으로도 미끄러지지 못하고 그 자리에 섰다(길을 다시 찾지 않았다). 일정 시간 나아가지 못하면 길을 다시 찾고,
// 그래도 안 되면 걷기를 풀어 멈춘다.
import { LobbySim, applyArea, isFree, type FloorPoint } from "@/lib/lobby3d/engine";
import { PATH_STUCK } from "@/lib/lobby3d/engine/sim";
import { VILLAGE_BUILDINGS, VILLAGE_PLACES } from "@/lib/lobby3d/village";

let now = 1_000_000;

function run(sim: LobbySim, seconds: number, until?: () => boolean): number {
  for (let t = 0; t < seconds; t += 0.05) {
    now += 50;
    sim.update(0.05, now);
    if (until?.()) return t;
  }
  return seconds;
}

type Internal = { path: FloorPoint[] };
const pathOf = (sim: LobbySim) => (sim as unknown as Internal).path;

beforeAll(() => applyArea("village"));
afterAll(() => applyArea("room"));

/** 문 앞 자리와 그 건물 땅 가운데(막힌 곳). */
function doorAndInside(id: keyof typeof VILLAGE_PLACES) {
  const door = VILLAGE_PLACES[id]!.approach[0];
  const lot = VILLAGE_BUILDINGS.find((b) => b.id === id)!;
  const [x0, z0, x1, z1] = lot.rect;
  const inside = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
  return { door, inside };
}

describe("자동 걷기 끼임 가드", () => {
  it("다음 점으로 가는 곧은 줄이 막혀 가장자리에 붙으면 잠시 뒤 길을 다시 찾아 끝까지 간다", () => {
    const { door, inside } = doorAndInside("home");
    expect(isFree(inside.x, inside.z)).toBe(false);
    const goal = VILLAGE_PLACES.furnitureShop!.approach[0];
    const sim = new LobbySim({ x: door.x, z: door.z, random: () => 0.5 });
    expect(sim.goTo(goal, null)).toBe(true);
    // 재현: 길 맨 앞 점이 막힌 곳 너머(건물 안)라 그쪽으로 걷다 벽에 붙는다
    pathOf(sim).unshift(inside);
    const stuckAt = run(sim, 3);
    expect(stuckAt).toBe(3);
    const took = run(sim, 40, () => !sim.walking);
    expect(sim.walking).toBe(false);
    expect(took).toBeLessThan(30);
    expect(Math.hypot(sim.x - goal.x, sim.z - goal.z)).toBeLessThan(0.1);
  });

  it("길을 다시 찾아도 갈 수 없으면(끝 점이 막힘) 몇 번 만에 걷기를 풀고 멈춘다(25초씩 서 있지 않는다)", () => {
    const { door, inside } = doorAndInside("home");
    const sim = new LobbySim({ x: door.x, z: door.z, random: () => 0.5 });
    expect(sim.goTo(VILLAGE_PLACES.furnitureShop!.approach[0], null)).toBe(true);
    pathOf(sim).splice(0, pathOf(sim).length, inside);
    const limit = PATH_STUCK.seconds * (PATH_STUCK.maxReplans + 1) + 2;
    run(sim, limit, () => !sim.walking);
    expect(sim.walking).toBe(false);
    expect(Math.hypot(sim.vx, sim.vz)).toBe(0);
    expect(isFree(sim.x, sim.z)).toBe(true);
  });

  it("잘 걷는 동안은 길을 다시 찾지 않는다(같은 길 그대로 도착)", () => {
    const { door } = doorAndInside("home");
    const goal = VILLAGE_PLACES.furnitureShop!.approach[0];
    const sim = new LobbySim({ x: door.x, z: door.z, random: () => 0.5 });
    expect(sim.goTo(goal, null)).toBe(true);
    const planned = pathOf(sim).map((p) => ({ ...p }));
    let replanned = false;
    run(sim, 60, () => {
      const path = pathOf(sim);
      const tail = planned.slice(planned.length - path.length);
      if (path.some((p, i) => p.x !== tail[i].x || p.z !== tail[i].z)) replanned = true;
      return !sim.walking;
    });
    expect(sim.walking).toBe(false);
    expect(replanned).toBe(false);
  });
});
