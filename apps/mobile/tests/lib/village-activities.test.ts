// 마을 이웃의 느긋한 활동(2026-12-06): 벤치 45~120초(멍 때리기·책 읽기), 해변 낚시(바다를 보는 물가 자리·찌는 바다),
// 해변가 조깅(2.2~2.5칸/초 → 숨 고르기), 나무 물주기, 마을에 들어설 때 이미 활동 중인 이웃, 비 날씨 차단·즉시 전환, 말 걸기.
import { isFree } from "@/lib/lobby3d/engine";
import type { FloorPoint } from "@/lib/lobby3d/engine";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { DEFAULT_VILLAGE_DATA, buildVillageData, DEFAULT_VILLAGE_LAYOUT } from "@/lib/lobby3d/village";
import {
  ACTIVITY, ACTIVITY_WEIGHTS, READ_CHANCE, biteIntervals, fishingBite, jogPoint
} from "@/lib/lobby3d/village-activities";
import { insideIslandWalk, islandShoreDistance, islandZoneAt, shoreFrameAt } from "@/lib/lobby3d/village-island";
import {
  ACTIVITY_STATES, ROAM, ROAM_STATES, VillageRoaming, jogRunning, nearDoor, roamerFree, roamingActivitySpots, roamingBenches,
  type Roamer, type RoamState
} from "@/lib/lobby3d/village-roaming";
import { ROAMING_NEIGHBOR_IDS, seededRandom } from "@/lib/lobby3d/village-roaming-schedule";

// 스케줄 시드도 고정해 실행 날짜와 관계없이 같은 활동을 검증한다.
beforeAll(() => { jest.useFakeTimers({ now: new Date("2026-12-09T14:00:00Z") }); });
afterAll(() => { jest.useRealTimers(); });

const data = DEFAULT_VILLAGE_DATA;
// 섬 모양(2026-12-06 동물의 숲식 시드 섬: 둥근 사각형·반도·하구)
const center = data.shape;
const spots = roamingActivitySpots(data);
const dist = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const ahead = (p: FloorPoint & { heading: number }, d: number) => ({ x: p.x + Math.sin(p.heading) * d, z: p.z + Math.cos(p.heading) * d });

function run(roaming: VillageRoaming, seconds: number, player: FloorPoint | null = null, each?: () => void) {
  for (let t = 0; t < seconds; t += 0.05) {
    roaming.update(0.05, player);
    each?.();
  }
}

/** 그 이웃을 활동 자리에 바로 세워 활동을 시작한다(walk의 마지막 걸음만 남긴다). */
function arriveAt(roaming: VillageRoaming, id: NeighborId, kind: "fish" | "jog" | "water", index = 0): Roamer {
  const r = roaming.roamer(id)!;
  const spot = spots[kind][index];
  Object.assign(r, { x: spot.x, z: spot.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity, path: [{ x: spot.x, z: spot.z }],
    activity: kind, activitySpot: spot, socialCooldown: 99, bench: -1 });
  roaming.update(0.05, null);
  return r;
}

