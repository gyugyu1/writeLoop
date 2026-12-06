import {
  ACTION_SECONDS,
  BOOK_TURN_BACK_SECONDS,
  DESK_STEP_SHARE,
  SLEEP_CLIP_SECONDS,
  furnitureTilt,
  type FurnitureUseState,
  SCENE_OUT_SECONDS,
  SIT_DOWN_SECONDS,
  STAND_UP_SECONDS,
  type ActionType,
  type PostureKind,
  type SceneState
} from "./engine";
import { PLAYER_SCALE } from "./player";

// 시뮬레이션 상태(속도, 동작)를 라이트루프 모델의 클립 재생으로 옮기는 규칙.
// 모델(docs/guides/character-3d-model-spec.ko.md)의 클립을 쓰고, 움직임은 도형 캐릭터 시험본과 같게 맞춘다.

/** 동작을 재생할 클립. spin은 클립이 없고 몸 전체를 돌린다. */
export const ACTION_CLIPS: Record<Exclude<ActionType, "spin">, string> = {
  wave: "wave",
  jump: "jump",
  hop: "hop",
  point: "point",
  look: "look_around",
  poke: "poke"
};

export interface CharacterClipInput {
  /** 바닥에서 움직이는 속력(칸/초). */
  speed: number;
  /** 지금 구역의 이동 속도 배율(engine의 moveProfileFor). 걷기·달리기·빠른 달리기 섞는 구간을 이만큼 옮긴다. 기본 1. */
  speedScale?: number;
  action: { type: ActionType; t: number } | null;
  /** 앉기 자세. 있으면 동작보다 먼저 보인다(일어난 뒤에 동작한다). */
  posture?: { kind: PostureKind; t: number } | null;
  /** 장소에서 '들어가기'를 누른 뒤의 동작. 있으면 다른 것보다 먼저 보인다. */
  scene?: SceneState | null;
  /** 방 가구 눕기·앉기. 있으면 앉기 자세·동작보다 먼저 보인다(걸어가는 중은 걷기다). */
  furniture?: Pick<FurnitureUseState, "kind" | "phase" | "t" | "k"> | null;
}

/** chair_sit_down·chair_stand_up(0.6초)과 chair_sit_idle(2초) 클립 길이. */
const CHAIR_CLIP_SECONDS = 0.6;

/**
 * 방 가구 눕기·앉기에서 재생할 클립과 시간·무게. 클립 없이 걷거나 서 있는 때는 null.
 * 눕기는 sleep(앉아 조는 자세의 상체·고개 끄덕임)을 틀고, 다리·팔은 3D가 선 자세로 펴서(restPose) 반듯이 눕힌다.
 * 책상은 일기 책상 의자와 같은 클립(chair_sit_down → chair_sit_idle → chair_stand_up)을 진행도로 꺼낸다.
 */
export function furnitureClip(f: Pick<FurnitureUseState, "kind" | "phase" | "t" | "k">): { clip: string; time: number; weight: number } | null {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  if (f.phase === "approach") return null;
  if (f.kind === "lie") {
    if (f.phase === "hold") return { clip: "sleep", time: f.t % SLEEP_CLIP_SECONDS, weight: 1 };
    const w = clamp((f.k - 0.3) / 0.5);
    return w > 0 ? { clip: "sleep", time: 0, weight: w * w * (3 - 2 * w) } : null;
  }
  if (f.kind !== "desk") return null;
  if (f.phase === "hold") return { clip: "chair_sit_idle", time: f.t % CHAIR_IDLE_SECONDS, weight: 1 };
  const sit = (f.k - DESK_STEP_SHARE) / (1 - DESK_STEP_SHARE);
  if (sit <= 0) return null;
  const weight = clamp(sit / (0.2 / CHAIR_CLIP_SECONDS));
  if (f.phase === "in") return { clip: "chair_sit_down", time: clamp(sit) * CHAIR_CLIP_SECONDS, weight };
  return { clip: "chair_stand_up", time: (1 - clamp(sit)) * CHAIR_CLIP_SECONDS, weight };
}

