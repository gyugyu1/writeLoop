import { smartSlots } from "@/lib/lobby3d/village-smart-objects";
// 마을 산책 이웃의 행동 상태 머신(2026-12-05): 웨이포인트·문 앞 회피·상태(walk·idle·fidget·hobby·sit·social·greetPlayer·talking, 2026-12-06 fish·jog·water는
// village-activities.test)·겹침 회피·막힘 탈출·벤치 앉기.
import { isFree } from "@/lib/lobby3d/engine";
import { seededRandom } from "@/lib/lobby3d/village-roaming-schedule";
import {
  DISTANT_AVOID_RADIUS,
  PLAYER_SEPARATION,
  ROAM,
  ROAM_STATES,
  VillageRoaming,
  doorApproaches,
  roamerFree,
  roamingBenches,
  roamingSolidTiles,
  roamingWaypoints,
  type RoamState
} from "@/lib/lobby3d/village-roaming";
import { ContextSteering } from "@/lib/lobby3d/village-context-steering";
import { DEFAULT_VILLAGE_DATA, buildVillageData, DEFAULT_VILLAGE_LAYOUT } from "@/lib/lobby3d/village";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import type { FloorPoint } from "@/lib/lobby3d/engine";

// 스케줄 시드도 고정해 실행 날짜와 관계없이 같은 활동을 검증한다.
beforeAll(() => { jest.useFakeTimers({ now: new Date("2026-12-09T14:00:00Z") }); });
afterAll(() => { jest.useRealTimers(); });

const data = DEFAULT_VILLAGE_DATA;
const dist = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);

function run(roaming: VillageRoaming, seconds: number, player: FloorPoint | null = null, each?: () => void) {
  for (let t = 0; t < seconds; t += 0.05) {
    roaming.update(0.05, player);
    each?.();
  }
}

describe("웨이포인트와 문 앞 회피", () => {
  it("길·광장·벤치·집 근처에 장애물 없이 설 수 있는 쉬는 자리가 넉넉하고, 문 앞 서는 자리에서 떨어져 있다", () => {
    const points = roamingWaypoints(data);
    expect(points.length).toBeGreaterThanOrEqual(15);
    for (const p of points) {
      expect(roamerFree(data, p.x, p.z)).toBe(true);
      expect(isFree(p.x, p.z, data.solidTiles, data.size)).toBe(true);
      for (const a of doorApproaches(data)) expect(dist(p, a)).toBeGreaterThanOrEqual(ROAM.stopClearance);
    }
    // 분수 둘레(광장)에도 쉬는 자리가 있다
    const { fountain } = data.layout;
    expect(points.some((p) => dist(p, fountain) < fountain.radius + 2.5)).toBe(true);
  });

  it("시청·중앙 광장 마을: 광장 포장 위에 쉬는 자리가 있고, 시청 현관 앞과 시청 건물에는 들어가지 않는다", () => {
    expect(data.places.townHall).toBeDefined();
    const points = roamingWaypoints(data);
    const [px0, pz0, px1, pz1] = data.layout.plaza.rect;
    expect(points.filter((p) => p.x > px0 && p.x < px1 && p.z > pz0 && p.z < pz1).length).toBeGreaterThanOrEqual(4);
    const hall = data.places.townHall.approach[0];
    for (const p of points) expect(dist(p, hall)).toBeGreaterThanOrEqual(ROAM.stopClearance);
    expect(roamerFree(data, hall.x, hall.z)).toBe(false);
    const [hx0, hz0, hx1, hz1] = data.layout.townHall.rect;
    const roaming = new VillageRoaming(data, ["oliver", "hazel", "milo"], { random: seededRandom(12) });
    run(roaming, 120, null, () => {
      for (const r of roaming.roamers) {
        expect(r.x > hx0 && r.x < hx1 && r.z > hz0 && r.z < hz1).toBe(false);
        expect(dist(r, data.layout.fountain)).toBeGreaterThan(data.layout.fountain.radius);
      }
    });
  });

  it("모든 건물 문 앞(서는 자리)과 그 둘레는 산책 이웃이 걷지 않는 칸이다(10채 배치 + 우체통)", () => {
    const approaches = doorApproaches(data);
    expect(approaches.length).toBe(Object.keys(data.places).length);
    for (const a of approaches) {
      expect(roamerFree(data, a.x, a.z)).toBe(false);
      expect(roamingSolidTiles(data).has(`${Math.floor(a.x)},${Math.floor(a.z)}`)).toBe(true);
    }
  });

  it.each([1, 42, 0xffffffff])("시드 마을 %i(10채)에서도 그 배치로 쉬는 자리를 만들고, 산책하며 문 앞에 들어가지 않는다", (seed) => {
    const seeded = buildVillageData(generateVillageLayout(seed, 1));
    expect(seeded.buildings.length).toBe(data.buildings.length);
    expect(seeded.buildings.some((b) => b.id === "townHall")).toBe(true);
    const points = roamingWaypoints(seeded);
    expect(points).not.toBe(roamingWaypoints(data));
    expect(points.length).toBeGreaterThanOrEqual(10);
    for (const p of points) for (const a of doorApproaches(seeded)) expect(dist(p, a)).toBeGreaterThanOrEqual(ROAM.stopClearance);
    const roaming = new VillageRoaming(seeded, ["oliver", "hazel", "luna"], { random: seededRandom(seed) });
    expect(roaming.roamers.length).toBe(3);
    run(roaming, 60, null, () => {
      for (const r of roaming.roamers) expect(roamerFree(seeded, r.x, r.z)).toBe(true);
    });
  });
});

