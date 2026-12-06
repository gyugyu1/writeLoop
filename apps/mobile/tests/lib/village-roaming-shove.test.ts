// 플레이어가 계속 밀어 산책 이웃이 살짝 밀려나기(2026-12-06): 걸을 수 있는 곳(roamerFree) 안에서만 밀리고, 건물·물·소품·문 앞 구역에 들어가지 않으며,
// 앉은 이웃·낚시·물주기·대화 상대·엿듣는 수다는 밀리지 않는다.
import { seededRandom } from "@/lib/lobby3d/village-roaming-schedule";
import { ROAM, VillageRoaming, roamerFree, type Roamer } from "@/lib/lobby3d/village-roaming";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import type { FloorPoint } from "@/lib/lobby3d/engine";

const data = DEFAULT_VILLAGE_DATA;

function fresh(): VillageRoaming {
  return new VillageRoaming(data, ["oliver", "hazel", "milo"], { random: seededRandom(7) });
}

/** 이웃을 그 자리에 쉬는(idle) 채로 세운다. 다른 이웃은 멀리 치운다. */
function standAt(roaming: VillageRoaming, r: Roamer, at: FloorPoint): void {
  for (const o of roaming.roamers) {
    o.path = [];
    o.partner = null;
    o.socialCooldown = 999;
    o.bench = -1;
    o.activity = null;
    o.activitySpot = null;
    o.state = "idle";
    o.stateTime = 0;
    o.stateDuration = 999;
  }
  r.x = at.x;
  r.z = at.z;
}

/** 가운데는 걸을 수 있고 +x 쪽 0.2~0.4칸 안이 막힌(건물·물·소품) 자리를 찾는다. */
function spotBesideObstacle(): FloorPoint {
  const { originX = 0, originZ = 0, width, depth } = data.size;
  for (let z = originZ + 2; z < originZ + depth - 2; z += 0.25) {
    for (let x = originX + 2; x < originX + width - 2; x += 0.25) {
      if (!roamerFree(data, x, z) || !roamerFree(data, x - 1, z)) continue;
      if (roamerFree(data, x + 0.1, z) && !roamerFree(data, x + 0.3, z)) return { x, z };
    }
  }
  throw new Error("장애물 곁 자리를 찾지 못했다");
}

/** 넓게 걸을 수 있는 자리(둘레 1칸이 다 걸을 수 있다). */
function openSpot(): FloorPoint {
  const { originX = 0, originZ = 0, width, depth } = data.size;
  for (let z = originZ + 3; z < originZ + depth - 3; z += 0.5) {
    for (let x = originX + 3; x < originX + width - 3; x += 0.5) {
      let ok = true;
      for (let a = 0; a < 8 && ok; a += 1) ok = roamerFree(data, x + Math.sin(a) * 1, z + Math.cos(a) * 1);
      if (ok && roamerFree(data, x, z)) return { x, z };
    }
  }
  throw new Error("넓은 자리를 찾지 못했다");
}

function run(roaming: VillageRoaming, seconds: number, player: FloorPoint | null, each?: () => void) {
  for (let t = 0; t < seconds; t += 0.05) {
    roaming.update(0.05, player);
    each?.();
  }
}

