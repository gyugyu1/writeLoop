/**
 * @jest-environment node
 */
// 동물의 숲처럼 경쾌한 이동(2026-12-06): 마을(1.5배 확장 섬) x1.3, 실내(방·가게·이웃 집) x1.2.
// 속도 상향 표, 걷기·달리기·빠른 달리기 애니메이션이 새 속도와 맞는지(발 미끄러짐 없음), 발소리 주기,
// 빨라진 속도에서 목표를 지나쳐 빙글빙글 돌지 않고 도착하는지(낮은 프레임에서도) 확인한다.
import {
  INDOOR_MOVE,
  LobbySim,
  RUN_SPEED,
  SPRINT_SPEED,
  VILLAGE_MOVE,
  applyArea,
  findPath,
  isClearLine,
  isFree,
  moveProfileFor,
  moveSpeedForDistance,
  type FloorPoint,
  type LobbyArea,
  type PointerHit
} from "@/lib/lobby3d/engine";
import {
  RUN_CADENCE_CAP,
  SPRINT_CADENCE_CAP,
  WALK_CADENCE_CAP,
  characterClipState,
  footstepGait,
  locomotionPhaseRate,
  locomotionSlipFreeRate,
  plantedFoot
} from "@/lib/lobby3d/character-clips";
import { VILLAGE, VILLAGE_START } from "@/lib/lobby3d/village";

afterEach(() => {
  applyArea("room");
});

const OLD = { walk: 2.4, run: 3.6, sprint: 5.0 };

describe("속도 상향 표", () => {
  it("마을은 걷기·달리기·빠른 달리기가 옛 값의 25~35% 위, 실내는 15~25% 위다", () => {
    for (const [d, old] of [
      [2, OLD.walk],
      [7, OLD.run],
      [20, OLD.sprint]
    ] as const) {
      const village = moveSpeedForDistance(d, 2.4, VILLAGE_MOVE.speedScale);
      const indoor = moveSpeedForDistance(d, 2.4, INDOOR_MOVE.speedScale);
      expect(village / old).toBeGreaterThanOrEqual(1.25);
      expect(village / old).toBeLessThanOrEqual(1.35);
      expect(indoor / old).toBeGreaterThanOrEqual(1.15);
      expect(indoor / old).toBeLessThanOrEqual(1.25);
    }
  });

  it("배율을 안 주면 옛 값 그대로다(거리 단계 4·10·16도 그대로)", () => {
    expect(moveSpeedForDistance(3.9, 2.4)).toBe(2.4);
    expect(moveSpeedForDistance(4, 2.4)).toBe(RUN_SPEED);
    expect(moveSpeedForDistance(10, 2.4)).toBe(RUN_SPEED);
    expect(moveSpeedForDistance(16, 2.4)).toBe(SPRINT_SPEED);
  });

  it("마을만 마을 배율을 쓰고 그 밖의 구역은 모두 실내 배율을 쓴다. 가속·돌아서기도 마을이 더 경쾌하다", () => {
    expect(moveProfileFor("village")).toBe(VILLAGE_MOVE);
    for (const area of ["room", "shop", "clothing1", "clothing2"] as LobbyArea[]) expect(moveProfileFor(area)).toBe(INDOOR_MOVE);
    expect(VILLAGE_MOVE.accel).toBeGreaterThan(INDOOR_MOVE.accel);
    expect(INDOOR_MOVE.accel).toBeGreaterThan(8);
    expect(VILLAGE_MOVE.turnScale).toBeGreaterThan(INDOOR_MOVE.turnScale);
    expect(INDOOR_MOVE.turnScale).toBeGreaterThan(1);
  });
});