describe("상태 머신", () => {
  it("결정적이다: 같은 난수면 같은 자리에서 같은 길을 걷는다", () => {
    const a = new VillageRoaming(data, ["oliver", "hazel", "kyle"], { random: seededRandom(7) });
    const b = new VillageRoaming(data, ["oliver", "hazel", "kyle"], { random: seededRandom(7) });
    run(a, 20);
    run(b, 20);
    expect(a.roamers.map((r) => [r.x, r.z, r.state])).toEqual(b.roamers.map((r) => [r.x, r.z, r.state]));
  });

  it("오래 산책해도 건물·나무·분수·벤치·해안선·문 앞 구역에 들어가지 않고, 쉬는 자리는 문 앞이 아니며, 서로 겹치지 않는다", () => {
    const roaming = new VillageRoaming(data, ["oliver", "milo", "luna"], { random: seededRandom(3) });
    const seen = new Set<RoamState>();
    let minGap = Infinity;
    let walked = 0;
    const last = roaming.roamers.map((r) => ({ x: r.x, z: r.z }));
    run(roaming, 240, null, () => {
      roaming.roamers.forEach((r, i) => {
        seen.add(r.state);
        expect(roamerFree(data, r.x, r.z)).toBe(true);
        walked += dist(r, last[i]);
        last[i] = { x: r.x, z: r.z };
        if (r.state === "idle" || r.state === "fidget") {
          for (const a of doorApproaches(data)) expect(dist(r, a)).toBeGreaterThan(ROAM.doorClearance);
        }
      });
      for (let i = 0; i < roaming.roamers.length; i += 1)
        for (let j = i + 1; j < roaming.roamers.length; j += 1) minGap = Math.min(minGap, dist(roaming.roamers[i], roaming.roamers[j]));
    });
    expect(seen.has("walk")).toBe(true);
    expect(seen.has("idle") || seen.has("fidget")).toBe(true);
    expect(walked).toBeGreaterThan(60);
    expect(minGap).toBeGreaterThan(0.5);
  });

  it("걷는 빠르기는 1.1~1.35칸/초이고, 걷는 방향으로 몸을 돌린다", () => {
    const roaming = new VillageRoaming(data, ["hazel"], { random: seededRandom(11) });
    const r = roaming.roamers[0];
    expect(r.speed).toBeGreaterThanOrEqual(ROAM.speedMin);
    expect(r.speed).toBeLessThanOrEqual(ROAM.speedMax);
    run(roaming, 4);
    let checked = false;
    for (let i = 0; i < 400 && !checked; i += 1) {
      const before = { x: r.x, z: r.z };
      roaming.update(0.05, null);
      const moved = dist(before, r);
      if (r.state === "walk" && moved > 0) {
        expect(moved / 0.05).toBeLessThanOrEqual(ROAM.speedMax + 1e-6);
        // 1초 더 걸으면 몸이 걷는 쪽을 본다
        run(roaming, 1);
        if (r.state === "walk" && r.path.length > 0) {
          const step = { x: r.x, z: r.z };
          roaming.update(0.05, null);
          const dir = Math.atan2(r.x - step.x, r.z - step.z);
          expect(Math.cos(dir - r.heading)).toBeGreaterThan(0.7);
          checked = true;
        }
      }
    }
    expect(checked).toBe(true);
  });

  it("도착하면 3~8초 쉬거나(Idle) 두리번거린다(Fidget)", () => {
    const roaming = new VillageRoaming(data, ["kyle"], { random: seededRandom(5) });
    const r = roaming.roamers[0];
    const rests: { state: RoamState; duration: number }[] = [];
    let prev = r.motionSeq;
    // 카일은 조깅을 즐겨(2026-12-06) 쉬는 때가 드물어 20분을 본다
    run(roaming, 1200, null, () => {
      if (r.motionSeq !== prev && (r.state === "idle" || r.state === "fidget")) rests.push({ state: r.state, duration: r.stateDuration });
      prev = r.motionSeq;
    });
    const arrivals = rests.filter((rest) => rest.duration >= ROAM.restMin);
    expect(arrivals.length).toBeGreaterThan(3);
    for (const rest of arrivals) expect(rest.duration).toBeLessThanOrEqual(ROAM.restMax);
    expect(new Set(rests.map((rest) => rest.state))).toEqual(new Set(["idle", "fidget"]));
  });

  it("social: 산책 이웃 둘이 가까워지면 8~12초 서로 마주 보고 인사·수다를 나눈 뒤 쿨다운 동안은 다시 하지 않는다", () => {
    const roaming = new VillageRoaming(data, ["oliver", "hazel"], { random: seededRandom(1) });
    const [a, b] = roaming.roamers;
    const p = roamingWaypoints(data)[0];
    Object.assign(a, { x: p.x, z: p.z, socialCooldown: 0, state: "idle", stateDuration: 5 });
    Object.assign(b, { x: p.x + 1.2, z: p.z, socialCooldown: 0, state: "idle", stateDuration: 5 });
    roaming.update(0.05, null);
    expect([a.state, b.state]).toEqual(["social", "social"]);
    expect(a.partner).toBe("hazel");
    expect(b.partner).toBe("oliver");
    expect(a.socialLead).not.toBe(b.socialLead);
    expect(a.stateDuration).toBeGreaterThanOrEqual(ROAM.socialMin);
    expect(a.stateDuration).toBeLessThanOrEqual(ROAM.socialMax);
    run(roaming, 1.5);
    // 서로 마주 본다
    expect(Math.cos(a.heading - Math.atan2(b.x - a.x, b.z - a.z))).toBeGreaterThan(0.95);
    expect(Math.cos(b.heading - Math.atan2(a.x - b.x, a.z - b.z))).toBeGreaterThan(0.95);
    run(roaming, ROAM.socialMax);
    expect(a.state).not.toBe("social");
    expect(a.socialCooldown).toBeGreaterThan(ROAM.socialCooldown - ROAM.socialMax - 1);
  });

  it("greetPlayer: 플레이어가 가까이 오면 멈춰 플레이어 쪽으로 돌고, 멀어지면 산책을 이어 간다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(2) });
    const r = roaming.roamers[0];
    run(roaming, 3);
    const player = { x: r.x + 1.5, z: r.z + 0.5 };
    roaming.update(0.05, player);
    expect(r.state).toBe("greetPlayer");
    const at = { x: r.x, z: r.z };
    run(roaming, 1.5, player);
    expect(r.state).toBe("greetPlayer");
    expect(dist(at, r)).toBe(0);
    expect(Math.cos(r.heading - Math.atan2(player.x - r.x, player.z - r.z))).toBeGreaterThan(0.95);
    // 조금 물러나도(greetExit 안) 계속 인사 중이다
    run(roaming, 0.5, { x: r.x + 2.4, z: r.z });
    expect(r.state).toBe("greetPlayer");
    run(roaming, 0.2, { x: r.x + 6, z: r.z });
    expect(r.state).toBe("walk");
  });

  it("greetPlayer: 조금 떨어진 곳(greetEnter 밖)에서는 멈추지 않고 하던 산책을 계속한다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(2) });
    const r = roaming.roamers[0];
    run(roaming, 3);
    roaming.update(0.05, { x: r.x + ROAM.greetEnter + 0.3, z: r.z });
    expect(r.state).not.toBe("greetPlayer");
    expect(ROAM.greetExit).toBeGreaterThan(ROAM.greetEnter);
    expect(ROAM.greetEnter).toBeGreaterThan(ROAM.talkDistance);
  });

  it.each(["reserved", "distant"] as const)("greetPlayer: 관계 톤이 %s인(서운·냉랭) 이웃은 플레이어가 곁에 와도 멈춰 손을 흔들지 않고 하던 산책을 잇는다", tone => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(2), relationship: () => ({ relationshipTone: tone, level: 5 }) });
    const r = roaming.roamers[0];
    run(roaming, 3);
    const player = { x: r.x + 0.9, z: r.z };
    const seen = new Set<RoamState>();
    run(roaming, 4, player, () => seen.add(r.state));
    expect(seen.has("greetPlayer")).toBe(false);
  });

  it("talking: 말을 걸면 제자리에서 플레이어와 마주 보고, 대화를 마치면 잠깐 쉬었다 다시 산책한다", () => {
    const roaming = new VillageRoaming(data, ["luna", "kyle"], { random: seededRandom(9) });
    const r = roaming.roamer("luna")!;
    // 활동 자리를 예약하기 전의 일반 대화.
    r.stateDuration = 5;
    run(roaming, 2);
    const player = { x: r.x + 4, z: r.z + 3 };
    const spot = roaming.beginTalk("luna", player, (x, z) => isFree(x, z, data.solidTiles, data.size));
    expect(spot).not.toBeNull();
    expect(dist(spot!, r)).toBeCloseTo(ROAM.talkDistance, 5);
    // 플레이어가 오는 쪽에 선다
    expect(dist(spot!, player)).toBeLessThan(dist(r, player));
    expect(r.state).toBe("talking");
    const at = { x: r.x, z: r.z };
    run(roaming, 3, spot!);
    expect(r.state).toBe("talking");
    expect(dist(at, r)).toBe(0);
    expect(Math.cos(r.heading - Math.atan2(spot!.x - r.x, spot!.z - r.z))).toBeGreaterThan(0.95);
    roaming.endTalk();
    expect(roaming.talkTarget).toBeNull();
    expect(["idle", "fidget"]).toContain(r.state);
    run(roaming, 4, { x: r.x + 20, z: r.z });
    expect(r.state).toBe("walk");
  });

  it("열두 상태를 모두 쓴다(2026-12-06 낚시·조깅·물주기, 2026-12-13 화덕 warm 추가)", () => {
    expect([...ROAM_STATES].sort()).toEqual(["fidget", "fish", "greetPlayer", "hobby", "idle", "jog", "sit", "social", "talking", "walk", "warm", "water"]);
  });

  it("막히면(앞을 오래 가로막으면) 새 목표를 다시 고른다", () => {
    const roaming = new VillageRoaming(data, ["oliver"], { random: seededRandom(4) });
    const r = roaming.roamers[0];
    for (let i = 0; i < 400 && r.state !== "walk"; i += 1) roaming.update(0.05, null);
    expect(r.state).toBe("walk");
    const goal = r.goal;
    const firstPath = r.path.map((p) => ({ ...p }));
    // 다음 걸음 자리를 모두 막힌 것으로 둔다(가짜 장애물): 걷지 못하게 자리를 되돌린다
    const pinned = { x: r.x, z: r.z };
    for (let t = 0; t < ROAM.stuckSeconds + 0.2; t += 0.05) {
      roaming.update(0.05, null);
      r.x = pinned.x;
      r.z = pinned.z;
    }
    expect(r.goal !== goal || r.path[0]?.x !== firstPath[0]?.x || r.state !== "walk").toBe(true);
  });
});

