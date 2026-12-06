/**
 * @jest-environment node
 */
// 동물의 숲 달리기처럼(2026-12-06): 이동 속도는 빠르게 두고 발걸음 리듬은 경쾌하게 눌러 둔다.
// 실제 이동 속도는 그대로(마을 3.12·4.68·6.5, 실내 2.88·4.32·6.0), 애니메이션 배속(timeScale)과 초당 발걸음에 상한을 둔다.
import {
  RUN_CADENCE_CAP,
  SPRINT_CADENCE_CAP,
  WALK_CADENCE_CAP,
  characterClipState,
  locomotionPhaseRate,
  locomotionSlipFreeRate,
  plantedFoot
} from "@/lib/lobby3d/character-clips";
import { INDOOR_MOVE, VILLAGE_MOVE, moveSpeedForDistance } from "@/lib/lobby3d/engine";
import { PET_MAX_PHASE_RATE, petClipState } from "@/lib/lobby3d/pet";

const ZONES = [
  ["마을", VILLAGE_MOVE, { walk: 3.12, run: 4.68, sprint: 6.5 }],
  ["실내", INDOOR_MOVE, { walk: 2.88, run: 4.32, sprint: 6.0 }]
] as const;

/** 걸음 위상 1바퀴 = 두 걸음. */
const stepsPerSecond = (speed: number, scale: number) =>
  2 * locomotionPhaseRate(speed, characterClipState({ speed, speedScale: scale, action: null }));

describe("실제 이동 속도는 그대로다(되돌리지 않는다)", () => {
  it.each(ZONES)("%s: 걷기·달리기·전력질주 목표 속도", (_name, profile, expected) => {
    expect(moveSpeedForDistance(2, 2.4, profile.speedScale)).toBeCloseTo(expected.walk, 9);
    expect(moveSpeedForDistance(7, 2.4, profile.speedScale)).toBeCloseTo(expected.run, 9);
    expect(moveSpeedForDistance(20, 2.4, profile.speedScale)).toBeCloseTo(expected.sprint, 9);
  });
});

describe("애니메이션 배속(timeScale)과 초당 발걸음 상한", () => {
  it.each(ZONES)("%s: 세 속도 모두 초당 3.5~4.8걸음이고, 속도에 정비례하지 않는다", (_name, profile, speeds) => {
    const walk = stepsPerSecond(speeds.walk, profile.speedScale);
    const run = stepsPerSecond(speeds.run, profile.speedScale);
    const sprint = stepsPerSecond(speeds.sprint, profile.speedScale);
    for (const sps of [walk, run, sprint]) {
      expect(sps).toBeGreaterThanOrEqual(3.5);
      expect(sps).toBeLessThanOrEqual(4.8);
    }
    expect(run).toBeGreaterThan(walk);
    expect(sprint).toBeGreaterThan(run);
    // 속도는 걷기의 2배 안팎(전력질주 6.5 / 걷기 3.12 = 2.08)인데 걸음은 1.3배 안쪽이다
    expect(sprint / walk).toBeLessThan(1.3);
  });

  it.each(ZONES)("%s: 지금 쓰는(무게가 가장 큰) 클립의 배속은 1.6 이하다(예전엔 전력질주 sprint 2.3배)", (_name, profile, speeds) => {
    const w = characterClipState({ speed: speeds.walk, speedScale: profile.speedScale, action: null });
    const r = characterClipState({ speed: speeds.run, speedScale: profile.speedScale, action: null });
    const sp = characterClipState({ speed: speeds.sprint, speedScale: profile.speedScale, action: null });
    expect(w.walkTimeScale).toBeLessThanOrEqual(1.6);
    expect(r.runTimeScale).toBeLessThanOrEqual(1.6);
    expect(sp.sprintTimeScale).toBeLessThanOrEqual(1.6);
    // 예전: 위상이 속도에 정비례해 마을 sprint 2.34배, 실내 2.16배
    expect(sp.sprintTimeScale).toBeLessThan(locomotionSlipFreeRate(speeds.sprint, sp) * 0.6);
  });

  it("마을 걷기 최고 속도에서 걷기보다 큰 보폭의 달리기가 4분의 1 섞인다(걷기를 빠르게 돌리지 않는다)", () => {
    const s = characterClipState({ speed: 3.12, speedScale: 1.3, action: null });
    expect(s.runWeight).toBeCloseTo(0.25, 9);
    expect(s.walkTimeScale).toBeLessThan(locomotionSlipFreeRate(3.12, s) * 0.8);
  });

  it("어떤 속도에서도 위상 속도는 걸음 무게를 섞은 상한(걷기 1.95·달리기 2.2·전력질주 2.4바퀴/초)을 넘지 않고 속도에 단조 증가한다", () => {
    for (const scale of [1, 1.2, 1.3]) {
      let prev = 0;
      for (let v = 0.05; v <= 9; v += 0.05) {
        const s = characterClipState({ speed: v, speedScale: scale, action: null });
        const rate = locomotionPhaseRate(v, s);
        expect(rate).toBeLessThanOrEqual(SPRINT_CADENCE_CAP + 1e-9);
        expect(rate).toBeGreaterThanOrEqual(prev - 1e-9);
        prev = rate;
      }
    }
    expect(WALK_CADENCE_CAP).toBeLessThan(RUN_CADENCE_CAP);
    expect(RUN_CADENCE_CAP).toBeLessThan(SPRINT_CADENCE_CAP);
    expect(SPRINT_CADENCE_CAP * 2).toBeLessThanOrEqual(4.8);
  });

  it("발소리·먼지(발이 닿은 횟수)도 같은 위상이라 마을 전력질주 10초에 48번 이하다", () => {
    const dt = 1 / 60;
    let phase = 0;
    let count = 0;
    for (let i = 0; i < 600; i += 1) {
      const s = characterClipState({ speed: 6.5, speedScale: 1.3, action: null });
      const prev = phase;
      phase = (phase + locomotionPhaseRate(6.5, s) * dt) % 1;
      if (plantedFoot(prev, phase)) count += 1;
    }
    expect(count).toBeLessThanOrEqual(48);
    expect(count).toBeGreaterThanOrEqual(35);
  });
});

describe("라룹이 다리 모션", () => {
  it("플레이어를 따라잡는 가장 빠른 속도에서도 초당 5.2걸음 이하이고, 플레이어 상한(4.8)보다 조금 잦은 정도다", () => {
    const fast = petClipState({ speed: 5.6 * 1.3, posture: null, action: null });
    expect(fast.walkPhaseRate).toBe(PET_MAX_PHASE_RATE);
    expect(fast.walkPhaseRate * 2).toBeLessThanOrEqual(5.2 + 1e-9);
    expect(fast.walkPhaseRate * 2).toBeGreaterThan(SPRINT_CADENCE_CAP * 2);
  });
});
