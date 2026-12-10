import { CameraSpring } from "@/lib/lobby3d/engine/camera";
import { damp, dampAngle, smoothDamp, smoothDampAngle } from "@/lib/lobby3d/engine/damping";

const rates = [30, 60, 120];

it.each(rates)("%iHz로 1초 후 지수 감쇠·임계 감쇠·최단 각도는 해석해와 같다", hz => {
  let pos = 0, angle = Math.PI - 0.1;
  let spring = { value: 0, velocity: 0 };
  let rotation = { value: angle, velocity: 0 };
  for (let i = 0; i < hz; i++) {
    pos = damp(pos, 1, 3, 1 / hz);
    angle = dampAngle(angle, -Math.PI + 0.1, 3, 1 / hz);
    spring = smoothDamp(spring.value, 1, spring.velocity, 0.5, 1 / hz);
    rotation = smoothDampAngle(rotation.value, -Math.PI + 0.1, rotation.velocity, 0.5, 1 / hz);
    expect(spring.value).toBeLessThanOrEqual(1);
  }
  expect(pos).toBeCloseTo(1 - Math.exp(-3), 12);
  expect(angle).toBeCloseTo(Math.PI + 0.1 - 0.2 * Math.exp(-3), 12);
  expect(spring.value).toBeCloseTo(1 - 5 * Math.exp(-4), 12);
  expect(spring.velocity).toBeCloseTo(16 * Math.exp(-4), 12);
  expect(rotation.value).toBeCloseTo(Math.PI + 0.1 - Math.exp(-4), 12);
});

it("목표에 가까운 고속 스프링은 목표를 넘지 않고 비정상 시간으로 진행하지 않는다", () => {
  expect(smoothDamp(1, 1.01, 9, 0.3, 0.05)).toEqual({ value: 1.01, velocity: 0 });
  for (const dt of [-1, 0, NaN]) {
    expect(smoothDamp(1, 9, 2, 0.3, dt)).toEqual({ value: 1, velocity: 2 });
    expect(damp(1, 9, 2, dt)).toBe(1);
  }
  expect(smoothDamp(1, 9, 2, 0.3, 8)).toEqual(smoothDamp(1, 9, 2, 0.3, 0.05));
  expect(damp(NaN, 2, 3, 1)).toBe(2);
  expect(smoothDamp(2, NaN, NaN, 1, 1)).toEqual({ value: 2, velocity: 0 });
});

const pose = (x: number) => ({ position: { x, y: 2, z: 6 }, lookAt: { x, y: 1, z: 0 }, fovDeg: 38, near: 1 });
it.each([null, pose(-6)])("대화 취소와 상대 전환 첫 순간에 카메라 속도가 이어지고 새 목표에 멈춘다", next => {
  const camera = new CameraSpring();
  const dt = 1e-6;
  const base = pose(0), talk = pose(8);
  const x = () => camera.transition(base, talk, dt, false).position.x;
  camera.transition(base, talk, 0.05, false);
  const a = x(), b = x();
  const c = camera.transition(base, next, dt, false).position.x;
  expect((b - a) / dt).toBeGreaterThan(0);
  expect((c - b) / dt).toBeCloseTo((b - a) / dt, 2);
  const target = next ?? base;
  for (let i = 0; i < 120; i++) {
    expect(camera.transition(base, next, 1 / 60, false).position.x).toBeGreaterThanOrEqual(target.position.x);
  }
  expect(camera.moving).toBe(false);
  expect(camera.transition(base, next, dt, false)).toEqual(target);
  expect(camera.transition(base, talk, dt, true)).toEqual(talk);
  camera.reset();
  expect(camera.transition(base, null, dt, false)).toBe(base);
});