describe("벤치 앉기(sit)", () => {
  const benches = roamingBenches(data);
  /** 그 이웃을 벤치 앞에 세우고 그 벤치로 가는 마지막 걸음만 남긴다. */
  function arriveAtBench(roaming: VillageRoaming, id: string, index: number) {
    const r = roaming.roamer(id as never)!;
    const bench = roaming.benchOf(index)!;
    Object.assign(r, { x: bench.approach.x, z: bench.approach.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity,
      path: [{ ...bench.approach }], bench: index, socialCooldown: 99 });
    return r;
  }

  it("배치의 벤치마다 정면(회전) 앞에 앉으러 서는 자리가 있고, 그 자리는 산책 이웃이 설 수 있다", () => {
    const plaza = benches.filter((b) => b.kind === "bench");
    expect(plaza.length).toBe(data.layout.benches.length);
    for (const b of plaza) {
      const layout = data.layout.benches[b.index];
      expect(b.heading).toBeCloseTo((layout.rot * Math.PI) / 180, 6);
      expect(dist(b.approach, b)).toBeCloseTo(ROAM.benchApproach, 6);
      // 정면 쪽(heading 방향)에 선다
      expect(Math.sin(b.heading) * (b.approach.x - b.x) + Math.cos(b.heading) * (b.approach.z - b.z)).toBeGreaterThan(1);
      expect(roamerFree(data, b.approach.x, b.approach.z)).toBe(true);
    }
  });

  it("빈 벤치 앞에 오면 벤치 정면을 보고 45~120초 느긋하게 앉았다가 일어나 잠깐 선 뒤 산책을 이어 간다", () => {
    const roaming = new VillageRoaming(data, ["luna"], { random: seededRandom(3) });
    const r = arriveAtBench(roaming, "luna", benches[0].index);
    run(roaming, 0.1);
    expect(r.state).toBe("sit");
    expect(r.bench).toBe(benches[0].index);
    expect(r.stateDuration).toBeGreaterThanOrEqual(ROAM.sitMin);
    expect(r.stateDuration).toBeLessThanOrEqual(ROAM.sitMax);
    run(roaming, 1.5);
    expect(Math.cos(r.heading - benches[0].heading)).toBeGreaterThan(0.99);
    // 플레이어가 곁에 와도 앉은 채로 있다
    run(roaming, 1, { x: r.x + 1, z: r.z });
    expect(r.state).toBe("sit");
    run(roaming, ROAM.sitMax, null);
    expect(r.state).not.toBe("sit");
    // 방금 앉았던 벤치는 비고(다른 벤치로 갈 수는 있다), 바로 다시 앉지 않는다
    expect(r.bench).not.toBe(benches[0].index);
    expect(roaming.benchFree(benches[0].index)).toBe(true);
  });

  it("다른 이웃이 앉은(가는 중인) 벤치와 플레이어가 곁에 선 벤치에는 앉지 않는다", () => {
    const roaming = new VillageRoaming(data, ["luna", "kyle"], { random: seededRandom(4) });
    const index = benches[0].index;
    const luna = arriveAtBench(roaming, "luna", index);
    run(roaming, 0.1);
    expect(luna.state).toBe("sit");
    expect(roaming.benchFree(index)).toBe(false);
    const kyle = arriveAtBench(roaming, "kyle", index);
    kyle.bench = index;
    run(roaming, 0.1);
    expect(kyle.state).not.toBe("sit");
    // 플레이어가 벤치 곁에 서 있으면 빈 벤치도 차 있다
    const other = new VillageRoaming(data, ["milo"], { random: seededRandom(5) });
    const milo = arriveAtBench(other, "milo", index);
    other.update(0.05, { x: benches[0].x + 0.5, z: benches[0].z + 0.9 });
    expect(milo.state).not.toBe("sit");
  });

  it("산책하다 보면 벤치에 앉고, 두 이웃이 같은 벤치에 겹쳐 앉는 일은 없다", () => {
    const roaming = new VillageRoaming(data, ["oliver", "hazel", "milo"], { random: seededRandom(21) });
    let sat = 0;
    run(roaming, 900, null, () => {
      const sitting = roaming.roamers.filter((r) => r.state === "sit");
      sat += sitting.length;
      expect(new Set(sitting.map((r) => r.bench)).size).toBe(sitting.length);
    });
    expect(sat).toBeGreaterThan(0);
  });

  it("앉아 있는 이웃에게 말을 걸어도 일어나지 않고 앉은 채 벤치를 차지하며, 대화를 마치면 계속 앉아 있는다", () => {
    const roaming = new VillageRoaming(data, ["hazel"], { random: seededRandom(8) });
    const r = arriveAtBench(roaming, "hazel", benches[0].index);
    run(roaming, 0.1);
    expect(r.state).toBe("sit");
    const player = { x: r.x + 3, z: r.z };
    const spot = roaming.beginTalk("hazel", player, (x, z) => isFree(x, z, data.solidTiles, data.size));
    expect(spot).not.toBeNull();
    expect(r.state).toBe("sit");
    expect(r.bench).toBe(benches[0].index);
    expect(roaming.benchFree(benches[0].index)).toBe(false);
    run(roaming, 1, spot);
    roaming.endTalk();
    expect(r.state).toBe("sit");
    expect(r.bench).toBe(benches[0].index);
  });
});