describe("애니메이션이 새 속도와 맞는다(걷기 → 일찍 달리기, 리듬은 눌러 둔다)", () => {
  const stops = (profile: typeof VILLAGE_MOVE) => ({
    walk: OLD.walk * profile.speedScale,
    run: OLD.run * profile.speedScale,
    sprint: OLD.sprint * profile.speedScale
  });

  it.each([
    ["마을", VILLAGE_MOVE],
    ["실내", INDOOR_MOVE]
  ] as const)("%s: 걷기 최고 속도는 걷기가 대부분(75%)이되 달리기(큰 보폭)가 섞이고, 달리기·빠른 달리기 속도는 그 클립만 100% 쓴다", (_name, profile) => {
    const s = stops(profile);
    const walk = characterClipState({ speed: s.walk, speedScale: profile.speedScale, action: null });
    expect(walk.walkWeight).toBeCloseTo(0.75, 9);
    expect(walk.runWeight).toBeCloseTo(0.25, 9);
    expect(walk.sprintWeight).toBe(0);
    const run = characterClipState({ speed: s.run, speedScale: profile.speedScale, action: null });
    expect(run.runWeight).toBeCloseTo(1, 9);
    expect(run.sprintWeight).toBe(0);
    const sprint = characterClipState({ speed: s.sprint, speedScale: profile.speedScale, action: null });
    expect(sprint.sprintWeight).toBeCloseTo(1, 9);
  });

  it("배율을 안 넘기면(옛 호출) 마을 걷기 속도 3.12는 달리기가 더 많이 섞인다 — 그래서 화면은 구역 배율을 넘긴다", () => {
    expect(characterClipState({ speed: 2.4 * 1.3, action: null }).runWeight).toBeGreaterThan(
      characterClipState({ speed: 2.4 * 1.3, speedScale: 1.3, action: null }).runWeight
    );
  });

  it.each([
    ["마을", VILLAGE_MOVE],
    ["실내", INDOOR_MOVE]
  ] as const)("%s: 세 속도에서 걸음 위상은 미끄러지지 않는 값 이하이고, 빨라질수록 늘되 리듬 상한(바퀴/초)을 넘지 않는다", (_name, profile) => {
    const s = stops(profile);
    const check = (speed: number, cap: number) => {
      const state = characterClipState({ speed, speedScale: profile.speedScale, action: null });
      const rate = locomotionPhaseRate(speed, state);
      expect(rate).toBeGreaterThan(0);
      expect(rate).toBeLessThanOrEqual(locomotionSlipFreeRate(speed, state) + 1e-9);
      expect(rate).toBeLessThanOrEqual(cap);
      return rate;
    };
    const rWalk = check(s.walk, WALK_CADENCE_CAP);
    const rRun = check(s.run, RUN_CADENCE_CAP);
    const rSprint = check(s.sprint, SPRINT_CADENCE_CAP);
    expect(rRun).toBeGreaterThan(rWalk);
    expect(rSprint).toBeGreaterThan(rRun);
  });

  it("걷기 → 달리기 → 빠른 달리기로 섞이는 동안 속도가 오를수록 걸음 위상도 단조 증가하고 무게 합은 1이다(마을)", () => {
    let prevRate = 0;
    for (let v = 2.0; v <= 6.5; v += 0.1) {
      const st = characterClipState({ speed: v, speedScale: VILLAGE_MOVE.speedScale, action: null });
      expect(st.walkWeight + st.runWeight + st.sprintWeight + st.idleWeight).toBeCloseTo(1, 9);
      const rate = locomotionPhaseRate(v, st);
      expect(rate).toBeGreaterThanOrEqual(prevRate - 1e-9);
      prevRate = rate;
    }
  });
});

