// 2차 실기기 QA N-3(2026-12-06): 지도 자동 걷기(헤이즐 집 → 마일로 집)가 연못 가장자리에서 약 25초 멈췄고, 다른 곳을 눌러야 다시 움직였다.
// 걷는 길의 다음 점으로 가는 곧은 줄이 막힌 곳(물·건물 모서리)을 지나면, 가속으로 길에서 조금 벗어난 라룹이가 가장자리에 붙어
// x·z 어느 쪽으로도 미끄러지지 못하고 그 자리에 섰다(길을 다시 찾지 않았다). 일정 시간 나아가지 못하면 길을 다시 찾고,
// 그래도 안 되면 걷기를 풀어 멈춘다.
import { LobbySim, applyArea, isFree, type FloorPoint } from "@/lib/lobby3d/engine";
import { BODY } from "@/lib/lobby3d/engine/bodies";
import { applyVillageData } from "@/lib/lobby3d/engine/marks";
import { PATH_STUCK } from "@/lib/lobby3d/engine/sim";
import { DEFAULT_VILLAGE_DATA, VILLAGE_BUILDINGS, VILLAGE_PLACES, buildVillageData } from "@/lib/lobby3d/village";
import sites from "../__fixtures__/village-stuck-sites.json";
import { DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from "@/lib/lobby3d/village";

// Preserve the original field reports' obstacles and door positions across generator revisions.
function regressionSite(seed: number): VillageLayout {
  const site = sites.find(s => s.seed === seed)!;
  const base = DEFAULT_VILLAGE_LAYOUT;
  return { ...base, width: 92, depth: 92, originX: -17, originZ: -20, boundary: { ...base.boundary, radius: 45 },
    buildings: base.buildings.map((b, i) => ({ ...b, rect: site.lots[i].slice(0, 4), door: site.lots[i][4] })),
    paths: site.paths, trees: site.trees, terrain: site.terrain } as unknown as VillageLayout;
}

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

// 3차 실기기 QA N-3(2026-12-07): 지도로 가구점에 걸어가다 나무 군락 사이에서 25초 넘게 멈췄고, 목적지에 닿지 못했다.
// 나무 옆에 선 이웃(물 주기·인사하러 멈춤)의 몸과 나무·건물 사이에 끼면, 몸 둘레로 밀려났다 다시 들어가기를 몇 프레임마다 되풀이했다.
// 프레임 하나만 앞으로 가도 끼임·비집기 시간이 처음으로 돌아가 둘 다 끝내 돌지 않았다. 나아감을 창의 처음 자리에서 잰 순전진으로 보면 비집고 지나간다.
/** 서 있는 이웃 몸 하나를 두고 from에서 가구점까지 지도 걷기를 한다. 걸린 시간(초)과 가장 오래 제자리(1초 동안 0.3칸 미만)에 머문 시간을 돌려준다. */
function walkPastStandingNeighbor(from: FloorPoint, body: FloorPoint, limit = 40) {
  const sim = new LobbySim({ x: from.x, z: from.z, random: () => 0.5 });
  expect(sim.goTo(null, "furnitureShop")).toBe(true);
  sim.bodies = [{ id: "oliver", x: body.x, z: body.z, radius: BODY.npcRadius }];
  const trail: { t: number; x: number; z: number }[] = [];
  let t = 0;
  let stall = 0;
  let longestStall = 0;
  while (t < limit && sim.walking) {
    t += 0.05;
    now += 50;
    sim.update(0.05, now);
    trail.push({ t, x: sim.x, z: sim.z });
    while (trail.length > 1 && t - trail[0].t > 1) trail.shift();
    const first = trail[0];
    stall = t - first.t >= 0.95 && Math.hypot(sim.x - first.x, sim.z - first.z) < 0.3 ? stall + 0.05 : 0;
    longestStall = Math.max(longestStall, stall);
  }
  return { sim, took: t, longestStall };
}

describe("자동 걷기 끼임 가드: 나무 옆에 선 이웃과 막힌 곳 사이(3차 QA N-3)", () => {
  const SEED = 1001;
  const layout = regressionSite(SEED);
  const data = buildVillageData(layout);

  beforeAll(() => {
    applyVillageData(data);
    applyArea("village");
  });
  afterAll(() => applyVillageData(DEFAULT_VILLAGE_DATA));

  it("나무에 물 주는 이웃과 건물 사이에 끼어도 몇 초 안에 비집고 지나가 가구점에 닿는다(고치기 전: 40초 넘게 제자리)", () => {
    const oliver = { x: -2.1, z: 51.9 };
    // 이웃이 물을 주는 나무와 막힌 칸(나무·건물)이 바로 옆이다
    expect(layout.trees.some(([x, z]) => Math.hypot(x - oliver.x, z - oliver.z) < 1.5)).toBe(true);
    const { sim, took, longestStall } = walkPastStandingNeighbor({ x: 3.5, z: 84.5 }, oliver);
    expect(sim.walking).toBe(false);
    expect(sim.arrived).toBe("furnitureShop");
    expect(took).toBeLessThan(20);
    expect(longestStall).toBeLessThan(PATH_STUCK.seconds + BODY.squeezeAfterS);
  });

  it("인사하러 멈춘 이웃과 막힌 칸 사이에서 밀려났다 들어가기를 되풀이해도 가구점에 닿는다", () => {
    const milo = { x: 33.465, z: 66.237 };
    const { sim, took, longestStall } = walkPastStandingNeighbor({ x: 67.5, z: 56.5 }, milo);
    expect(sim.walking).toBe(false);
    expect(sim.arrived).toBe("furnitureShop");
    expect(took).toBeLessThan(25);
    expect(longestStall).toBeLessThan(PATH_STUCK.seconds + BODY.squeezeAfterS);
  });

  it("나무 군락 가장자리 여러 곳에서 출발해도 가구점까지 멈추지 않고 닿는다", () => {
    const trees = data.grove;
    let walked = 0;
    for (const tree of trees) {
      if (walked >= 20) break;
      const start = [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].map(([dx, dz]) => ({ x: tree.x + dx, z: tree.z + dz })).find((p) => isFree(p.x, p.z));
      if (!start) continue;
      const sim = new LobbySim({ x: start.x, z: start.z, random: () => 0.5 });
      if (!sim.goTo(null, "furnitureShop")) continue;
      walked += 1;
      run(sim, 60, () => !sim.walking);
      expect({ start, arrived: sim.arrived }).toEqual({ start, arrived: "furnitureShop" });
    }
    expect(walked).toBeGreaterThan(10);
  });
});

describe("자동 걷기 끼임 가드: 서 있는 이웃 곁 좁은 틈은 돌아가는 길을 찾는다(3차 QA N-3)", () => {
  const layout = regressionSite(32677);
  const data = buildVillageData(layout);

  beforeAll(() => {
    applyVillageData(data);
    applyArea("village");
  });
  afterAll(() => applyVillageData(DEFAULT_VILLAGE_DATA));

  it("나무에 물 주는 이웃 몸과 막힌 칸 사이 틈에서 닿기 직전에 막혀도, 다시 찾는 길이 그 틈을 피해 가구점에 닿는다", () => {
    // 길 찾기는 NPC 몸을 몰라 다시 찾아도 같은 틈으로 갔고, 몸에 닿지 않아 비집기도 돌지 않아 세 번 끼인 뒤 걷기를 풀고 멈췄다
    const oliver = { x: 61.6, z: 17.8 };
    expect(layout.trees.some(([x, z]) => Math.hypot(x - oliver.x, z - oliver.z) < 1.5)).toBe(true);
    const { sim, took, longestStall } = walkPastStandingNeighbor({ x: 75.5, z: 27.5 }, oliver);
    expect(sim.walking).toBe(false);
    expect(sim.arrived).toBe("furnitureShop");
    expect(took).toBeLessThan(25);
    expect(longestStall).toBeLessThan(PATH_STUCK.seconds + BODY.squeezeAfterS);
  });
});

describe("자동 걷기 끼임 가드: 이웃 몸에 닿았다 떨어지기를 되풀이해도 오래 서 있지 않는다(3차 QA N-3)", () => {
  const layout = regressionSite(16839);
  const data = buildVillageData(layout);

  beforeAll(() => {
    applyVillageData(data);
    applyArea("village");
  });
  afterAll(() => applyVillageData(DEFAULT_VILLAGE_DATA));

  it("나무에 물 주는 이웃을 밀다 잠깐씩 미는 쪽이 바뀌어도 비집기·길 다시 찾기가 미뤄지기만 하지 않는다", () => {
    // 밀기가 한 프레임씩 끊기면 비집기 창이 처음부터 다시 시작되고, 그동안 멈춰 둔 끼임 창도 거의 차지 않아 17초 넘게 제자리였다
    const hazel = { x: 36.9, z: 40.1 };
    expect(layout.trees.some(([x, z]) => Math.hypot(x - hazel.x, z - hazel.z) < 1.5)).toBe(true);
    const { sim, longestStall } = walkPastStandingNeighbor({ x: 34.5, z: 76.5 }, hazel, 60);
    expect(sim.walking).toBe(false);
    expect(sim.arrived).toBe("furnitureShop");
    expect(longestStall).toBeLessThan(PATH_STUCK.seconds + BODY.squeezeAfterS * 2);
  });
});
