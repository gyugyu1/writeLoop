import { lerpAngle } from "./math";

export const frameSeconds = (dt: number) => Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;

function fraction(lambda: number, dt: number): number {
  return Number.isFinite(lambda) ? -Math.expm1(-Math.max(0, lambda) * frameSeconds(dt)) : 0;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  if (!Number.isFinite(current)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(target)) return current;
  return current + (target - current) * fraction(lambda, dt);
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  if (!Number.isFinite(current)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(target)) return current;
  return lerpAngle(current, target, fraction(lambda, dt));
}

export interface SpringSample { value: number; velocity: number }

/** 고정 목표에 대한 임계 감쇠의 해석해. 속도는 초당 단위이며 다음 프레임·새 목표로 넘긴다. */
export function smoothDamp(current: number, target: number, velocity: number, smoothTime: number, dt: number,
  out: SpringSample = { value: 0, velocity: 0 }): SpringSample {
  out.value = Number.isFinite(current) ? current : Number.isFinite(target) ? target : 0;
  out.velocity = Number.isFinite(velocity) ? velocity : 0;
  const step = frameSeconds(dt);
  if (!step || !Number.isFinite(target) || !Number.isFinite(smoothTime)) return out;
  const offset = out.value - target;
  const omega = 2 / Math.max(0.0001, smoothTime);
  const decay = Math.exp(-omega * step);
  const impulse = (out.velocity + omega * offset) * step;
  const nextOffset = (offset + impulse) * decay;
  if (offset * nextOffset <= 0) {
    out.value = target;
    out.velocity = 0;
  } else {
    out.value = target + nextOffset;
    out.velocity = (out.velocity - omega * impulse) * decay;
  }
  return out;
}

export function smoothDampAngle(current: number, target: number, velocity: number, smoothTime: number, dt: number): SpringSample {
  const nearest = Number.isFinite(current) && Number.isFinite(target) ? lerpAngle(current, target, 1) : target;
  return smoothDamp(current, nearest, velocity, smoothTime, dt);
}
