import * as THREE from "three";
import { BUMP, dustPieceAt, npcBumpFx } from "@/lib/lobby3d/npc-bump";

// 플레이어와 NPC가 부딪힌 자리 발밑에 동그랗게 퍼졌다 사라지는 작은 먼지 퍼프(2026-12-06).
// 마을 발자국 흙먼지(village-footstep-effects)와 같은 저면수 기하·반투명 램버트 재질이고, 실내에서도 쓴다(바닥 높이는 어디나 0 근처다).
// 화면이 npcBumpFx에 넣은 먼지를 프레임마다 그린다.

const MAX_DUSTS = 6;
const DUST_COLOR = 0xe9dcc4;

export function createNpcBumpDust() {
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const material = new THREE.MeshLambertMaterial({ color: DUST_COLOR, transparent: true, opacity: 0.7, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geometry, material, MAX_DUSTS * BUMP.dustPieces);
  mesh.name = "npc-bump-dust";
  mesh.count = 0;
  mesh.visible = false;
  mesh.renderOrder = 1;
  mesh.raycast = () => {};
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pose = new THREE.Object3D();

  return {
    mesh,
    /** 지금 퍼지고 있는 먼지를 그린다. */
    update(nowMs: number) {
      const dusts = npcBumpFx.liveDusts(nowMs);
      let count = 0;
      for (const dust of dusts) {
        if (count >= MAX_DUSTS * BUMP.dustPieces) break;
        for (let i = 0; i < BUMP.dustPieces; i += 1) {
          const piece = dustPieceAt(nowMs - dust.startMs, i, dust);
          if (!piece || piece.size <= 0.002) continue;
          pose.position.set(dust.x + piece.dx, piece.y, dust.z + piece.dz);
          pose.rotation.set(0.4 + i, dust.spin + i, 0.3 * i);
          pose.scale.set(piece.size, piece.size * 0.8, piece.size);
          pose.updateMatrix();
          mesh.setMatrixAt(count, pose.matrix);
          count += 1;
        }
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}