/** 들어가기 동작 클립 길이(초). 모델(finalize_rig.py)과 같다. */
const THINK_IN_SECONDS = 0.6;
const THINK_IDLE_SECONDS = 2;
const CHAIR_STEP_SECONDS = 0.4;
const CHAIR_SIT_SECONDS = 0.6;
const CHAIR_IDLE_SECONDS = 2;
const BOOK_TAKE_SECONDS = 1;

/** 들어가기 동작에서 재생할 클립과 그 시간. 클립 없이 걷거나 서 있는 때는 null. */
export function sceneClip(scene: SceneState): { clip: string; time: number } | null {
  const { kind, phase, t } = scene;
  if (kind === "think") {
    if (phase === "in") return t < THINK_IN_SECONDS ? { clip: "think_in", time: t } : { clip: "think_idle", time: (t - THINK_IN_SECONDS) % THINK_IDLE_SECONDS };
    if (phase === "hold") return { clip: "think_idle", time: t % THINK_IDLE_SECONDS };
    return { clip: "think_out", time: t };
  }
  if (kind === "chair") {
    if (phase === "in") {
      if (t < CHAIR_STEP_SECONDS) return null;
      const sit = t - CHAIR_STEP_SECONDS;
      return sit < CHAIR_SIT_SECONDS ? { clip: "chair_sit_down", time: sit } : { clip: "chair_sit_idle", time: (sit - CHAIR_SIT_SECONDS) % CHAIR_IDLE_SECONDS };
    }
    if (phase === "hold") return { clip: "chair_sit_idle", time: t % CHAIR_IDLE_SECONDS };
    return t < CHAIR_SIT_SECONDS ? { clip: "chair_stand_up", time: t } : null;
  }
  if (phase === "in") return { clip: "book_take", time: Math.min(t, BOOK_TAKE_SECONDS) };
  if (phase === "hold") return { clip: "book_take", time: BOOK_TAKE_SECONDS };
  return t < BOOK_TURN_BACK_SECONDS ? { clip: "book_take", time: BOOK_TAKE_SECONDS } : { clip: "book_put", time: t - BOOK_TURN_BACK_SECONDS };
}

/** 들어가기 동작 클립을 섞는 무게. 시작 0.2초 동안 들어오고, 돌아오는 끝 0.2초 동안 빠진다. */
function sceneWeight(scene: SceneState, clip: string): number {
  const { kind, phase, t } = scene;
  if (phase === "in" && kind !== "chair") return Math.min(1, t / 0.2);
  if (phase === "in" && clip === "chair_sit_down") return Math.min(1, (t - CHAIR_STEP_SECONDS) / 0.2);
  if (phase === "out") {
    const end = kind === "chair" ? CHAIR_SIT_SECONDS : SCENE_OUT_SECONDS[kind];
    return Math.min(1, Math.max(0, end - t) / 0.2);
  }
  return 1;
}

/** 앉기 자세마다 재생할 클립. */
export const POSTURE_CLIPS: Record<PostureKind, string> = {
  "sitting-down": "sit_down",
  sitting: "sit_idle",
  "standing-up": "stand_up"
};
/** sit_idle 클립 길이(초). 반복한다. */
const SIT_IDLE_SECONDS = 2;

