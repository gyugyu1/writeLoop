import { useLoader } from "@react-three/fiber/native";
import { Component, Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { PLAYER_BUMP_ID, npcBumpFx } from "@/lib/lobby3d/npc-bump";
import { setClipWeight, shareClonedSkeletons } from "@/lib/lobby3d/model-animation";
import { characterClipState, plantedFoot, footstepGait, locomotionPhaseRate } from "@/lib/lobby3d/character-clips";
import { outlineAttributes, type OutlineAttributeChoice } from "@/lib/lobby3d/outline-attributes";
import { curvedModelViewGlsl } from "@/lib/lobby3d/world-curve-shader";
import { currentArea, doorwayPose, moveProfileFor, type LobbySim } from "@/lib/lobby3d/engine";
import { PLAYER_RATIO, PLAYER_SCALE } from "@/lib/lobby3d/player";
import { fillAppearance, skinToneColor, usePlayerAppearance, type AppearanceValue } from "@/lib/lobby3d/appearance";
import { NO_WEAR, shownLook, wearsAnything, type WearLook, type WearState } from "@/lib/lobby3d/wear";
import { createScalpTint, installScalpTint } from "@/lib/lobby3d/scalp-tint";
import {
  AppearanceParts,
  hasSkinMask,
  paintAppearanceBase,
  SKIN_TINT_MESHES,
  type AppearanceBase,
  type AppearanceHost
} from "./lobby3d-appearance";
import { createArmPush } from "./door-push-arm";
import type * as WearablesModule from "./lobby3d-wearables";

// 로비의 메인 플레이어 3D 모델(사람형. 라룹이 writeloop.glb는 영어 조언 캐릭터용으로 남겨 둔다).
// 모델은 키 1, 발바닥 원점, 앞쪽 +Z이고 동작 클립(라룹이와 같은 이름)을 담고 있다. 어떤 클립을 얼마나 섞을지는 character-clips가 정하고, 여기서는 그대로 재생한다.
// 메시는 몸·머리·코·눈·눈썹·입·머리카락과 기본 착장(흰 티셔츠·차콜 반바지·양말·운동화 두 짝)으로 나뉘어 있고 뼈대 하나를 함께 쓴다.
// 외모(피부색·머리색·부품)를 입히는 방법은 lobby3d-appearance에 있다.

/** 키 1인 모델을 키우는 배율(월드 키). */
export const MODEL_SCALE = PLAYER_SCALE;
const LINE = 0x3d1b0f;
/** 외곽선 껍질을 부풀리는 거리(키 1 기준). 설정의 외곽선 굵기 배율을 곱한다. */
export const OUTLINE_THICKNESS = 0.012;
const HAIR_OUTLINE_THICKNESS = 0.006;
/** 말풍선 꼬리가 닿을 높이(바닥에서): 서 있을 때 머리 꼭대기 바로 위(키의 1.13배, 라룹이 때와 같은 비율). 몸이 들리면 머리를 따라 올라간다. */
export const BUBBLE_HEIGHT = MODEL_SCALE * 1.13;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const MODEL_ASSET = require("../../../assets/models/player-human.glb");

export interface CharacterHandle {
  /** 누르기 판정과 위치·방향을 맡는 묶음. */
  group: THREE.Group;
  /** 매 프레임 시뮬레이션 상태로 자세를 맞춘다. 돌려준 값은 서 있을 때보다 몸이 들린 높이(칸)다(그림자 크기에 쓴다). */
  update(sim: LobbySim, dt: number, nowSec: number): number;
  /** 말풍선 꼬리가 닿을 월드 좌표. */
  bubblePoint(): THREE.Vector3;
}

/** 눕기에서 선 자세로 펴는 뼈(다리·팔). 상체·고개는 sleep 클립(숨쉬기·끄덕임)을 그대로 쓴다. */
const REST_POSE_BONES = ["leg_l", "leg_r", "shin_l", "shin_r", "foot_l", "foot_r", "arm_l", "arm_r", "forearm_l", "forearm_r"] as const;

/** 책장에서 꺼내 펼치는 책(칸). 덮은 책 폭·높이·두께(라룹이 때 크기를 키 비율로 줄인다). */
const BOOK = { width: 0.52 * PLAYER_RATIO, height: 0.62 * PLAYER_RATIO, thickness: 0.08 * PLAYER_RATIO };

/**
 * 손에 드는 책. 책등(세로축)을 가운데로 두 쪽이 펼쳐진다. 반환한 open(0 덮음 ~ 1 펼침)으로 두 쪽을 돌린다.
 * 재질은 카툰 명암을 따르도록 toonMaterials로 돌려준다.
 */
function makeBook(): { group: THREE.Group; setOpen: (open: number) => void; materials: THREE.MeshToonMaterial[]; dispose: () => void } {
  const group = new THREE.Group();
  const cover = new THREE.MeshToonMaterial({ color: 0xc0392b });
  const pages = new THREE.MeshToonMaterial({ color: 0xfff6e0 });
  const line = new THREE.MeshBasicMaterial({ color: LINE, side: THREE.BackSide });
  const half = BOOK.width / 2;
  const geometries: THREE.BufferGeometry[] = [];
  const halves = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    const coverGeo = new THREE.BoxGeometry(half, BOOK.height, 0.015);
    const pageGeo = new THREE.BoxGeometry(half * 0.94, BOOK.height * 0.94, BOOK.thickness / 2 - 0.015);
    geometries.push(coverGeo, pageGeo);
    const coverMesh = new THREE.Mesh(coverGeo, cover);
    coverMesh.position.set((side * half) / 2, 0, -0.0075);
    const outline = new THREE.Mesh(coverGeo, line);
    outline.position.copy(coverMesh.position);
    outline.scale.setScalar(1.12);
    const pageMesh = new THREE.Mesh(pageGeo, pages);
    pageMesh.position.set((side * half * 0.94) / 2, 0, (BOOK.thickness / 2 - 0.015) / 2);
    pivot.add(coverMesh, outline, pageMesh);
    group.add(pivot);
    return { pivot, side };
  });
  for (const o of [group, ...halves.map((h) => h.pivot)]) o.traverse((m) => ((m as THREE.Mesh).raycast = () => {}));
  return {
    group,
    // 덮으면 두 쪽이 책등을 축으로 앞(+z)으로 접혀 겹치고, 펼치면 나란히 앞을 본다
    setOpen(open) {
      for (const h of halves) h.pivot.rotation.y = -h.side * (Math.PI / 2) * (1 - open);
    },
    materials: [cover, pages],
    dispose() {
      geometries.forEach((g) => g.dispose());
      cover.dispose();
      pages.dispose();
      line.dispose();
    }
  };
}