describe("계속 밀면 산책 이웃이 살짝 밀려난다", () => {
  it("넓은 곳에서는 플레이어 반대쪽으로 shoveDistance만큼 부드럽게 밀려나고, 밀려나는 동안 늘 걸을 수 있는 곳에 있다", () => {
    const roaming = fresh();
    const r = roaming.roamers[0];
    const at = openSpot();
    standAt(roaming, r, at);
    const player = { x: at.x - 0.85, z: at.z };
    const moved = roaming.shove(r.id, player);
    expect(moved).toBeCloseTo(ROAM.shoveDistance, 6);
    expect(r.nudge).not.toBeNull();
    // 같은 때 또 밀어도 밀려나는 중이면 더 밀리지 않는다
    expect(roaming.shove(r.id, player)).toBe(0);
    run(roaming, ROAM.shoveSeconds + 0.2, player, () => expect(roamerFree(data, r.x, r.z)).toBe(true));
    expect(r.nudge).toBeNull();
    expect(r.x - at.x).toBeCloseTo(ROAM.shoveDistance, 2);
    expect(r.z).toBeCloseTo(at.z, 6);
  });

  it("뒤가 건물·물·소품이면 그 앞까지만 밀리고, 막힌 칸에는 절대 들어가지 않는다", () => {
    const roaming = fresh();
    const r = roaming.roamers[0];
    const at = spotBesideObstacle();
    standAt(roaming, r, at);
    const player = { x: at.x - 0.85, z: at.z };
    const moved = roaming.shove(r.id, player);
    expect(moved).toBeLessThan(ROAM.shoveDistance);
    expect(roamerFree(data, at.x + moved, at.z)).toBe(true);
    run(roaming, ROAM.shoveSeconds + 0.3, player, () => expect(roamerFree(data, r.x, r.z)).toBe(true));
    expect(r.x).toBeLessThanOrEqual(at.x + moved + 1e-9);
  });

  it("문 앞 구역(이웃이 걷지 않는 칸) 쪽으로도 밀리지 않는다", () => {
    const roaming = fresh();
    const r = roaming.roamers[0];
    const door = data.places.furnitureShop.approach[0];
    // 문 앞 구역 바로 바깥에서 문 쪽으로 민다
    let at: FloorPoint | null = null;
    for (let d = ROAM.doorClearance + 0.2; d < ROAM.doorClearance + 1.5 && !at; d += 0.1) {
      for (let a = 0; a < 16 && !at; a += 1) {
        const p = { x: door.x + Math.sin((a / 16) * Math.PI * 2) * d, z: door.z + Math.cos((a / 16) * Math.PI * 2) * d };
        if (roamerFree(data, p.x, p.z)) at = p;
      }
    }
    expect(at).not.toBeNull();
    standAt(roaming, r, at!);
    const away = { x: at!.x - door.x, z: at!.z - door.z };
    const len = Math.hypot(away.x, away.z);
    const player = { x: at!.x + (away.x / len) * 0.85, z: at!.z + (away.z / len) * 0.85 };
    roaming.shove(r.id, player);
    run(roaming, ROAM.shoveSeconds + 0.3, player, () => expect(roamerFree(data, r.x, r.z)).toBe(true));
  });

  it("앉은 이웃·낚시·물주기·조깅 중이거나, 대화 상대·엿듣는 수다면 밀리지 않는다", () => {
    const roaming = fresh();
    const [a, b] = roaming.roamers;
    const at = openSpot();
    standAt(roaming, a, at);
    const player = { x: at.x - 0.85, z: at.z };
    for (const state of ["sit", "fish", "water", "jog", "talking"] as const) {
      a.state = state;
      expect(roaming.shove(a.id, player)).toBe(0);
    }
    a.state = "idle";
    expect(roaming.beginTalk(a.id, player, (x, z) => roamerFree(data, x, z))).not.toBeNull();
    expect(roaming.shove(a.id, player)).toBe(0);
    roaming.endTalk();
    // 엿듣는 수다
    a.state = "social";
    b.state = "social";
    a.partner = b.id;
    b.partner = a.id;
    expect(roaming.beginOverhear(a.id)).toBe(b.id);
    expect(roaming.shove(a.id, player)).toBe(0);
    expect(roaming.shove(b.id, player)).toBe(0);
  });

  it("걷던 이웃은 밀려난 뒤 하던 길을 이어 가고, 밀린 동안은 막힘으로 치지 않는다", () => {
    const roaming = fresh();
    const r = roaming.roamers[0];
    const at = openSpot();
    standAt(roaming, r, at);
    r.state = "walk";
    r.stateDuration = Infinity;
    r.path = [{ x: at.x, z: at.z + 3 }];
    expect(roaming.shove(r.id, { x: at.x - 0.85, z: at.z }, ROAM.shoveDistance)).toBeGreaterThan(0);
    run(roaming, ROAM.shoveSeconds + 0.05, null);
    expect(r.x).toBeGreaterThan(at.x + 0.2);
    run(roaming, 1, null);
    expect(r.z).toBeGreaterThan(at.z + 0.5);
  });
});