describe("취미 동작(hobby)", () => {
  it("나무 곁에서 취미를 할 수 있고, 취미 동작은 5~9초 동안 이어진다", () => {
    const roaming = new VillageRoaming(data, ["kyle", "milo"], { random: seededRandom(13) });
    const durations: number[] = [];
    const seen = new Map<string, number>();
    run(roaming, 900, null, () => {
      for (const r of roaming.roamers) {
        if (r.state === "hobby" && seen.get(r.id) !== r.motionSeq) {
          seen.set(r.id, r.motionSeq);
          durations.push(r.stateDuration);
        }
      }
    });
    expect(durations.length).toBeGreaterThan(3);
    for (const d of durations) {
      expect(d).toBeGreaterThanOrEqual(ROAM.hobbyMin);
      expect(d).toBeLessThanOrEqual(ROAM.hobbyMax);
    }
    expect(smartSlots(data).some((s) => s.zone === "tree" && s.offers.includes("hobby"))).toBe(true);
  });

  it("헤이즐은 나무·분수 곁에서 취미를 하면 식물 쪽을 본다", () => {
    // 식물 관찰을 선택한 뒤 나무 옆에 도착하는 마지막 걸음.
    const roaming = new VillageRoaming(data, ["hazel"], { random: () => 0 });
    const r = roaming.roamers[0];
    const tree = smartSlots(data).find((slot) => slot.zone === "tree" && slot.offers.includes("hobby"))!;
    const lease = roaming.reservations.reserve(tree.id, r.id, "approach")!;
    Object.assign(r, { x: tree.x, z: tree.z, state: "walk", path: [], plan: { action: "hobby", slot: tree, lease } });
    run(roaming, 0.1);
    expect(r.state).toBe("hobby");
    expect(r.hobbyFace).not.toBeNull();
    run(roaming, 2);
    const face = r.hobbyFace!;
    expect(Math.cos(r.heading - Math.atan2(face.x - r.x, face.z - r.z))).toBeGreaterThan(0.95);
  });

  it("플레이어가 다가오면 취미를 풀고 인사(greetPlayer)하며, 말을 걸어도 취미를 그대로 하며 대화를 기다린다", () => {
    const roaming = new VillageRoaming(data, ["oliver"], { random: seededRandom(6) });
    const r = roaming.roamers[0];
    Object.assign(r, { state: "hobby", stateTime: 0, stateDuration: 8, path: [], socialCooldown: 99 });
    roaming.update(0.05, { x: r.x + 1.5, z: r.z });
    expect(r.state).toBe("greetPlayer");
    Object.assign(r, { state: "hobby", stateTime: 0, stateDuration: 8 });
    roaming.beginTalk("oliver", { x: r.x + 4, z: r.z }, (x, z) => isFree(x, z, data.solidTiles, data.size));
    expect(r.state).toBe("hobby");
  });
});

