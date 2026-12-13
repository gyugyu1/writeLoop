import type { NpcRelationship } from "@/lib/npc-relationship-cache";
import * as paths from "@/lib/lobby3d/engine/pathfinding";
import { DEFAULT_VILLAGE_DATA as data } from "@/lib/lobby3d/village";
import { VillageRoaming, ROAM, roamingSolidTiles, roamingWaypoints, nearDoor } from "@/lib/lobby3d/village-roaming";
import * as objects from "@/lib/lobby3d/village-smart-objects";
import { advanceNeeds, initialMemory, utilityScore, type UtilitySession } from "@/lib/lobby3d/village-utility";

const now = new Date("2026-12-09T00:00:00Z");
const { smartSlots, SlotReservations } = objects;

function reader(spawn: boolean, relationship?: () => NpcRelationship | undefined) {
  const memory = initialMemory("24:1", "morning", "oliver");
  Object.assign(memory.needs, { rest: 5, movement: 100, social: 100, interest: 50 });
  const session: UtilitySession = new Map([["24:1:oliver", memory]]);
  const scene = new VillageRoaming(data, ["oliver"], { now, random: () => 0, session, relationship, initialActivities: spawn });
  const r = scene.roamers[0];
  if (!spawn) {
    const bench = smartSlots(data).find((s) => s.bench !== undefined)!;
    const from = roamingWaypoints(data).find((w) => Math.hypot(w.x - bench.x, w.z - bench.z) < 6 &&
      Math.hypot(w.x - bench.x, w.z - bench.z) > 2)!;
    Object.assign(r, from, { stateDuration: 0 });
    scene.update(.05, null);
  }
  expect(r.plan?.action).toBe("read");
  return { scene, r, session, lease: r.plan!.lease };
}

afterEach(() => jest.restoreAllMocks());

it.each(["observe", "stand", "stroll"] as const)("%s 도착 후 대화하면 플레이어를 보고 인사하고 같은 자리에 복귀한다", (action) => {
  const scene = new VillageRoaming(data, ["oliver"], { now, rainy: true, random: () => 0 });
  const r = scene.roamers[0];
  const slot = smartSlots(data).find((s) => s.offers.includes(action))!;
  const lease = scene.reservations.reserve(slot.id, r.id, "approach")!;
  Object.assign(r, { x: slot.x, z: slot.z, state: "walk", path: [], plan: { slot, action, lease } });
  scene.update(.05, null);
  const state = action === "stroll" ? "fidget" : "idle";
  expect(r.state).toBe(state);
  r.stateTime = r.stateDuration - .1;
  r.heading = 0;
  const player = { x: r.x + 2, z: r.z };
  scene.beginTalk(r.id, player, () => true);
  expect(r.state).toBe("talking");
  expect(lease.phase).toBe("heldForTalk");
  scene.update(.1, player);
  expect(r.heading).toBeGreaterThan(0);
  expect(scene.cueTalkGreet()).toBe(true);
  expect(r.talkGreet).toBe(true);
  scene.endTalk();
  expect(r.state).toBe(state);
  expect(r.plan?.lease).toBe(lease);
  expect(lease.phase).toBe("using");
  expect(r.stateDuration - r.stateTime).toBeGreaterThanOrEqual(8);
});

