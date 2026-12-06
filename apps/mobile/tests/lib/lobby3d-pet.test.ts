// 라룹이 펫 따라다니기(src/lib/lobby3d/pet.ts): 플레이어 옆에 서고, 멀어지면 막힌 곳을 돌아 따라가 멈추는 거리에 서며,
// 오래 가만히 있으면 앉고, 눌리면 말풍선을 띄운다. 모든 장소(방·마을·가구점·옷집 1·2층)에서 설 수 없는 자리에 서지 않는다.
import { CLOTHING_NODES } from "@/lib/lobby3d/clothing-shop";
import {
  MARKS,
  SIT_DOWN_SECONDS,
  STAND_UP_SECONDS,
  applyArea,
  applyLobbyLayout,
  INDOOR_MOVE,
  VILLAGE_MOVE,
  findPath,
  isClearLine,
  isFree,
  type FloorPoint,
  type LobbyArea
} from "@/lib/lobby3d/engine";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { PET_BUBBLE_MS, PET_FOLLOW, PET_IDLE, PET_MAX_PHASE_RATE, PetSim, besideSpot, petClipState, type PetLeader } from "@/lib/lobby3d/pet";
import { SHOP_NODES } from "@/lib/lobby3d/shop";
import { VILLAGE_START } from "@/lib/lobby3d/village";

const FRAME = 1 / 30;
/** 실내(방·가게)에서 펫의 가장 빠른 걸음(2026-12-06: 구역 배율 x1.2). */
const INDOOR_MAX_STEP = PET_FOLLOW.maxSpeed * INDOOR_MOVE.speedScale * FRAME + 1e-6;

function leaderAt(point: FloorPoint, heading = 0, moving = false): PetLeader {
  return { x: point.x, z: point.z, heading, moving };
}

/** 펫을 seconds초 동안 돌린다. 매 프레임 설 수 있는 자리인지와 한 프레임에 옮긴 거리(가장 큰 값)를 잰다. */
function run(pet: PetSim, leader: PetLeader, seconds: number, startMs: number) {
  let nowMs = startMs;
  let maxStep = 0;
  let alwaysFree = true;
  for (let i = 0; i < Math.round(seconds / FRAME); i += 1) {
    const before = { x: pet.x, z: pet.z };
    nowMs += FRAME * 1000;
    pet.update(FRAME, nowMs, leader);
    maxStep = Math.max(maxStep, Math.hypot(pet.x - before.x, pet.z - before.z));
    if (!isFree(pet.x, pet.z)) alwaysFree = false;
  }
  return { nowMs, maxStep, alwaysFree };
}

const distance = (pet: PetSim, leader: PetLeader) => Math.hypot(pet.x - leader.x, pet.z - leader.z);

/** 지금 구역에서, 곧게는 막혔지만 돌아서 갈 수 있는 두 칸 가운데(3~6칸 떨어짐). 가구·계산대를 돌아가는지 보려고 찾는다. */
function blockedPair(width: number, depth: number, cell = 1): [FloorPoint, FloorPoint] {
  const spots: FloorPoint[] = [];
  for (let x = cell / 2; x < width; x += cell) for (let z = cell / 2; z < depth; z += cell) if (isFree(x, z)) spots.push({ x, z });
  for (const a of spots) {
    for (const b of spots) {
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < 3 || d > 6 || isClearLine(a, b)) continue;
      // 펫이 설 자리(플레이어에서 멈추는 거리)도 곧게는 막혀야 돌아가는 길을 본다
      if (findPath(a, [b])) return [a, b];
    }
  }
  throw new Error("막힌 두 칸을 찾지 못했다");
}

beforeEach(() => {
  applyArea("room");
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});

afterAll(() => {
  applyArea("room");
});

