import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ToonKit } from "./lobby3d-character";
import { NEIGHBOR_GREET_OPEN_S } from "@/lib/lobby3d/neighbor-house";
import { npcBumpFx } from "@/lib/lobby3d/npc-bump";
import { buildBumpEmote, type BuiltBumpEmote } from "./npc-bump-emote";
import { POSE_BONES, moodPose, type PoseBone, type PoseLayer } from "./lobby3d-npc-pose";
import type { NpcRelationshipTone } from "@/lib/types";

// 주민과 가게 NPC는 라룹이와 같은 카툰 명암을 쓰고 모델에 든 Idle을 되풀이한다.
// 시선: Idle 위에 매 프레임 머리 뼈를 플레이어(라룹이) 쪽으로 돌린다(좌우·위아래 제한, 감쇠. 뒤쪽이거나 멀면 정면으로 천천히 돌아온다).
// 한 번 하는 동작: 인사(Greet, 부르는 쪽이 정한 때)와 딴짓(Fidget, 모델에 있으면 Idle 중 무작위 간격). Idle에서 섞어 들어가고 끝나면 Idle로 섞어 돌아간다.
// 걷기(Walk, 마을 산책 이웃): Idle과 함께 늘 돌고 무게만 섞는다(setWalking). 몸 방향은 산책 행동 규칙이 정한 값을 그대로 쓴다(steer).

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

/** 냉랭(-2) 시선 회피 각도(라디안): 플레이어 반대쪽 좌우 25~35°, 아래 8~12°(대화 중에는 각도 완화). */
export const NPC_GAZE_AVERT = {
  /** 평소 근접 시 좌우 회피 각도(30°). */
  yaw: 30 * DEG,
  /** 평소 근접 시 아래로 떨어뜨리는 각도(10°). */
  pitchDown: 10 * DEG,
  /** 대화창이 열려 직접 마주 볼 때 완화된 좌우 회피 각도(14°). */
  dialogueYaw: 14 * DEG,
  /** 대화창이 열려 직접 마주 볼 때 완화된 아래 회피 각도(6°). */
  dialoguePitchDown: 6 * DEG
} as const;

/** 표정 모프(expr_happy·expr_reserved·expr_distant) 레이어링 수치. */
export const NPC_EXPRESSION = {
  /** 표정 모프·감정 자세 가중치가 목표값으로 다가가는 지수 감쇠 빠르기(1/초). */
  rate: 7,
  /** 즐거운 반응(Greet·Surprised·선물·화해 등) 뒤 happy 표정을 유지하는 기본 시간(초). */
  happyHold: 2.2,
  /** mouth_open 가중치가 클 때 입 간섭을 줄이는 감쇠 계수(1 - mouthAttenuation * mouthOpen). */
  mouthAttenuation: 0.5
} as const;

/** 현재 NPC의 표정·감정 상태. */
export type NpcExpressionMood = "neutral" | "happy" | "reserved" | "distant";

/** update 호출 시 바라보는 대상 구분(기본 "player": 플레이어 기준 냉랭 시선 회피 적용, "other": 다른 이웃). */
export interface NpcUpdateOptions {
  target?: "player" | "other";
}

/** 한 번 하는 동작(인사·딴짓)의 섞기 시간(초)과 딴짓 간격(초). */
export const NPC_MOTION = {
  /** 인사: Idle에서 섞어 들어가는 시간과, 끝에 Idle로 섞어 돌아가는 시간. */
  greetIn: 0.25,
  greetOut: 0.3,
  /** 딴짓: 섞어 들어가고 돌아가는 시간. */
  fidgetIn: 0.3,
  fidgetOut: 0.3,
  /** 딴짓 간격: Idle로 서 있는 시간이 이 사이의 무작위 값만큼 지나면 한 번 한다. */
  fidgetMinGap: 8,
  fidgetMaxGap: 15,
  /** 걷기(Walk)와 서 있기(Idle) 사이를 섞는 시간(초). 마을 산책 이웃이 멈추고 걷기 시작할 때 미끄러지듯 넘어간다. */
  walkBlend: 0.25
} as const;

/**
 * 대화 중 몸 돌리기: 대화를 시작하면 몸 전체(묶음의 방향)를 플레이어 쪽으로 돌리고, 마치면 원래 서 있던 방향(NpcStand)으로 돌아온다.
 * rate는 1초에 남은 각도 차이를 줄이는 비율의 지수다(시선과 같은 감쇠).
 */
export const NPC_TURN = {
  rate: 5,
  /** 남은 각도가 이보다 작으면 다 돈 것으로 보고 맞춘다(라디안). */
  settle: 0.002
} as const;