it.each(["sit", "fish", "water"] as const)("%s 근접 인사 중 2칸 거리에서는 수다를 시작하지 않고, 이탈 후 자세와 애니메이션을 이어 간다", (state) => {
  const scene = new VillageRoaming(data, ["oliver", "milo"], { now, random: () => 0 });
  const [host, visitor] = scene.roamers;
  const action = state === "sit" ? "read" : state;
  const slot = smartSlots(data).find((s) => s.offers.includes(action))!;
  const lease = scene.reservations.reserve(slot.id, host.id, "using")!;
  Object.assign(host, { x: slot.x, z: slot.z, state, bench: slot.bench ?? -1, stateTime: 9, stateDuration: 60,
    activity: state === "sit" ? null : state, activitySpot: state === "sit" ? null : slot, plan: { slot, action, lease } });
  Object.assign(visitor, { x: slot.x + 5, z: slot.z, stateDuration: 60 });
  const motion = host.motionSeq;
  scene.update(.05, host);
  Object.assign(visitor, { x: slot.x, z: slot.z });
  scene.update(.05, { x: host.x + 2, z: host.z });
  expect(host.state).toBe(state);
  expect(host.partner).toBeNull();
  expect(lease.phase).toBe("heldForTalk");
  scene.update(.05, { x: host.x + 3, z: host.z });
  expect(host.greetResume).toBeNull();
  expect(host.motionSeq).toBe(motion);
  expect(lease.phase).toBe("using");
  scene.update(.05, null);
  expect([host.state, visitor.state]).toEqual(["social", "social"]);
});

it("접근 중 대화 후 경로가 사라지면 미수행 활동의 기록과 쿨타임 없이 예약을 반납한다", () => {
  const { scene, r, lease } = reader(false);
  r.memory.recent = "observe";
  scene.beginTalk(r.id, { x: r.x + 2, z: r.z }, () => true);
  expect(lease.phase).toBe("heldForTalk");
  jest.spyOn(paths, "findPath").mockReturnValue(null);
  scene.endTalk();
  expect(scene.reservations.owns(lease)).toBe(false);
  expect(r.plan).toBeNull();
  expect(r.memory.recent).toBe("observe");
  expect(r.activityCooldown).toBe(0);
});

it("접근 중 대화에서 손을 흔든 뒤 비가 와 예약이 취소되어도 인사를 다시 시작하지 않는다", () => {
  const { scene, r } = reader(false);
  scene.beginTalk(r.id, { x: r.x + 2, z: r.z }, () => true);
  expect(scene.cueTalkGreet()).toBe(true);
  const motion = r.motionSeq;
  scene.setRainy(true);
  expect(r.plan).toBeNull();
  expect(r.state).toBe("talking");
  expect(r.motionSeq).toBe(motion);
});

it("두 주민이 같은 벤치를 선택하면 한 명만 접근하고, 반납 후 다른 주민이 예약한다", () => {
  const scene = new VillageRoaming(data, ["oliver", "luna"], { now, random: () => 0 });
  const [first, second] = scene.roamers;
  const slot = smartSlots(data).find((s) => s.bench !== undefined)!;
  jest.spyOn(objects, "smartSlots").mockReturnValue([slot]);
  const from = roamingWaypoints(data).find((w) => Math.hypot(w.x - slot.x, w.z - slot.z) > 3 &&
    Math.hypot(w.x - slot.x, w.z - slot.z) < 6)!;
  for (const r of scene.roamers) {
    Object.assign(r, from, { stateDuration: 0, socialCooldown: 60 });
    r.memory.needs = { rest: 1, movement: 100, social: 100, interest: 50 };
  }
  scene.update(.05, null);
  const lease = first.plan!.lease;
  expect(scene.reservations.current.get(slot.id)).toBe(lease);
  expect(lease.phase).toBe("approach");
  expect(second.plan).toBeNull();
  scene.setRainy(true);
  scene.setRainy(false);
  Object.assign(second, { state: "idle", stateDuration: 0 });
  scene.update(.05, null);
  expect(scene.reservations.current.get(slot.id)?.reservedBy).toBe(second.id);
  expect(scene.reservations.owns(lease)).toBe(false);
});

it("접근 중 1.6초에 0.3칸도 전진하지 못하면 기존 자리를 반납하고 다른 자리를 선택한다", () => {
  const { scene, r, lease } = reader(false);
  jest.spyOn(objects, "roamerFree").mockReturnValue(false);
  for (let i = 0; i < 15; i++) scene.update(.1, null);
  expect(r.plan?.lease).toBe(lease);
  scene.update(.1, null);
  expect(scene.reservations.owns(lease)).toBe(false);
  expect(r.plan?.lease.phase).toBe("approach");
  expect(r.plan!.slot.id).not.toBe(lease.slotId);
});

