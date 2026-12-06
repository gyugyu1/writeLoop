/**
 * @jest-environment node
 */
// [spec] qa 테스트(작업 060 ①, 기능 변경: 모델만 바꿔 끼울 수 있게 + 걷기 속도).
// 기대값은 명세(private 작업 폴더 02-모델-교체-쉽게/01-main-spec.md 바뀌는 동작 3)에서만 가져온다.
// - 바뀔 동작: 기본 걷기 속도(LobbySim.settings.speed)가 2.6에서 3.2(칸/초)로 오른다.
// - 그대로 둘 동작: 돌아서는 빠르기 기본값 10(지금 동작), 걷기 클립 재생 속도 식 속도 ÷ (0.689999 × 2.27)(18 결정).
import { characterClipState } from "@/lib/lobby3d/character-clips";
import { LobbySim, type PointerHit } from "@/lib/lobby3d/engine";

// 작업 137 명세 4·"고칠 기존 테스트": 기본 걷기 속도 3.2 -> 2.4(걷기 모드 속도). 먼 곳은 거리별 모드(lobby3d-move-modes.spec.test.ts)가 정한다.
const NEW_SPEED = 2.4;
// 2026-12-06: 실내(기본 구역 방)는 이동 속도 x1.2. 걷기 클립 배속은 실제 속력을 따라가므로 식은 그대로다.
const ROOM_WALK = NEW_SPEED * 1.2;

describe("[spec] 기본 걷기 속도(바뀔 동작)", () => {
  it("[spec] 새 LobbySim의 기본 걷는 속도는 2.4칸/초다", () => {
    expect(new LobbySim({ random: () => 0.5 }).settings.speed).toBe(NEW_SPEED);
  });

  it("[spec] 설정을 건드리지 않고 가까운 곳(남은 거리 4 미만)을 톡 하면, 걷는 동안 빨라지다가 2.4 x 1.2 = 2.88칸/초에 닿고 그보다 빨라지지 않는다", () => {
    const sim = new LobbySim({ random: () => 0.5 }); // (4.2, 6.2)에서 시작, 3.3칸 앞
    const hit: PointerHit = { point: { x: 4.2, z: 9.5 }, mark: null, onCharacter: false };
    sim.pointerDown(hit, 100, 100, 0);
    expect(sim.pointerUp(50)).toBe("walk");
    let fastest = 0;
    for (let i = 1; i <= 40; i += 1) {
      sim.update(0.05, 50 + i * 50);
      fastest = Math.max(fastest, sim.snapshot(50 + i * 50).speed);
    }
    expect(fastest).toBeGreaterThan(ROOM_WALK - 0.05);
    expect(fastest).toBeLessThanOrEqual(ROOM_WALK + 1e-9);
  });
});

describe("[spec] 그대로 둘 동작", () => {
  it("[spec] 돌아서는 빠르기 기본값은 10이다", () => {
    expect(new LobbySim({ random: () => 0.5 }).settings.turn).toBe(10);
  });

  // 2026-12-06: 걷기에서 달리기로 일찍 넘어가고(2.0부터) 배속은 발걸음 리듬 상한이 누른다(lobby3d-natural-cadence.test.ts).
  it("[spec] 새 기본 속도 2.4에서 걷기 클립이 대부분(0.75)이고 run이 0.25 섞이며, 재생 속도는 2.4 ÷ (0.689999 × 2.27)보다 눌린다", () => {
    const s = characterClipState({ speed: NEW_SPEED, action: null });
    expect(s.walkWeight).toBeCloseTo(0.75, 10);
    expect(s.runWeight).toBeCloseTo(0.25, 10);
    expect(s.idleWeight).toBe(0);
    expect(s.walkTimeScale).toBeLessThan(NEW_SPEED / (0.689999 * 2.27));
  });
});
