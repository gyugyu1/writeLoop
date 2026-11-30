import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { OUTLINE_THICKNESS, characterOutlineMaterial, type CharacterOutlineUniforms, type ToonKit } from "./lobby3d-character";

// 가게 NPC(가구점 버들, 옷집 여울): 뼈대째 복제한 모델에 라룹이와 같은 카툰 명암·외곽선을 입히고, 모델에 든 Idle을 되풀이한다.
// 시선: Idle 위에 매 프레임 머리 뼈를 플레이어(라룹이) 쪽으로 돌린다(좌우·위아래 제한, 감쇠. 뒤쪽이거나 멀면 정면으로 천천히 돌아온다).

const DEG = Math.PI / 180;

/** NPC 시선 수치(각도는 라디안, 거리는 m, 빠르기는 1초에 남은 차이를 줄이는 비율의 지수). */
export const NPC_GAZE = {
  /** 좌우로 돌리는 최대 각도(몸 정면 기준). 플레이어가 이보다 옆이면 이 각도에서 멈춘다. */
  yawLimit: 50 * DEG,
  /** 위로·아래로 드는 최대 각도. */
  pitchUp: 20 * DEG,
  pitchDown: 15 * DEG,
  /** 플레이어가 몸 정면에서 이보다 뒤쪽(좌우 각도)이면 따라가지 않고 정면으로 돌아온다. */
  behindYaw: 110 * DEG,
  /** 플레이어가 머리에서 이보다 멀면(바닥 거리) 정면으로 돌아온다. */
  maxDistance: 8,
  /** 따라갈 때와 정면으로 돌아올 때의 빠르기(1/초). 돌아올 때가 느리다. */
  followRate: 6,
  returnRate: 2,
  /** 바라볼 플레이어 높이(발에서 m). 라룹이 키 2.27의 머리 가운데쯤. */
  targetHeight: 1.75
} as const;

/** 시선 목표(라디안). yaw는 몸 왼쪽(+X)이 양수, pitch는 위가 양수. */
export interface GazeAngles {
  yaw: number;
  pitch: number;
  /** 플레이어를 따라가는 중인지(false면 정면으로 돌아오는 중). */
  tracking: boolean;
}

/**
 * 머리에서 플레이어로 가는 방향(몸 기준: +Z 정면, +Y 위, +X 몸 왼쪽)으로 시선 목표를 정한다.
 * 너무 멀거나(바닥 거리 > maxDistance) 뒤쪽(|좌우 각도| > behindYaw)이면 정면(0, 0)이고 tracking=false.
 * 그 밖에는 좌우 ±yawLimit, 위 pitchUp·아래 pitchDown으로 자른다. out을 채워 돌려준다(할당하지 않는다).
 */
export function gazeGoal(dx: number, dy: number, dz: number, out: GazeAngles): GazeAngles {
  const ground = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  if (ground > NPC_GAZE.maxDistance || ground < 1e-4 || Math.abs(yaw) > NPC_GAZE.behindYaw) {
    out.yaw = 0;
    out.pitch = 0;
    out.tracking = false;
    return out;
  }
  out.yaw = THREE.MathUtils.clamp(yaw, -NPC_GAZE.yawLimit, NPC_GAZE.yawLimit);
  out.pitch = THREE.MathUtils.clamp(Math.atan2(dy, ground), -NPC_GAZE.pitchDown, NPC_GAZE.pitchUp);
  out.tracking = true;
  return out;
}

export interface BuiltNpc {
  /** 자리·방향을 맡는 묶음(첫 자식이 배율을 쓴 모델). */
  group: THREE.Group;
  /** 뼈대째 복제한 모델. */
  model: THREE.Object3D;
  /** 모델에 붙은 믹서(Idle이 돌고 있다). */
  mixer: THREE.AnimationMixer;
  /** 지금 머리 시선(라디안, 몸 기준). */
  gaze: { yaw: number; pitch: number };
  /** 동작을 delta초만큼 진행하고, 바라볼 곳(세계 좌표, 없으면 null: 정면으로 돌아온다)으로 머리를 돌린다. */
  update(delta: number, lookAt: THREE.Vector3 | null): void;
  /** 외곽선 굵기(배율). */
  setOutline(outline: number): void;
  /** 믹서를 멈추고 만든 재질을 버린다(모양은 원본과 함께 쓰므로 버리지 않는다). */
  dispose(): void;
}

/**
 * NPC를 짓는다: 뼈대째 복제, 카툰 명암(kit), 모델에 구운 외곽선 속성으로 만든 껍질(본체의 표정 값을 함께 쓴다), Idle 되풀이.
 * 장면에 붙기 전에 Idle 첫 프레임을 적용해 T포즈가 한 프레임도 보이지 않게 한다. 뼈대로 휘는 메시는 누르기 판정에서 뺀다.
 */