export interface CharacterClipState {
  idleWeight: number;
  walkWeight: number;
  walkTimeScale: number;
  /** 달리기(run 클립) 무게. 속력 2.0~3.6(구역 배율 1일 때)에서 걷기와, 3.6~5.0에서 빠른 달리기와 섞는다. */
  runWeight: number;
  /** 빠른 달리기(sprint 클립) 무게. */
  sprintWeight: number;
  /** run 클립의 배속. 걸음 위상 속도(발걸음 리듬 상한을 씌운 값)에서 나온다. */
  runTimeScale: number;
  /** sprint 클립의 배속. 걸음 위상 속도(발걸음 리듬 상한을 씌운 값)에서 나온다. */
  sprintTimeScale: number;
  /** 한 번 하는 동작 클립 이름. 없으면 null. */
  actionClip: string | null;
  /** 그 클립 안의 시간(초) = 동작이 시작된 뒤 지난 시간. */
  actionTime: number;
  /** 그 클립을 섞는 무게(시작 0.2초 동안 들어오고 끝나기 0.25초 전부터 빠진다). */
  actionWeight: number;
  /** spin으로 몸 전체를 더 돌릴 각도(라디안). */
  spinAngle: number;
  /** spin으로 몸 전체를 들어 올릴 높이(칸). */
  spinLift: number;
  /** 눕기: 다리·팔을 선 자세로 펴는 정도(0~1, 몸을 뒤로 눕힌 정도와 같다). 3D가 클립 위에 뼈를 편다. */
  restPose: number;
}

/** walk 클립(0.8초, 두 걸음)을 배속 1로 틀 때 디딘 발이 뒤로 가는 속도(키 1.0 모델 단위/초). player-human.glb 원본 측정값. */
const WALK_STRIDE_SPEED = 0.689999;
/** run 클립(16/30초, 두 걸음)의 같은 값. */
const RUN_STRIDE_SPEED = 1.189421;
/** sprint 클립(0.6초, 두 걸음)의 같은 값. */
const SPRINT_STRIDE_SPEED = 1.22379;
/** 세 클립의 길이(초). 셋 다 왼발 디딤이 위상 0, 오른발 디딤이 0.5다. */
const WALK_SECONDS = 0.8;
const RUN_SECONDS = 16 / 30;
const SPRINT_SECONDS = 0.6;
/** 걷기 → 달리기, 달리기 → 빠른 달리기로 섞는 속력 구간(칸/초, 구역 배율 1일 때). engine의 걷기 2.4·RUN_SPEED·SPRINT_SPEED와 같고, 실제 구간은 구역 배율(speedScale)을 곱해 쓴다. */
// 걷기에서 달리기로 일찍 넘어간다(2026-12-06, 동물의 숲 달리기처럼). 마을 걷기 최고 속도(3.12)에서 이미 달리기(큰 보폭)가 4분의 1 섞여, 걷기 다리를 빠르게 돌리지 않는다.
const WALK_RUN_FROM = 2.0;
const RUN_FULL = 3.6;
const SPRINT_FULL = 5.0;

/**
 * 발걸음 리듬 상한(2026-12-06). 이동 속도를 올려도 다리를 그 비율로 돌리지 않고, 동물의 숲 치비 캐릭터처럼 경쾌한 리듬(초당 3.5~4.8걸음)에서 눌러 둔다.
 * 단위는 위상(한 바퀴 = 두 걸음)이 1초에 나아가는 양이다. 걷기 1.95(3.9걸음/초) → 달리기 2.2(4.4) → 빠른 달리기 2.4(4.8, 가장 빠른 상한).
 * 실제 이동은 그대로 빨라 발은 그만큼 바닥을 미끄러지듯 나아간다(약간의 스트라이드 글라이드는 의도다).
 */
export const WALK_CADENCE_CAP = 1.95;
export const RUN_CADENCE_CAP = 2.2;
export const SPRINT_CADENCE_CAP = 2.4;
/** 이 리듬 상한에 부드럽게 닿는 정도(클수록 상한 가까이까지 속도에 비례하다 꺾인다). 상한을 넘지 않는 단조 증가 곡선이다. */
const CADENCE_SHARPNESS = 6;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

type LocomotionWeights = Pick<CharacterClipState, "walkWeight" | "runWeight" | "sprintWeight">;

