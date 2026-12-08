import * as THREE from "three";
import { PLAZA_TOP_Y } from "./village-plaza-mesh";
import { FootstepEffectPool, footstepFlecks, PIECES_PER_STEP, STEP_CAPACITY } from "@/lib/lobby3d/footstep-effects";
import { VILLAGE_GROUND_Y, VILLAGE_PATH_Y } from "@/lib/lobby3d/village";

/** 납작한 눈 자국·통통한 흙먼지·좁은 풀잎을 같은 저면수 기하에 찍는다. */
export function createVillageFootstepEffects() {
  const pool = new FootstepEffectPool();
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const material = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.6, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geometry, material, STEP_CAPACITY * PIECES_PER_STEP);
  mesh.name = "village-footsteps";
  mesh.count = 0;
  mesh.visible = false;
  mesh.renderOrder = 1; // 반투명한 길 가장자리와 계절 장식 위에 그린다.
  mesh.raycast = () => {};
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Color();
  mesh.setColorAt(0, color);
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  const pose = new THREE.Object3D();
  let count = 0;
  function stamp(tint: number) {
    pose.updateMatrix();
    mesh.setMatrixAt(count, pose.matrix);
    mesh.setColorAt(count, color.setHex(tint));
    count++;
  }

  return {
    pool, mesh,
    update(delta: number, heightAt: (x: number, z: number) => number = () => 0) {
      if (!pool.active) return;
      pool.advance(delta);
      count = 0;
      for (const step of pool.steps) {
        if (step.age >= step.life) continue;
        const y = heightAt(step.x, step.z) + (step.surface === "stone" ? PLAZA_TOP_Y : step.surface === "dirt" ? VILLAGE_PATH_Y : VILLAGE_GROUND_Y);
        if (step.surface === "snow") {
          const size = (1 - (step.age / step.life) ** 3) * (0.8 + 0.2 * step.strength);
          pose.position.set(step.x, y + 0.008, step.z);
          pose.rotation.set(0, step.heading, 0);
          pose.scale.set(0.095 * size, 0.004 * size, 0.17 * size);
          stamp(0x9eaebc);
        }
        const fleck = footstepFlecks[step.surface];
        const t = step.age / fleck.life;
        if (t >= 1) continue;
        for (let i = 0; i < step.flecks; i++) {
          // 디딘 발 뒤쪽으로 벌어지는 부채꼴. 조각이 내려앉으면서 작아진다.
          const angle = step.spreadAngle + Math.PI + (i / (step.flecks - 1) - 0.5) * 2.8;
          const reach = 0.055 + t * fleck.reach * step.strength;
          const size = (1 - t * t) * step.strength * (1 - 0.12 * i);
          pose.position.set(step.x + Math.sin(angle) * reach,
            y + 0.025 + Math.sin(t * Math.PI) * fleck.rise * step.strength, step.z + Math.cos(angle) * reach);
          pose.rotation.set(0.35 + t, angle, 0.4 * i);
          pose.scale.set(fleck.width * size, fleck.height * size, fleck.width * size * 0.75);
          stamp(step.color);
        }
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
      }
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}
