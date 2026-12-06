import { useLoader } from "@react-three/fiber/native";
import { Component, Suspense, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { setClipWeight, shareClonedSkeletons } from "@/lib/lobby3d/model-animation";
import { PET_SCALE, petClipState, type PetSim } from "@/lib/lobby3d/pet";
import type { CharacterOutlineUniforms, ToonKit } from "./lobby3d-character";
import type * as WearablesModule from "./lobby3d-wearables";

// 라룹이 펫(플레이어를 따라다니는 작은 라룹이)의 3D 모델. 움직임은 PetSim(lib/lobby3d/pet)이 정하고, 여기서는 자세·자리만 맞춘다.
// 2026-11-11 측정에서 라룹이를 크게 그리면 초당 프레임이 떨어졌다. 펫은 작게 보이니 가볍게 그린다:
// - 쓰는 클립(idle·walk·앉기 셋·동작 넷)만 믹서에 올린다.
// - 몸 둘레 구(bounding sphere)를 미리 정해 화면 밖이면 그리지 않는다(플레이어는 늘 그린다).
// - 그림자는 플레이어 그림자와 같은 모양·재질을 작게 한 장 더 쓴다(새 그림·재질을 만들지 않는다).
// - 몸의 윤곽은 카툰 표면에서 함께 그린다. 두리번(머리 뼈 돌리기)·손에 드는 물건은 없다.
// 라룹이는 늘 고글을 쓴다(벗길 수 없다). 라룹이 몸에 맞춘 고글 모델을 머리 뼈에 붙인다(PetGoggles).

// eslint-disable-next-line @typescript-eslint/no-require-imports
export const PET_MODEL_ASSET = require("../../../assets/models/writeloop.glb") as string;

/** 펫 고글 외곽선의 기본 두께(모델 키 1 기준). */
export const PET_OUTLINE_THICKNESS = 0.026;
/** 말풍선 꼬리가 닿을 높이(바닥에서): 머리 꼭대기 조금 위. */
export const PET_BUBBLE_HEIGHT = PET_SCALE * 1.2;
/** 누르기 판정 통: 작은 펫을 손가락으로 누르기 쉽게 몸보다 넉넉하다. */
export const PET_HIT = { radius: 0.5, height: 1.1 } as const;
/** 쓰는 클립. 모델에 있는 나머지(책·의자·생각하기)는 펫이 하지 않는다. */
export const PET_CLIPS = ["idle", "walk", "sit_down", "sit_idle", "stand_up", "wave", "hop", "point", "look_around"] as const;
/** 그림자 크기(플레이어 그림자 판에 곱한다). */
const SHADOW_SCALE = { x: 0.62, z: 0.5 } as const;

export interface PetHandle {
  /** 자리·방향과 누르기 판정을 맡는 묶음. */
  group: THREE.Group;
  /** 펫 시뮬레이션 상태로 자세·자리를 맞춘다. */
  update(pet: PetSim, dt: number): void;
  /** 마을과 이웃집에서도 플레이어를 따라간다. 꾸미기·피팅 중에는 숨기고 믹서를 멈춘다. */
  setVisible(visible: boolean): void;
  /** 말풍선 꼬리가 닿을 월드 좌표(out을 채워 돌려준다). */
  bubblePoint(out: THREE.Vector3): THREE.Vector3;
}

interface PetProps {
  kit: ToonKit;
  outline: number;
  handleRef: MutableRefObject<PetHandle | null>;
  /** 플레이어 그림자 판(모양·재질을 함께 쓴다). 없으면 그림자를 그리지 않는다. */
  shadowSource?: THREE.Mesh | null;
  /** 그 자리 바닥 높이(칸, 마을 나무 다리 아치·부두 판). 주지 않으면 0. */
  groundLift?: (x: number, z: number) => number;
  onVisualReady?: (root: THREE.Object3D) => void;
}

/** 펫 모델을 불러와 장면에 붙인다. 다 불러올 때까지는 아무것도 그리지 않는다(Suspense). */
export function Pet({ kit, outline, handleRef, shadowSource = null, onVisualReady, groundLift }: PetProps) {
  const groundLiftRef = useRef(groundLift);
  groundLiftRef.current = groundLift;
  const gltf = useLoader(GLTFLoader, PET_MODEL_ASSET) as GLTF;
  const built = useMemo(() => {
    // useLoader가 주는 모델은 앱 전체가 함께 쓰므로 뼈대째 복제해서 고친다
    const model = cloneSkinned(gltf.scene);
    model.scale.setScalar(PET_SCALE);
    const group = new THREE.Group();
    group.name = "laroop-pet";
    // 첫 프레임에서 현재 PetSim 위치를 적용할 때 함께 보인다.
    group.visible = false;
    group.add(model);
    const uniforms: CharacterOutlineUniforms = { thickness: { value: PET_OUTLINE_THICKNESS }, scale: { value: PET_SCALE } };
    const outlineScale = { value: 1 };
    const shadeOutline: THREE.MeshToonMaterial["onBeforeCompile"] = (shader) => {
      shader.uniforms.petOutlineScale = outlineScale;
      shader.fragmentShader = "uniform float petOutlineScale;\n" + shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float facing = abs(dot(normal, geometryViewDir));
         float rim = smoothstep(0.0, 0.12, 0.22 * petOutlineScale - facing);
         outgoingLight *= 1.0 - 0.5 * rim;
         #include <opaque_fragment>`
      );
    };
    const materials: THREE.MeshToonMaterial[] = [];
    const skinned: THREE.SkinnedMesh[] = [];
    model.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
    });
    const skeletons = shareClonedSkeletons(skinned);
    // 몸 둘레 구(모델 단위: 키 1, 발바닥 원점). 앉기·폴짝 동작까지 들어가게 넉넉히 잡는다
    const bounds = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 0.9);
    for (const mesh of skinned) {
      const source = mesh.material as THREE.MeshStandardMaterial;
      const toon = new THREE.MeshToonMaterial({ map: source.map, side: THREE.DoubleSide });
      toon.onBeforeCompile = shadeOutline;
      mesh.material = toon;
      materials.push(toon);
      mesh.boundingSphere = bounds.clone();
      // 뼈대로 휘는 메시는 누르기 판정에 쓰지 않는다(아래 보이지 않는 통이 맡는다)
      mesh.raycast = () => {};
      if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
    }
    const hit = new THREE.Mesh(
      new THREE.CapsuleGeometry(PET_HIT.radius, PET_HIT.height - PET_HIT.radius * 2, 3, 10),
      new THREE.MeshBasicMaterial()
    );
    hit.visible = false;
    hit.position.y = PET_HIT.height / 2;
    hit.userData.isPet = true;
    group.add(hit);
    let shadow: THREE.Mesh | null = null;
    if (shadowSource) {
      shadow = new THREE.Mesh(shadowSource.geometry, shadowSource.material);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.008;
      shadow.scale.set(SHADOW_SCALE.x, SHADOW_SCALE.z, 1);
      shadow.raycast = () => {};
      group.add(shadow);
    }
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const name of PET_CLIPS) {
      const clip = gltf.animations.find((c) => c.name === name);
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      if (name !== "idle") action.setEffectiveTimeScale(0);
      setClipWeight(action, 0);
      actions.set(name, action);
    }
    // 처음 그리는 프레임부터 idle이다(쉬는 자세가 한 번 보이지 않게)
    setClipWeight(actions.get("idle"), 1);
    mixer.update(0);
    return { group, model, skeletons, body: skinned[0] ?? null, mixer, actions, materials, outlineScale, uniforms, hit };
  }, [gltf, shadowSource]);
  // 고글을 붙일 곳(펫 몸의 뼈대·외곽선·카툰 명암)
  const gogglesHost = useMemo<WearablesModule.WearHost | null>(
    () => (built.body ? { model: built.model, body: built.body, uniforms: built.uniforms, kit } : null),
    [built, kit]
  );

  useEffect(() => {
    built.outlineScale.value = outline;
    built.uniforms.thickness.value = PET_OUTLINE_THICKNESS * outline;
  }, [built, outline]);
  // 카툰 명암 단계를 방 가구·플레이어와 함께 따른다
  useEffect(() => {
    built.materials.forEach((m) => {
      m.gradientMap = kit.gradient;
      m.needsUpdate = true;
    });
    kit.toonMaterials.push(...built.materials);
    return () => {
      for (const m of built.materials) {
        const i = kit.toonMaterials.indexOf(m);
        if (i >= 0) kit.toonMaterials.splice(i, 1);
      }
    };
  }, [built, kit]);

  useEffect(() => {
    onVisualReady?.(built.group);
  }, [built, onVisualReady]);

  useEffect(() => {
    let stepPhase = 0;
    let activeShot: string | null = null;
    const idle = built.actions.get("idle");
    const walk = built.actions.get("walk");
    const handle: PetHandle = {
      group: built.group,
      update(pet, dt) {
        if (!built.group.visible) return;
        const state = petClipState({ speed: Math.hypot(pet.vx, pet.vz), posture: pet.posture, action: pet.action });
        const base = 1 - state.actionWeight;
        setClipWeight(idle, state.idleWeight * base);
        // 걷기는 이동 속도로 위상을 나아가게 해 발이 덜 미끄러진다(너무 빠르면 PET_MAX_PHASE_RATE에서 자른다)
        stepPhase = (stepPhase + state.walkPhaseRate * dt) % 1;
        if (walk) {
          setClipWeight(walk, state.walkWeight * base);
          if (walk.enabled) walk.time = stepPhase * walk.getClip().duration;
        }
        const shot = state.actionClip;
        if (activeShot && activeShot !== shot) setClipWeight(built.actions.get(activeShot), 0);
        activeShot = shot;
        if (shot) {
          const action = built.actions.get(shot);
          if (action) {
            setClipWeight(action, state.actionWeight);
            if (action.enabled) action.time = Math.min(state.actionTime, action.getClip().duration);
          }
        }
        built.mixer.update(dt);
        built.group.position.set(pet.x, groundLiftRef.current?.(pet.x, pet.z) ?? 0, pet.z);
        built.group.rotation.y = pet.heading;
      },
      setVisible(visible) {
        built.group.visible = visible;
      },
      bubblePoint(out) {
        return out.set(built.group.position.x, PET_BUBBLE_HEIGHT, built.group.position.z);
      }
    };
    handleRef.current = handle;
    return () => {
      // 다시 만들어질 때 새 손잡이가 먼저 들어올 수 있어, 자기가 넣은 손잡이일 때만 지운다
      if (handleRef.current === handle) handleRef.current = null;
      built.mixer.stopAllAction();
      built.skeletons.forEach((s) => s.dispose());
      built.materials.forEach((m) => m.dispose());
      built.hit.geometry.dispose();
      (built.hit.material as THREE.Material).dispose();
    };
  }, [built, handleRef]);

  // react-three-fiber의 three 객체 속성(object)이라 RN 린트 규칙이 모르는 속성으로 본다.
  return (
    <>
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={built.group} />
      {gogglesHost ? <PetGogglesLayer host={gogglesHost} onVisualReady={onVisualReady} /> : null}
    </>
  );
}

/** 늘 쓰는 고글. 착용 모듈은 플레이어처럼 그릴 때 불러오고, 고글을 읽지 못해도 펫은 그대로 그린다. */
function PetGogglesLayer({ host, onVisualReady }: { host: WearablesModule.WearHost; onVisualReady?: PetProps["onVisualReady"] }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require("./lobby3d-wearables") as typeof WearablesModule;
  return (
    <mod.WearablesErrorBoundary>
      <Suspense fallback={null}>
        <mod.PetGoggles host={host} onVisualReady={onVisualReady} />
      </Suspense>
    </mod.WearablesErrorBoundary>
  );
}

/** 펫 모델을 불러오지 못하면 펫 없이 로비를 그린다. 오류는 개발 콘솔에 남긴다. */
export class PetErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 라룹이 펫 모델을 불러오지 못했습니다", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