describe("활동 자리", () => {
  it("해변 낚시 자리: 해안선 둘레에 여러 곳이 있고, 걸을 수 있는 젖은 모래 위에서 바다 바깥을 보며, 찌 자리는 바다다", () => {
    expect(spots.fish.length).toBeGreaterThanOrEqual(8);
    for (const s of spots.fish) {
      expect(roamerFree(data, s.x, s.z)).toBe(true);
      expect(insideIslandWalk(s.x, s.z, center)).toBe(true);
      expect(islandZoneAt(s.x, s.z, center)).toBe("sand");
      // 해안선 바로 안쪽(물에 빠지지 않는 물가): 물가에 수직으로 잰 거리
      const fromShore = islandShoreDistance(s.x, s.z, center);
      expect(fromShore).toBeGreaterThan(1);
      expect(fromShore).toBeLessThan(2.5);
      // 바다 바깥(물가에 수직, 해안선 법선 쪽)을 본다. 섬 가운데에서도 멀어지는 쪽이다
      const frame = shoreFrameAt(s.angle!, center);
      expect(Math.sin(s.heading) * frame.nx + Math.cos(s.heading) * frame.nz).toBeGreaterThan(0.99);
      const radial = { x: s.x - center.x, z: s.z - center.z };
      expect(Math.sin(s.heading) * radial.x + Math.cos(s.heading) * radial.z).toBeGreaterThan(0);
      // 한 걸음 앞은 걸을 수 없고(바다 쪽), 찌는 바다 위에 뜬다
      const bobber = ahead(s, ACTIVITY.bobberDistance);
      expect(islandZoneAt(bobber.x, bobber.z, center)).toBe("sea");
      expect(insideIslandWalk(bobber.x, bobber.z, center)).toBe(false);
    }
    for (let i = 0; i < spots.fish.length; i += 1)
      for (let j = i + 1; j < spots.fish.length; j += 1) expect(dist(spots.fish[i], spots.fish[j])).toBeGreaterThanOrEqual(ACTIVITY.fishSpacing);
  });

  it("조깅 자리와 조깅 호는 모래사장 위(풀밭 밖, 물가 안쪽)이고, 시작 방향은 호를 따른다", () => {
    expect(spots.jog.length).toBeGreaterThanOrEqual(6);
    for (const s of spots.jog) {
      expect(islandZoneAt(s.x, s.z, center)).toBe("sand");
      expect(roamerFree(data, s.x, s.z)).toBe(true);
      const next = jogPoint(data, s.angle! + 0.01);
      expect(Math.cos(Math.atan2(next.x - s.x, next.z - s.z) - s.heading)).toBeGreaterThan(0.95);
    }
  });

  it("물주기 자리: 나무 곁에 서서 나무를 보고, 설 수 있으며 문 앞이 아니다(원예대 자리는 따로 검사)", () => {
    const trees = [...data.layout.trees.map(([x, z]) => ({ x, z })), ...data.grove];
    const treeSpots = spots.water.filter((s) => trees.some((t) => Math.abs(dist(t, s) - ACTIVITY.waterDistance) < 1e-6));
    expect(treeSpots.length).toBeGreaterThanOrEqual(10);
    for (const s of treeSpots) {
      expect(roamerFree(data, s.x, s.z)).toBe(true);
      expect(nearDoor(data, s, ROAM.stopClearance)).toBe(false);
      const tree = trees.find((t) => Math.abs(dist(t, s) - ACTIVITY.waterDistance) < 1e-6)!;
      expect(tree).toBeTruthy();
      expect(Math.cos(Math.atan2(tree.x - s.x, tree.z - s.z) - s.heading)).toBeGreaterThan(0.99);
    }
  });

  it("섬이 아닌 마을(시드 경계)에는 해변 자리가 없다", () => {
    const legacy = buildVillageData(DEFAULT_VILLAGE_LAYOUT, { island: false });
    const s = roamingActivitySpots(legacy);
    expect(s.fish).toEqual([]);
    expect(s.jog).toEqual([]);
  });

  it("성격별 선호: 카일은 조깅, 헤이즐은 물주기를 가장 좋아하고, 루나·올리버·헤이즐은 책을 좋아한다", () => {
    const top = (id: NeighborId) => (Object.entries(ACTIVITY_WEIGHTS[id]) as [string, number][]).sort((a, b) => b[1] - a[1])[0][0];
    expect(top("kyle")).toBe("jog");
    expect(top("hazel")).toBe("water");
    for (const id of ["oliver", "milo", "luna"] as const) expect(ACTIVITY_WEIGHTS[id].fish).toBeGreaterThan(0.5);
    expect(ACTIVITY_WEIGHTS.milo.jog).toBeGreaterThan(0);
    expect(ACTIVITY_WEIGHTS.milo.water).toBeGreaterThan(0);
    for (const id of ["luna", "oliver", "hazel"] as const) expect(READ_CHANCE[id]).toBeGreaterThan(0.5);
    for (const id of ["milo", "kyle"] as const) expect(READ_CHANCE[id]).toBeLessThan(0.5);
  });
});

