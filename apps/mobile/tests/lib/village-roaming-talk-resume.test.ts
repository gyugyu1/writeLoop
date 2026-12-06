// 말을 걸어도 하던 활동을 취소하지 않는다(2026-12-06): 벤치·낚시·조깅·물주기 중인 이웃은 그 자세로 시간만 멈춘 채 대화를 기다리고,
// 활동 자리로 걸어가던 이웃은 길을 잡아 두었다가 대화가 끝나면 이어 간다. 비가 오면 활동을 접는다.
import { isFree } from "@/lib/lobby3d/engine";
import type { FloorPoint } from "@/lib/lobby3d/engine";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { ACTIVITY } from "@/lib/lobby3d/village-activities";
import { ROAM, VillageRoaming, jogRunning, roamingActivitySpots, roamingBenches, type Roamer } from "@/lib/lobby3d/village-roaming";
import { seededRandom } from "@/lib/lobby3d/village-roaming-schedule";

const data = DEFAULT_VILLAGE_DATA;
const spots = roamingActivitySpots(data);
const benches = roamingBenches(data);
const standable = (x: number, z: number) => isFree(x, z, data.solidTiles, data.size);

function run(roaming: VillageRoaming, seconds: number, player: FloorPoint | null = null) {
  for (let t = 0; t < seconds; t += 0.05) roaming.update(0.05, player);
}

/** 그 이웃을 활동 자리(낚시·조깅·물주기)나 벤치 앞에 세우고 활동을 시작시킨다(walk의 마지막 걸음만 남긴다). */
function startActivity(roaming: VillageRoaming, id: NeighborId, kind: "fish" | "jog" | "water" | "bench"): Roamer {
  const r = roaming.roamer(id)!;
  if (kind === "bench") {
    const bench = benches[0];
    Object.assign(r, { x: bench.approach.x, z: bench.approach.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity,
      path: [{ ...bench.approach }], bench: bench.index, socialCooldown: 99 });
  } else {
    const spot = spots[kind][0];
    Object.assign(r, { x: spot.x, z: spot.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity, path: [{ x: spot.x, z: spot.z }],
      activity: kind, activitySpot: spot, socialCooldown: 99, bench: -1 });
  }
  roaming.update(0.05, null);
  return r;
}

/** 말을 걸러 간다: 이웃에게서 3칸 떨어진 곳에서 온다. */
function talk(roaming: VillageRoaming, r: Roamer): FloorPoint {
  const player = { x: r.x + 3, z: r.z };
  const spot = roaming.beginTalk(r.id, player, standable);
  expect(spot).not.toBeNull();
  return spot!;
}