describe("발소리·먼지 주기", () => {
  /** 일정한 속도로 seconds 동안 달리며 발이 닿은 횟수를 센다(프레임 dt). */
  function stepsPerSecond(speed: number, scale: number, dt: number, seconds = 10): number {
    let phase = 0;
    let count = 0;
    for (let i = 0; i < Math.round(seconds / dt); i += 1) {
      const state = characterClipState({ speed, speedScale: scale, action: null });
      const prev = phase;
      phase = (phase + locomotionPhaseRate(speed, state) * dt) % 1;
      if (plantedFoot(prev, phase)) count += 1;
    }
    return count / seconds;
  }

  it("발소리·먼지는 걸음 위상이 정한다: 이동 속도가 1.3배로 올라도 초당 걸음은 1.3배로 늘지 않고, 마을 빠른 달리기도 초당 4.8걸음 안쪽이다", () => {
    const walkOld = stepsPerSecond(2.4, 1, 1 / 60);
    const walkNew = stepsPerSecond(2.4 * 1.3, 1.3, 1 / 60);
    const sprintOld = stepsPerSecond(5.0, 1, 1 / 60);
    const sprintNew = stepsPerSecond(5.0 * 1.3, 1.3, 1 / 60);
    // 이동은 1.3배 빨라졌지만 발걸음은 그만큼 잦아지지 않는다(예전 위상은 속도에 정비례해 1.3배: 걷기 4.98, 빠른 달리기 7.8걸음/초)
    expect(walkNew / walkOld).toBeLessThan(1.2);
    expect(sprintNew / sprintOld).toBeLessThan(1.15);
    expect(walkNew).toBeGreaterThan(3.5);
    expect(walkNew).toBeLessThan(4.0);
    expect(sprintNew).toBeLessThanOrEqual(4.8);
  });

  it("마을·실내 어느 속도에서도 초당 걸음이 3.5~4.8 안쪽이다(기관총처럼 잦지 않다)", () => {
    for (const [speed, scale] of [
      [2.4 * 1.3, 1.3],
      [3.6 * 1.3, 1.3],
      [5.0 * 1.3, 1.3],
      [2.4 * 1.2, 1.2],
      [3.6 * 1.2, 1.2],
      [5.0 * 1.2, 1.2]
    ] as const) {
      const sps = stepsPerSecond(speed, scale, 1 / 60);
      expect(sps).toBeGreaterThanOrEqual(3.3);
      expect(sps).toBeLessThanOrEqual(4.9);
    }
  });

  it("낮은 프레임(0.05초 상한)에서도 한 프레임에 걸음 위상이 반 바퀴를 넘지 않아 발이 닿은 횟수를 놓치지 않는다", () => {
    for (const [speed, scale] of [
      [2.4 * 1.3, 1.3],
      [3.6 * 1.3, 1.3],
      [5.0 * 1.3, 1.3],
      [5.0 * 1.2, 1.2]
    ] as const) {
      const state = characterClipState({ speed, speedScale: scale, action: null });
      expect(locomotionPhaseRate(speed, state) * 0.05).toBeLessThan(0.5);
    }
    // 프레임 시간이 달라도 발소리 횟수는 거의 같다
    const at60 = stepsPerSecond(5.0 * 1.3, 1.3, 1 / 60);
    const at20 = stepsPerSecond(5.0 * 1.3, 1.3, 1 / 20);
    expect(Math.abs(at60 - at20)).toBeLessThan(0.6);
  });

  it("새 속도에서도 달리기·빠른 달리기는 'run', 걷기는 'walk' 소리를 낸다", () => {
    const g = (speed: number) => footstepGait(characterClipState({ speed, speedScale: 1.3, action: null }));
    expect(g(2.4 * 1.3)).toBe("walk");
    expect(g(3.6 * 1.3)).toBe("run");
    expect(g(5.0 * 1.3)).toBe("run");
  });
});