it("한 좌석의 독서·멍 때리기가 접근·사용·대화 보류 모두에서 배타적이며 낡은 토큰은 새 점유를 해제하지 못한다", () => {
  const slot = smartSlots(data).find((s) => s.bench !== undefined)!;
  expect(slot.offers).toEqual(["read", "daydream"]);
  expect(slot.capacity).toBe(1);
  const leases = new SlotReservations();
  const first = leases.reserve(slot.id, "luna", "approach")!;
  for (const phase of ["approach", "using", "heldForTalk"] as const) {
    first.phase = phase;
    expect(leases.reserve(slot.id, "oliver", "approach")).toBeNull();
  }
  leases.release(first);
  const second = leases.reserve(slot.id, "oliver", "using")!;
  leases.release(first);
  leases.release({ ...second, reservedBy: "luna" });
  leases.release({ ...second, sceneGeneration: first.sceneGeneration + 1 });
  expect(leases.current.get(slot.id)).toBe(second);
});

it("독서 중 대화는 동일 좌석과 토큰·욕구를 보존하고 최소 8초를 남겨 복귀한다", () => {
  const { scene, r, lease } = reader(true);
  const seat = r.bench;
  r.stateTime = r.stateDuration - .2;
  const before = { ...r.memory.needs };
  expect(scene.beginTalk(r.id, { x: r.x + 2, z: r.z }, () => true)).not.toBeNull();
  scene.update(.1, r);
  expect(lease.phase).toBe("heldForTalk");
  expect(r.memory.needs).toEqual(before);
  scene.endTalk();
  expect([r.state, r.sitMode, r.bench]).toEqual(["sit", "read", seat]);
  expect(scene.reservations.current.get(lease.slotId)).toBe(lease);
  expect(lease.phase).toBe("using");
  expect(r.stateDuration - r.stateTime).toBeGreaterThanOrEqual(8);
});

it.each(["approach", "using", "heldApproach", "heldUsing"] as const)("비 전환은 %s 예약을 즉시 무효화하고 열린 대화를 유지한다", (phase) => {
  const { scene, r } = reader(phase === "using" || phase === "heldUsing");
  const held = phase.startsWith("held");
  if (held) scene.beginTalk(r.id, { x: r.x + 3, z: r.z }, () => true);
  scene.setRainy(true);
  expect(scene.reservations.current.size).toBe(0);
  expect(r.bench).toBe(-1);
  expect(scene.talkTarget).toBe(held ? r.id : null);
  scene.setRainy(false);
  scene.endTalk();
  expect(r.plan).toBeNull();
});

it("정차 제안은 문 앞 2.4칸과 다리를 비우며 다리 양끝 사이의 8방향 경로를 보존한다", () => {
  const slots = smartSlots(data);
  expect(slots.find((s) => s.id === "home")?.zone).toBe("home");
  expect(smartSlots(data)).toBe(slots);
  expect(new Set(slots.map((s) => s.zone))).toEqual(new Set([
    "bench", "plaza", "path", "tree", "flower", "rock", "beach", "waterfront", "pier", "home", "shop", "mailbox",
    "yard", "campfire"
  ]));
  for (const p of [...slots, ...roamingWaypoints(data)]) {
    expect(data.terrain!.bridgeAt(p.x, p.z)).toBeNull();
    expect(nearDoor(data, p, ROAM.stopClearance)).toBe(false);
  }
  for (const bridge of data.terrain!.spec.bridges) {
    const [x0, z0, x1, z1] = bridge.rect;
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    const from = bridge.axis === "x" ? { x: x0 - .5, z } : { x, z: z0 - .5 };
    const to = bridge.axis === "x" ? { x: x1 + .5, z } : { x, z: z1 + .5 };
    const path = paths.findPath(from, [to], roamingSolidTiles(data), data.size);
    expect(path).not.toBeNull();
    let previous = from;
    let crossed = false;
    for (const point of path!) {
      const steps = Math.ceil(Math.hypot(point.x - previous.x, point.z - previous.z) * 4);
      for (let i = 1; i <= steps; i++) {
        const px = previous.x + (point.x - previous.x) * i / steps;
        const pz = previous.z + (point.z - previous.z) * i / steps;
        if (data.terrain!.bridgeAt(px, pz) === bridge) crossed = true;
      }
      previous = point;
    }
    expect(crossed).toBe(true);
  }
});