export function buildNpc(gltf: GLTF, kit: ToonKit, options: { name: string; scale: number; heading: number }): BuiltNpc {
  const owned: THREE.Material[] = [];
  const group = new THREE.Group();
  group.name = options.name;
  group.rotation.y = options.heading;
  const model = cloneSkinned(gltf.scene);
  model.scale.setScalar(options.scale);
  group.add(model);
  const uniforms: CharacterOutlineUniforms = { thickness: { value: OUTLINE_THICKNESS }, scale: { value: options.scale } };
  const toonMaterials: THREE.MeshToonMaterial[] = [];
  const skinned: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
  });
  for (const mesh of skinned) {
    const source = mesh.material as THREE.MeshStandardMaterial;
    if (source.map) source.map.colorSpace = THREE.SRGBColorSpace;
    const toon = new THREE.MeshToonMaterial({
      map: source.map ?? null,
      color: source.map ? 0xffffff : source.color?.clone() ?? 0xffffff,
      vertexColors: mesh.geometry.hasAttribute("color") && Boolean(source.vertexColors),
      gradientMap: kit.gradient,
      side: THREE.DoubleSide
    });
    mesh.material = toon;
    toonMaterials.push(toon);
    owned.push(toon);
    mesh.frustumCulled = false;
    // 뼈대로 휘는 메시는 누르기 판정에 쓰지 않는다(필요하면 부르는 쪽이 보이지 않는 통을 둔다)
    mesh.raycast = () => {};
    if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
    // 모델에 구워 넣은 외곽선 속성을 쓴다(없으면 법선 방향). 기본 방향으로 부풀리면 안경·눈썹·입가에 짙은 선이 겹친다
    const shellMaterial = characterOutlineMaterial(uniforms, mesh.geometry);
    owned.push(shellMaterial);
    const shell = new THREE.SkinnedMesh(mesh.geometry, shellMaterial);
    shell.bind(mesh.skeleton, mesh.bindMatrix);
    // 표정(눈 깜빡임·입·손가락 굽힘)은 동작이 본체의 모양 변형 값을 바꾼다. 껍질도 같은 값을 써야 선이 얼굴을 따라간다
    if (mesh.morphTargetInfluences) {
      shell.morphTargetInfluences = mesh.morphTargetInfluences;
      shell.morphTargetDictionary = mesh.morphTargetDictionary;
    }
    shell.frustumCulled = false;
    shell.raycast = () => {};
    mesh.parent?.add(shell);
  }
  kit.toonMaterials.push(...toonMaterials);
  const mixer = new THREE.AnimationMixer(model);
  const idleClip = gltf.animations.find((clip) => clip.name === "Idle");
  if (idleClip) mixer.clipAction(idleClip).play();
  mixer.update(0);

  // 시선: 머리 뼈의 동작 자세(base)를 기억해 두고, 프레임마다 그 위에 돌림을 얹는다.
  // 믹서가 머리를 갱신하지 않는 클립이어도 돌림이 쌓이지 않게, 믹서 갱신 전에 base로 되돌린다
  let head: THREE.Bone | null = null;
  model.traverse((o) => {
    if (!head && (o as THREE.Bone).isBone && o.name === "head") head = o as THREE.Bone;
  });
  const base = new THREE.Quaternion();
  if (head) base.copy((head as THREE.Bone).quaternion);
  const gaze = { yaw: 0, pitch: 0 };
  const goal: GazeAngles = { yaw: 0, pitch: 0, tracking: false };
  // 프레임마다 쓰는 값(할당하지 않으려고 미리 만든다)
  const headAt = new THREE.Vector3();
  const toTarget = new THREE.Vector3();
  const bodyQ = new THREE.Quaternion();
  const bodyInv = new THREE.Quaternion();
  const parentQ = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, "YXZ");

  const applyGaze = (bone: THREE.Bone, delta: number, lookAt: THREE.Vector3 | null) => {
    group.getWorldQuaternion(bodyQ);
    bodyInv.copy(bodyQ).invert();
    if (lookAt) {
      bone.getWorldPosition(headAt);
      toTarget.copy(lookAt).sub(headAt).applyQuaternion(bodyInv);
      gazeGoal(toTarget.x, toTarget.y, toTarget.z, goal);
    } else {
      goal.yaw = 0;
      goal.pitch = 0;
      goal.tracking = false;
    }
    const k = 1 - Math.exp(-(goal.tracking ? NPC_GAZE.followRate : NPC_GAZE.returnRate) * Math.max(0, delta));
    gaze.yaw += (goal.yaw - gaze.yaw) * k;
    gaze.pitch += (goal.pitch - gaze.pitch) * k;
    if (Math.abs(gaze.yaw) < 1e-5 && Math.abs(gaze.pitch) < 1e-5) {
      gaze.yaw = 0;
      gaze.pitch = 0;
      return;
    }
    // 몸 기준 돌림(좌우 먼저, 그다음 위아래. 위를 보려면 X축으로 음의 각)을 머리의 부모 좌표로 옮겨 동작 자세 앞에 곱한다:
    // local' = parent⁻¹ · body · turn · body⁻¹ · parent · local
    euler.set(-gaze.pitch, gaze.yaw, 0, "YXZ");
    turn.setFromEuler(euler);
    bone.parent!.getWorldQuaternion(parentQ);
    turn.premultiply(bodyQ).multiply(bodyInv);
    bone.quaternion.premultiply(parentQ).premultiply(turn).premultiply(parentQ.invert());
  };

  return {
    group,
    model,
    mixer,
    gaze,
    update(delta, lookAt) {
      const bone = head as THREE.Bone | null;
      if (bone) bone.quaternion.copy(base);
      mixer.update(delta);
      if (!bone) return;
      base.copy(bone.quaternion);
      applyGaze(bone, delta, lookAt);
    },
    setOutline(outline) {
      uniforms.thickness.value = OUTLINE_THICKNESS * outline;
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      for (const m of toonMaterials) {
        const at = kit.toonMaterials.indexOf(m);
        if (at >= 0) kit.toonMaterials.splice(at, 1);
      }
      for (const m of owned) m.dispose();
    }
  };
}

/** 플레이어 묶음의 발 자리에 바라볼 높이를 더한 세계 좌표를 out에 채운다(없으면 null). */
export function playerLookPoint(player: THREE.Object3D | null | undefined, out: THREE.Vector3): THREE.Vector3 | null {
  if (!player) return null;
  player.getWorldPosition(out);
  out.y += NPC_GAZE.targetHeight;
  return out;
}