describe("느긋한 벤치(sit): 45~120초 멍 때리기·책 읽기", () => {
  const bench = roamingBenches(data)[0];
  it("앉으면 45~120초 머물고, 루나는 책을 자주 읽고 카일은 멍을 자주 때린다", () => {
    const count = (id: NeighborId) => {
      let read = 0;
      for (let seed = 0; seed < 40; seed += 1) {
        const roaming = new VillageRoaming(data, [id], { random: seededRandom(seed) });
        const r = roaming.roamer(id)!;
        Object.assign(r, { x: bench.approach.x, z: bench.approach.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity,
          path: [{ ...bench.approach }], bench: bench.index, socialCooldown: 99 });
        roaming.update(0.05, null);
        expect(r.state).toBe("sit");
        expect(r.stateDuration).toBeGreaterThanOrEqual(45);
        expect(r.stateDuration).toBeLessThanOrEqual(120);
        if (r.sitMode === "read") read += 1;
      }
      return read;
    };
    expect(count("luna")).toBeGreaterThan(22);
    expect(count("kyle")).toBeLessThan(18);
    expect(ROAM.benchCooldown).toBeGreaterThanOrEqual(60);
  });
});

describe("낚시(fish)·물주기(water)·조깅(jog)", () => {
  it("열두 상태를 쓰고, 활동 상태는 sit·fish·jog·water·warm이다(2026-12-13 화덕 warm 추가)", () => {
    expect([...ROAM_STATES].sort()).toEqual(["fidget", "fish", "greetPlayer", "hobby", "idle", "jog", "sit", "social", "talking", "walk", "warm", "water"]);
    expect([...ACTIVITY_STATES].sort()).toEqual(["fish", "jog", "sit", "warm", "water"]);
  });

  it("낚시 자리에 오면 바다를 보고 35~90초 낚시한 뒤 잠깐 섰다 산책을 이어 가고(쿨다운), 플레이어가 곁에 와도 낚시를 계속한다", () => {
    const roaming = new VillageRoaming(data, ["oliver"], { random: seededRandom(3) });
    const r = arriveAt(roaming, "oliver", "fish", 2);
    expect(r.state).toBe("fish");
    expect(r.stateDuration).toBeGreaterThanOrEqual(ACTIVITY.fishMin);
    expect(r.stateDuration).toBeLessThanOrEqual(ACTIVITY.fishMax);
    run(roaming, 1.5);
    expect(Math.cos(r.heading - spots.fish[2].heading)).toBeGreaterThan(0.99);
    run(roaming, 2, { x: r.x - Math.sin(r.heading) * 1.5, z: r.z - Math.cos(r.heading) * 1.5 });
    expect(r.state).toBe("fish");
    expect(dist(r, spots.fish[2])).toBeLessThan(1e-6);
    run(roaming, ACTIVITY.fishMax);
    expect(r.state).not.toBe("fish");
    expect(r.activity === null || r.activitySpot !== spots.fish[2]).toBe(true);
  });

  it("물주기 자리에 오면 나무를 보고 35~50초 물을 준다", () => {
    const roaming = new VillageRoaming(data, ["hazel"], { random: seededRandom(4) });
    const r = arriveAt(roaming, "hazel", "water", 1);
    expect(r.state).toBe("water");
    expect(r.stateDuration).toBeGreaterThanOrEqual(ACTIVITY.waterMin);
    expect(r.stateDuration).toBeLessThanOrEqual(ACTIVITY.waterMax);
    run(roaming, 1.5);
    expect(Math.cos(r.heading - spots.water[1].heading)).toBeGreaterThan(0.99);
    run(roaming, ACTIVITY.waterMax);
    expect(r.state).not.toBe("water");
  });

  it("조깅: 모래사장 호를 2.2~2.5칸/초로 30~60초 달리고(물에 들어가지 않는다), 그 자리에서 숨을 고른 뒤 산책을 이어 간다", () => {
    const roaming = new VillageRoaming(data, ["kyle"], { random: seededRandom(5) });
    const r = arriveAt(roaming, "kyle", "jog", 0);
    expect(r.state).toBe("jog");
    expect(r.jogSpeed).toBeGreaterThanOrEqual(ACTIVITY.jogSpeedMin);
    expect(r.jogSpeed).toBeLessThanOrEqual(ACTIVITY.jogSpeedMax);
    expect(r.jogRun).toBeGreaterThanOrEqual(ACTIVITY.jogRunMin);
    expect(r.jogRun).toBeLessThanOrEqual(ACTIVITY.jogRunMax);
    const breathe = r.stateDuration - r.jogRun;
    expect(breathe).toBeGreaterThanOrEqual(ACTIVITY.jogBreatheMin);
    expect(breathe).toBeLessThanOrEqual(ACTIVITY.jogBreatheMax);
    let ran = 0;
    let runTime = 0;
    let headingOk = 0;
    let samples = 0;
    while (jogRunning(r)) {
      const before = { x: r.x, z: r.z };
      roaming.update(0.05, null);
      if (r.state !== "jog") break;
      const step = dist(before, r);
      expect(roamerFree(data, r.x, r.z)).toBe(true);
      expect(islandZoneAt(r.x, r.z, center)).toBe("sand");
      if (step > 0) {
        ran += step;
        runTime += 0.05;
        expect(step / 0.05).toBeLessThanOrEqual(ACTIVITY.jogSpeedMax + 0.05);
        samples += 1;
        if (Math.cos(Math.atan2(r.x - before.x, r.z - before.z) - r.heading) > 0.9) headingOk += 1;
      }
    }
    expect(ran / runTime).toBeGreaterThan(ACTIVITY.jogSpeedMin - 0.1);
    expect(ran).toBeGreaterThan(60);
    expect(headingOk / samples).toBeGreaterThan(0.9);
    // 숨 고르기: 제자리
    const stop = { x: r.x, z: r.z };
    run(roaming, ACTIVITY.jogBreatheMin - 0.5);
    expect(r.state).toBe("jog");
    expect(jogRunning(r)).toBe(false);
    expect(dist(stop, r)).toBeLessThan(1e-6);
    run(roaming, ACTIVITY.jogBreatheMax);
    expect(r.state).not.toBe("jog");
    expect(r.activityCooldown).toBeGreaterThan(0);
  });

  it("조깅 중에 플레이어가 앞에 오면 멈춰 인사(greetPlayer)한다", () => {
    const roaming = new VillageRoaming(data, ["kyle"], { random: seededRandom(6) });
    const r = arriveAt(roaming, "kyle", "jog", 1);
    run(roaming, 1);
    roaming.update(0.05, { x: r.x + 1.2, z: r.z });
    expect(r.state).toBe("greetPlayer");
    expect(r.activity).toBeNull();
  });

  it("조깅 중에는 플레이어가 꽤 가까이 올 때만 멈추고, 그보다 멀면 계속 달린다(충돌 거리보다는 먼저 멈춘다)", () => {
    expect(ROAM.jogGreetEnter).toBeLessThan(ROAM.greetEnter);
    expect(ROAM.jogGreetEnter).toBeGreaterThan(ROAM.separation);
    const roaming = new VillageRoaming(data, ["kyle"], { random: seededRandom(6) });
    const r = arriveAt(roaming, "kyle", "jog", 1);
    run(roaming, 1);
    expect(jogRunning(r)).toBe(true);
    roaming.update(0.05, { x: r.x + ROAM.greetEnter - 0.1, z: r.z });
    expect(r.state).toBe("jog");
    roaming.update(0.05, { x: r.x + ROAM.jogGreetEnter - 0.1, z: r.z });
    expect(r.state).toBe("greetPlayer");
  });

  it("활동 중인 이웃에게 말을 걸어도 활동을 취소하지 않고 그 자세로 플레이어를 보며, 대화를 마치면 하던 활동을 이어 간다", () => {
    for (const kind of ["fish", "jog", "water"] as const) {
      const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(7) });
      const r = arriveAt(roaming, "milo", kind, 0);
      expect(r.state).toBe(kind);
      const spot0 = r.activitySpot;
      const player = { x: r.x - Math.sin(r.heading) * 3, z: r.z - Math.cos(r.heading) * 3 };
      const spot = roaming.beginTalk("milo", player, (x, z) => isFree(x, z, data.solidTiles, data.size));
      expect(spot).not.toBeNull();
      expect(r.state).toBe(kind);
      expect(r.activity).toBe(kind);
      expect(r.activitySpot).toBe(spot0);
      run(roaming, 1, spot);
      if (kind === "jog") expect(Math.cos(r.heading - Math.atan2(spot!.x - r.x, spot!.z - r.z))).toBeGreaterThan(0.95);
      roaming.endTalk();
      expect(roaming.talkTarget).toBeNull();
      expect(r.state).toBe(kind);
      expect(r.activity).toBe(kind);
    }
  });

  it("오래 지내면 다섯 이웃이 벤치·낚시·조깅·물주기를 모두 하고, 늘 설 수 있는 곳에 있으며 같은 활동 자리에 겹치지 않는다", () => {
    const seen = new Set<RoamState>();
    // 2026-12-13 Pack 2 그루터기 좌석·큰 버섯 구경 슬롯이 늘어 고르는 차례가 바뀌어 시드를 41·42 → 43·47로 옮겼다(낚시 자리 수는 그대로).
    for (const [ids, seed] of [[["oliver", "hazel", "kyle"], 43], [["milo", "luna", "kyle"], 47]] as const) {
      const roaming = new VillageRoaming(data, ids, { random: seededRandom(seed), initialActivities: true });
      run(roaming, 900, null, () => {
        for (const r of roaming.roamers) {
          seen.add(r.state);
          expect(roamerFree(data, r.x, r.z)).toBe(true);
        }
        const busy = roaming.roamers.filter((r) => r.state === "fish" || r.state === "water");
        for (let i = 0; i < busy.length; i += 1)
          for (let j = i + 1; j < busy.length; j += 1) expect(dist(busy[i], busy[j])).toBeGreaterThan(1);
      });
    }
    expect([...seen]).toEqual(expect.arrayContaining(["sit", "fish", "jog", "water", "walk"]));
  });
});