describe("이웃끼리 수다 만나기", () => {
  // 2026-12-06 인테리어 공방(11번째 건물)으로 기본 마을이 다시 배치되며 한 시드(31)의 10분 수다 횟수가 4에서 3으로 바뀌었다.
  // 한 시드의 우연에 묶이지 않게 시드 열 개의 평균을 본다(다시 배치한 기본 마을에서 [3,4,3,2,2,3,7,1,1,7], 평균 3.3. 예전 기본 마을은 평균 4.1)
  // 같은 날 동물의 숲식 시드 섬(강이 섬을 나누고 다리로 건넌다)으로 기본 마을이 다시 배치되어 [3,4,4,1,2,3,0,4,4,2], 평균 2.7이다(10분에 여러 번은 그대로)
  it("산책하다 보면 이웃끼리 마주 보고 수다(social)를 떠는 때가 자주 온다(10분에 여러 번)", () => {
    const counts = [31, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((seed) => {
      const roaming = new VillageRoaming(data, ["oliver", "hazel", "milo"], { random: seededRandom(seed) });
      let starts = 0;
      const seen = new Map<string, number>();
      run(roaming, 600, null, () => {
        for (const r of roaming.roamers) {
          if (r.state === "social" && r.socialLead && seen.get(r.id) !== r.motionSeq) {
            seen.set(r.id, r.motionSeq);
            starts += 1;
          }
        }
      });
      return starts;
    });
    expect(counts.reduce((sum, n) => sum + n, 0) / counts.length).toBeGreaterThanOrEqual(2.5);
    expect(counts.filter((n) => n >= 2).length).toBeGreaterThanOrEqual(8);
  });
});

describe("비 오는 날(rainy): 젖은 벤치에 앉지 않고 우산을 접는 취미도 하지 않는다", () => {
  const benches = roamingBenches(data);

  it("비가 오는 중에는 오래 산책해도 sit·hobby 상태에 들어가지 않는다", () => {
    const roaming = new VillageRoaming(data, ["kyle", "milo", "luna"], { random: seededRandom(21) });
    roaming.setRainy(true);
    const seen = new Set<RoamState>();
    run(roaming, 900, null, () => roaming.roamers.forEach((r) => seen.add(r.state)));
    expect(seen.has("sit")).toBe(false);
    expect(seen.has("hobby")).toBe(false);
    expect(seen.has("walk")).toBe(true);
    expect(seen.has("idle") || seen.has("fidget")).toBe(true);
  });

  it("벤치로 가던 이웃이 벤치 앞에 도착해도 비가 오면 앉지 않는다", () => {
    const roaming = new VillageRoaming(data, ["luna"], { random: seededRandom(3) });
    roaming.setRainy(true);
    const r = roaming.roamer("luna")!;
    const bench = roaming.benchOf(benches[0].index)!;
    Object.assign(r, { x: bench.approach.x, z: bench.approach.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity,
      path: [{ ...bench.approach }], bench: benches[0].index, socialCooldown: 99 });
    run(roaming, 0.2);
    expect(r.state).not.toBe("sit");
  });

  it("맑다가 비로 바뀌면 벤치에 앉아 있던 이웃은 바로 일어나 서고, 취미 중이던 이웃은 바로 서서 쉰다", () => {
    const roaming = new VillageRoaming(data, ["luna", "kyle"], { random: seededRandom(5) });
    const [sitter, hobbyist] = roaming.roamers;
    const bench = roaming.benchOf(benches[0].index)!;
    Object.assign(sitter, { x: bench.approach.x, z: bench.approach.z, state: "sit", stateTime: 0, stateDuration: 10, bench: benches[0].index });
    Object.assign(hobbyist, { state: "hobby", stateTime: 0, stateDuration: 8 });
    roaming.setRainy(true);
    expect(sitter.state).toBe("idle");
    expect(sitter.bench).toBe(-1);
    expect(hobbyist.state).toBe("idle");
    expect(hobbyist.hobbyFace).toBeNull();
  });

  it("대화 중인 이웃은 비가 와도 그대로 대화한다", () => {
    const roaming = new VillageRoaming(data, ["luna"], { random: seededRandom(5) });
    const r = roaming.roamer("luna")!;
    roaming.talkTarget = "luna";
    run(roaming, 0.2, { x: r.x + 1.5, z: r.z });
    expect(r.state).toBe("talking");
    roaming.setRainy(true);
    run(roaming, 0.5, { x: r.x + 1.5, z: r.z });
    expect(r.state).toBe("talking");
  });

  it("비가 그치면 다시 벤치·취미를 하러 간다", () => {
    // 2026-12-06 시드 섬 기본 배치(강·다리로 길이 길어졌다)에서 시드 21은 15분 동안 벤치에 앉지 않아, 시드 셋에서 본다
    const seen = new Set<RoamState>();
    for (const seed of [21, 1, 3]) {
      const roaming = new VillageRoaming(data, ["kyle", "milo", "luna"], { random: seededRandom(seed) });
      roaming.setRainy(true);
      roaming.setRainy(false);
      run(roaming, 900, null, () => roaming.roamers.forEach((r) => seen.add(r.state)));
    }
    expect(seen.has("sit")).toBe(true);
    expect(seen.has("hobby")).toBe(true);
  });
});

describe("냉랭(-2) 산책 거리 두기(ContextSteering · 조기 출발)", () => {
  it("ContextSteering.walk: 관계 톤별 playerSeparation(평소 1.1 · 서운 1.5 · 냉랭 2.2)이 클수록 플레이어를 더 넓게 우회한다", () => {
    expect(PLAYER_SEPARATION).toEqual({ usual: 1.1, reserved: 1.5, distant: 2.2 });
    const passMinDistance = (sep: number) => {
      const steering = new ContextSteering(() => true);
      const walker = { x: 0, z: 0, steering: null as number | null };
      const player = { x: 0.1, z: 4 };
      const target = { x: 0, z: 9 };
      let minDist = Infinity;
      for (let i = 0; i < 160; i += 1) {
        steering.walk(walker, target, [], player, 1.2, 0.05, sep);
        minDist = Math.min(minDist, dist(walker, player));
      }
      return minDist;
    };
    const usualMin = passMinDistance(PLAYER_SEPARATION.usual);
    const reservedMin = passMinDistance(PLAYER_SEPARATION.reserved);
    const distantMin = passMinDistance(PLAYER_SEPARATION.distant);
    expect(reservedMin).toBeGreaterThan(usualMin + 0.15);
    expect(distantMin).toBeGreaterThan(reservedMin + 0.25);
  });

  it("distant 산책 이웃이 idle·fidget 중 플레이어가 1.5m 안에 다가오면 조기 출발(walk)로 거리를 둔다", () => {
    expect(DISTANT_AVOID_RADIUS).toBe(1.5);
    for (const restState of ["idle", "fidget"] as const) {
      const roaming = new VillageRoaming(data, ["oliver"], {
        random: seededRandom(5),
        relationship: () => ({ relationshipTone: "distant", level: 2 })
      });
      const r = roaming.roamers[0];
      Object.assign(r, { state: restState, stateTime: 0, stateDuration: 30, path: [], socialCooldown: 99 });
      // 1.5m 밖이면 아직 쉬고 있다
      roaming.update(0.05, { x: r.x + 2.5, z: r.z });
      expect(r.state).toBe(restState);
      // 1.5m 안에 다가오면 조기 출발로 걷기 시작한다
      const player = { x: r.x + 1.1, z: r.z };
      roaming.update(0.05, player);
      expect(r.state).toBe("walk");
      expect(r.path.length).toBeGreaterThan(0);
    }
  });

  it("distant여도 대화 대상(talkTarget)이나 야외 활동(sit·fish·water) 중에는 조기 출발하지 않고, 평소·reserved는 쉬기 중 달아나지 않는다", () => {
    const benches = roamingBenches(data);
    // 벤치 착석 중에는 1.5m 안에 와도 일어나지 않는다
    const sitRoaming = new VillageRoaming(data, ["luna"], {
      random: seededRandom(3),
      relationship: () => ({ relationshipTone: "distant", level: 2 })
    });
    const sitter = sitRoaming.roamers[0];
    const bench = benches[0];
    Object.assign(sitter, {
      x: bench.approach.x, z: bench.approach.z, state: "sit", bench: bench.index, stateTime: 0, stateDuration: 60, path: []
    });
    sitRoaming.update(0.05, { x: sitter.x + 1.0, z: sitter.z });
    expect(sitter.state).toBe("sit");

    // talkTarget이면 1.5m 안에 와도 달아나지 않는다
    const talkRoaming = new VillageRoaming(data, ["oliver"], {
      random: seededRandom(5),
      relationship: () => ({ relationshipTone: "distant", level: 2 })
    });
    const talker = talkRoaming.roamers[0];
    talkRoaming.beginTalk("oliver", { x: talker.x + 3, z: talker.z }, (x, z) => isFree(x, z, data.solidTiles, data.size));
    talkRoaming.update(0.05, { x: talker.x + 1.0, z: talker.z });
    expect(talker.state).toBe("talking");

    // reserved 이웃은 idle 중 1.5m 안에 와도 조기 출발하지 않는다
    const reservedRoaming = new VillageRoaming(data, ["oliver"], {
      random: seededRandom(5),
      relationship: () => ({ relationshipTone: "reserved", level: 2 })
    });
    const reserved = reservedRoaming.roamers[0];
    Object.assign(reserved, { state: "idle", stateTime: 0, stateDuration: 30, path: [] });
    reservedRoaming.update(0.05, { x: reserved.x + 1.1, z: reserved.z });
    expect(reserved.state).toBe("idle");
  });
});