/** 외곽선 굵기·배율(착용 아이템도 같은 값을 쓴다). */
export type CharacterOutlineUniforms = OutlineUniforms;

/**
 * 라룹이와 같은 갈색 외곽선 재질. 착용 아이템과 가구점 아서가 쓴다.
 * geometry를 주면 그 모델에 구워 넣은 외곽선 속성(_outline_normal·_outline_bias)을 쓰고, 주지 않거나 속성이 없으면 법선 방향으로 부풀린다.
 */
export function characterOutlineMaterial(uniforms: OutlineUniforms, geometry?: THREE.BufferGeometry): THREE.MeshBasicMaterial {
  return outlineMaterial(
    uniforms,
    outlineAttributes({ hasOutlineNormal: Boolean(geometry?.attributes._outline_normal), hasOutlineBias: Boolean(geometry?.attributes._outline_bias) })
  );
}

interface OutlineUniforms {
  thickness: { value: number };
  scale: { value: number };
}

/**
 * 외곽선 재질. 모델에 구워 넣은 방향(_outline_normal)으로 부풀리고, 구워 넣은 거리(_outline_bias)만큼 카메라에서 뒤로 민다.
 * 속성이 없는 모델이면 꼭짓점 법선과 고정 거리로 대신한다(outline-attributes).
 */
