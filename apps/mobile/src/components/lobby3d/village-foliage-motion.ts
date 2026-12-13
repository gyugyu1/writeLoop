import * as THREE from "three";
import type { LobbySim } from "@/lib/lobby3d/engine";
import { NEIGHBOR_IDS } from "@/lib/lobby3d/neighbor-house";
import type { PropsKitPlacement } from "./village-props-kit";

const SETTLE_SECONDS = 1.2;

/** 손을 뗀 진자처럼 같은 방향에서 시작해 2.5주기 안에 멎는다. */
function release(age: number) {
  const t = Math.min(1, age / SETTLE_SECONDS);
  return (1 - t) ** 2 * Math.cos(5 * Math.PI * t);
}

export function createFoliageMotion(placements: readonly PropsKitPlacement[]) {
  // 병합 순번마다 한 픽셀. 줄기와 꽃잎은 재질이 달라도 같은 변위를 읽는다.
  const side = Math.max(1, Math.ceil(Math.sqrt(placements.length)));
  const pixels = new Uint8Array(side * side * 4).fill(128);
  const texture = new THREE.DataTexture(pixels, side, side);
  texture.needsUpdate = true;
  const uniforms = { uFoliageSway: { value: texture }, uFoliageTime: { value: 0 } };
  const clumps = placements.flatMap(({ part, position, scale }, slot) => {
    if (part !== "reeds-clump" && part !== "wildflower-tuft" && part !== "daisy-flowerbed") return [];
    const radius = 0.35 + (part === "reeds-clump" ? 0.48 : part === "daisy-flowerbed" ? 0.45 : 0.30) * scale.x;
    return [{ slot, position, radiusSq: radius ** 2, driveX: 0, driveZ: 0, leanX: 0, leanZ: 0, age: SETTLE_SECONDS }];
  });
  const feet = Array.from({ length: 1 + NEIGHBOR_IDS.length }, () => ({ x: 0, z: 0, present: false }));
  const targets = new Array<{ x: number; z: number } | undefined>(feet.length);

  function update(delta: number, sim?: Pick<LobbySim, "x" | "z" | "bodies">) {
    if (delta < 0) return;
    uniforms.uFoliageTime.value += delta;
    targets.fill(undefined);
    targets[0] = sim;
    for (const body of sim?.bodies ?? []) {
      const index = (NEIGHBOR_IDS as readonly string[]).indexOf(body.id);
      if (index >= 0) targets[index + 1] = body;
    }
    for (const c of clumps) { c.driveX = 0; c.driveZ = 0; }
    for (let i = 0; i < feet.length; i++) {
      const foot = feet[i], target = targets[i];
      if (target && foot.present && delta > 0) {
        const dx = target.x - foot.x, dz = target.z - foot.z;
        const distSq = dx * dx + dz * dz;
        // 한 프레임 사이 발이 지난 선분과 포기 중심을 비교한다. 순간이동 경로는 제외한다.
        if (distSq > 0 && distSq <= 9) {
          const divisor = Math.max(Math.sqrt(distSq), 2 * delta);
          for (const c of clumps) {
            const x = c.position.x - foot.x, z = c.position.z - foot.z;
            const t = Math.max(0, Math.min(1, (x * dx + z * dz) / distSq));
            if ((x - dx * t) ** 2 + (z - dz * t) ** 2 <= c.radiusSq) {
              c.driveX += dx / divisor;
              c.driveZ += dz / divisor;
            }
          }
        }
      }
      foot.present = !!target;
      if (target) { foot.x = target.x; foot.z = target.z; }
    }

    const attack = 1 - Math.exp(-delta / 0.10);
    let changed = false;
    for (const c of clumps) {
      let wave = 1;
      if (c.driveX || c.driveZ) {
        const length = Math.max(1, Math.hypot(c.driveX, c.driveZ));
        const previous = release(c.age) * (1 - attack);
        c.leanX = c.leanX * previous + attack * c.driveX / length;
        c.leanZ = c.leanZ * previous + attack * c.driveZ / length;
        c.age = 0;
      } else {
        if (c.age >= SETTLE_SECONDS) continue;
        c.age += delta;
        wave = release(c.age);
      }
      const at = 4 * c.slot;
      const x = 128 + Math.round(127 * c.leanX * wave), z = 128 + Math.round(127 * c.leanZ * wave);
      if (pixels[at] !== x || pixels[at + 1] !== z) {
        pixels[at] = x;
        pixels[at + 1] = z;
        changed = true;
      }
    }
    if (changed) texture.needsUpdate = true;
  }

  const compile: THREE.Material["onBeforeCompile"] = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      attribute vec3 aBendInfo;
      uniform float uFoliageTime;
      uniform highp sampler2D uFoliageSway;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
      float bend = aBendInfo.x * aBendInfo.y;
      if (bend > 0.0) {
        int slot = int(aBendInfo.z);
        int width = textureSize(uFoliageSway, 0).x;
        vec2 lean = (texelFetch(uFoliageSway, ivec2(slot % width, slot / width), 0).rg * 255.0 - 128.0) / 127.0;
        float breeze = sin(uFoliageTime * 1.4 + aBendInfo.z * 2.4);
        vec2 sway = 0.9 * lean + vec2(0.08, 0.06) * breeze;
        transformed.xz += bend * sway / max(1.0, length(sway));
      }`);
  };
  return { update, compile, dispose: () => texture.dispose() };
}
