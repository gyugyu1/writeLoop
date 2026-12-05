import { useFrame, useLoader, useThree } from "@react-three/fiber/native";
import { Component, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import type { ResidentReaction } from "@/lib/lobby3d/resident-interiors";
import type { Roamer, VillageRoaming } from "@/lib/lobby3d/village-roaming";
import type { CharacterHandle, ToonKit } from "./lobby3d-character";
import { buildNpc, playerLookPoint, type BuiltNpc } from "./lobby3d-npc";
import { BENCH_SEAT, UMBRELLA_ARM, hobbyPose, sitPose, type PoseLayer } from "./lobby3d-npc-pose";
import { buildUmbrella, poseUmbrella, type BuiltUmbrella, type UmbrellaMode } from "./lobby3d-npc-umbrella";
import { warmUpScenes } from "./canvas/warmup";

// 마을을 산책하는 이웃(2~3명)의 3D. 지금 산책 중인 이웃의 모델만 읽어 그린다(모바일 30fps·메모리).
// 자리·방향·상태는 화면이 진행하는 산책 행동 규칙(VillageRoaming)을 그대로 옮기고, 상태가 바뀔 때 한 번 하는 동작(인사·딴짓·수다)을 시작한다.
// 머리 위 3D 말풍선은 없다(village-npc-neighbor 규칙). 누르기 판정은 보이지 않는 캡슐(userData.roamer)이 받는다.
// 벤치에 앉기(sit)와 취미 동작(hobby)은 절차적 본 자세(lobby3d-npc-pose)를 무게로 섞어 얹는다: 앉을 때는 벤치 앞에서 좌석으로 미끄러져 앉고,
// 일어나거나(대화·인사로) 취미를 풀 때는 같은 시간 동안 자세를 부드럽게 푼다.
// 비가 오면(raining) 이웃마다 시그니처 색 우산(lobby3d-npc-umbrella)을 오른손에 들고 오른팔을 들어 머리 위로 편다.
// 대화 중에는 어깨 뒤로 젖혀 얼굴·대화 카메라를 비우고, 벤치에 앉거나 취미 동작을 할 때는 접어 손에 늘어뜨린다. 비가 그치면 줄어들며 숨는다.

/* eslint-disable @typescript-eslint/no-require-imports */
export const ROAMER_MODELS: Record<NeighborId, number> = {
  oliver: require("../../../assets/models/neighbors/oliver.glb"),
  hazel: require("../../../assets/models/neighbors/hazel.glb"),
  milo: require("../../../assets/models/neighbors/milo.glb"),
  luna: require("../../../assets/models/neighbors/luna.glb"),
  kyle: require("../../../assets/models/neighbors/kyle.glb")
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** 이웃 모델 배율(집 안과 같다). */
export const ROAMER_SCALE = 2.27;
/** Walk 클립 한 주기(두 걸음, 약 0.8초)가 이 빠르기(칸/초)로 걸을 때 발이 미끄러지지 않는다. 이보다 빠르면 빨리 돌린다. */
const WALK_CLIP_SPEED = 1.2;

/** 앉기·취미 자세로 섞어 들어가고 나오는 시간(초). */
export const ROAMER_POSE_BLEND = 0.45;

/** 누르기 판정 자료: 산책 이웃을 누르면 그 이웃과 대화하러 간다. */
export interface RoamerPickData {
  roamer?: NeighborId;
}

interface BuiltRoamer {
  id: NeighborId;
  npc: BuiltNpc;
  hit: THREE.Mesh;
  /** 마지막으로 본 상태 번호(바뀌면 그 상태의 동작을 시작한다). */
  seenSeq: number;
  /** social에서 인사(Greet)를 마친 뒤 수다(Talk)로 넘어갔는지. */
  talked: boolean;
  /** 앉기·취미 자세 무게(0~1)와 취미를 시작하고 지난 시간. */
  sit: number;
  hobby: number;
  hobbyTime: number;
  /** 앉은(앉던) 좌석 자리(세계 바닥 좌표). 일어나는 동안에도 여기서 벤치 앞으로 돌아온다. */
  seat: { x: number; z: number } | null;
  /** 이번 프레임에 얹을 자세(배열을 다시 만들지 않는다). */
  layers: PoseLayer[];
  /** 시그니처 우산과 비 무게·펴진 정도·어깨 뒤로 젖힌 정도(0~1). */
  umbrella: BuiltUmbrella;
  rain: number;
  open: number;
  shoulder: number;
}

/** 우산을 드는 모양: 대화 중(플레이어와 마주 봄)이면 어깨 뒤로 젖히고, 앉거나 취미 동작을 하면 접는다. */
export function umbrellaModeOf(roamer: Roamer): UmbrellaMode {
  if (roamer.state === "sit" || roamer.state === "hobby") return "closed";
  // 플레이어와 대화하거나 플레이어가 수다를 엿듣는 동안은 어깨 뒤로 젖혀 얼굴·대화 카메라를 비운다
  if (roamer.state === "talking" || (roamer.state === "social" && roamer.chatter !== null)) return "shoulder";
  return "open";
}

const towards = (value: number, goal: number, step: number) =>
  goal > value ? Math.min(goal, value + step) : Math.max(goal, value - step);
const ease = (k: number) => k * k * (3 - 2 * k);

/** 상태가 바뀌었을 때 한 번 하는 동작. */
export function startRoamerMotion(npc: BuiltNpc, roamer: Roamer): void {
  switch (roamer.state) {
    case "fidget":
      npc.fidget();
      return;
    case "social":
      // 플레이어가 엿듣는 수다: 이번 턴에 말하는 쪽만 수다(Talk)를 하고, 듣는 쪽은 서서 화자를 본다
      if (roamer.chatter === "speak") npc.react("Talk");
      else if (roamer.chatter === "listen") return;
      else if (roamer.socialLead) npc.greet();
      else npc.react("Talk");
      return;
    case "greetPlayer":
      npc.greet();
      return;
    case "talking":
      // 다가오는 동안은 기다리고, 플레이어가 곁에 서면(cueTalkGreet) 손을 흔든다
      if (roamer.talkGreet) npc.greet();
      return;
    default:
      return;
  }
}

export function buildRoamers(roaming: VillageRoaming, gltfs: readonly GLTF[], kit: ToonKit) {
  const root = new THREE.Group();
  root.name = "village-roamers";
  const hitGeometry = new THREE.CapsuleGeometry(0.48, 1.35, 4, 10);
  const hitMaterial = new THREE.MeshBasicMaterial();
  const list: BuiltRoamer[] = roaming.roamers.map((roamer, index) => {
    const npc = buildNpc(gltfs[index], kit, { name: `roamer-${roamer.id}`, scale: ROAMER_SCALE, heading: roamer.heading, autoFidget: false });
    npc.group.position.set(roamer.x, 0, roamer.z);
    const hit = new THREE.Mesh(hitGeometry, hitMaterial);
    hit.position.set(0, 1.15, 0);
    hit.visible = false;
    (hit.userData as RoamerPickData).roamer = roamer.id;
    npc.group.add(hit);
    root.add(npc.group);
    const umbrella = buildUmbrella(roamer.id, kit);
    npc.group.add(umbrella.group);
    return {
      id: roamer.id, npc, hit, seenSeq: -1, talked: false, sit: 0, hobby: 0, hobbyTime: 0, seat: null, layers: [],
      umbrella, rain: 0, open: 1, shoulder: 0
    };
  });
  return {
    root,
    list,
    targets: list.map((r) => r.hit),
    dispose() {
      for (const r of list) {
        r.umbrella.dispose();
        r.npc.dispose();
      }
      hitGeometry.dispose();
      hitMaterial.dispose();
    }
  };
}

/** 한 프레임: 행동 규칙의 자리·방향·상태를 모델로 옮기고 동작·시선을 진행한다. */
export function poseRoamers(
  built: ReturnType<typeof buildRoamers>,
  roaming: VillageRoaming,
  delta: number,
  player: THREE.Vector3 | null,
  reduceMotion: boolean,
  raining = false
): void {
  for (const entry of built.list) {
    const roamer = roaming.roamer(entry.id);
    if (!roamer) continue;
    const { npc } = entry;
    npc.reduceMotion = reduceMotion;
    // 앉기: 벤치 앞(행동 규칙의 자리)에서 좌석으로 미끄러져 앉고, 일어날 때는 벤치 앞으로 돌아온다
    const blendStep = reduceMotion ? 1 : Math.max(0, delta) / ROAMER_POSE_BLEND;
    const bench = roamer.state === "sit" ? roaming.benchOf(roamer.bench) : undefined;
    if (bench) {
      entry.seat = { x: bench.x + Math.sin(bench.heading) * BENCH_SEAT.forward, z: bench.z + Math.cos(bench.heading) * BENCH_SEAT.forward };
    }
    entry.sit = towards(entry.sit, bench ? 1 : 0, blendStep);
    if (entry.sit === 0) entry.seat = null;
    const sitW = entry.seat ? ease(entry.sit) : 0;
    const seat = entry.seat;
    npc.group.position.set(
      seat ? roamer.x + (seat.x - roamer.x) * sitW : roamer.x,
      0,
      seat ? roamer.z + (seat.z - roamer.z) * sitW : roamer.z
    );
    npc.steer(roamer.heading);
    // 취미: 상태에 들어오면 처음부터, 풀 때는 무게만 내린다
    if (roamer.state === "hobby") {
      if (entry.hobby === 0) entry.hobbyTime = 0;
      entry.hobbyTime += Math.max(0, delta);
    }
    entry.hobby = towards(entry.hobby, roamer.state === "hobby" ? 1 : 0, blendStep);
    const layers = entry.layers;
    layers.length = 0;
    if (sitW > 0) layers.push({ pose: sitPose(npc.rig.hipsHeight, roamer.stateTime, reduceMotion), weight: sitW });
    if (entry.hobby > 0) layers.push({ pose: hobbyPose(entry.id, entry.hobbyTime, reduceMotion), weight: ease(entry.hobby) });
    // 우산: 비 무게·펴기·젖히기를 섞고, 편 우산을 든 만큼 오른팔을 든다
    const mode = umbrellaModeOf(roamer);
    entry.rain = towards(entry.rain, raining ? 1 : 0, blendStep);
    entry.open = towards(entry.open, mode === "closed" ? 0 : 1, blendStep);
    entry.shoulder = towards(entry.shoulder, mode === "shoulder" ? 1 : 0, blendStep);
    const lift = ease(entry.rain) * ease(entry.open);
    if (lift > 0) {
      const back = ease(entry.shoulder);
      if (back < 1) layers.push({ pose: UMBRELLA_ARM.open, weight: lift * (1 - back) });
      if (back > 0) layers.push({ pose: UMBRELLA_ARM.shoulder, weight: lift * back });
    }
    npc.setPoses(layers);
    const walking = roamer.state === "walk";
    npc.setWalking(walking, walking ? roamer.speed / WALK_CLIP_SPEED : 1);
    if (entry.seenSeq !== roamer.motionSeq) {
      entry.seenSeq = roamer.motionSeq;
      entry.talked = false;
      startRoamerMotion(npc, roamer);
    } else if (roamer.state === "social" && roamer.socialLead && roamer.chatter === null && !entry.talked && npc.motion() === "idle") {
      // 먼저 인사한 쪽도 인사를 마치면 수다를 이어 간다
      entry.talked = true;
      npc.react("Talk");
    }
    // 머리 시선: 플레이어에게 인사하거나 대화하는 동안(벤치에 앉아 있을 때도)은 플레이어를, 이웃끼리 수다를 떠는 동안은 상대 머리를 본다
    let look: THREE.Vector3 | null = null;
    if ((roamer.state === "greetPlayer" || roamer.state === "talking" || roamer.state === "sit") && player) look = player;
    else if (roamer.state === "social" && roamer.partner) {
      const other = roaming.roamer(roamer.partner);
      if (other) look = socialLook.set(other.x, 1.75, other.z);
    }
    npc.update(delta, look);
    placeUmbrella(entry, walking);
  }
}
const socialLook = new THREE.Vector3();
const handAt = new THREE.Vector3();

/** 우산을 오른손 자리(이웃 묶음 기준)에 옮기고 펴기·젖히기를 정한다(자세를 얹은 뒤). */
function placeUmbrella(entry: BuiltRoamer, walking: boolean): void {
  const { npc, umbrella } = entry;
  const hand = npc.rig.bones.hand_r;
  if (entry.rain <= 0 || !hand) {
    umbrella.group.visible = false;
    return;
  }
  hand.updateWorldMatrix(true, false);
  hand.getWorldPosition(handAt);
  npc.group.worldToLocal(handAt);
  poseUmbrella(umbrella, {
    hand: handAt, rain: entry.rain, open: ease(entry.open), shoulder: ease(entry.shoulder), top: npc.rig.height, walking
  });
}

export interface VillageRoamersProps {
  roaming: VillageRoaming;
  kit: ToonKit;
  outline: number;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  lookAt: MutableRefObject<CharacterHandle | null>;
  /** 동작 줄이기(화면의 sim.reduceMotion). */
  motion: { readonly reduceMotion: boolean };
  /** 대화 중 이웃의 반응(Talk·Surprised). 그 이웃이 산책 중이면 한다. */
  reaction?: ResidentReaction;
  /** 마을에 비가 오는지(비·천둥 번개). 오면 시그니처 우산을 편다. */
  raining?: boolean;
}

export function VillageRoamers({ roaming, kit, outline, pickTargets, lookAt, motion, reaction, raining = false }: VillageRoamersProps) {
  const urls = useMemo(() => roaming.roamers.map((r) => ROAMER_MODELS[r.id]), [roaming]);
  const gltfs = useLoader(GLTFLoader, urls as unknown as string[]) as GLTF[];
  const built = useMemo(() => buildRoamers(roaming, gltfs, kit), [roaming, gltfs, kit]);
  const { gl, camera, scene } = useThree();
  useEffect(() => {
    pickTargets.current = built.targets;
    try {
      // 셰이더·그림을 미리 준비해 처음 보일 때 끊기지 않게 한다
      warmUpScenes(gl, camera, [built.root], scene);
    } catch (error) {
      console.warn("[lobby3d] 산책 이웃 셰이더를 미리 준비하지 못했습니다", error);
    }
    return () => {
      if (pickTargets.current === built.targets) pickTargets.current = [];
      built.dispose();
    };
  }, [built, pickTargets, gl, camera, scene]);
  useEffect(() => {
    for (const r of built.list) r.npc.setOutline(outline);
  }, [built, outline]);
  const clip = reaction?.clip;
  const sequence = reaction?.sequence;
  const reactId = reaction?.npcId;
  useEffect(() => {
    if (!clip || !reactId) return;
    built.list.find((r) => r.id === reactId)?.npc.react(clip);
  }, [built, clip, reactId, sequence]);
  const lookPoint = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    poseRoamers(built, roaming, delta, playerLookPoint(lookAt.current?.group, lookPoint), motion.reduceMotion, raining);
  });
  // eslint-disable-next-line react/no-unknown-property
  return <primitive object={built.root} />;
}

/** 산책 이웃 모델을 읽지 못해도 마을은 그대로 둔다(이웃만 빠진다). */
export class VillageRoamersErrorBoundary extends Component<{ urls: readonly number[]; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 산책 이웃 모델을 읽지 못했습니다", error);
    useLoader.clear(GLTFLoader, this.props.urls as unknown as string[]);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
