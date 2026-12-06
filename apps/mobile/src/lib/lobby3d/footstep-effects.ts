import type { Season } from "./daylight";
import type { VillageFootstepSurface } from "./footstep-surface";

/** 풀잎·가루가 튀는 마을 바닥(나무 다리·부두는 튀지 않는다). */
export type FleckSurface = Exclude<VillageFootstepSurface, "wood">;

// 한 디딤마다 풀잎/가루 2~3개. 눈에만 조금 더 오래 남는 밑창 자국을 더한다.
export const STEP_CAPACITY = 8;
export const PIECES_PER_STEP = 4;
export const footstepFlecks = {
  grass: { color: 0x88aa57, life: 0.46, width: 0.032, height: 0.083, reach: 0.21, rise: 0.16 },
  dirt: { color: 0xc99f78, life: 0.40, width: 0.075, height: 0.043, reach: 0.25, rise: 0.075 },
  snow: { color: 0xe9f2f6, life: 0.55, width: 0.049, height: 0.045, reach: 0.16, rise: 0.14 },
  sand: { color: 0xe3cc9c, life: 0.42, width: 0.05, height: 0.036, reach: 0.22, rise: 0.09 },
  // 광장 돌 포장: 고운 돌가루가 낮고 짧게 인다
  stone: { color: 0xc4ad94, life: 0.3, width: 0.045, height: 0.03, reach: 0.16, rise: 0.05 }
};

function emptyStep() {
  return {
    surface: "grass" as FleckSurface,
    x: 0, z: 0, heading: 0, spreadAngle: 0,
    strength: 0, flecks: 0, age: 0, life: 0, color: 0
  };
}

export class FootstepEffectPool {
  readonly steps = Array.from({ length: STEP_CAPACITY }, emptyStep);
  private next = 0;
  active = false;

  spawn(surface: FleckSurface, season: Season, x: number, z: number, heading: number,
    gait: "walk" | "run", weight: number, variation: number) {
    const step = this.steps[this.next];
    this.next = (this.next + 1) % this.steps.length;
    step.surface = surface;
    step.x = x;
    step.z = z;
    step.heading = heading;
    step.spreadAngle = heading + (variation - 0.5) * 1.3;
    step.strength = (gait === "run" ? 1.15 : 0.8) * weight;
    step.flecks = gait === "run" ? 3 : 2;
    step.age = 0;
    step.life = surface === "snow" ? 0.95 : footstepFlecks[surface].life;
    step.color = surface === "grass" && season === "autumn" ? 0xb99a52 : footstepFlecks[surface].color;
    this.active = true;
  }

  advance(delta: number) {
    this.active = false;
    for (const step of this.steps) {
      if (step.age >= step.life) continue;
      step.age += delta;
      if (step.age < step.life) this.active = true;
    }
  }
}