/** 각도 current에서 goal로 delta초만큼 가장 짧은 쪽으로 감쇠해 돈다(rate는 NPC_TURN.rate). */
export function turnToward(current: number, goal: number, delta: number, rate: number = NPC_TURN.rate): number {
  const twoPi = Math.PI * 2;
  const diff = ((((goal - current + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  if (Math.abs(diff) <= NPC_TURN.settle) return current + diff;
  return current + diff * (1 - Math.exp(-rate * Math.max(0, delta)));
}

// 이웃 인사 뒤 대화창을 여는 때(초). three를 읽지 않는 화면(마을 산책 대화)도 쓰므로 neighbor-house에 둔다
export { NEIGHBOR_GREET_OPEN_S };

/** 이웃 인사 중 대화창을 열 때인지. opened는 이번 인사에서 이미 열었는지, wasGreeting은 앞 프레임에 인사 중이었는지. */
export function neighborGreetOpenNow(motion: NpcMotion, motionTime: number, wasGreeting: boolean, opened: boolean): boolean {
  if (opened) return false;
  if (motion === "greet") return motionTime >= NEIGHBOR_GREET_OPEN_S;
  // 인사가 (클립이 짧아) 그 전에 끝났어도 연다
  return wasGreeting;
}

/** 지금 하는 동작: 서 있기(Idle), 걷기(Walk, 마을 산책), 인사, 딴짓, 대화 반응. */
export type NpcMotion = "idle" | "walk" | "greet" | "fidget" | "Talk" | "Surprised";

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

/**
 * 냉랭(-2) 관계일 때의 시선 회피 목표를 정한다.
 * 플레이어가 시야(maxDistance·behindYaw) 안에 들어오면 플레이어를 보지 않고 반대쪽 좌우 ±30°(대화 중 ±14°),
 * 아래 10°(대화 중 6°)로 시선을 피한다. 멀거나 뒤쪽이면 정면(0, 0)으로 돌아온다.
 */
export function avertGazeGoal(dx: number, dy: number, dz: number, out: GazeAngles, inDialogue = false): GazeAngles {
  const ground = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  if (ground > NPC_GAZE.maxDistance || ground < 1e-4 || Math.abs(yaw) > NPC_GAZE.behindYaw) {
    out.yaw = 0;
    out.pitch = 0;
    out.tracking = false;
    return out;
  }
  const side = yaw >= 0 ? -1 : 1;
  out.yaw = side * (inDialogue ? NPC_GAZE_AVERT.dialogueYaw : NPC_GAZE_AVERT.yaw);
  out.pitch = -(inDialogue ? NPC_GAZE_AVERT.dialoguePitchDown : NPC_GAZE_AVERT.pitchDown);
  out.tracking = true;
  return out;
}

/** 뼈대 치수와 뼈(이름으로). 다섯 이웃 GLB의 18본 계층(hips·spine·head·leg_*·shin_*·arm_*·forearm_*·hand_*). 없는 뼈는 빠진다. */
export interface NpcRig {
  bones: Partial<Record<PoseBone, THREE.Bone>>;
  /** 서 있을 때 엉덩이 관절 높이(m). */
  hipsHeight: number;
  /** 허벅지 길이(엉덩이 관절~무릎, m). */
  thighLength: number;
  /** 서 있을 때 모델 꼭대기 높이(귀 포함, m). */
  height: number;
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
  /** 동작 줄이기: 켜면 딴짓을 시작하지 않고 인사를 받지 않는다(하던 동작은 끝까지 하고 Idle로 돌아간다). */
  reduceMotion: boolean;
  /** 처음 서 있던 몸 방향(NpcStand의 heading). 대화가 끝나면 이 방향으로 돌아온다. */
  readonly baseHeading: number;
  /** 몸이 볼 곳(세계 바닥 좌표). 주면 그 쪽으로, null이면 처음 방향(baseHeading)으로 부드럽게 돈다(update에서 돈다). */
  faceToward(target: { x: number; z: number } | null): void;
  /** 몸이 아직 돌고 있는지(목표 방향과 다르면 true). */
  turning(): boolean;
  /**
   * 몸 방향을 바로 정한다(마을 산책: 행동 규칙이 이미 부드럽게 돌린 방향). 이 방향이 다음 목표가 되어 update가 되돌리지 않는다.
   */
  steer(heading: number): void;
  /** 모델에 걷기(Walk) 클립이 있는지. */
  readonly canWalk: boolean;
  /** 걷기를 켜고 끈다(Idle과 walkBlend초 동안 섞는다). timeScale은 걷는 빠르기에 맞춘 재생 빠르기. 걷는 동안에는 딴짓을 저절로 하지 않는다. */
  setWalking(walking: boolean, timeScale?: number): void;
  /** 딴짓(Fidget)을 한 번 한다(마을 산책 행동 규칙이 정한 때). 클립이 없거나 이미 하는 중이거나 동작 줄이기면 false. */
  fidget(): boolean;
  /** 지금 하는 동작. */
  motion(): NpcMotion;
  /** 지금 동작을 시작하고 지난 시간(초). 서 있을 때는 0. */
  motionTime(): number;
  /** 인사(Greet)를 한 번 한다. 딴짓 중이면 인사가 이긴다(딴짓을 섞어 내린다). 이미 인사 중이거나, 클립이 없거나, 동작 줄이기면 하지 않고 false. */
  greet(): boolean;
  react(clip: "Talk" | "Surprised"): boolean;
  /** 관계 톤("reserved"·"distant"·null)을 지정한다. 서운/냉랭 톤은 happy보다 항상 우선한다. */
  setRelationshipTone(tone: NpcRelationshipTone | null): void;
  /** 평소 관계(null)일 때 잠시 즐거운 표정·자세(expr_happy)를 표현한 뒤 평소로 복귀한다. */
  pulseHappy(duration?: number): void;
  /** 대화창이 열려 플레이어와 직접 마주 보고 있는지(냉랭 시선 회피 각도 완화에 사용). */
  setInDialogue(inDialogue: boolean): void;
  /** 현재 활성 감정 상태(표정·절차 자세 기준). */
  mood(): NpcExpressionMood;
  /** 동작을 delta초만큼 진행하고, 바라볼 곳(세계 좌표, 없으면 null: 정면으로 돌아온다)으로 머리를 돌린다. */
  update(delta: number, lookAt: THREE.Vector3 | null, options?: NpcUpdateOptions): void;
  /** 뼈대 치수(세계 m, 묶음 기준): 절차적 자세(앉기·취미·우산 들기)와 소품 붙이기에 쓴다. */
  readonly rig: NpcRig;
  /**
   * 절차적 자세(lobby3d-npc-pose)를 클립 동작 위에 얹는다(update에서 믹서 갱신 뒤, 시선 앞). 빈 배열·null이면 얹지 않는다.
   * 클립이 움직이지 않는 뼈(다리 등)에도 돌림이 쌓이지 않게, 믹서 갱신 전에 지난 프레임의 동작 자세로 되돌린다.
   */
  setPoses(layers: readonly PoseLayer[] | null): void;
  /** 외곽선 굵기(배율). */
  setOutline(outline: number): void;
  /** 믹서를 멈추고 만든 재질을 버린다(모양은 원본과 함께 쓰므로 버리지 않는다). */
  dispose(): void;
}

/**
 * 뼈대째 복제한 NPC의 카툰 표면에 윤곽 명암까지 한 번에 그린다.
 * 장면에 붙기 전에 Idle 첫 프레임을 적용해 T포즈가 한 프레임도 보이지 않게 한다. 뼈대로 휘는 메시는 누르기 판정에서 뺀다.
 */
export function buildNpc(
  gltf: GLTF,
  kit: ToonKit,
  options: {
    name: string;
    scale: number;
    heading: number;
    random?: () => number;
    autoFidget?: boolean;
    /** 부딪힘 반응 차례(npcBumpFx의 NPC id). 주면 움찔·놀람 동작·머리 위 이모트를 그린다. */
    bumpId?: string;
    /** 부딪힌 플레이어 쪽으로 몸을 돌릴지(마을 산책 이웃은 행동 규칙이 몸 방향을 정하므로 false). 기본 true. */
    bumpTurn?: boolean;
  }
): BuiltNpc {
  const group = new THREE.Group();
  group.name = options.name;
  group.rotation.y = options.heading;
  const model = cloneSkinned(gltf.scene);
  model.scale.setScalar(options.scale);
  group.add(model);
  const outlineScale = { value: 1 };
  const shadeOutline: THREE.MeshToonMaterial["onBeforeCompile"] = (shader) => {
    shader.uniforms.npcOutlineScale = outlineScale;
    // 카툰 조명에 쓰인 뷰 공간 법선을 재사용해 시선과 거의 직각인 표면만 어둡게 한다.
    shader.fragmentShader = "uniform float npcOutlineScale;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `float facing = abs(dot(normal, geometryViewDir));
       float rim = smoothstep(0.0, 0.12, 0.22 * npcOutlineScale - facing);
       outgoingLight *= 1.0 - 0.5 * rim;
       #include <opaque_fragment>`
    );
  };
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
    toon.onBeforeCompile = shadeOutline;
    mesh.material = toon;
    toonMaterials.push(toon);
    mesh.frustumCulled = false;
    // 뼈대로 휘는 메시는 누르기 판정에 쓰지 않는다(필요하면 부르는 쪽이 보이지 않는 통을 둔다)
    mesh.raycast = () => {};
    if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
  }
  kit.toonMaterials.push(...toonMaterials);
  const mixer = new THREE.AnimationMixer(model);
  const clipNamed = (name: string) => gltf.animations.find((clip) => clip.name === name) ?? null;
  const idleClip = clipNamed("Idle");
  const idle = idleClip ? mixer.clipAction(idleClip) : null;
  idle?.play();
  // 걷기: 처음 걸을 때 믹서에 붙이고(걷지 않는 집 안·가게 NPC에는 붙지 않는다), 그 뒤로는 Idle과 함께 켜 둔 채 무게만 섞는다(다시 걸을 때 처음부터 돌아 튀지 않게)
  const walkClip = clipNamed("Walk");
  let walkAction: THREE.AnimationAction | null = null;
  let walkWeight = 0;
  let walkGoal = 0;
  const autoFidget = options.autoFidget ?? true;
  mixer.update(0);

  // 한 번 하는 동작(인사·딴짓). 무게는 프레임마다 직접 정한다: 지금 동작 w, 인사로 끊겨 섞어 내리는 딴짓 p, Idle은 나머지(1 - w - p).
  // 믹서의 섞기(crossFade)를 쓰지 않는 까닭: 다 내려간 Idle이 꺼져 다시 켜야 하고, 그때 Idle이 처음부터 다시 돌아 튄다
  interface OneShot {
    clip: THREE.AnimationClip;
    /** 처음 할 때 믹서에 붙인다(하지 않은 동작은 믹서에 없다). */
    action: THREE.AnimationAction | null;
    duration: number;
    fadeIn: number;
    fadeOut: number;
  }
  const oneShot = (name: string, fadeIn: number, fadeOut: number): OneShot | null => {
    const clip = clipNamed(name);
    if (!clip) return null;
    const duration = Math.max(clip.duration, 1e-3);
    // 짧은 클립이어도 들어가기·돌아가기가 겹치지 않게
    return { clip, action: null, duration, fadeIn: Math.min(fadeIn, duration / 2), fadeOut: Math.min(fadeOut, duration / 2) };
  };
  const greetShot = oneShot("Greet", NPC_MOTION.greetIn, NPC_MOTION.greetOut);
  const reactions = {
    Talk: oneShot("Talk", NPC_MOTION.greetIn, NPC_MOTION.greetOut),
    Surprised: oneShot("Surprised", NPC_MOTION.greetIn, NPC_MOTION.greetOut)
  };
  const fidgetShot = oneShot("Fidget", NPC_MOTION.fidgetIn, NPC_MOTION.fidgetOut);
  // 넘기지 않으면 부를 때마다 Math.random을 찾는다(테스트가 지은 뒤에 바꿔 끼워도 따른다)
  const random = options.random ?? (() => Math.random());
  const nextGap = () => NPC_MOTION.fidgetMinGap + (NPC_MOTION.fidgetMaxGap - NPC_MOTION.fidgetMinGap) * random();
  let state: NpcMotion = "idle";
  let current: OneShot | null = null;
  // 지금 동작을 시작하고 지난 시간(초)
  let t = 0;
  // 인사로 끊긴 딴짓과 끊길 때의 무게(인사가 들어가는 동안 0으로 내린다)
  let prev: OneShot | null = null;
  let prevWeight = 0;
  // 다음 딴짓까지 남은 Idle 시간(딴짓 클립이 없으면 쓰지 않는다)
  let fidgetAfter = fidgetShot ? nextGap() : Infinity;

  const weightOf = (shot: OneShot, time: number) =>
    THREE.MathUtils.clamp(Math.min(time / shot.fadeIn, (shot.duration - time) / shot.fadeOut), 0, 1);
  const stopPrev = () => {
    prev?.action?.stop();
    prev = null;
    prevWeight = 0;
  };
  const start = (next: NpcMotion, shot: OneShot) => {
    stopPrev();
    if (current) {
      prev = current;
      prevWeight = weightOf(current, t);
    }
    state = next;
    current = shot;
    t = 0;
    if (!shot.action) {
      shot.action = mixer.clipAction(shot.clip);
      shot.action.setLoop(THREE.LoopOnce, 1);
      shot.action.clampWhenFinished = true;
    }
    shot.action.reset();
    shot.action.setEffectiveWeight(0);
    shot.action.play();
  };
  // 서 있기 몫(base)을 Idle과 Walk가 걷기 무게대로 나눈다
  const setBase = (base: number) => {
    idle?.setEffectiveWeight(base * (1 - walkWeight));
    walkAction?.setEffectiveWeight(base * walkWeight);
  };
  const setWeights = () => {
    if (!current) {
      setBase(1);
      return;
    }
    const w = weightOf(current, t);
    current.action?.setEffectiveWeight(w);
    let p = 0;
    if (prev) {
      p = prevWeight * Math.max(0, 1 - t / current.fadeIn);
      if (p > 0) prev.action?.setEffectiveWeight(p);
      else stopPrev();
    }
    setBase(Math.max(0, 1 - w - p));
  };
  /** 한 번 동작의 시간을 delta만큼 진행하고 딴짓 때를 본 뒤, 이번 프레임의 무게를 정한다(믹서 갱신 전에 부른다). */
  const advance = (delta: number) => {
    const dt = Math.max(0, delta);
    if (walkWeight !== walkGoal) {
      const k = npc.reduceMotion ? 1 : Math.min(1, dt / NPC_MOTION.walkBlend);
      walkWeight += Math.sign(walkGoal - walkWeight) * Math.min(Math.abs(walkGoal - walkWeight), k);
    }
    if (current) {
      t += dt;
      if (t >= current.duration) {
        current.action?.stop();
        stopPrev();
        current = null;
        state = "idle";
        t = 0;
        fidgetAfter = fidgetShot ? nextGap() : Infinity;
      }
    } else if (fidgetShot && autoFidget && walkGoal === 0 && !npc.reduceMotion) {
      fidgetAfter -= dt;
      if (fidgetAfter <= 0) start("fidget", fidgetShot);
    }
    setWeights();
  };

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

  const applyGaze = (bone: THREE.Bone, delta: number, lookAt: THREE.Vector3 | null, target: "player" | "other" = "player") => {
    group.getWorldQuaternion(bodyQ);
    bodyInv.copy(bodyQ).invert();
    if (lookAt) {
      bone.getWorldPosition(headAt);
      toTarget.copy(lookAt).sub(headAt).applyQuaternion(bodyInv);
      if (relationshipTone === "distant" && target === "player") {
        avertGazeGoal(toTarget.x, toTarget.y, toTarget.z, goal, inDialogue);
      } else {
        gazeGoal(toTarget.x, toTarget.y, toTarget.z, goal);
      }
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

  // 절차적 자세: 뼈 이름표와 치수(장면에 붙기 전, 묶음이 원점에 있을 때 잰다)
  const bones: Partial<Record<PoseBone, THREE.Bone>> = {};
  model.traverse((o) => {
    const name = o.name as PoseBone;
    if ((o as THREE.Bone).isBone && (POSE_BONES as readonly string[]).includes(name) && !bones[name]) bones[name] = o as THREE.Bone;
  });
  group.updateMatrixWorld(true);
  const measure = new THREE.Vector3();
  const measure2 = new THREE.Vector3();
  const hipsBone = bones.hips;
  const hipsHeight = hipsBone ? hipsBone.getWorldPosition(measure).y : 0;
  const thighLength = bones.leg_l && bones.shin_l
    ? bones.leg_l.getWorldPosition(measure).distanceTo(bones.shin_l.getWorldPosition(measure2))
    : 0;
  const box = new THREE.Box3();
  for (const mesh of skinned) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));
  }
  const rig: NpcRig = { bones, hipsHeight, thighLength, height: box.isEmpty() ? 0 : box.max.y };
  // 엉덩이 내리기(세계 m)를 엉덩이 지역 높이로 바꾸는 배율
  const hipsScale = new THREE.Vector3(1, 1, 1);
  hipsBone?.parent?.getWorldScale(hipsScale);
  const poseBones = POSE_BONES.map((name) => bones[name]).filter((b): b is THREE.Bone => Boolean(b) && b !== head);
  const savedQ = poseBones.map((b) => b.quaternion.clone());
  const savedHips = new THREE.Vector3();
  let poses: readonly PoseLayer[] | null = null;
  // 지난 프레임에 자세를 얹었는지(얹었으면 믹서 갱신 전에 동작 자세로 되돌린다)
  let posed = false;
  const poseEuler = new THREE.Euler(0, 0, 0, "XYZ");
  const poseTurn = new THREE.Quaternion();
  // 표정 모프 타깃 수집(모프가 없는 테스트 mock 모델은 빈 배열로 조용히 무시)
  interface ExpressionTarget {
    influences: number[];
    mouthOpen: number | null;
    happy: number | null;
    reserved: number | null;
    distant: number | null;
  }
  const expressionTargets: ExpressionTarget[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const dict = mesh.morphTargetDictionary;
    const influences = mesh.morphTargetInfluences;
    if (!mesh.isMesh || !dict || !influences) return;
    const happy = typeof dict.expr_happy === "number" ? dict.expr_happy : null;
    const reserved = typeof dict.expr_reserved === "number" ? dict.expr_reserved : null;
    const distant = typeof dict.expr_distant === "number" ? dict.expr_distant : null;
    if (happy === null && reserved === null && distant === null) return;
    const mouthOpen = typeof dict.mouth_open === "number" ? dict.mouth_open : null;
    expressionTargets.push({ influences, mouthOpen, happy, reserved, distant });
  });
  let relationshipTone: NpcRelationshipTone | null = null;
  let happyLeft = 0;
  let inDialogue = false;
  let moodTime = 0;
  const exprWeights = { happy: 0, reserved: 0, distant: 0 };
  const activeMood = (): NpcExpressionMood =>
    relationshipTone === "distant" ? "distant"
    : relationshipTone === "reserved" ? "reserved"
    : happyLeft > 0 ? "happy"
    : "neutral";
  const advanceExpression = (delta: number) => {
    const dt = Math.max(0, delta);
    moodTime += dt;
    if (happyLeft > 0) happyLeft = Math.max(0, happyLeft - dt);
    const mood = activeMood();
    const k = npc.reduceMotion ? 1 : 1 - Math.exp(-NPC_EXPRESSION.rate * dt);
    for (const key of ["happy", "reserved", "distant"] as const) {
      const targetW = mood === key ? 1 : 0;
      exprWeights[key] += (targetW - exprWeights[key]) * k;
      if (exprWeights[key] < 1e-4) exprWeights[key] = 0;
      else if (exprWeights[key] > 1 - 1e-4) exprWeights[key] = 1;
    }
  };
  // 기존 6클립의 weights 트랙이 매 프레임 expr_* 모프를 0으로 덮어쓰므로 mixer.update(delta) 직후에 얹는다.
  const applyExpressions = () => {
    if (expressionTargets.length === 0) return;
    for (const target of expressionTargets) {
      const mouthOpen = target.mouthOpen !== null
        ? THREE.MathUtils.clamp(target.influences[target.mouthOpen] ?? 0, 0, 1)
        : 0;
      const scale = 1 - NPC_EXPRESSION.mouthAttenuation * mouthOpen;
      if (target.happy !== null) target.influences[target.happy] = exprWeights.happy * scale;
      if (target.reserved !== null) target.influences[target.reserved] = exprWeights.reserved * scale;
      if (target.distant !== null) target.influences[target.distant] = exprWeights.distant * scale;
    }
  };

  const LEFT_ARM_BONES: ReadonlySet<PoseBone> = new Set(["arm_l", "forearm_l", "hand_l"]);
  const RIGHT_ARM_BONES: ReadonlySet<PoseBone> = new Set(["arm_r", "forearm_r", "hand_r"]);
  const restorePose = () => {
    if (!posed) return;
    poseBones.forEach((b, i) => b.quaternion.copy(savedQ[i]));
    hipsBone?.position.copy(savedHips);
    posed = false;
  };
  const applyPoses = () => {
    const hasMood = exprWeights.happy > 0 || exprWeights.reserved > 0 || exprWeights.distant > 0;
    const hasExternal = Boolean(poses && poses.length > 0);
    if (!hasExternal && !hasMood) return;
    poseBones.forEach((b, i) => savedQ[i].copy(b.quaternion));
    if (hipsBone) savedHips.copy(hipsBone.position);
    posed = true;
    const clipBusy = current !== null || walkWeight > 0.05;
    let leftArmBusy = clipBusy;
    let rightArmBusy = clipBusy;
    if (poses) {
      for (const layer of poses) {
        const w = layer.weight;
        if (!(w > 0)) continue;
        if (w > 0.01) {
          if (layer.pose.bones.arm_l || layer.pose.bones.forearm_l || layer.pose.bones.hand_l) leftArmBusy = true;
          if (layer.pose.bones.arm_r || layer.pose.bones.forearm_r || layer.pose.bones.hand_r) rightArmBusy = true;
        }
        for (const name of POSE_BONES) {
          const turnBy = layer.pose.bones[name];
          const bone = bones[name];
          if (!turnBy || !bone) continue;
          poseEuler.set((turnBy.x ?? 0) * w, (turnBy.y ?? 0) * w, (turnBy.z ?? 0) * w, "XYZ");
          bone.quaternion.multiply(poseTurn.setFromEuler(poseEuler));
        }
        if (layer.pose.hipsDrop && hipsBone) hipsBone.position.y -= (layer.pose.hipsDrop * w) / (hipsScale.y || 1);
      }
    }
    if (hasMood) {
      for (const key of ["happy", "reserved", "distant"] as const) {
        const w = exprWeights[key];
        if (!(w > 0)) continue;
        const layerPose = moodPose(key, moodTime, npc.reduceMotion);
        for (const name of POSE_BONES) {
          if (leftArmBusy && LEFT_ARM_BONES.has(name)) continue;
          if (rightArmBusy && RIGHT_ARM_BONES.has(name)) continue;
          const turnBy = layerPose.bones[name];
          const bone = bones[name];
          if (!turnBy || !bone) continue;
          poseEuler.set((turnBy.x ?? 0) * w, (turnBy.y ?? 0) * w, (turnBy.z ?? 0) * w, "XYZ");
          bone.quaternion.multiply(poseTurn.setFromEuler(poseEuler));
        }
      }
    }
  };

  // 부딪힘 반응: 움찔(모델 배율·자리), 계속 밀기마다 놀람 동작 한 번, 머리 위 이모트(처음 보일 때 만든다)
  const bumpId = options.bumpId ?? null;
  const bumpTurn = options.bumpTurn ?? true;
  let seenShoves = bumpId ? npcBumpFx.shoveCount(bumpId) : 0;
  let squashed = false;
  let emote: BuiltBumpEmote | null = null;
  const triggerReaction = (clip: "Talk" | "Surprised", joyful: boolean): boolean => {
    const shot = reactions[clip];
    if (!shot || npc.reduceMotion || state === clip) return false;
    start(clip, shot);
    setWeights();
    if (joyful && relationshipTone === null) {
      happyLeft = Math.max(happyLeft, Math.max(shot.duration, NPC_EXPRESSION.happyHold));
    }
    return true;
  };
  const applyBump = (nowMs: number) => {
    if (!bumpId) return;
    const shoves = npcBumpFx.shoveCount(bumpId);
    if (shoves !== seenShoves) {
      seenShoves = shoves;
      triggerReaction("Surprised", false);
    }
    const squash = npc.reduceMotion ? null : npcBumpFx.squash(bumpId, nowMs);
    if (squash) {
      const yaw = group.rotation.y;
      const c = Math.cos(yaw);
      const sn = Math.sin(yaw);
      model.scale.set(options.scale * squash.sxz, options.scale * squash.sy, options.scale * squash.sxz);
      model.position.set(squash.ox * c - squash.oz * sn, 0, squash.ox * sn + squash.oz * c);
      squashed = true;
    } else if (squashed) {
      model.scale.setScalar(options.scale);
      model.position.set(0, 0, 0);
      squashed = false;
    }
    const pose = npcBumpFx.emote(bumpId, nowMs);
    if (pose && !emote) {
      emote = buildBumpEmote();
      group.add(emote.group);
    }
    emote?.pose(pose, rig.height, group.rotation.y);
  };

  // 몸 돌리기: 목표 방향(라디안). null이면 처음 방향
  const baseHeading = options.heading;
  let faceGoal: number | null = null;
  const facePoint = new THREE.Vector3();
  const npc: BuiltNpc = {
    group,
    model,
    mixer,
    gaze,
    reduceMotion: false,
    baseHeading,
    faceToward(target) {
      if (!target) {
        faceGoal = null;
        return;
      }
      group.getWorldPosition(facePoint);
      const dx = target.x - facePoint.x;
      const dz = target.z - facePoint.z;
      if (Math.hypot(dx, dz) < 1e-3) return;
      // 부모 묶음은 자리만 옮기고 돌리지 않으므로 세계 방향을 그대로 쓴다
      faceGoal = Math.atan2(dx, dz);
    },
    turning() {
      return group.rotation.y !== (faceGoal ?? baseHeading);
    },
    steer(heading) {
      faceGoal = heading;
      group.rotation.y = heading;
    },
    canWalk: walkClip !== null,
    setWalking(walking, timeScale = 1) {
      if (walking && walkClip && !walkAction) {
        walkAction = mixer.clipAction(walkClip);
        walkAction.setEffectiveWeight(0);
        walkAction.play();
      }
      walkGoal = walking && walkAction ? 1 : 0;
      if (walkAction) walkAction.timeScale = timeScale;
    },
    fidget() {
      if (!fidgetShot || npc.reduceMotion || current) return false;
      start("fidget", fidgetShot);
      setWeights();
      return true;
    },
    motion: () => (state === "idle" && walkGoal === 1 ? "walk" : state),
    motionTime: () => (current ? t : 0),
    greet() {
      if (!greetShot || npc.reduceMotion || state === "greet") return false;
      start("greet", greetShot);
      setWeights();
      if (relationshipTone === null) {
        happyLeft = Math.max(happyLeft, Math.max(greetShot.duration, NPC_EXPRESSION.happyHold));
      }
      return true;
    },
    react(clip) {
      return triggerReaction(clip, clip === "Surprised");
    },
    setRelationshipTone(tone) {
      relationshipTone = tone;
      if (tone !== null) happyLeft = 0;
    },
    pulseHappy(duration = NPC_EXPRESSION.happyHold) {
      if (relationshipTone === null && duration > 0) happyLeft = Math.max(happyLeft, duration);
    },
    setInDialogue(active) {
      inDialogue = active;
    },
    mood: () => activeMood(),
    update(delta, lookAt, updateOptions) {
      advance(delta);
      advanceExpression(delta);
      const nowMs = bumpId ? Date.now() : 0;
      // 몸 돌리기(동작 줄이기면 바로 돈다). 부딪힌 뒤 잠깐은 플레이어 쪽을 본다
      let faceTo = faceGoal ?? baseHeading;
      if (bumpId && bumpTurn && lookAt && npcBumpFx.noticing(bumpId, nowMs)) {
        group.getWorldPosition(facePoint);
        if (Math.hypot(lookAt.x - facePoint.x, lookAt.z - facePoint.z) > 1e-3) faceTo = Math.atan2(lookAt.x - facePoint.x, lookAt.z - facePoint.z);
      }
      if (group.rotation.y !== faceTo) {
        group.rotation.y = npc.reduceMotion ? faceTo : turnToward(group.rotation.y, faceTo, delta);
        if (Math.cos(faceTo - group.rotation.y) > 0.9999995) group.rotation.y = faceTo;
      }
      // 머리는 동작(Idle·인사·딴짓을 섞은 자세) 위에 시선을 얹는다. 믹서 갱신 전에 동작 자세(base)로 되돌려 돌림이 쌓이지 않게 한다
      const bone = head as THREE.Bone | null;
      if (bone) bone.quaternion.copy(base);
      restorePose();
      mixer.update(delta);
      applyExpressions();
      if (bone) base.copy(bone.quaternion);
      applyPoses();
      applyBump(nowMs);
      if (!bone) return;
      applyGaze(bone, delta, lookAt, updateOptions?.target ?? "player");
    },
    rig,
    setPoses(layers) {
      poses = layers;
    },
    setOutline(outline) {
      outlineScale.value = outline;
    },
    dispose() {
      emote?.dispose();
      emote = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      for (const m of toonMaterials) {
        const at = kit.toonMaterials.indexOf(m);
        if (at >= 0) kit.toonMaterials.splice(at, 1);
        m.dispose();
      }
      for (const mesh of skinned) mesh.skeleton.dispose();
    }
  };
  return npc;
}

