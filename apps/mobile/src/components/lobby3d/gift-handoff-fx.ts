import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GIFT_HANDOFF, giftSparkleAt, type GiftHandoffFx } from "@/lib/lobby3d/gift-handoff";
import { PLAYER_RATIO } from "@/lib/lobby3d/player";

// 이웃 선물 건네기 3D 효과의 그림(2026-12-08): 외부 GLB 없이 코드로 만든 저폴리 리본 선물 상자 하나와 수령 스파클.
// 크림·꿀빛 상자(둥근 모서리) + 코랄 십자 리본 + 윗면 리본 매듭(고리 둘·매듭·꼬리 둘). 매 재생마다 새로 만들지 않고
// 캔버스가 한 번 만들어 장면에 두었다가 GiftHandoffFx를 프레임마다 읽어 자리·크기만 바꾼다. 캔버스가 내려갈 때 dispose한다.
// 마을 밤에도 또렷하도록 램버트 재질에 약한 자체 발광을 더하고, 스파클은 조명을 받지 않는 단색이다.

const BOX_COLOR = 0xffe2a8;
const LID_COLOR = 0xfff0c8;
const RIBBON_COLOR = 0xff6f61;
const KNOT_COLOR = 0xff8a6e;
const SPARK_GOLD = new THREE.Color(0xffd54f);
const SPARK_CREAM = new THREE.Color(0xfff3d1);

/** 상자 몸 크기(스케일 1, 칸). 대화 2인 구도에서 두 사람 손 앞에 또렷이 보이는 크기다. */
export const GIFT_BOX_SIZE = { width: 0.42 * PLAYER_RATIO, height: 0.32 * PLAYER_RATIO, lidHeight: 0.1 * PLAYER_RATIO } as const;

export interface BuiltGiftHandoff {
  /** 상자와 스파클을 담은 묶음. 장면에 한 번 넣는다. */
  group: THREE.Group;
  /** 프레임마다 지금 모습을 그린다. 그릴 것이 없으면 숨긴다. */
  update(fx: GiftHandoffFx, nowMs: number): void;
  /** 장면에서 빼고 기하·재질을 모두 놓는다. */
  dispose(): void;
}