describe("마을에 들어설 때 이미 활동 중인 이웃(initialActivities)", () => {
  it("맑은 날: 산책 이웃 2~3명 가운데 최소 1명은 처음부터 활동 중이고, 활동 자리(설 수 있는 곳)에 있다", () => {
    let total = 0;
    let busy = 0;
    for (let seed = 0; seed < 60; seed += 1) {
      const random = seededRandom(seed);
      const ids = ROAMING_NEIGHBOR_IDS.filter(() => random() < 0.55).slice(0, 3);
      const group = ids.length >= 2 ? ids : (["oliver", "kyle"] as NeighborId[]);
      const roaming = new VillageRoaming(data, group, { random: seededRandom(seed + 100), avoid: data.start, initialActivities: true });
      const active = roaming.roamers.filter((r) => ACTIVITY_STATES.includes(r.state));
      expect(active.length).toBeGreaterThanOrEqual(1);
      total += roaming.roamers.length;
      busy += active.length;
      for (const r of roaming.roamers) {
        expect(roamerFree(data, r.x, r.z)).toBe(true);
        expect(dist(r, data.start)).toBeGreaterThanOrEqual(4.9);
        if (r.state === "sit") expect(r.bench).toBeGreaterThanOrEqual(0);
        if (r.state === "fish" || r.state === "water" || r.state === "jog") expect(r.activitySpot).not.toBeNull();
      }
    }
    // 모두가 활동 중인 것도, 모두가 걷기부터 하는 것도 아니다
    expect(busy).toBeGreaterThan(total * 0.35);
    expect(busy).toBeLessThan(total);
  });

  it("비 오는 날에는 아무도 활동 중으로 나타나지 않는다", () => {
    for (let seed = 0; seed < 20; seed += 1) {
      const roaming = new VillageRoaming(data, ["luna"], { random: seededRandom(seed), rainy: true, initialActivities: true });
      expect(ACTIVITY_STATES).not.toContain(roaming.roamers[0].state);
    }
  });
});