/**
 * 걷기·달리기·빠른 달리기를 같은 걸음 위상으로 함께 돌릴 때, 발이 바닥에서 미끄러지지 않는 위상(한 바퀴 = 1)의 속도(바퀴/초).
 * 이동한 거리를 무게로 섞은 한 바퀴 거리(디딘 발 속도 × 클립 길이)로 나눈다. 느린 걸음의 기준값이자 리듬 상한을 씌우기 전 값이다.
 */
export function locomotionSlipFreeRate(speed: number, state: LocomotionWeights): number {
  const total = state.walkWeight + state.runWeight + state.sprintWeight;
  if (total <= 1e-6 || speed <= 0) return 0;
  const cycle =
    (state.walkWeight * WALK_STRIDE_SPEED * WALK_SECONDS +
      state.runWeight * RUN_STRIDE_SPEED * RUN_SECONDS +
      state.sprintWeight * SPRINT_STRIDE_SPEED * SPRINT_SECONDS) /
    total;
  return speed / PLAYER_SCALE / cycle;
}

/** 걸음 무게를 섞은 리듬 상한(바퀴/초). */
export function locomotionCadenceCap(state: LocomotionWeights): number {
  const total = state.walkWeight + state.runWeight + state.sprintWeight;
  if (total <= 1e-6) return WALK_CADENCE_CAP;
  return (state.walkWeight * WALK_CADENCE_CAP + state.runWeight * RUN_CADENCE_CAP + state.sprintWeight * SPRINT_CADENCE_CAP) / total;
}

/**
 * 걷기·달리기·빠른 달리기를 같은 걸음 위상으로 함께 돌릴 때, 위상(한 바퀴 = 1)이 1초에 나아가는 양.
 * 느린 걸음은 발이 미끄러지지 않는 값(locomotionSlipFreeRate)을 따르고, 빨라질수록 걸음 무게를 섞은 리듬 상한(locomotionCadenceCap)에
 * 부드럽게 눌려 다리가 허둥대지 않는다. 섞는 동안에는 위상 하나로 세 클립을 꺼내 다리·팔이 엇갈리지 않는다.
 * 속도에 늘 단조 증가하고 상한을 넘지 않아 발소리·먼지 횟수(위상이 발을 디딘 횟수)도 초당 4.8걸음 안쪽이다.
 */
export function locomotionPhaseRate(speed: number, state: LocomotionWeights): number {
  const free = locomotionSlipFreeRate(speed, state);
  if (free <= 0) return 0;
  const cap = locomotionCadenceCap(state);
  return free / (1 + (free / cap) ** CADENCE_SHARPNESS) ** (1 / CADENCE_SHARPNESS);
}
/**
 * 걸음 위상이 prev에서 next로 나아가는 동안 발이 바닥에 닿았는지: 왼발 디딤(0, 한 바퀴 돌아 1)이나 오른발 디딤(0.5)을 지났는가.
 * 위상은 0~1을 돈다(next가 prev보다 작으면 한 바퀴를 넘어 0을 지난 것이다). 한 프레임에 반 바퀴 넘게 나아가지 않는다.
 */
export function plantedFoot(prev: number, next: number): "left" | "right" | null {
  if (next < prev) return "left";
  return prev < 0.5 && next >= 0.5 ? "right" : null;
}

export function footPlanted(prev: number, next: number): boolean {
  return plantedFoot(prev, next) !== null;
}

/** 발소리에 쓸 걸음: 걷기 몫이 크면 walk, 달리기·빠른 달리기 몫이 크면 run. 움직이는 몫이 반이 안 되면(서는 중, 동작 중) 소리를 내지 않는다(null). */
export function footstepGait(state: Pick<CharacterClipState, "walkWeight" | "runWeight" | "sprintWeight" | "actionWeight">): "walk" | "run" | null {
  const running = state.runWeight + state.sprintWeight;
  const moving = (state.walkWeight + running) * (1 - state.actionWeight);
  if (moving < 0.5) return null;
  return running > state.walkWeight ? "run" : "walk";
}