it("프로필 감소·분당 효과·범위·직전 행동 감쇠·금지값을 적용한다", () => {
  const m = initialMemory("11:1", "2026-12-09:morning", "kyle");
  expect(m).toEqual(initialMemory("11:1", "2026-12-09:morning", "kyle"));
  const needs = { rest: 50, movement: 50, social: 50, interest: 50 };
  advanceNeeds(needs, "kyle", "jog", 60);
  expect(needs.rest).toBeCloseTo(50 - 14 - 8 * .85 / 60);
  expect(needs.movement).toBeCloseTo(50 + 32 - 12 * 1.5 / 60);
  const score = () => utilityScore("kyle", m, "jog", "beach", "morning", false, 4);
  m.needs = { rest: 90, movement: 10, social: 70, interest: 55 };
  const first = score();
  expect(first).toBeGreaterThan(0);
  m.recent = "jog";
  expect(score()).toBeCloseTo(first * .45);
  expect(utilityScore("kyle", m, "fish", "beach", "morning", false, 0)).toBe(0);
  expect(utilityScore("kyle", m, "jog", "beach", "morning", true, 0)).toBe(0);
  advanceNeeds(needs, "kyle", "jog", 3600);
  expect([needs.rest, needs.movement]).toEqual([0, 100]);
});

it("같은 입력은 같은 선택을 하며 후보 압축 후 한 번의 도달 검사와 한 경로 탐색만 한다", () => {
  const select = () => {
    const scene = new VillageRoaming(data, ["hazel"], { now });
    const r = scene.roamers[0];
    r.stateDuration = 0;
    scene.update(.1, null);
    return { action: r.plan!.action, slot: r.plan!.slot.id, needs: r.memory.needs, path: r.path };
  };
  const lookup = jest.spyOn(paths, "reachableGoals");
  const route = jest.spyOn(paths, "findPath");
  const first = select();
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(lookup.mock.calls[0][1].length).toBeLessThan(smartSlots(data).length);
  expect(route).toHaveBeenCalledTimes(1);
  expect(select()).toEqual(first);
});

it("경로 실패 시 차선 제안, 웨이포인트 산책, 안전한 현재 자리 구경 순으로 대체한다", () => {
  const scene = new VillageRoaming(data, ["luna"], { now });
  const r = scene.roamers[0];
  r.stateDuration = 0;
  const route = jest.spyOn(paths, "findPath").mockReturnValueOnce(null);
  scene.update(.1, null);
  expect(r.plan).not.toBeNull();
  expect(route).toHaveBeenCalledTimes(2);
  jest.spyOn(paths, "reachableGoals").mockImplementation((_from, goals) => goals.map(() => false));
  const fallback = new VillageRoaming(data, ["luna"], { now });
  const walker = fallback.roamers[0];
  walker.stateDuration = 0;
  fallback.update(.1, null);
  expect(walker.state).toBe("walk");
  expect(walker.goal).toBeGreaterThanOrEqual(0);
  route.mockReturnValue(null);
  walker.path = [];
  walker.state = "idle";
  walker.stateDuration = 0;
  const at = [walker.x, walker.z];
  fallback.update(.1, null);
  expect(["fidget", "idle"]).toContain(walker.state);
  expect([walker.x, walker.z]).toEqual(at);
  expect(fallback.reservations.current.size).toBe(0);
});