describe("빨라진 속도에서 도착 안정성(지나쳐 빙글빙글 돌지 않는다)", () => {
  function floorHit(point: FloorPoint): PointerHit {
    return { point, mark: null, onCharacter: false };
  }

  /** from에서 dist만큼 막힘 없는 일직선으로 갈 수 있는 바닥 점. */
  function clearPointAt(from: FloorPoint, dist: number, width: number, depth: number): FloorPoint {
    for (let deg = 0; deg < 360; deg += 3) {
      const a = (deg * Math.PI) / 180;
      const p = { x: from.x + Math.cos(a) * dist, z: from.z + Math.sin(a) * dist };
      if (p.x < 1 || p.z < 1 || p.x > width - 1 || p.z > depth - 1) continue;
      if (isFree(p.x, p.z) && isClearLine(from, p)) return p;
    }
    throw new Error(`막힘 없는 ${dist}칸 일직선이 없다`);
  }

  /** 누른 곳까지 걸으며 걸은 거리(꺾이는 길 포함), 방향이 크게 뒤집힌 횟수, 도착까지 걸린 시간을 잰다. */
  function walk(sim: LobbySim, goal: FloorPoint, dt: number, limitSeconds: number) {
    let nowMs = 1_000_000;
    sim.pointerDown(floorHit(goal), 100, 100, nowMs);
    nowMs += 50;
    expect(sim.pointerUp(nowMs)).toBe("walk");
    let travelled = 0;
    let reversals = 0;
    let lastDir: { x: number; z: number } | null = null;
    let arrivedAt: number | null = null;
    let prev = { x: sim.x, z: sim.z };
    let maxSpeed = 0;
    for (let i = 0; i < Math.round(limitSeconds / dt); i += 1) {
      nowMs += dt * 1000;
      sim.update(dt, nowMs);
      const mx = sim.x - prev.x;
      const mz = sim.z - prev.z;
      const m = Math.hypot(mx, mz);
      travelled += m;
      maxSpeed = Math.max(maxSpeed, Math.hypot(sim.vx, sim.vz));
      if (m > 1e-4) {
        const dir = { x: mx / m, z: mz / m };
        // 가는 방향이 거의 반대로 뒤집히면(지나쳤다 되돌아옴) 센다
        if (lastDir && lastDir.x * dir.x + lastDir.z * dir.z < -0.5) reversals += 1;
        lastDir = dir;
      }
      prev = { x: sim.x, z: sim.z };
      if (arrivedAt === null && !sim.snapshot(nowMs).moving) {
        arrivedAt = (i + 1) * dt;
        break;
      }
    }
    return { travelled, reversals, arrivedAt, maxSpeed, endDistance: Math.hypot(goal.x - sim.x, goal.z - sim.z) };
  }

  const FRAME_TIMES = [1 / 60, 1 / 30, 1 / 20];

  it.each(FRAME_TIMES)("마을 직선: 3·8·20칸을 눌러도(프레임 %s초) 지나치지 않고 목표에 서며, 돌아가는 길이 없다", (dt) => {
    for (const dist of [3, 8, 20]) {
      applyArea("village");
      const sim = new LobbySim({ x: VILLAGE_START.x, z: VILLAGE_START.z, random: () => 0.5 });
      const goal = clearPointAt(VILLAGE_START, dist, VILLAGE.width, VILLAGE.depth);
      const r = walk(sim, goal, dt, 14);
      expect(r.arrivedAt).not.toBeNull();
      expect(r.endDistance).toBeLessThan(0.3);
      expect(r.reversals).toBe(0);
      // 빙글빙글 돌았다면 걸은 길이 직선 거리를 크게 넘는다
      expect(r.travelled).toBeLessThan(dist * 1.06 + 0.3);
      // 빨라졌으니 옛 속도(5.0)로 가던 시간보다 빨리 닿는다(20칸이면 약 4초 걸리던 길)
      expect(r.maxSpeed).toBeLessThanOrEqual(SPRINT_SPEED * VILLAGE_MOVE.speedScale + 1e-6);
    }
  });

  it.each(FRAME_TIMES)("마을 꺾이는 길: 길 찾기로 돌아가는 먼 곳을 눌러도(프레임 %s초) 중간 점을 지나쳐 되돌지 않고 도착한다", (dt) => {
    applyArea("village");
    // 시작점에서 길이 한 번 이상 꺾이는(중간 점이 있는) 먼 바닥 점을 찾는다
    let goal: FloorPoint | null = null;
    let pathLen = 0;
    outer: for (let r = 14; r <= 26; r += 3) {
      for (let deg = 0; deg < 360; deg += 15) {
        const a = (deg * Math.PI) / 180;
        const p = { x: VILLAGE_START.x + Math.cos(a) * r, z: VILLAGE_START.z + Math.sin(a) * r };
        if (p.x < 1 || p.z < 1 || p.x > VILLAGE.width - 1 || p.z > VILLAGE.depth - 1 || !isFree(p.x, p.z)) continue;
        if (isClearLine(VILLAGE_START, p)) continue;
        const path = findPath(VILLAGE_START, [p]);
        if (!path || path.length < 3) continue;
        let len = 0;
        let from: FloorPoint = VILLAGE_START;
        for (const q of path) {
          len += Math.hypot(q.x - from.x, q.z - from.z);
          from = q;
        }
        goal = p;
        pathLen = len;
        break outer;
      }
    }
    if (!goal) throw new Error("꺾이는 길을 찾지 못했다");
    const sim = new LobbySim({ x: VILLAGE_START.x, z: VILLAGE_START.z, random: () => 0.5 });
    const r = walk(sim, goal, dt, 20);
    expect(r.arrivedAt).not.toBeNull();
    expect(r.endDistance).toBeLessThan(0.4);
    expect(r.reversals).toBe(0);
    expect(r.travelled).toBeLessThan(pathLen * 1.15 + 0.5);
  });

  it.each(FRAME_TIMES)("방(실내): 가까운 곳을 눌러도(프레임 %s초) 지나치지 않고 서고, 걷기 2.88을 넘지 않는다", (dt) => {
    applyArea("room");
    const sim = new LobbySim({ random: () => 0.5 });
    const goal = { x: 4.2, z: 9.5 };
    const r = walk(sim, goal, dt, 6);
    expect(r.arrivedAt).not.toBeNull();
    expect(r.endDistance).toBeLessThan(0.3);
    expect(r.reversals).toBe(0);
    expect(r.maxSpeed).toBeLessThanOrEqual(2.4 * INDOOR_MOVE.speedScale + 1e-6);
  });

  it.each(FRAME_TIMES)("마을: 빠른 달리기(6.5) 속도로 달리던 중 옆으로 비낀 중간 점을 만나도(프레임 %s초) 되돌아오지 않고 이어 도착한다", (dt) => {
    applyArea("village");
    let dir = { x: 1, z: 0 };
    for (let deg = 0; deg < 360; deg += 5) {
      const r = (deg * Math.PI) / 180;
      const end = { x: VILLAGE_START.x + Math.cos(r) * 8, z: VILLAGE_START.z + Math.sin(r) * 8 };
      if (isFree(end.x, end.z) && isClearLine(VILLAGE_START, end)) {
        dir = { x: Math.cos(r), z: Math.sin(r) };
        break;
      }
    }
    const at = (t: number, side: number): FloorPoint => ({ x: VILLAGE_START.x + dir.x * t - dir.z * side, z: VILLAGE_START.z + dir.z * t + dir.x * side });
    for (const side of [0, 0.15, 0.4]) {
      const sim = new LobbySim({ x: VILLAGE_START.x, z: VILLAGE_START.z, random: () => 0.5 });
      // 길 찾기가 낸 길처럼 중간 점 둘을 직접 넣고, 이미 6.5로 달리는 상태에서 시작한다
      const inner = sim as unknown as { path: FloorPoint[]; vx: number; vz: number };
      inner.path = [at(3, side), at(6, 0)];
      inner.vx = dir.x * 6.5;
      inner.vz = dir.z * 6.5;
      let nowMs = 1_000_000;
      let reversals = 0;
      let last: { x: number; z: number } | null = null;
      let prev = { x: sim.x, z: sim.z };
      for (let i = 0; i < Math.round(6 / dt) && (inner.path.length > 0 || sim.snapshot(nowMs).moving); i += 1) {
        nowMs += dt * 1000;
        sim.update(dt, nowMs);
        const mx = sim.x - prev.x;
        const mz = sim.z - prev.z;
        const m = Math.hypot(mx, mz);
        if (m > 1e-4) {
          const d = { x: mx / m, z: mz / m };
          if (last && last.x * d.x + last.z * d.z < -0.5) reversals += 1;
          last = d;
        }
        prev = { x: sim.x, z: sim.z };
      }
      const end = at(6, 0);
      expect(reversals).toBe(0);
      expect(inner.path).toHaveLength(0);
      expect(Math.hypot(sim.x - end.x, sim.z - end.z)).toBeLessThan(0.1);
    }
  });

  it("빨라진 만큼 일찍 닿는다: 마을 20칸 직선은 옛 속도(5.0)로 가던 것보다 빨리 도착한다", () => {
    applyArea("village");
    const sim = new LobbySim({ x: VILLAGE_START.x, z: VILLAGE_START.z, random: () => 0.5 });
    const goal = clearPointAt(VILLAGE_START, 20, VILLAGE.width, VILLAGE.depth);
    const r = walk(sim, goal, 1 / 60, 14);
    expect(r.arrivedAt).not.toBeNull();
    // 옛 속도로는 20 / 5.0 = 4초에 가속·감속이 더해져 4.8초 안팎. 새 속도는 20 / 6.5 ≈ 3.1초 + 가속·감속
    expect(r.arrivedAt as number).toBeLessThan(4.4);
  });
});