describe("라룹이 펫 따라다니기", () => {
  it("처음 프레임에 플레이어 옆(멈추는 거리 안팎)의 설 수 있는 자리에 서서 플레이어를 본다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    const leader = leaderAt(MARKS.door.approach[0], Math.PI);
    pet.update(FRAME, 1000, leader);
    expect(isFree(pet.x, pet.z)).toBe(true);
    expect(isClearLine({ x: leader.x, z: leader.z }, { x: pet.x, z: pet.z })).toBe(true);
    expect(distance(pet, leader)).toBeGreaterThan(0.9);
    expect(distance(pet, leader)).toBeLessThanOrEqual(1.2);
    expect(pet.heading).toBeCloseTo(Math.atan2(leader.x - pet.x, leader.z - pet.z), 5);
  });

  it("플레이어가 멀어지면 걸어서 따라가 멈추는 거리(1.15)에서 0.1 안쪽에 멈춘다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    const start = leaderAt({ x: 2.5, z: 6.5 });
    pet.placeBeside(start, 0);
    const far = leaderAt({ x: 6.5, z: 6.5 });
    expect(isFree(far.x, far.z)).toBe(true);
    const moved = run(pet, far, 0.2, 0);
    expect(pet.following).toBe(true);
    const done = run(pet, far, 4, moved.nowMs);
    expect(pet.following).toBe(false);
    expect(distance(pet, far)).toBeGreaterThanOrEqual(PET_FOLLOW.stop - 0.25);
    expect(distance(pet, far)).toBeLessThanOrEqual(PET_FOLLOW.stop + 0.1);
    expect(Math.hypot(pet.vx, pet.vz)).toBe(0);
    // 걸어갔다(옮겨 놓지 않았다): 한 프레임에 가장 빠른 속도보다 많이 가지 않았다
    expect(Math.max(moved.maxStep, done.maxStep)).toBeLessThanOrEqual(INDOOR_MAX_STEP);
    expect(moved.alwaysFree && done.alwaysFree).toBe(true);
  });

  it("멈추는 거리보다 조금 멀어진 정도(시작 거리 1.7 안)로는 따라가지 않는다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    const leader = leaderAt({ x: 4.5, z: 6.5 });
    pet.placeBeside(leader, 0);
    const near = leaderAt({ x: leader.x + 0.3, z: leader.z });
    if (distance(pet, near) >= PET_FOLLOW.start) throw new Error("시험 자리가 너무 멀다");
    run(pet, near, 1, 0);
    expect(pet.following).toBe(false);
  });

  it("가구가 사이를 막으면 막힌 곳을 돌아가 플레이어 곁에 닿고, 가는 동안 설 수 없는 자리에 서지 않는다", () => {
    const [a, b] = blockedPair(9, 9);
    const pet = new PetSim({ random: () => 0.5 });
    pet.placeBeside(leaderAt(a), 0);
    const leader = leaderAt(b);
    const result = run(pet, leader, 10, 0);
    expect(result.alwaysFree).toBe(true);
    expect(distance(pet, leader)).toBeLessThanOrEqual(PET_FOLLOW.stop + 0.1);
    // 옮겨 놓지 않고 걸어서 닿았다
    expect(result.maxStep).toBeLessThanOrEqual(INDOOR_MAX_STEP);
  });

  it("가구점에서 계산대 등으로 곧게 갈 수 없는 자리로 플레이어가 가도, 설 수 없는 자리를 지나지 않고 따라간다", () => {
    applyArea("shop");
    const [a, b] = blockedPair(18, 16, 0.5);
    const pet = new PetSim({ random: () => 0.5 });
    pet.placeBeside(leaderAt(a), 0);
    const leader = leaderAt(b);
    const result = run(pet, leader, 12, 0);
    expect(result.alwaysFree).toBe(true);
    expect(distance(pet, leader)).toBeLessThanOrEqual(PET_FOLLOW.stop + 0.1);
  });

  it("플레이어가 걷는 동안(moving)은 멈추는 거리에 닿아도 멈추지 않고 이어서 따라간다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    pet.placeBeside(leaderAt({ x: 2.5, z: 6.5 }), 0);
    run(pet, leaderAt({ x: 5.0, z: 6.5 }, 0, true), 0.3, 0);
    expect(pet.following).toBe(true);
    run(pet, leaderAt({ x: 5.0, z: 6.5 }, 0, true), 3, 300);
    expect(pet.following).toBe(true);
    run(pet, leaderAt({ x: 5.0, z: 6.5 }, 0, false), 2, 3300);
    expect(pet.following).toBe(false);
  });

  it("플레이어가 화면 밖만큼(12칸 넘게) 멀어지면 옆으로 옮겨 놓는다", () => {
    applyArea("village");
    const pet = new PetSim({ random: () => 0.5 });
    pet.placeBeside(leaderAt(VILLAGE_START), 0);
    // 들어서는 자리에서 14칸 넘게 떨어진 설 수 있는 자리
    let jumped: PetLeader | null = null;
    for (let angle = 0; angle < Math.PI * 2 && !jumped; angle += Math.PI / 16) {
      for (let r = 14; r <= 20 && !jumped; r += 1) {
        const x = VILLAGE_START.x + Math.sin(angle) * r;
        const z = VILLAGE_START.z + Math.cos(angle) * r;
        if (isFree(x, z)) jumped = leaderAt({ x, z });
      }
    }
    if (!jumped) throw new Error("먼 자리를 찾지 못했다");
    pet.update(FRAME, 100, jumped);
    expect(distance(pet, jumped)).toBeLessThanOrEqual(1.2);
    expect(isFree(pet.x, pet.z)).toBe(true);
  });

  it("마을에서 플레이어가 빠른 달리기(5.0 x 1.3 = 6.5)로 달려도 펫이 따라붙고, 최고 속도(5.6 x 1.3)를 넘지 않으며, 설 수 없는 자리에 서지 않는다", () => {
    applyArea("village");
    const pet = new PetSim({ random: () => 0.5 });
    let leader = leaderAt(VILLAGE_START, 0, true);
    pet.placeBeside(leader, 0);
    let nowMs = 0;
    let maxStep = 0;
    let worstGap = 0;
    // 막히지 않은 일직선 위로 6.5칸/초로 달린다
    let dir = { x: 0, z: 1 };
    for (let a = 0; a < 360; a += 10) {
      const rad = (a * Math.PI) / 180;
      const end = { x: VILLAGE_START.x + Math.sin(rad) * 14, z: VILLAGE_START.z + Math.cos(rad) * 14 };
      if (isFree(end.x, end.z) && isClearLine(VILLAGE_START, end)) {
        dir = { x: Math.sin(rad), z: Math.cos(rad) };
        break;
      }
    }
    for (let i = 0; i < Math.round(1.6 / FRAME); i += 1) {
      leader = leaderAt({ x: leader.x + dir.x * 6.5 * FRAME, z: leader.z + dir.z * 6.5 * FRAME }, 0, true);
      const before = { x: pet.x, z: pet.z };
      nowMs += FRAME * 1000;
      pet.update(FRAME, nowMs, leader);
      maxStep = Math.max(maxStep, Math.hypot(pet.x - before.x, pet.z - before.z));
      expect(isFree(pet.x, pet.z)).toBe(true);
      if (i > 30) worstGap = Math.max(worstGap, distance(pet, leader));
    }
    expect(maxStep).toBeLessThanOrEqual(PET_FOLLOW.maxSpeed * VILLAGE_MOVE.speedScale * FRAME + 1e-6);
    // 따라가기 시작 거리(1.7)와 뒤처짐을 합쳐도 화면 밖으로 처지지 않는다
    expect(worstGap).toBeLessThan(PET_FOLLOW.start + 2.5);
  });

  it("배치가 바뀌어 펫이 선 자리가 막히면 다음 프레임에 플레이어 옆으로 옮겨 놓는다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    const leader = leaderAt({ x: 4.5, z: 6.5 });
    pet.placeBeside(leader, 0);
    pet.x = -5;
    pet.z = -5;
    pet.update(FRAME, 100, leader);
    expect(isFree(pet.x, pet.z)).toBe(true);
    expect(distance(pet, leader)).toBeLessThanOrEqual(1.2);
  });

  it.each<[LobbyArea, FloorPoint, number]>([
    ["room", MARKS.door.approach[0], Math.PI],
    ["village", VILLAGE_START, VILLAGE_START.heading],
    ["shop", SHOP_NODES.playerSpawn, 0],
    ["clothing1", CLOTHING_NODES.entranceSpawn, CLOTHING_NODES.entranceSpawn.heading],
    ["clothing2", CLOTHING_NODES.fromLower, CLOTHING_NODES.fromLower.heading]
  ])("%s: 들어서는 자리의 플레이어 옆에 설 수 있는 자리가 있고, 그 자리는 플레이어에게서 막힘 없이 보인다", (area, spawn, heading) => {
    applyArea(area);
    const spot = besideSpot(leaderAt(spawn, heading));
    expect(spot).not.toEqual({ x: spawn.x, z: spawn.z });
    expect(isFree(spot.x, spot.z)).toBe(true);
    expect(Math.hypot(spot.x - spawn.x, spot.z - spawn.z)).toBeGreaterThan(0.9);
  });
});