/** 도형 캐릭터에서 spin으로 들어 올린 최고 높이(0.35)를 바닥 칸으로(캐릭터 배율 1.25). */
const SPIN_PEAK = 0.35 * 1.25;

export function characterClipState({ speed, action, posture, scene, furniture, speedScale = 1 }: CharacterClipInput): CharacterClipState {
  const move = Math.min(1, speed / 1.6);
  // 움직이는 몫(move)을 속력에 따라 걷기 → 달리기 → 빠른 달리기로 나눈다.
  // 구역마다 걷기·달리기·빠른 달리기 속도가 speedScale배라 섞는 구간도 같은 배율로 옮긴다(발 미끄러짐 없는 배속은 속력에서 바로 나온다)
  const toRun = clamp01((speed - WALK_RUN_FROM * speedScale) / ((RUN_FULL - WALK_RUN_FROM) * speedScale));
  const toSprint = clamp01((speed - RUN_FULL * speedScale) / ((SPRINT_FULL - RUN_FULL) * speedScale));
  const weights = { walkWeight: move * (1 - toRun), runWeight: move * toRun * (1 - toSprint), sprintWeight: move * toSprint };
  // 세 클립은 같은 걸음 위상으로 돌리므로 배속도 위상 속도에서 나온다(리듬 상한을 씌운 값, 클립 길이만큼 곱한다).
  const phaseRate = locomotionPhaseRate(speed, weights);
  const state: CharacterClipState = {
    idleWeight: 1 - move,
    ...weights,
    walkTimeScale: phaseRate * WALK_SECONDS,
    runTimeScale: phaseRate * RUN_SECONDS,
    sprintTimeScale: phaseRate * SPRINT_SECONDS,
    actionClip: null,
    actionTime: 0,
    actionWeight: 0,
    spinAngle: 0,
    spinLift: 0,
    restPose: 0
  };
  if (furniture && furniture.phase !== "approach") {
    const shot = furnitureClip(furniture);
    if (shot) {
      state.actionClip = shot.clip;
      state.actionTime = shot.time;
      state.actionWeight = shot.weight;
    }
    state.restPose = furnitureTilt(furniture, furniture.k);
    return state;
  }
  if (scene) {
    const shot = sceneClip(scene);
    if (shot) {
      state.actionClip = shot.clip;
      state.actionTime = shot.time;
      state.actionWeight = sceneWeight(scene, shot.clip);
    }
    return state;
  }
  if (posture) {
    // 앉는 중은 서 있기에서 0.2초 동안 넘어가고, 일어나는 중은 끝나기 0.2초 전부터 서 있기로 돌아간다
    state.actionClip = POSTURE_CLIPS[posture.kind];
    state.actionTime = posture.kind === "sitting" ? posture.t % SIT_IDLE_SECONDS : posture.t;
    state.actionWeight =
      posture.kind === "sitting-down"
        ? Math.min(1, posture.t / 0.2)
        : posture.kind === "standing-up"
          ? Math.min(1, Math.max(0, STAND_UP_SECONDS - posture.t) / 0.2)
          : 1;
    if (posture.kind === "sitting-down") state.actionTime = Math.min(posture.t, SIT_DOWN_SECONDS);
    return state;
  }
  if (!action) return state;
  const length = ACTION_SECONDS[action.type];
  if (action.type === "spin") {
    const k = Math.min(1, action.t / length);
    state.spinAngle = Math.PI * 2 * k;
    state.spinLift = Math.sin(Math.PI * k) * SPIN_PEAK;
    return state;
  }
  state.actionClip = ACTION_CLIPS[action.type];
  state.actionTime = action.t;
  state.actionWeight = Math.min(1, action.t / 0.2) * Math.min(1, Math.max(0, length - action.t) / 0.25);
  return state;
}