/** 화면이 가게 NPC에 보내는 신호(LobbySim이 맞춘다): 인사 요청 수(늘면 한 번 인사), 동작 줄이기, 대화 중인지와 플레이어 자리. */
export interface NpcCue {
  readonly npcGreets: number;
  readonly reduceMotion: boolean;
  /** 대화 중이면 대화 상대 NPC의 바닥 자리. 이 NPC가 그 자리(가까이)에 서 있으면 플레이어 쪽으로 몸을 돌린다. */
  readonly dialogue?: { npc: { x: number; z: number; pet?: boolean }; solo?: boolean } | null;
  /** 플레이어 바닥 자리(대화 중 마주 볼 곳). */
  readonly x?: number;
  readonly z?: number;
}

/** 대화 상대로 볼 만큼 NPC가 대화 자리 가까이 서 있는지(m). */
const DIALOGUE_NPC_RADIUS = 0.8;
const cuePoint = new THREE.Vector3();

/**
 * NPC가 신호를 따른다(가게 그리기가 프레임마다 갱신 전에 부른다): 동작 줄이기를 옮기고, 인사 요청 수가 지난번 본 수(seen)와 다르면 인사한다.
 * 이번에 본 수를 돌려준다. 신호가 없으면 seen 그대로.
 */
export function followNpcCue(npc: BuiltNpc | null | undefined, cue: NpcCue | null | undefined, seen: number): number {
  if (!cue) return seen;
  if (npc) {
    npc.reduceMotion = cue.reduceMotion;
    if (cue.npcGreets !== seen) npc.greet();
    // 대화 중이고 이 NPC가 대화 상대면 플레이어 쪽으로 몸을 돌리고, 아니면 처음 방향으로 돌아온다(라룹이 펫과의 대화에는 NPC가 끼지 않는다)
    const talk = cue.dialogue?.npc;
    let partner = false;
    if (talk && !talk.pet && !cue.dialogue?.solo && cue.x !== undefined && cue.z !== undefined) {
      npc.group.getWorldPosition(cuePoint);
      partner = Math.hypot(cuePoint.x - talk.x, cuePoint.z - talk.z) <= DIALOGUE_NPC_RADIUS;
    }
    npc.setInDialogue(partner);
    npc.faceToward(partner ? { x: cue.x!, z: cue.z! } : null);
  }
  return cue.npcGreets;
}

/** 플레이어 묶음의 발 자리에 바라볼 높이를 더한 세계 좌표를 out에 채운다(없으면 null). */
export function playerLookPoint(player: THREE.Object3D | null | undefined, out: THREE.Vector3): THREE.Vector3 | null {
  if (!player) return null;
  player.getWorldPosition(out);
  out.y += NPC_GAZE.targetHeight;
  return out;
}