describe("라룹이 펫 쉬기와 말하기", () => {
  it("플레이어 곁에서 8초 가만히 있으면 앉고(앉는 중 → 앉음), 플레이어가 멀어지면 먼저 일어난 뒤 따라간다", () => {
    const pet = new PetSim({ random: () => 0.99 });
    const leader = leaderAt({ x: 4.5, z: 6.5 });
    pet.placeBeside(leader, 0);
    let { nowMs } = run(pet, leader, PET_IDLE.sitAfterMs / 1000 - 0.5, 0);
    expect(pet.posture).toBeNull();
    nowMs = run(pet, leader, 0.6, nowMs).nowMs;
    expect(pet.posture?.kind).toBe("sitting-down");
    nowMs = run(pet, leader, SIT_DOWN_SECONDS + 0.1, nowMs).nowMs;
    expect(pet.posture?.kind).toBe("sitting");
    const far = leaderAt({ x: 7.5, z: 6.5 });
    const sitAt = { x: pet.x, z: pet.z };
    nowMs = run(pet, far, STAND_UP_SECONDS / 2, nowMs).nowMs;
    expect(pet.posture?.kind).toBe("standing-up");
    expect({ x: pet.x, z: pet.z }).toEqual(sitAt);
    run(pet, far, STAND_UP_SECONDS + 2, nowMs);
    expect(pet.posture).toBeNull();
    expect(distance(pet, far)).toBeLessThanOrEqual(PET_FOLLOW.stop + 0.1);
  });

  it("서서 쉬는 동안 4~7초마다 두리번거리고, 동작 줄이기면 두리번거리지 않는다", () => {
    const pet = new PetSim({ random: () => 0 });
    const leader = leaderAt({ x: 4.5, z: 6.5 });
    pet.placeBeside(leader, 0);
    run(pet, leader, PET_IDLE.lookMinMs / 1000 + 0.2, 0);
    expect(pet.action?.type).toBe("look");

    const calm = new PetSim({ random: () => 0, reduceMotion: true });
    calm.placeBeside(leader, 0);
    run(calm, leader, PET_IDLE.lookMinMs / 1000 + 0.2, 0);
    expect(calm.action).toBeNull();
  });

  it("눌리면 멈춰 화면 쪽을 보고 동작하며 6초 동안 말풍선을 보이고, 그 뒤에는 거둔다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    const leader = leaderAt({ x: 4.5, z: 6.5 });
    pet.placeBeside(leader, 0);
    pet.talk({ line: "안녕!", button: { label: "쓰러 가기", kind: "question" } }, "hop", 1000);
    expect(pet.action?.type).toBe("hop");
    expect(pet.bubble(1000)).toEqual({ line: "안녕!", button: { label: "쓰러 가기", kind: "question" } });
    run(pet, leader, 1, 1000);
    expect(Math.abs(pet.heading)).toBeLessThan(0.05);
    expect(pet.bubble(1000 + PET_BUBBLE_MS - 1)).not.toBeNull();
    expect(pet.bubble(1000 + PET_BUBBLE_MS)).toBeNull();
  });

  it("말하다 다른 곳을 누르면(hush) 말풍선을 거두고, 앉아 있다 눌리면 바로 서서 말한다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    const leader = leaderAt({ x: 4.5, z: 6.5 });
    pet.placeBeside(leader, 0);
    pet.posture = { kind: "sitting", t: 1 };
    pet.talk({ line: "안녕!", button: null }, "wave", 0);
    expect(pet.posture).toBeNull();
    pet.hush();
    expect(pet.bubble(10)).toBeNull();
  });

  it("말하는 동안은 플레이어가 조금 멀어져도(1.7~3.2) 말풍선을 지키고, 더 멀어지면 따라가며 말풍선을 거둔다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    pet.placeBeside(leaderAt({ x: 4.5, z: 6.5 }), 0);
    pet.talk({ line: "안녕!", button: null }, "wave", 0);
    const twoAway = leaderAt({ x: pet.x + 2.2, z: pet.z });
    if (!isFree(twoAway.x, twoAway.z)) throw new Error("시험 자리가 막혔다");
    run(pet, twoAway, 0.5, 0);
    expect(pet.following).toBe(false);
    expect(pet.bubble(500)).not.toBeNull();
    const fourAway = leaderAt({ x: pet.x + 3.5, z: pet.z });
    if (!isFree(fourAway.x, fourAway.z)) throw new Error("시험 자리가 막혔다");
    run(pet, fourAway, 0.1, 500);
    expect(pet.following).toBe(true);
    expect(pet.bubble(600)).toBeNull();
  });

  it("동작 줄이기면 눌렸을 때의 큰 동작(폴짝)을 손 흔들기로 바꾼다", () => {
    const pet = new PetSim({ reduceMotion: true });
    pet.placeBeside(leaderAt({ x: 4.5, z: 6.5 }), 0);
    pet.talk({ line: "잘했어!", button: null }, "hop", 0);
    expect(pet.action?.type).toBe("wave");
  });
});