describe("비 날씨: 활동 차단과 즉시 전환", () => {
  it("비가 오는 동안은 오래 지내도 벤치·낚시·조깅·물주기를 하지 않는다", () => {
    const roaming = new VillageRoaming(data, ["kyle", "milo", "hazel"], { random: seededRandom(21), rainy: true, initialActivities: true });
    const seen = new Set<RoamState>();
    run(roaming, 600, null, () => roaming.roamers.forEach((r) => seen.add(r.state)));
    for (const s of ACTIVITY_STATES) expect(seen.has(s)).toBe(false);
    expect(seen.has("walk")).toBe(true);
  });

  it("맑다가 비로 바뀌면 낚시·조깅·물주기 중이던 이웃은 바로 서고(idle) 활동을 치우며, 활동하러 가던 이웃은 가도 하지 않는다", () => {
    const roaming = new VillageRoaming(data, ["oliver", "kyle", "hazel"], { random: seededRandom(8) });
    const fisher = arriveAt(roaming, "oliver", "fish", 0);
    const jogger = arriveAt(roaming, "kyle", "jog", 3);
    const waterer = arriveAt(roaming, "hazel", "water", 2);
    expect([fisher.state, jogger.state, waterer.state]).toEqual(["fish", "jog", "water"]);
    roaming.setRainy(true);
    for (const r of [fisher, jogger, waterer]) {
      expect(r.state).toBe("idle");
      expect(r.activity).toBeNull();
      expect(r.activitySpot).toBeNull();
    }
    const walker = new VillageRoaming(data, ["hazel"], { random: seededRandom(9) });
    const h = walker.roamer("hazel")!;
    const spot = spots.water[0];
    Object.assign(h, { x: spot.x, z: spot.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity, path: [{ x: spot.x, z: spot.z }],
      activity: "water", activitySpot: spot, socialCooldown: 99 });
    walker.setRainy(true);
    walker.update(0.05, null);
    expect(h.state).not.toBe("water");
  });
});

describe("낚시 입질", () => {
  it("이웃마다 입질 간격은 10~18초이고, 처음 간격 전에는 잠기지 않으며 입질 동안 톡톡 잠긴다", () => {
    for (const id of ROAMING_NEIGHBOR_IDS) {
      const periods = biteIntervals(id);
      for (const p of periods) {
        expect(p).toBeGreaterThanOrEqual(ACTIVITY.biteMin);
        expect(p).toBeLessThanOrEqual(ACTIVITY.biteMax);
      }
      expect(fishingBite(periods[0] - 0.1, periods)).toBe(0);
      expect(fishingBite(periods[0] + ACTIVITY.biteLength * 0.25, periods)).toBeGreaterThan(0.9);
      expect(fishingBite(periods[0] + ACTIVITY.biteLength + 0.1, periods)).toBe(0);
      const second = periods[0] + ACTIVITY.biteLength + periods[1];
      expect(fishingBite(second + ACTIVITY.biteLength * 0.75, periods)).toBeGreaterThan(0.9);
    }
  });
});
