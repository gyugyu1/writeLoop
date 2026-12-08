import * as THREE from "three";
import type { LobbySim } from "@/lib/lobby3d/engine";
import { NEIGHBOR_IDS } from "@/lib/lobby3d/neighbor-house";

const PUSHERS = 1 + NEIGHBOR_IDS.length;
type Point = { x: number; z: number };

/** 첫 칸은 플레이어, 나머지는 이웃 ID별 고정 칸이다. 발과 뒤따르는 점 사이에서 줄기가 옆으로 눕는다. */
export function createFoliageMotion() {
  const feet = Array.from({ length: PUSHERS }, () => new THREE.Vector3());
  const trails = Array.from({ length: PUSHERS }, () => new THREE.Vector2());
  const targets = new Array<Point | undefined>(PUSHERS);
  const uniforms = { uFoliageFeet: { value: feet }, uFoliageTrails: { value: trails }, uFoliageTime: { value: 0 } };

  function update(delta: number, sim?: Pick<LobbySim, "x" | "z" | "bodies">) {
    uniforms.uFoliageTime.value += delta;
    const decay = Math.exp(-delta / 0.23);
    targets.fill(undefined);
    targets[0] = sim;
    for (const body of sim?.bodies ?? []) {
      const index = (NEIGHBOR_IDS as readonly string[]).indexOf(body.id);
      if (index >= 0) targets[index + 1] = body;
    }
    for (let i = 0; i < PUSHERS; i++) {
      const target = targets[i], foot = feet[i], trail = trails[i];
      if (!target) {
        foot.z *= decay;
        if (foot.z < 0.005) foot.z = 0;
        continue;
      }
      // 구역 이동이나 순간이동은 두 자리 사이에 가짜 발자국을 남기지 않는다.
      if (!foot.z || (foot.x - target.x) ** 2 + (foot.y - target.z) ** 2 > 9) trail.set(target.x, target.z);
      else {
        trail.x += (target.x - trail.x) * (1 - decay);
        trail.y += (target.z - trail.y) * (1 - decay);
      }
      foot.set(target.x, target.z, 1);
    }
  }

  const compile: THREE.Material["onBeforeCompile"] = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      attribute vec2 aBendInfo;
      uniform float uFoliageTime;
      uniform vec3 uFoliageFeet[${PUSHERS}];
      uniform vec2 uFoliageTrails[${PUSHERS}];`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
      float bend = aBendInfo.x * aBendInfo.x * aBendInfo.y;
      if (bend > 0.0) {
        vec2 push = vec2(0.0);
        float radius = 0.42 + 0.65 * aBendInfo.y;
        for (int i = 0; i < ${PUSHERS}; ++i) {
          vec3 foot = uFoliageFeet[i];
          if (foot.z <= 0.0) continue;
          vec2 track = uFoliageTrails[i] - foot.xy;
          vec2 offset = position.xz - foot.xy;
          float t = clamp(dot(offset, track) / max(dot(track, track), 0.0001), 0.0, 1.0);
          offset -= track * t;
          float d = length(offset);
          float contact = (1.0 - smoothstep(0.0, radius, d)) * foot.z * (1.0 - 0.3 * t);
          push += offset / max(d, 0.16) * contact;
        }
        push /= max(1.0, length(push));
        float wind = sin(uFoliageTime * 1.4 + dot(position.xz, vec2(0.75, 0.47)));
        transformed.xz += bend * (push + vec2(0.045, 0.025) * wind);
        transformed.y -= bend * 0.38 * dot(push, push);
      }`);
  };
  return { update, compile };
}