describe.each([
  ["벤치", "bench", "sit"],
  ["낚시", "fish", "fish"],
  ["물주기", "water", "water"],
  ["조깅", "jog", "jog"]
] as const)("%s 중인 이웃에게 말을 걸고 대화를 마치면", (_label, kind, state) => {
  it("그 활동을 취소하지 않고 대화 동안 시간이 멈추며, 끝나면 그대로 이어 간다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(11) });
    const r = startActivity(roaming, "milo", kind);
    expect(r.state).toBe(state);
    run(roaming, 3);
    const at = { x: r.x, z: r.z };
    const timeBefore = r.stateTime;
    const durationBefore = r.stateDuration;
    const bench = r.bench;
    const activity = r.activity;
    const activitySpot = r.activitySpot;
    const spot = talk(roaming, r);
    expect(roaming.talkTarget).toBe("milo");
    // 대화를 기다리는 동안: 같은 활동·자리·소품 정보를 지키고, 제자리에서 시간이 흐르지 않는다
    run(roaming, 20, spot);
    expect(r.state).toBe(state);
    expect(r.bench).toBe(bench);
    expect(r.activity).toBe(activity);
    expect(r.activitySpot).toBe(activitySpot);
    expect(Math.hypot(r.x - at.x, r.z - at.z)).toBeLessThan(0.01);
    expect(r.stateTime).toBeCloseTo(timeBefore, 5);
    expect(r.stateDuration).toBe(durationBefore);
    if (kind === "jog") {
      // 달리다 서서 숨을 고르며 플레이어를 본다
      expect(jogRunning(r)).toBe(false);
      expect(Math.cos(r.heading - Math.atan2(spot.x - r.x, spot.z - r.z))).toBeGreaterThan(0.95);
    }
    roaming.endTalk();
    expect(roaming.talkTarget).toBeNull();
    expect(r.state).toBe(state);
    if (kind === "jog") expect(jogRunning(r)).toBe(true);
    // 다시 흐르는 시간에 하던 활동을 계속하고 곧바로 끊기지 않는다
    run(roaming, 2);
    expect(r.state).toBe(state);
    if (kind === "jog") expect(jogRunning(r)).toBe(true);
    expect(Math.hypot(r.x - at.x, r.z - at.z)).toBeLessThan(kind === "jog" ? 8 : 0.01);
  });

  it("남은 시간이 거의 없어도 최소 여유(talkResumeMin)는 남겨 바로 끊기지 않는다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(12) });
    const r = startActivity(roaming, "milo", kind);
    // 활동이 거의 끝나 가는 때로 당긴다(조깅은 달리기 끝 직전)
    r.stateTime = (kind === "jog" ? r.jogRun : r.stateDuration) - 0.5;
    const spot = talk(roaming, r);
    run(roaming, 5, spot);
    roaming.endTalk();
    expect(r.state).toBe(state);
    if (kind === "jog") {
      expect(jogRunning(r)).toBe(true);
      expect(r.jogRun - r.stateTime).toBeGreaterThanOrEqual(ACTIVITY.talkResumeMin - 1e-6);
    } else {
      expect(r.stateDuration - r.stateTime).toBeGreaterThanOrEqual(ACTIVITY.talkResumeMin - 1e-6);
      run(roaming, ACTIVITY.talkResumeMin - 1);
      expect(r.state).toBe(state);
    }
  });

  it("대화 중에 비가 오면 활동을 접고, 대화를 마치면 쉬었다 산책한다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(13) });
    const r = startActivity(roaming, "milo", kind);
    const spot = talk(roaming, r);
    run(roaming, 1, spot);
    roaming.setRainy(true);
    run(roaming, 1, spot);
    expect(r.state).toBe("talking");
    expect(r.activity).toBeNull();
    roaming.endTalk();
    expect(["idle", "fidget"]).toContain(r.state);
  });
});

describe("취미 동작 중인 이웃에게 말을 걸고 대화를 마치면", () => {
  it("취미를 취소하지 않고 시간이 멈췄다가 최소 여유를 두고 이어 간다", () => {
    const roaming = new VillageRoaming(data, ["hazel"], { random: seededRandom(20) });
    const r = roaming.roamer("hazel")!;
    const face = { x: r.x + 2, z: r.z };
    Object.assign(r, { state: "hobby", stateTime: 8.5, stateDuration: 9, path: [], hobbyFace: face, socialCooldown: 99 });
    const spot = talk(roaming, r);
    run(roaming, 10, spot);
    expect(r.state).toBe("hobby");
    expect(r.hobbyFace).toBe(face);
    expect(r.stateTime).toBeCloseTo(8.5, 5);
    roaming.endTalk();
    expect(r.state).toBe("hobby");
    expect(r.stateDuration - r.stateTime).toBeGreaterThanOrEqual(ACTIVITY.talkResumeMin - 1e-6);
  });
});