describe("라룹이 펫 클립 섞기", () => {
  it("서 있으면 idle만, 걸으면 walk만 쓰고 걸음 빠르기는 2.6바퀴/초(초당 5.2걸음)에서 자른다", () => {
    expect(petClipState({ speed: 0, posture: null, action: null })).toMatchObject({ idleWeight: 1, walkWeight: 0, actionWeight: 0, actionClip: null });
    const walking = petClipState({ speed: 2.4, posture: null, action: null });
    expect(walking).toMatchObject({ idleWeight: 0, walkWeight: 1 });
    expect(walking.walkPhaseRate).toBe(PET_MAX_PHASE_RATE);
    expect(PET_MAX_PHASE_RATE * 2).toBeLessThanOrEqual(5.2 + 1e-9);
    // 마을에서 플레이어를 따라잡는 가장 빠른 속도(5.6 x 1.3)에서도 방정맞지 않다
    expect(petClipState({ speed: 5.6 * 1.3, posture: null, action: null }).walkPhaseRate * 2).toBeLessThanOrEqual(5.2 + 1e-9);
    const slow = petClipState({ speed: 0.3, posture: null, action: null });
    expect(slow.walkPhaseRate).toBeCloseTo(0.3 / (0.3 * 0.75) / 0.8, 5);
    expect(slow.idleWeight + slow.walkWeight).toBeCloseTo(1, 10);
  });

  it("앉아 있으면 sit_idle을 무게 1로 되풀이하고, 동작(두리번)은 look_around 클립이다", () => {
    expect(petClipState({ speed: 0, posture: { kind: "sitting", t: 2.5 }, action: null })).toMatchObject({
      actionClip: "sit_idle",
      actionWeight: 1
    });
    expect(petClipState({ speed: 0, posture: { kind: "sitting", t: 2.5 }, action: null }).actionTime).toBeCloseTo(0.5, 10);
    expect(petClipState({ speed: 0, posture: null, action: { type: "look", t: 1 } })).toMatchObject({ actionClip: "look_around", actionWeight: 1 });
    // 펫에 클립이 없는 동작(jump 등)은 서 있기 그대로다(무게 합이 1이라 쉬는 T자세가 비치지 않는다)
    expect(petClipState({ speed: 0, posture: null, action: { type: "jump", t: 1 } })).toMatchObject({ actionClip: null, actionWeight: 0, idleWeight: 1 });
  });
});