function outlineMaterial(uniforms: OutlineUniforms, choice: OutlineAttributeChoice): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ color: LINE, side: THREE.BackSide });
  const direction = choice.direction;
  const bias = choice.bias.source === "attribute" ? choice.bias.attribute : `${choice.bias.value.toFixed(4)}`;
  const declare =
    (direction === "_outline_normal" ? "attribute vec3 _outline_normal;\n" : "") +
    (choice.bias.source === "attribute" ? "attribute float _outline_bias;\n" : "");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.outlineThickness = uniforms.thickness;
    shader.uniforms.outlineScale = uniforms.scale;
    shader.vertexShader =
      "uniform float outlineThickness;\nuniform float outlineScale;\n" +
      declare +
      shader.vertexShader
        .replace("#include <beginnormal_vertex>", `vec3 objectNormal = ${direction};`)
        .replace("#include <begin_vertex>", `vec3 transformed = position + normalize(${direction}) * outlineThickness;`)
        .replace(
          "#include <project_vertex>",
          // 마을 야외의 둥근 지평선(world-curve-shader)도 몸과 같게 넣는다(외곽선이 몸에서 떠 보이지 않게)
          `vec4 mvPosition = vec4(transformed, 1.0);\n${curvedModelViewGlsl("mvPosition", "vec4(transformed, 1.0)")}\nmvPosition.z -= ${bias} * outlineScale;\ngl_Position = projectionMatrix * mvPosition;`
        );
  };
  // 고른 속성에 따라 셰이더가 달라지므로, 같은 재질로 묶어 컴파일하지 않게 구별한다.
  material.customProgramCacheKey = () => `writeloop-outline:${direction}:${bias}`;
  return material;
}

/** 방 가구와 함께 쓰는 카툰 명암. 명암 단계를 바꾸면 화면이 gradient를 새로 만들어 toonMaterials에 바꿔 끼운다. */
export interface ToonKit {
  gradient: THREE.Texture;
  toonMaterials: THREE.MeshToonMaterial[];
}

interface CharacterProps {
  kit: ToonKit;
  outline: number;
  handleRef: MutableRefObject<CharacterHandle | null>;
  /** 입은 착용 아이템(①의 부위 넷, 참·거짓). 없으면 아무것도 입지 않는다. */
  wear?: WearState;
  /** 부위 일곱마다 입은 아이템 종류(⑤). 주면 이 값으로 모델·색을 고르고, 없으면 wear의 넷을 기본 아이템으로 그린다. */
  look?: WearLook | null;
  /**
   * 외모(머리 모양·눈·코·피부색·머리색). 주지 않으면(undefined) 지금 플레이어 외모 저장소(usePlayerAppearance)를 따르고,
   * 저장소도 비었거나 null이면 기본 외모다. 미리보기처럼 고르는 중인 외모를 보일 때 준다.
   */
  appearance?: AppearanceValue | null;
  /** 걸으며 발을 디딜 때마다(걸음 위상 0·0.5) 부른다. gait는 걷기·달리기, loudness(0.5~1)는 움직이는 몫이다. */
  onFootstep?: (gait: "walk" | "run", loudness: number, foot: THREE.Object3D | undefined) => void;
  /** 그 자리 바닥 높이(칸, 마을 나무 다리 아치·부두 판). 주지 않으면 0. */
  groundLift?: (x: number, z: number) => number;
}