it("장면 폐기 후 재방문은 오프라인 시간 경과 없이 욕구와 최근 행동만 승계한다", () => {
  const { scene, r, lease, session } = reader(true);
  r.stateTime = r.stateDuration;
  scene.update(.1, null);
  const before = { ...r.memory.needs };
  expect(r.memory.recent).toBe("read");
  scene.dispose();
  const next = new VillageRoaming(data, [r.id], { now: new Date("2027-02-01"), session });
  expect(next.roamers[0].memory.needs).toEqual(before);
  expect(next.roamers[0].memory.recent).toBe("read");
  expect(next.reservations.owns(lease)).toBe(false);
  expect(next.reservations.current.size).toBe(0);
});

it("플레이어 근접은 기존 좌석을 보류하고 만남당 한 번만 사회 욕구를 채운다", () => {
  const { scene, r, lease } = reader(true);
  const before = r.memory.needs.social = 40;
  scene.update(.05, r);
  const after = r.memory.needs.social;
  expect(after).toBeCloseTo(before + 3, 3);
  expect(lease.phase).toBe("heldForTalk");
  scene.update(.1, r);
  expect(r.memory.needs.social).toBe(after);
  expect(r.state).toBe("sit");
  scene.update(.05, { x: r.x + 3, z: r.z });
  expect(lease.phase).toBe("using");
  scene.update(.05, r);
  expect(r.memory.needs.social).toBeCloseTo(after + 3, 3);
});

it("이웃 옆자리 제안은 8초 이후 한 명에게만 열리고 상대가 이동하면 취소된다", () => {
  const scene = new VillageRoaming(data, ["oliver", "milo", "luna"], { now, random: () => 0 });
  const [host, visitor, third] = scene.roamers;
  const bench = smartSlots(data).find((s) => s.bench !== undefined)!;
  const lease = scene.reservations.reserve(bench.id, host.id, "using")!;
  Object.assign(host, { x: bench.x, z: bench.z, state: "sit", stateTime: 7, stateDuration: 70, bench: bench.bench,
    plan: { slot: bench, action: "read", lease }, socialCooldown: 0 });
  for (const r of [visitor, third]) {
    const from = roamingWaypoints(data).find((p) => Math.hypot(p.x - host.x, p.z - host.z) > 4 &&
      Math.hypot(p.x - host.x, p.z - host.z) < 9 &&
      Math.hypot(p.x - visitor.x, p.z - visitor.z) > 3)!;
    Object.assign(r, from, { socialCooldown: 0, stateDuration: 0 });
    r.memory.needs = { rest: 100, movement: 100, interest: 100, social: 0 };
  }
  scene.update(.05, null);
  expect(scene.reservations.current.has("resident:oliver")).toBe(false);
  host.stateTime = 8;
  for (const r of [visitor, third]) {
    if (r.plan) scene.reservations.release(r.plan.lease);
    Object.assign(r, { state: "idle", stateDuration: 0, plan: null, path: [] });
  }
  scene.update(.05, null);
  expect(scene.reservations.current.get("resident:oliver")?.reservedBy).toBe(visitor.id);
  expect(third.plan?.action).not.toBe("social");
  host.x += .2;
  scene.update(.05, null);
  expect(scene.reservations.current.has("resident:oliver")).toBe(false);
});