describe("활동 자리로 걸어가던 이웃에게 말을 걸고 대화를 마치면", () => {
  it.each(["fish", "water", "jog", "bench"] as const)("%s: 가려던 활동을 취소하지 않고 이어 가 도착해 시작한다", (kind) => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(14) });
    const r = roaming.roamer("milo")!;
    // 활동 자리에서 조금 떨어진 곳에서 그 자리로 걸어가는 중
    const target = kind === "bench" ? benches[0].approach : spots[kind][0];
    Object.assign(r, { x: target.x, z: target.z + 0.25, state: "walk", stateTime: 0, stateDuration: Infinity, path: [{ x: target.x, z: target.z }],
      activity: kind === "bench" ? null : kind, activitySpot: kind === "bench" ? null : spots[kind][0], bench: kind === "bench" ? benches[0].index : -1,
      socialCooldown: 99, goal: -1 });
    const spot = talk(roaming, r);
    expect(r.state).toBe("talking");
    // 대화하는 동안 자리를 비워 두지 않는다(다른 이웃이 가로채지 못하게 가는 자리를 지킨다)
    if (kind === "bench") expect(r.bench).toBe(benches[0].index);
    else expect(r.activity).toBe(kind);
    const at = { x: r.x, z: r.z };
    run(roaming, 5, spot);
    expect(Math.hypot(r.x - at.x, r.z - at.z)).toBe(0);
    roaming.endTalk();
    expect(r.state).toBe("walk");
    run(roaming, 4);
    expect(r.state).toBe(kind === "bench" ? "sit" : kind);
  });

  it("대화 중에 비가 오면 가려던 활동을 하지 않고 쉰다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(15) });
    const r = roaming.roamer("milo")!;
    const spot0 = spots.fish[0];
    Object.assign(r, { x: spot0.x - 1, z: spot0.z, state: "walk", stateTime: 0, stateDuration: Infinity, path: [{ x: spot0.x, z: spot0.z }],
      activity: "fish", activitySpot: spot0, bench: -1, socialCooldown: 99, goal: -1 });
    const spot = talk(roaming, r);
    roaming.setRainy(true);
    run(roaming, 1, spot);
    roaming.endTalk();
    expect(r.activity).toBeNull();
    expect(["idle", "fidget"]).toContain(r.state);
  });
});

describe("활동 중이 아니던 이웃과 다른 대화 흐름은 그대로다", () => {
  it("걷던 이웃은 제자리에서 대화 자세(talking)로 서고, 대화를 마치면 쉬었다 다시 산책한다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(16) });
    const r = roaming.roamer("milo")!;
    run(roaming, 4);
    // 활동·벤치로 가던 길이 아닌 그냥 걷기
    Object.assign(r, { state: "walk", stateTime: 0, stateDuration: Infinity, activity: null, activitySpot: null, bench: -1, socialCooldown: 99 });
    const spot = talk(roaming, r);
    expect(r.state).toBe("talking");
    run(roaming, 2, spot);
    roaming.endTalk();
    expect(["idle", "fidget"]).toContain(r.state);
    expect(r.talkResume).toBeNull();
  });

  it("활동 중인 이웃에게 말을 걸다가 다른 이웃에게 걸면 앞 이웃은 활동을 이어 간다", () => {
    const roaming = new VillageRoaming(data, ["milo", "luna"], { random: seededRandom(17) });
    const milo = startActivity(roaming, "milo", "fish");
    const luna = roaming.roamer("luna")!;
    Object.assign(luna, { state: "idle", stateTime: 0, stateDuration: 30, path: [], socialCooldown: 99 });
    talk(roaming, milo);
    const spot = roaming.beginTalk("luna", { x: luna.x + 3, z: luna.z }, standable);
    expect(spot).not.toBeNull();
    expect(roaming.talkTarget).toBe("luna");
    expect(milo.state).toBe("fish");
    expect(milo.talkResume).toBeNull();
    expect(luna.state).toBe("talking");
  });

  it("같은 이웃에게 두 번 말을 걸어도(대화 자리 보정) 하던 활동은 한 번만 잡아 둔다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(18) });
    const r = startActivity(roaming, "milo", "water");
    talk(roaming, r);
    talk(roaming, r);
    roaming.endTalk();
    expect(r.state).toBe("water");
    expect(r.activity).toBe("water");
  });

  it("활동 중 대화 상대는 플레이어가 밀어도 밀리지 않는다", () => {
    const roaming = new VillageRoaming(data, ["milo"], { random: seededRandom(19) });
    const r = startActivity(roaming, "milo", "fish");
    talk(roaming, r);
    expect(roaming.shove("milo", { x: r.x + 0.5, z: r.z }, ROAM.shoveDistance)).toBe(0);
  });
});