/** 모델을 불러와 장면에 붙인다. 다 불러올 때까지는 아무것도 그리지 않는다(Suspense). */
export function Character({ kit, outline, handleRef, wear = NO_WEAR, look = null, appearance, onFootstep, groundLift }: CharacterProps) {
  // 발 디딤 알림은 렌더마다 바뀔 수 있어, 손잡이를 다시 만들지 않게 ref로 읽는다
  const footstepRef = useRef(onFootstep);
  footstepRef.current = onFootstep;
  const groundLiftRef = useRef(groundLift);
  groundLiftRef.current = groundLift;
  // 모델 자산은 require로 받은 번들 자산 번호다. R3F 네이티브가 expo-asset으로 파일을 찾아 읽는다.
  const gltf = useLoader(GLTFLoader, MODEL_ASSET as string) as GLTF;
  const built = useMemo(() => {
    // useLoader는 불러온 모델을 앱 전체에서 한 번만 두고 다시 열 때도 같은 것을 준다. 고치기 전에 뼈대째 복제한다
    // (그대로 고치면 로비를 다시 열 때 앞서 붙인 외곽선 껍질까지 다시 바뀐다).
    const model = cloneSkinned(gltf.scene);
    const group = new THREE.Group();
    const lift = new THREE.Group();
    group.add(lift);
    lift.add(model);
    model.scale.setScalar(MODEL_SCALE);
    const uniforms: OutlineUniforms = { thickness: { value: OUTLINE_THICKNESS }, scale: { value: MODEL_SCALE } };
    const shellMaterials: THREE.Material[] = [];
    const materials: THREE.MeshToonMaterial[] = [];
    // 이 복제본만 가진 기하(피부색을 칠하는 눈·입). 버릴 때 함께 버린다
    const ownGeometries: THREE.BufferGeometry[] = [];
    const skinned: THREE.SkinnedMesh[] = [];
    model.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
    });
    const skeletons = shareClonedSkeletons(skinned);
    // 기본 착장 메시(이름 → 메시와 외곽선 껍질). 옷의 hide가 이 이름으로 숨긴다
    const baseMeshes = new Map<string, THREE.Object3D[]>();
    // 몸의 외곽선 껍질
    for (const mesh of skinned) {
      const source = mesh.material as THREE.MeshStandardMaterial;
      // 피부색을 정점 색으로 칠하는 눈·입은 기하를 복제본마다 따로 둔다(불러온 기하는 다른 복제본과 함께 쓴다)
      if (hasSkinMask(mesh.geometry)) {
        mesh.geometry = mesh.geometry.clone();
        ownGeometries.push(mesh.geometry);
      }
      // 면이 접혀 겹친 자리(소매·옷깃)에서 몇 장이 뒤를 보여 틈이 생긴다. 닫힌 몸이라 양면으로 그려도 뒷면은 가려진다.
      // 원래 재질은 다른 복제본과 함께 쓰므로 지우지 않는다. 재질 색은 피부 재질의 피부색(기본 #EFBA99)이고, 나머지는 흰색이다.
      const toon = new THREE.MeshToonMaterial({
        map: source.map,
        color: source.color,
        vertexColors: Boolean(mesh.geometry.attributes.color),
        side: THREE.DoubleSide
      });
      mesh.material = toon;
      materials.push(toon);
      mesh.frustumCulled = false;
      // 뼈대로 휘는 메시를 누르기 판정에 쓰면 three가 꼭짓점마다 휜 자리를 다시 계산해, 끄는 동안(초당 120번) 앱이 멈춘다.
      // 판정은 아래의 보이지 않는 통이 맡는다.
      mesh.raycast = () => {};
      // 법선이 없는 모델이면 불러올 때 계산한다(명암과, 외곽선 속성이 없을 때의 부풀리는 방향에 쓴다).
      if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
      const choice = outlineAttributes({
        hasOutlineNormal: Boolean(mesh.geometry.attributes._outline_normal),
        hasOutlineBias: Boolean(mesh.geometry.attributes._outline_bias)
      });
      const shellMaterial = outlineMaterial(uniforms, choice);
      shellMaterials.push(shellMaterial);
      const shell = new THREE.SkinnedMesh(mesh.geometry, shellMaterial);
      shell.bind(mesh.skeleton, mesh.bindMatrix);
      shell.morphTargetInfluences = mesh.morphTargetInfluences;
      shell.frustumCulled = false;
      shell.raycast = () => {};
      mesh.parent?.add(shell);
      if (mesh.name) baseMeshes.set(mesh.name, [mesh, shell]);
    }
    // 외모: 피부색을 곱하는 재질(몸·머리·기본 코), 피부 자리를 칠하는 눈·입
    const toonOf = (name: string) => baseMeshes.get(name)?.[0] as THREE.Mesh | undefined;
    const appearanceBase: AppearanceBase = {
      skinMaterials: SKIN_TINT_MESHES.flatMap((name) => {
        const material = toonOf(name)?.material;
        return material instanceof THREE.MeshToonMaterial ? [material] : [];
      }),
      skinMasks: skinned.map((m) => m.geometry).filter(hasSkinMask)
    };
    // 모자용 헤어가 붙은 동안 모자 아래 뒤통수를 머리색으로 칠한다(이 복제본의 head_skin 재질만 바꾼다)
    const scalp = createScalpTint();
    const headSkin = toonOf("head_skin") as THREE.SkinnedMesh | undefined;
    if (headSkin?.material instanceof THREE.MeshToonMaterial) {
      const bones = headSkin.skeleton?.bones ?? [];
      const earBone = (name: string) => bones.findIndex((bone) => bone.name === name);
      installScalpTint(headSkin.material, scalp, [earBone("ear_l"), earBone("ear_r")]);
    }
    // 누르기 판정용 보이지 않는 통. 플레이어와 함께 움직이고 돈다. 폭은 머리 폭(귀 포함 키의 약 62%),
    // 높이는 점프로 몸이 들려도 머리까지 들게 키의 1.2배다. (Raycaster는 보이지 않는 물체도 맞힌다.)
    const hitRadius = MODEL_SCALE * 0.31;
    const hitHeight = MODEL_SCALE * 1.2;
    const hit = new THREE.Mesh(new THREE.CapsuleGeometry(hitRadius, hitHeight - hitRadius * 2, 4, 12), new THREE.MeshBasicMaterial());
    hit.visible = false;
    hit.position.y = hitHeight / 2;
    hit.userData.isCharacter = true;
    group.add(hit);
    const mixer = new THREE.AnimationMixer(model);
    const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
    const actions = new Map<string, THREE.AnimationAction>();
    const blend = (name: string, weight: number) => {
      let action = actions.get(name);
      if (!action && weight > 0) {
        const clip = clips.get(name);
        if (!clip) return;
        action = mixer.clipAction(clip);
        if (name !== "idle") action.setEffectiveTimeScale(0);
        actions.set(name, action);
      }
      setClipWeight(action, weight);
      return action;
    };
    // 처음 그리는 프레임부터 팔을 내린 idle이다(모델의 쉬는 자세는 T포즈라, 클립을 섞기 전에 그리면 팔을 벌린 모습이 한 번 보인다)
    blend("idle", 1);
    mixer.update(0);
    const head = model.getObjectByName("head") ?? null;
    const hips = model.getObjectByName("hips") ?? null;
    const handR = model.getObjectByName("hand_r") ?? null;
    const handL = model.getObjectByName("hand_l") ?? null;
    // 책장에서 꺼내는 책. 몸이 아니라 위치·방향 묶음(group)에 붙여 손 사이에 둔다
    const book = makeBook();
    book.group.visible = false;
    group.add(book.group);
    materials.push(...book.materials);
    // 외모 부품 중 모프 순서가 기본 메시와 다른 것이 동작을 섞은 뒤 모프 값을 옮겨 적는 함수
    const morphSyncs = new Set<() => void>();
    return {
      group,
      lift,
      model,
      mixer,
      actions,
      blend,
      materials,
      appearanceBase,
      scalp,
      hairUniforms: { thickness: { value: HAIR_OUTLINE_THICKNESS }, scale: uniforms.scale },
      skeletons,
      ownGeometries,
      shellMaterials,
      uniforms,
      head,
      feet: { left: model.getObjectByName("foot_l"), right: model.getObjectByName("foot_r") },
      hips,
      hit,
      handR,
      handL,
      book,
      body: skinned.find((mesh) => mesh.name === "body_skin") ?? skinned[0] ?? null,
      baseMeshes,
      morphSyncs
    };
  }, [gltf]);

  // 카툰 명암 단계·외곽선 굵기 설정을 따른다.
  useEffect(() => {
    built.uniforms.thickness.value = OUTLINE_THICKNESS * outline;
    built.hairUniforms.thickness.value = HAIR_OUTLINE_THICKNESS * outline;
  }, [built, outline]);
  // 모델 재질도 명암 목록에 넣어, 지금 명암 단계를 바로 쓰고 나중에 바꿀 때도 함께 바뀌게 한다.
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
    const look = { yaw: 0, target: 0, next: 4 };
    const upInParent = new THREE.Vector3();
    const parentQuat = new THREE.Quaternion();
    const yawQuat = new THREE.Quaternion();
    // 지난 프레임에 머리에 더 곱한 두리번 회전. 섞은 값이 바뀌지 않은 프레임에는 클립이 머리를 다시 쓰지 않아,
    // 되돌리지 않으면 회전이 쌓인다.
    const appliedYaw = new THREE.Quaternion();
    const headWorld = new THREE.Vector3();
    const hipsWorld = new THREE.Vector3();
    const handRLocal = new THREE.Vector3();
    const handLLocal = new THREE.Vector3();
    const handMid = new THREE.Vector3();
    const bookAt = new THREE.Vector3();
    let activeOneShot: string | null = null;
    // 눕기: 다리·팔을 선 자세로 펴는 뼈와 그 선 자세 값(아래에서 잰다), 지난 프레임에 펴기 전 값.
    // 섞은 값이 바뀌지 않은 프레임에는 믹서가 뼈를 다시 쓰지 않으므로, 펴기 전 값으로 되돌린 뒤 믹서를 돌린다(머리 두리번과 같은 방식)
    const restBones = REST_POSE_BONES.map((name) => built.model.getObjectByName(name)).filter((b): b is THREE.Object3D => Boolean(b));
    const restQuats = restBones.map(() => new THREE.Quaternion());
    const savedQuats = restBones.map(() => new THREE.Quaternion());
    const restHips = new THREE.Vector3();
    const savedHips = new THREE.Vector3();
    let restApplied = false;
    // 걷기·달리기·빠른 달리기가 함께 쓰는 걸음 위상(한 바퀴 = 1). 셋 다 왼발 디딤이 0이다
    let stepPhase = 0;
    // 마을 건물 문을 밀어 열 때 오른팔을 앞으로 뻗는다(머리 두리번처럼 클립 위에 더 돌리고 다음 프레임 처음에 되돌린다)
    const armPush = createArmPush(built.group, built.model.getObjectByName("arm_r") ?? null, built.model.getObjectByName("forearm_r") ?? null);
    let liftSquashed = false;
    const handle: CharacterHandle = {
      group: built.group,
      update(sim, dt, nowSec) {
        if (built.head) built.head.quaternion.premultiply(appliedYaw.invert());
        appliedYaw.identity();
        armPush.undo();
        if (restApplied) {
          restBones.forEach((bone, i) => bone.quaternion.copy(savedQuats[i]));
          if (built.hips) built.hips.position.copy(savedHips);
          restApplied = false;
        }
        const speed = Math.hypot(sim.vx, sim.vz);
        const furniture = sim.furnitureUse;
        const state = characterClipState({ speed, speedScale: moveProfileFor(currentArea()).speedScale, action: sim.action, posture: sim.posture, scene: sim.scene, furniture });
        const base = 1 - state.actionWeight;
        built.blend("idle", state.idleWeight * base);
        // 세 이동 클립은 같은 위상에서 꺼내, 섞이는 동안 다리·팔이 엇갈리지 않게 한다.
        // 위상은 이동 거리만큼 나아가 발이 미끄러지지 않는다(한 클립만 쓸 때는 walkTimeScale 등 배속으로 트는 것과 같다).
        const prevPhase = stepPhase;
        stepPhase = (stepPhase + locomotionPhaseRate(speed, state) * dt) % 1;
        const moves: [string, number][] = [
          ["walk", state.walkWeight],
          ["run", state.runWeight],
          ["sprint", state.sprintWeight]
        ];
        for (const [name, weight] of moves) {
          const move = built.blend(name, weight * base);
          if (move?.enabled) move.time = stepPhase * move.getClip().duration;
        }
        // 한 번 하는 동작은 시뮬레이션의 지난 시간에 맞춰 클립 시간을 직접 둔다.
        const shot = state.actionClip;
        if (activeOneShot && activeOneShot !== shot) built.blend(activeOneShot, 0);
        activeOneShot = shot;
        if (shot) {
          const action = built.blend(shot, state.actionWeight);
          if (action?.enabled) action.time = Math.min(state.actionTime, action.getClip().duration);
        }
        built.mixer.update(dt);
        for (const sync of built.morphSyncs) sync();
        // 눕기: sleep 클립(앉아 조는 자세) 위에 다리·팔을 선 자세로 펴서 반듯이 누운 모습으로 만든다
        if (state.restPose > 0) {
          restBones.forEach((bone, i) => {
            savedQuats[i].copy(bone.quaternion);
            bone.quaternion.slerp(restQuats[i], state.restPose);
          });
          if (built.hips) {
            savedHips.copy(built.hips.position);
            built.hips.position.lerp(restHips, state.restPose);
          }
          restApplied = true;
        }

        // 가만히 있을 때 가끔 고개를 돌린다(도형 캐릭터와 같은 규칙). 클립 위에 머리 뼈를 더 돌린다.
        const idle = state.idleWeight > 0.95 && !sim.action && (!furniture || furniture.phase === "approach");
        if (idle && nowSec > look.next) {
          look.target = (sim.nextRandom() - 0.5) * 1.1;
          look.next = nowSec + 3 + sim.nextRandom() * 4;
        }
        if (!idle) look.target = 0;
        look.yaw += (look.target - look.yaw) * Math.min(1, dt * 4);
        if (built.head?.parent && Math.abs(look.yaw) > 1e-4) {
          built.head.parent.updateWorldMatrix(true, false);
          built.head.parent.getWorldQuaternion(parentQuat);
          upInParent.set(0, 1, 0).applyQuaternion(parentQuat.invert());
          yawQuat.setFromAxisAngle(upInParent, look.yaw);
          built.head.quaternion.premultiply(yawQuat);
          appliedYaw.copy(yawQuat);
        }

        built.group.position.set(sim.x, groundLiftRef.current?.(sim.x, sim.z) ?? 0, sim.z);
        built.group.rotation.y = sim.heading + state.spinAngle;
        if (sim.doorway) {
          // 문 밀기(팔 뻗기)와 이웃 집 노크(아래팔을 접고 똑똑)를 같은 팔 회전으로 그린다
          const door = doorwayPose(sim.doorway, nowSec * 1000);
          armPush.apply(door.reach, door.knock);
        }
        // 의자에 올라앉으면 몸 전체를 의자 높이로 올린다(방 가구 눕기·앉기는 매트리스·둥근 의자 높이)
        built.lift.position.y = state.spinLift + sim.sceneLift() + sim.furnitureLift();
        // 눕기: 발을 축으로 몸을 뒤로 눕힌다(머리는 침대 머리맡, 얼굴은 위)
        built.lift.rotation.x = -(Math.PI / 2) * sim.furnitureTilt();
        // NPC와 부딪히면 통통 움찔한다(납작했다 늘었다, 뒤로 살짝 물러났다 돌아온다). 동작 줄이기면 하지 않는다
        const squash = sim.reduceMotion ? null : npcBumpFx.squash(PLAYER_BUMP_ID, nowSec * 1000);
        if (squash) {
          const yaw = built.group.rotation.y;
          const c = Math.cos(yaw);
          const sn = Math.sin(yaw);
          built.lift.scale.set(squash.sxz, squash.sy, squash.sxz);
          built.lift.position.x = squash.ox * c - squash.oz * sn;
          built.lift.position.z = squash.ox * sn + squash.oz * c;
          liftSquashed = true;
        } else if (liftSquashed) {
          built.lift.scale.set(1, 1, 1);
          built.lift.position.x = 0;
          built.lift.position.z = 0;
          liftSquashed = false;
        }
        const foot = plantedFoot(prevPhase, stepPhase);
        if (foot) {
          const gait = footstepGait(state);
          if (gait) footstepRef.current?.(gait, (state.walkWeight + state.runWeight + state.sprintWeight) * base, built.feet[foot]);
        }

        // 손에 든 책: 오른손에서 두 손 사이로 옮겨 가고, 앞으로 기울여 펼친다
        const book = sim.sceneBook();
        built.book.group.visible = book.visible && Boolean(built.handR && built.handL);
        if (built.book.group.visible && built.handR && built.handL) {
          built.group.updateMatrixWorld(true);
          built.group.worldToLocal(built.handR.getWorldPosition(handRLocal));
          built.group.worldToLocal(built.handL.getWorldPosition(handLLocal));
          bookAt.copy(handRLocal).lerp(handMid.copy(handRLocal).add(handLLocal).multiplyScalar(0.5), book.hold);
          // 머리가 커서 위에서 보는 카메라에 가리지 않게 배 앞으로 내밀고, 펼친 면이 위(카메라 쪽)를 보게 뒤로 눕힌다(라룹이 때 거리를 키 비율로)
          built.book.group.position.set(
            bookAt.x,
            bookAt.y + 0.3 * PLAYER_RATIO * book.hold,
            bookAt.z + (0.55 * book.hold + 0.08) * PLAYER_RATIO
          );
          built.book.group.rotation.set(-1.15 * book.hold, 0, 0);
          built.book.setOpen(book.open);
        }
        if (!built.hips) return state.spinLift;
        built.hips.getWorldPosition(hipsWorld);
        return Math.max(0, hipsWorld.y - hipsRestY);
      },
      bubblePoint() {
        if (!built.head) return new THREE.Vector3(built.group.position.x, BUBBLE_HEIGHT, built.group.position.z);
        built.head.getWorldPosition(headWorld);
        // 누워 있으면 머리(베개) 위에 띄운다
        if (built.lift.rotation.x !== 0) return new THREE.Vector3(headWorld.x, headWorld.y + headToBubble * 0.6, headWorld.z);
        return new THREE.Vector3(built.group.position.x, headWorld.y + headToBubble, built.group.position.z);
      }
    };
    // 서 있는 자세의 머리 높이를 재어, 말풍선이 도형 캐릭터 때와 같은 높이에 오게 한다.
    built.blend("idle", 1);
    built.mixer.update(0);
    built.group.updateMatrixWorld(true);
    const headToBubble = built.head ? BUBBLE_HEIGHT - built.head.getWorldPosition(new THREE.Vector3()).y : 0;
    // 눕기에 펼 선 자세(idle 첫 프레임) 값
    restBones.forEach((bone, i) => restQuats[i].copy(bone.quaternion));
    if (built.hips) restHips.copy(built.hips.position);
    const hipsRestY = built.hips ? built.hips.getWorldPosition(new THREE.Vector3()).y : 0;
    handleRef.current = handle;
    return () => {
      // 다시 만들어질 때 새 라룹이가 먼저 넣고 옛 것의 정리가 뒤에 돌 수 있어, 자기가 넣은 손잡이일 때만 지운다
      if (handleRef.current === handle) handleRef.current = null;
      built.mixer.stopAllAction();
      built.mixer.uncacheRoot(built.model);
      built.actions.clear();
      built.skeletons.forEach((s) => s.dispose());
      built.materials.forEach((m) => m.dispose());
      built.shellMaterials.forEach((m) => m.dispose());
      built.hit.geometry.dispose();
      (built.hit.material as THREE.Material).dispose();
      built.book.dispose();
      built.ownGeometries.forEach((g) => g.dispose());
    };
  }, [built, handleRef]);

  // 외모: 피부색·머리색은 재질 값만 바꾸고, 부품은 AppearanceParts가 붙인다
  const storedAppearance = usePlayerAppearance();
  const filled = fillAppearance(appearance === undefined ? storedAppearance : appearance);
  const appearanceKey = Object.values(filled).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shownAppearance = useMemo(() => filled, [appearanceKey]);
  const skinColor = skinToneColor(shownAppearance.skin);
  useEffect(() => {
    paintAppearanceBase(built.appearanceBase, skinColor);
  }, [built, skinColor]);
  const appearanceHost = useMemo<AppearanceHost | null>(
    () =>
      built.body
        ? {
            body: built.body,
            kit,
            baseMeshes: built.baseMeshes,
            outline: (geometry) => characterOutlineMaterial(built.hairUniforms, geometry),
            morphSyncs: built.morphSyncs,
            scalp: built.scalp
          }
        : null,
    [built, kit]
  );

  // 착용 아이템(라룹이 고글 포함): 한 번이라도 입으면 착용 모듈을 불러와 붙인다(벗어도 붙인 채 숨긴다).
  // 입은 것을 모르면(look 없음) 고글을 쓴 모습이라 처음부터 붙인다
  const [wearHost, setWearHost] = useState<WearablesModule.WearHost | null>(null);
  const [mountedHat, setMountedHat] = useState<string | null>(null);
  const hatOn = mountedHat !== null && mountedHat === shownLook(wear, look).hat && wearHost?.body === built.body;
  // 배치를 다시 지어 명암 목록(kit)이 새로 생기면, 착용 재질도 새 목록에 넣도록 다시 붙인다
  useEffect(() => {
    if (!built.body) return;
    if (wearHost ? wearHost.kit === kit && wearHost.body === built.body : !wearsAnything(wear, look)) return;
    setWearHost({ model: built.model, body: built.body, uniforms: built.uniforms, kit, baseMeshes: built.baseMeshes, onHatMounted: setMountedHat });
  }, [built, kit, wear, look, wearHost]);

  return (
    <>
      {/* react-three-fiber의 three 객체 속성(object)이라 RN 린트 규칙이 모르는 속성으로 본다. */}
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={built.group} />
      {appearanceHost ? <AppearanceParts host={appearanceHost} appearance={shownAppearance} hatOn={hatOn} /> : null}
      {wearHost ? <WearLayer host={wearHost} wear={wear} look={look} /> : null}
    </>
  );
}

/** 착용 모듈(착용 모델·도형 도구)은 처음 입을 때 불러온다. */
function WearLayer({ host, wear, look }: { host: WearablesModule.WearHost; wear: WearState; look: WearLook | null }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require("./lobby3d-wearables") as typeof WearablesModule;
  return (
    <mod.WearablesErrorBoundary>
      <Suspense fallback={null}>
        <mod.Wearables host={host} wear={wear} look={look} />
      </Suspense>
    </mod.WearablesErrorBoundary>
  );
}

/** 모델을 불러오지 못하면 캐릭터 없이 방만 보이게 한다. 오류는 개발 콘솔에 남긴다. */
export class CharacterErrorBoundary extends Component<{ children: ReactNode; onFailed?: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 플레이어 모델을 불러오지 못했습니다", error);
    this.props.onFailed?.();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
