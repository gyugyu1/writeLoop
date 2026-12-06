import * as THREE from "three";
import type { EmotePose } from "@/lib/lobby3d/npc-bump";

// 플레이어가 계속 밀었을 때 NPC 머리 위에 톡 튀었다 사라지는 순수 그래픽 이모트(2026-12-06): 놀람 스파크(노란 빗살 셋) + 땀방울(하늘색 물방울).
// 글자는 없다(village-npc-neighbor: NPC 머리 위 자동 3D 말풍선 금지). 조명을 받지 않는 단색이라 낮·밤 어디서든 또렷하다.
// NPC 묶음(몸 방향으로 돈다)의 자식으로 붙어 함께 움직이고, 몸 방향을 되돌려 늘 세계 앞(+z, 카메라 쪽)을 본다.

const SPARK_ANGLES = [-0.72, 0, 0.72];
const SPARK_COLOR = 0xffd23f;
const DROP_COLOR = 0x8fd8ff;

export interface BuiltBumpEmote {
  group: THREE.Group;
  /** 이모트 모양을 정한다(null이면 숨긴다). headY는 NPC 묶음 기준 머리 꼭대기 높이, yaw는 NPC 묶음의 몸 방향(되돌려 앞을 보게 한다). */
  pose(pose: EmotePose | null, headY: number, yaw: number): void;
  dispose(): void;
}

export function buildBumpEmote(): BuiltBumpEmote {
  const group = new THREE.Group();
  group.name = "npc-bump-emote";
  group.visible = false;
  const sparkGeometry = new THREE.BoxGeometry(0.055, 0.2, 0.03);
  sparkGeometry.translate(0, 0.1, 0);
  const dropBody = new THREE.SphereGeometry(0.1, 12, 8);
  const dropTip = new THREE.ConeGeometry(0.087, 0.15, 12, 1, true);
  dropTip.translate(0, 0.12, 0);
  const shineGeometry = new THREE.SphereGeometry(0.026, 8, 6);
  const sparkMaterial = new THREE.MeshBasicMaterial({ color: SPARK_COLOR, transparent: true, depthWrite: false });
  const dropMaterial = new THREE.MeshBasicMaterial({ color: DROP_COLOR, transparent: true, depthWrite: false });
  const shineMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
  const materials = [sparkMaterial, dropMaterial, shineMaterial];

  // 놀람 스파크: 머리 왼쪽 위에서 바깥으로 퍼지는 빗살 셋
  const sparks = new THREE.Group();
  sparks.position.set(-0.34, 0.12, 0.12);
  sparks.rotation.z = 0.5;
  const bars = SPARK_ANGLES.map((angle) => {
    const bar = new THREE.Mesh(sparkGeometry, sparkMaterial);
    bar.rotation.z = angle;
    sparks.add(bar);
    return bar;
  });
  // 땀방울: 머리 오른쪽에서 조금 흘러내린다
  const drop = new THREE.Group();
  drop.position.set(0.36, 0, 0.12);
  drop.rotation.z = -0.35;
  drop.add(new THREE.Mesh(dropBody, dropMaterial), new THREE.Mesh(dropTip, dropMaterial));
  const shine = new THREE.Mesh(shineGeometry, shineMaterial);
  shine.position.set(-0.035, 0.03, 0.085);
  drop.add(shine);
  group.add(sparks, drop);
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const mesh = o as THREE.Mesh;
      mesh.raycast = () => {};
      mesh.renderOrder = 3;
      mesh.frustumCulled = false;
    }
  });

  return {
    group,
    pose(pose, headY, yaw) {
      if (!pose || pose.scale <= 0.001 || pose.opacity <= 0.001) {
        group.visible = false;
        return;
      }
      group.visible = true;
      group.position.set(0, headY + pose.rise, 0);
      group.rotation.y = -yaw;
      group.scale.setScalar(pose.scale);
      bars.forEach((bar, i) => {
        const angle = SPARK_ANGLES[i];
        const out = 0.04 + 0.1 * pose.spark;
        bar.position.set(-Math.sin(angle) * out, Math.cos(angle) * out, 0);
        bar.scale.set(1, 0.35 + 0.65 * pose.spark, 1);
      });
      drop.position.y = 0.02 - 0.16 * pose.drop;
      for (const m of materials) m.opacity = pose.opacity;
    },
    dispose() {
      group.removeFromParent();
      for (const g of [sparkGeometry, dropBody, dropTip, shineGeometry]) g.dispose();
      for (const m of materials) m.dispose();
    }
  };
}