it.each([
  [undefined, 1.8, 2.6], [{ level: 2, relationshipTone: null }, 1.8, 2.6],
  [{ level: 3, relationshipTone: null }, 2, 2.8],
  [{ level: 5, relationshipTone: "reserved" }, 1.55, 2.35],
  [{ level: 5, relationshipTone: "distant" }, 1.35, 2.15]
] as const)("관계 %j의 진입·이탈 경계와 같은 접근의 인사·적립을 유지한다", (initial, enter, exit) => {
  let relationship: NpcRelationship | undefined = initial;
  const { scene, r, lease } = reader(true, () => relationship);
  const at = (distance: number) => scene.update(.05, { x: r.x + distance, z: r.z });
  r.memory.needs.social = 40;
  at(enter + .01);
  expect(lease.phase).toBe("using");
  at(enter - .01);
  expect(lease.phase).toBe("heldForTalk");
  expect(r.memory.needs.social).toBeCloseTo(43, 2);
  const after = r.memory.needs.social;
  const motion = r.motionSeq;
  relationship = { level: 5, relationshipTone: "distant" };
  at(exit - .01);
  relationship = { level: 5, relationshipTone: null };
  at(enter - .01);
  expect(r.motionSeq).toBe(motion);
  expect(r.memory.needs.social).toBe(after);
  expect(lease.phase).toBe("heldForTalk");
  at(exit + .01);
  expect(r.plan?.lease).toBe(lease);
  expect(lease.phase).toBe("using");
});

it.each([["reserved", 50], ["distant", 80]] as const)("%s 재인사는 %i초가 지나야 한다", (relationshipTone, seconds) => {
  const { scene, r, lease } = reader(true, () => ({ level: 5, relationshipTone }));
  r.stateDuration = Infinity;
  r.memory.needs.social = 40;
  scene.update(.1, r);
  scene.update(.1, null);
  for (let i = 0; i < seconds * 10 - 2; i++) scene.update(.1, r);
  expect(lease.phase).toBe("using");
  const before = r.memory.needs.social;
  scene.update(.1, r);
  scene.update(.1, r);
  expect(lease.phase).toBe("heldForTalk");
  expect(r.memory.needs.social).toBeCloseTo(before + 3, 2);
});

// 서운·냉랭한 이웃은 곁에 와도 멈춰 손을 흔들지 않고 하던 걸음을 잇는다(2026-12-11 S5)
it("냉랭한 이웃도 원래 경로로 걷고, 곁에 와도 손을 흔들지 않으며, 탭 대화 뒤 같은 벤치 예약으로 복귀한다", () => {
  const { scene, r, lease } = reader(false, () => ({ level: 5, relationshipTone: "distant" }));
  const before = { x: r.x, z: r.z };
  const goal = r.plan!.slot;
  const player = { x: r.x + 1.75, z: r.z };
  scene.update(.05, player);
  expect(r.state).toBe("walk");
  expect(r.path[r.path.length - 1]).toMatchObject({ x: goal.x, z: goal.z });
  expect(Math.hypot(r.x - before.x, r.z - before.z)).toBeGreaterThan(0);
  scene.update(.05, r);
  expect(r.state).toBe("walk");
  scene.update(.05, { x: r.x + 1.5, z: r.z });
  scene.update(.05, r);
  expect(r.state).not.toBe("greetPlayer");
  expect(scene.beginTalk(r.id, player, () => true)).not.toBeNull();
  expect(scene.talkTarget).toBe(r.id);
  scene.endTalk();
  expect(r.state).toBe("walk");
  expect(r.plan?.lease).toBe(lease);
  expect(lease.phase).toBe("approach");
});

// 서운·냉랭(reserved·distant)한 이웃은 같은 경계에 들어와도 멈춰 인사하지 않고 달리기를 잇는다(2026-12-11 S5)
it.each([[null, 1.5, "greetPlayer"], ["reserved", 1.5, "jog"], ["distant", 1.35, "jog"]] as const)("조깅 중 %s 이웃은 충돌 전 짧은 경계(%s칸)에 들어오면 %s 상태다", (relationshipTone, enter, state) => {
  const scene = new VillageRoaming(data, ["kyle"], { relationship: () => ({ level: 5, relationshipTone }) });
  const r = scene.roamers[0];
  const spot = scene.spots.jog[0];
  Object.assign(r, spot, { state: "jog", jogAngle: spot.angle, jogRun: 60, stateDuration: 70 });
  scene.update(.01, { x: r.x + enter + .01, z: r.z });
  expect(r.state).toBe("jog");
  expect(enter - .01).toBeGreaterThan(ROAM.separation);
  scene.update(.01, { x: r.x + enter - .01, z: r.z });
  expect(r.state).toBe(state);
});