export function buildGiftHandoff(): BuiltGiftHandoff {
  const { width: w, height: h, lidHeight: lh } = GIFT_BOX_SIZE;
  const group = new THREE.Group();
  group.name = "gift-handoff";
  const box = new THREE.Group();
  box.name = "gift-box";
  box.visible = false;
  // 상자 묶음의 원점은 상자 가운데(손 높이)다
  const body = new THREE.Group();
  body.position.y = -(h + lh) / 2;
  box.add(body);

  const bodyGeometry = new RoundedBoxGeometry(w, h, w, 2, 0.05 * PLAYER_RATIO);
  const lidGeometry = new RoundedBoxGeometry(w * 1.08, lh, w * 1.08, 2, 0.035 * PLAYER_RATIO);
  // 십자 리본: 몸 둘레(조금 크게)와 뚜껑 둘레
  const bandGeometry = new THREE.BoxGeometry(0.075 * PLAYER_RATIO, h + 0.01, w + 0.014);
  const lidBandGeometry = new THREE.BoxGeometry(0.08 * PLAYER_RATIO, lh + 0.012, w * 1.08 + 0.014);
  // 매듭 고리(납작한 저폴리 도넛)·가운데 매듭·꼬리
  const loopGeometry = new THREE.TorusGeometry(0.075 * PLAYER_RATIO, 0.026 * PLAYER_RATIO, 5, 10);
  const knotGeometry = new THREE.SphereGeometry(0.045 * PLAYER_RATIO, 8, 6);
  const tailGeometry = new THREE.BoxGeometry(0.05 * PLAYER_RATIO, 0.012 * PLAYER_RATIO, 0.14 * PLAYER_RATIO);
  tailGeometry.translate(0, 0, 0.07 * PLAYER_RATIO);
  const geometries: THREE.BufferGeometry[] = [bodyGeometry, lidGeometry, bandGeometry, lidBandGeometry, loopGeometry, knotGeometry, tailGeometry];

  const boxMaterial = new THREE.MeshLambertMaterial({ color: BOX_COLOR, emissive: BOX_COLOR, emissiveIntensity: 0.16 });
  const lidMaterial = new THREE.MeshLambertMaterial({ color: LID_COLOR, emissive: LID_COLOR, emissiveIntensity: 0.16 });
  const ribbonMaterial = new THREE.MeshLambertMaterial({ color: RIBBON_COLOR, emissive: RIBBON_COLOR, emissiveIntensity: 0.2 });
  const knotMaterial = new THREE.MeshLambertMaterial({ color: KNOT_COLOR, emissive: KNOT_COLOR, emissiveIntensity: 0.22 });
  const boxMaterials = [boxMaterial, lidMaterial, ribbonMaterial, knotMaterial];

  const boxBody = new THREE.Mesh(bodyGeometry, boxMaterial);
  boxBody.position.y = h / 2;
  const lid = new THREE.Mesh(lidGeometry, lidMaterial);
  lid.position.y = h + lh / 2 - 0.006;
  const bandX = new THREE.Mesh(bandGeometry, ribbonMaterial);
  bandX.position.y = h / 2;
  const bandZ = new THREE.Mesh(bandGeometry, ribbonMaterial);
  bandZ.position.y = h / 2;
  bandZ.rotation.y = Math.PI / 2;
  const lidBandX = new THREE.Mesh(lidBandGeometry, ribbonMaterial);
  lidBandX.position.y = lid.position.y;
  const lidBandZ = new THREE.Mesh(lidBandGeometry, ribbonMaterial);
  lidBandZ.position.y = lid.position.y;
  lidBandZ.rotation.y = Math.PI / 2;
  body.add(boxBody, lid, bandX, bandZ, lidBandX, lidBandZ);

  // 윗면 리본 매듭: 고리 둘을 좌우로 비스듬히 세우고, 가운데 매듭, 꼬리 둘을 앞쪽으로 늘어뜨린다
  const bow = new THREE.Group();
  bow.position.y = h + lh + 0.01;
  const loopL = new THREE.Mesh(loopGeometry, ribbonMaterial);
  loopL.position.set(-0.07 * PLAYER_RATIO, 0.055 * PLAYER_RATIO, 0);
  loopL.rotation.set(0, 0, 0.55);
  loopL.scale.set(1.2, 0.9, 1);
  const loopR = new THREE.Mesh(loopGeometry, ribbonMaterial);
  loopR.position.set(0.07 * PLAYER_RATIO, 0.055 * PLAYER_RATIO, 0);
  loopR.rotation.set(0, 0, -0.55);
  loopR.scale.set(1.2, 0.9, 1);
  const knot = new THREE.Mesh(knotGeometry, knotMaterial);
  knot.position.y = 0.03 * PLAYER_RATIO;
  knot.scale.set(1, 0.85, 1);
  const tailL = new THREE.Mesh(tailGeometry, ribbonMaterial);
  tailL.position.set(-0.015 * PLAYER_RATIO, 0.008, 0.02 * PLAYER_RATIO);
  tailL.rotation.set(0.12, -0.45, 0);
  const tailR = new THREE.Mesh(tailGeometry, ribbonMaterial);
  tailR.position.set(0.015 * PLAYER_RATIO, 0.008, 0.02 * PLAYER_RATIO);
  tailR.rotation.set(0.12, 0.45, 0);
  bow.add(loopL, loopR, knot, tailL, tailR);
  body.add(bow);

  // 수령 스파클: 납작한 다이아몬드(팔면체) 조각을 금빛·크림빛으로. 조명을 받지 않아 낮·밤 어디서든 반짝인다
  const sparkGeometry = new THREE.OctahedronGeometry(1, 0);
  geometries.push(sparkGeometry);
  const sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
  const sparks = new THREE.InstancedMesh(sparkGeometry, sparkMaterial, GIFT_HANDOFF.sparkles);
  sparks.name = "gift-sparkles";
  sparks.count = 0;
  sparks.visible = false;
  sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < GIFT_HANDOFF.sparkles; i += 1) sparks.setColorAt(i, i % 2 === 0 ? SPARK_GOLD : SPARK_CREAM);
  group.add(box, sparks);

  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const mesh = o as THREE.Mesh;
      mesh.raycast = () => {};
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
    }
  });
  const pose = new THREE.Object3D();

  return {
    group,
    update(fx, nowMs) {
      const path = fx.path;
      const boxPose = fx.box(nowMs);
      if (path && boxPose && boxPose.scale > 0.001) {
        box.visible = true;
        box.position.set(boxPose.x, boxPose.y, boxPose.z);
        box.rotation.set(0, path.heading + 0.6 + boxPose.yaw, boxPose.tilt, "YXZ");
        box.scale.setScalar(boxPose.scale);
      } else box.visible = false;

      const origin = fx.sparkleOrigin(nowMs);
      let count = 0;
      if (origin) {
        for (let i = 0; i < GIFT_HANDOFF.sparkles; i += 1) {
          const s = giftSparkleAt(origin.popAgeMs, i, origin.seed);
          if (!s || s.size <= 0.002) continue;
          pose.position.set(origin.at.x + s.dx, origin.at.y + s.dy, origin.at.z + s.dz);
          pose.rotation.set(0, s.spin, 0);
          pose.scale.set(s.size * 0.7, s.size * 1.5, s.size * 0.7);
          pose.updateMatrix();
          sparks.setMatrixAt(count, pose.matrix);
          sparks.setColorAt(count, s.gold ? SPARK_GOLD : SPARK_CREAM);
          count += 1;
        }
      }
      sparks.count = count;
      sparks.visible = count > 0;
      if (count) {
        sparks.instanceMatrix.needsUpdate = true;
        if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      group.removeFromParent();
      sparks.dispose();
      for (const g of geometries) g.dispose();
      for (const m of boxMaterials) m.dispose();
      sparkMaterial.dispose();
    }
  };
}