// 앉은 자리는 광장 벤치면 BENCH, 소품 좌석(의자·스툴·그루터기, 2026-12-13 Pack 2)이면 장소 태그가 없다. 시드 마을에서 올리버는 집 근처 그루터기를 고른다.
it.each([
  ["sit", true],
  ["walk", false],
] as const)("근접 인사로 보류한 주민을 탭하면 이전 상태 %s에 맞는 장소 태그를 캡처한다", (state, arrived) => {
  const { scene, r, lease } = reader(arrived);
  const seat = r.plan!.slot;
  const placeTag = state === "sit" ? seat.placeTag : undefined;
  if (state === "sit") {
    expect(seat.bench).toBeDefined();
    expect(seat.placeTag).toBe(seat.bench! < 1000 ? "BENCH" : undefined);
  }
  const player = { x: r.x + 1, z: r.z };
  scene.update(.05, player);
  expect(lease.phase).toBe("heldForTalk");
  expect(r.greetResume?.state).toBe(state);
  const visit = scene.captureVisit(r);
  expect(scene.beginTalk(r.id, player, () => true)).not.toBeNull();
  if (placeTag) expect(visit.placeTag).toBe(placeTag);
  else expect(visit).not.toHaveProperty("placeTag");
});

it("근접 인사 기록 없이 대화로만 보류한 사용 예약은 장소 태그를 생략한다", () => {
  const { scene, r, lease } = reader(true);
  expect(scene.beginTalk(r.id, { x: r.x + 2, z: r.z }, () => true)).not.toBeNull();
  expect(lease.phase).toBe("heldForTalk");
  expect(r.greetResume).toBeNull();
  expect(scene.captureVisit(r)).not.toHaveProperty("placeTag");
});

it("도착한 물리 대상만 태그를 가지며, 보류·반납·숨겨진 꽃·수다는 생략한다", () => {
  const scene = new VillageRoaming(data, ["hazel"]);
  const r = scene.roamers[0];
  const slots = smartSlots(data);
  for (const [prefix, tag] of [
    ["bench:", "BENCH"], ["fountain", "FOUNTAIN"], ["tree:", "TREE"], ["flower:", "FLOWERS"], ["rock:", "ROCK"],
    ["shore:", "BEACH"], ["river:", "WATERFRONT"], ["pier", "PIER"], ["home", "HOUSE"], ["furnitureShop", "SHOP"],
    ["oliverMailbox", "MAILBOX"], ["path:", undefined], ["suggestionBoard", undefined], ["oliverHouseSign", undefined]
  ] as const) {
    const slot = slots.find(s => s.id.startsWith(prefix))!;
    expect(slot.placeTag).toBe(tag);
    const lease = scene.reservations.reserve(slot.id, r.id, "approach")!;
    r.plan = { slot, action: slot.offers[0], lease };
    expect(scene.captureVisit(r)).not.toHaveProperty("placeTag");
    lease.phase = "using";
    expect(scene.captureVisit(r).placeTag).toBe(tag);
    expect(scene.captureVisit(r, "SOCIAL")).not.toHaveProperty("placeTag");
    lease.phase = "heldForTalk";
    expect(scene.captureVisit(r)).not.toHaveProperty("placeTag");
    lease.phase = "using";
    scene.reservations.release(lease);
    expect(scene.captureVisit(r)).not.toHaveProperty("placeTag");
  }
  const flower = slots.find(s => s.placeTag === "FLOWERS")!;
  r.plan = { slot: flower, action: "observe", lease: scene.reservations.reserve(flower.id, r.id, "using")! };
  scene.setFlowersVisible(false);
  expect(scene.captureVisit(r)).not.toHaveProperty("placeTag");
});
