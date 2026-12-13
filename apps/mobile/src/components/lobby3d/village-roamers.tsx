import { WATER_SURFACE_Y } from "@/lib/lobby3d/village-water-depth";
import { terrainLift } from "@/lib/lobby3d/village-terrain";
import { useFrame, useLoader, useThree } from "@react-three/fiber/native";
import { Component, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import type { NpcReaction } from "@/lib/npc-dialogue";
import type { NpcRelationshipTone } from "@/lib/types";
import { biteIntervals, fishingBite } from "@/lib/lobby3d/village-activities";
import { npcBumpFx } from "@/lib/lobby3d/npc-bump";
import { jogRunning, type Roamer, type VillageRoaming } from "@/lib/lobby3d/village-roaming";
import type { CharacterHandle, ToonKit } from "./lobby3d-character";
import { buildNpc, playerLookPoint, type BuiltNpc } from "./lobby3d-npc";
import {
  UMBRELLA_ARM, benchSeatPoint, daydreamPose, fishPose, hobbyPose, jogBreathePose, jogPose, readPose, sitPose, warmHandsPose, waterPose, type PoseLayer, type SeatShape
} from "./lobby3d-npc-pose";
import { buildNpcProps, poseNpcProps, type BuiltNpcProps } from "./lobby3d-npc-props";
import { buildUmbrella, poseUmbrella, type BuiltUmbrella, type UmbrellaMode } from "./lobby3d-npc-umbrella";
import { warmUpScenes } from "./canvas/warmup";

// 마을을 산책하는 이웃(2~3명)의 3D. 지금 산책 중인 이웃의 모델만 읽어 그린다(모바일 30fps·메모리).
// 자리·방향·상태는 화면이 진행하는 산책 행동 규칙(VillageRoaming)을 그대로 옮기고, 상태가 바뀔 때 한 번 하는 동작(인사·딴짓·수다)을 시작한다.
// 머리 위 3D 말풍선은 없다(village-npc-neighbor 규칙). 누르기 판정은 보이지 않는 캡슐(userData.roamer)이 받는다.
// 벤치에 앉기(sit)와 취미 동작(hobby)은 절차적 본 자세(lobby3d-npc-pose)를 무게로 섞어 얹는다: 앉을 때는 벤치 앞에서 좌석으로 미끄러져 앉고,
// 일어나거나(대화·인사로) 취미를 풀 때는 같은 시간 동안 자세를 부드럽게 푼다.
// 비가 오면(raining) 이웃마다 시그니처 색 우산(lobby3d-npc-umbrella)을 오른손에 들고 오른팔을 들어 머리 위로 편다.
// 대화 중에는 어깨 뒤로 젖혀 얼굴·대화 카메라를 비우고, 벤치에 앉거나 취미 동작을 할 때는 접어 손에 늘어뜨린다. 비가 그치면 줄어들며 숨는다.
// 느긋한 활동(2026-12-06): 벤치 멍 때리기·책 읽기(앉은 자세 위에), 낚시·물주기·조깅(서 있는 클립 위에)의 절차적 자세를 같은 방식으로 섞고,
// 책·낚싯대·물뿌리개 소품(lobby3d-npc-props)을 손 자리에 든다. 소품은 그 활동 상태일 때만 보여, 말을 걸거나 수다·인사로 바뀌면 바로 숨는다.
// 조깅은 Walk 클립을 JOG_CLIP_SCALE배로 돌린다. 활동 중에는 플레이어가 곁(greetExit 안)에 올 때만 고개를 돌려 본다.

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
/** 조깅할 때 Walk 클립 재생 배율. */
export const JOG_CLIP_SCALE = 1.55;

/** 앉기·취미 자세로 섞어 들어가고 나오는 시간(초). */
export const ROAMER_POSE_BLEND = 0.45;

/** 누르기 판정 자료: 산책 이웃을 누르면 그 이웃과 대화하러 간다. */
export interface RoamerPickData {
  roamer?: NeighborId;
}

interface BuiltRoamer {
  id: NeighborId;
  opacity: number;
  fadeMaterials: THREE.MeshToonMaterial[];
  npc: BuiltNpc;
  hit: THREE.Mesh;
  /** 마지막으로 본 상태 번호(바뀌면 그 상태의 동작을 시작한다). */
  seenSeq: number;
  /** 마지막으로 본 관계 톤(서운·냉랭에서 평소로 풀리면 화해 미소 펄스). */
  seenTone: NpcRelationshipTone | null;
  /** social에서 인사(Greet)를 마친 뒤 수다(Talk)로 넘어갔는지. */
  talked: boolean;
  /** 앉기·취미 자세 무게(0~1)와 취미를 시작하고 지난 시간. */
  sit: number;
  hobby: number;
  hobbyTime: number;
  /** 앉은(앉던) 좌석 자리(세계 바닥 좌표). 일어나는 동안에도 여기서 벤치 앞으로 돌아온다. */
  seat: { x: number; z: number } | null;
  /** 앉은(앉았던) 좌석 모양: 광장 벤치·캠핑 의자·통나무 스툴마다 높이·등받이가 다르다(일어나며 섞을 때도 쓴다). */
  seatShape: SeatShape | null;
  /** 이번 프레임에 얹을 자세(배열을 다시 만들지 않는다). */
  layers: PoseLayer[];
  /** 시그니처 우산과 비 무게·펴진 정도·어깨 뒤로 젖힌 정도(0~1). */
  umbrella: BuiltUmbrella;
  rain: number;
  open: number;
  shoulder: number;
  /** 활동 소품(책·낚싯대·물뿌리개). */
  props: BuiltNpcProps;
  /** 활동 자세 무게(0~1)와 지금 활동을 시작하고 지난 시간(초). */
  acts: Record<ActKind, number>;
  actTime: number;
  /** 이웃마다 다른 낚시 입질 간격과, 지난 프레임에 입질 중이었는지(입질이 시작될 때 한 번 놀란다). */
  bites: readonly number[];
  biting: boolean;
}

/** 활동 자세 종류. */
type ActKind = "daydream" | "read" | "fish" | "water" | "warm" | "jog" | "breathe";
const ACT_KINDS: readonly ActKind[] = ["daydream", "read", "fish", "water", "warm", "jog", "breathe"];

/** 이번 프레임에 할 활동 자세(없으면 null). */
export function activityOf(roamer: Roamer): ActKind | null {
  switch (roamer.state) {
    case "sit":
      return roamer.sitMode === "read" ? "read" : "daydream";
    case "fish":
      return "fish";
    case "water":
      return "water";
    case "warm":
      return "warm";
    case "jog":
      return jogRunning(roamer) ? "jog" : "breathe";
    default:
      return null;
  }
}

/** 우산을 드는 모양: 대화 중(플레이어와 마주 봄)이면 어깨 뒤로 젖히고, 앉거나 취미 동작을 하면 접는다. */
export function umbrellaModeOf(roamer: Roamer): UmbrellaMode {
  if (roamer.state === "sit" || roamer.state === "hobby" || roamer.state === "fish" || roamer.state === "water" || roamer.state === "warm" || roamer.state === "jog") return "closed";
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

export function buildRoamers(roaming: VillageRoaming, gltfs: readonly GLTF[], kit: ToonKit, residents: readonly Roamer[] = roaming.roamers) {
  const root = new THREE.Group();
  root.name = "village-roamers";
  const hitGeometry = new THREE.CapsuleGeometry(0.48, 1.35, 4, 10);
  const hitMaterial = new THREE.MeshBasicMaterial();
  const list: BuiltRoamer[] = residents.map((roamer, index) => {
    const materialStart = kit.toonMaterials.length;
    const npc = buildNpc(gltfs[index], kit, {
      name: `roamer-${roamer.id}`, scale: ROAMER_SCALE, heading: roamer.heading, autoFidget: false, bumpId: roamer.id, bumpTurn: false
    });
    npc.group.position.set(roamer.x, terrainLift(roaming.data.terrain, roamer.x, roamer.z), roamer.z);
    const hit = new THREE.Mesh(hitGeometry, hitMaterial);
    hit.position.set(0, 1.15, 0);
    hit.visible = false;
    (hit.userData as RoamerPickData).roamer = roamer.id;
    npc.group.add(hit);
    root.add(npc.group);
    const umbrella = buildUmbrella(roamer.id, kit);
    npc.group.add(umbrella.group);
    const props = buildNpcProps(roamer.id, kit);
    npc.group.add(props.group);
    const initialTone = roaming.relationshipTone(roamer.id);
    npc.setRelationshipTone(initialTone);
    return {
      id: roamer.id, opacity: 1, fadeMaterials: kit.toonMaterials.slice(materialStart),
      npc, hit, seenSeq: -1, seenTone: initialTone, talked: false, sit: 0, hobby: 0, hobbyTime: 0, seat: null, seatShape: null, layers: [],
      umbrella, rain: 0, open: 1, shoulder: 0,
      props, acts: { daydream: 0, read: 0, fish: 0, water: 0, warm: 0, jog: 0, breathe: 0 }, actTime: 0, bites: biteIntervals(roamer.id), biting: false
    };
  });
  return {
    root,
    list,
    targets: list.map((r) => r.hit),
    dispose() {
      for (const r of list) {
        r.umbrella.dispose();
        r.props.dispose();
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
  raining = false,
  relationshipTone?: (id: NeighborId) => NpcRelationshipTone | null
): void {
  for (const entry of built.list) {
    const roamer = roaming.roamer(entry.id);
    const { npc } = entry;
    npc.group.visible = Boolean(roamer);
    if (!roamer) continue;
    const tone = relationshipTone ? relationshipTone(entry.id) : roaming.relationshipTone(entry.id);
    npc.setRelationshipTone(tone);
    if (entry.seenTone !== null && tone === null) npc.pulseHappy();
    entry.seenTone = tone;
    const inDialogue = roamer.state === "talking" || roaming.talkTarget === roamer.id;
    npc.setInDialogue(inDialogue);
    const opacity = roaming.opacity(entry.id);
    if (opacity !== entry.opacity) {
      for (const material of entry.fadeMaterials) {
        if (material.transparent !== (opacity < 1)) {
          material.transparent = opacity < 1;
          material.needsUpdate = true;
        }
        material.opacity = opacity;
      }
      entry.opacity = opacity;
    }
    npc.reduceMotion = reduceMotion;
    // 앉기: 벤치 앞(행동 규칙의 자리)에서 좌석으로 미끄러져 앉고, 일어날 때는 벤치 앞으로 돌아온다
    const blendStep = reduceMotion ? 1 : Math.max(0, delta) / ROAMER_POSE_BLEND;
    const bench = roamer.state === "sit" ? roaming.benchOf(roamer.bench) : undefined;
    if (bench) {
      const seat = benchSeatPoint(bench);
      entry.seat = { x: seat.x, z: seat.z };
      entry.seatShape = { seatHeight: bench.seatHeight, backSupport: bench.backSupport };
    }
    entry.sit = towards(entry.sit, bench ? 1 : 0, blendStep);
    if (entry.sit === 0) {
      entry.seat = null;
      entry.seatShape = null;
    }
    const sitW = entry.seat ? ease(entry.sit) : 0;
    const seat = entry.seat;
    const px = seat ? roamer.x + (seat.x - roamer.x) * sitW : roamer.x;
    const pz = seat ? roamer.z + (seat.z - roamer.z) * sitW : roamer.z;
    // 나무 다리(아치)·부두 판 위에서는 판 높이만큼 몸을 올린다
    npc.group.position.set(px, terrainLift(roaming.data.terrain, px, pz), pz);
    npc.steer(roamer.heading);
    // 취미: 상태에 들어오면 처음부터, 풀 때는 무게만 내린다
    if (roamer.state === "hobby") {
      if (entry.hobby === 0) entry.hobbyTime = 0;
      entry.hobbyTime += Math.max(0, delta);
    }
    entry.hobby = towards(entry.hobby, roamer.state === "hobby" ? 1 : 0, blendStep);
    // 활동: 새 상태로 들어올 때 시간을 처음부터 잰다(풀 때는 시간을 이어 가며 무게만 내린다)
    const act = activityOf(roamer);
    if (entry.seenSeq !== roamer.motionSeq && act) entry.actTime = 0;
    entry.actTime += Math.max(0, delta);
    for (const kind of ACT_KINDS) entry.acts[kind] = towards(entry.acts[kind], act === kind ? 1 : 0, blendStep);
    const layers = entry.layers;
    layers.length = 0;
    if (sitW > 0) layers.push({ pose: sitPose(npc.rig.hipsHeight, roamer.stateTime, reduceMotion, entry.seatShape ?? undefined), weight: sitW });
    if (entry.hobby > 0) layers.push({ pose: hobbyPose(entry.id, entry.hobbyTime, reduceMotion), weight: ease(entry.hobby) });
    const bite = act === "fish" ? fishingBite(entry.actTime, entry.bites) : 0;
    const t = entry.actTime;
    const a = entry.acts;
    if (a.daydream > 0) layers.push({ pose: daydreamPose(t, reduceMotion), weight: ease(a.daydream) * sitW });
    if (a.read > 0) layers.push({ pose: readPose(t, reduceMotion), weight: ease(a.read) * sitW });
    if (a.fish > 0) layers.push({ pose: fishPose(t, bite, reduceMotion), weight: ease(a.fish) });
    if (a.water > 0) layers.push({ pose: waterPose(t, reduceMotion), weight: ease(a.water) });
    if (a.warm > 0) layers.push({ pose: warmHandsPose(t, reduceMotion), weight: ease(a.warm) });
    if (a.jog > 0) layers.push({ pose: jogPose(t, reduceMotion), weight: ease(a.jog) });
    if (a.breathe > 0) layers.push({ pose: jogBreathePose(Math.max(0, t - roamer.jogRun), reduceMotion), weight: ease(a.breathe) });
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
    const jogging = act === "jog";
    npc.setWalking(walking || jogging, jogging ? JOG_CLIP_SCALE : walking ? roamer.speed / WALK_CLIP_SPEED : 1);
    // 찌가 잠기기 시작하면 살짝 놀란다(동작 줄이기면 놀라지 않고 낚싯대만 든다)
    if (bite > 0 && !entry.biting && !reduceMotion) npc.react("Surprised");
    entry.biting = bite > 0;
    if (entry.seenSeq !== roamer.motionSeq) {
      entry.seenSeq = roamer.motionSeq;
      entry.talked = false;
      startRoamerMotion(npc, roamer);
    } else if (roamer.state === "social" && roamer.socialLead && roamer.chatter === null && !entry.talked && npc.motion() === "idle") {
      // 먼저 인사한 쪽도 인사를 마치면 수다를 이어 간다
      entry.talked = true;
      npc.react("Talk");
    }
    // 머리 시선: 플레이어에게 인사하거나 대화하는 동안은 플레이어를, 이웃끼리 수다를 떠는 동안은 상대 머리를 본다.
    // 벤치·낚시·물주기 중에는 플레이어가 곁에 왔을 때만 고개를 돌린다(냉랭 -2는 야외 활동 중 플레이어를 주시하지 않는다).
    // 냉랭(-2) 이웃이 활동 밖(걷기·쉬기·딴짓·취미·조깅)에 있을 때는 플레이어 위치를 넘겨 시선 회피를 적용한다.
    let look: THREE.Vector3 | null = null;
    let gazeTarget: "player" | "other" = "player";
    // 부딪힌 뒤 잠깐은(npcBumpFx.noticing) 무엇을 하든 플레이어를 본다
    // 말을 건 이웃은 하던 활동 자세(앉기·낚시·물주기·숨 고르기)를 지킨 채로도 플레이어를 본다
    if ((roamer.state === "greetPlayer" || inDialogue || npcBumpFx.noticing(entry.id, Date.now())) && player) look = player;
    else if ((roamer.state === "sit" || roamer.state === "fish" || roamer.state === "water" || roamer.state === "warm") && roamer.greetingExit !== null && tone !== "distant") look = player;
    else if (roamer.state === "social" && roamer.partner) {
      const other = roaming.roamer(roamer.partner);
      if (other) {
        look = socialLook.set(other.x, 1.75, other.z);
        gazeTarget = "other";
      }
    } else if (tone === "distant" && player && roamer.state !== "sit" && roamer.state !== "fish" && roamer.state !== "water" && roamer.state !== "warm") {
      look = player;
    }
    if (gazeTarget === "other") npc.update(delta, look, { target: "other" });
    else npc.update(delta, look);
    placeUmbrella(entry, walking);
    placeProps(entry, roamer, bite, reduceMotion);
  }
}
const socialLook = new THREE.Vector3();
const handAt = new THREE.Vector3();
const handLAt = new THREE.Vector3();

/** 활동 소품을 보이거나 숨기고 손 자리에 옮긴다(자세를 얹은 뒤). 책은 다 앉은 뒤에 펼친다. */
function placeProps(entry: BuiltRoamer, roamer: Roamer, bite: number, reduceMotion: boolean): void {
  const { npc, props } = entry;
  const show = {
    book: roamer.state === "sit" && roamer.sitMode === "read" && entry.sit >= 0.6,
    fishing: roamer.state === "fish",
    can: roamer.state === "water"
  };
  const hand = npc.rig.bones.hand_r;
  if (!hand || (!show.book && !show.fishing && !show.can)) {
    poseNpcProps(props, { book: false, fishing: false, can: false }, { handR: handAt, handL: null, t: 0, bite: 0, reduceMotion });
    return;
  }
  hand.updateWorldMatrix(true, false);
  hand.getWorldPosition(handAt);
  npc.group.worldToLocal(handAt);
  const left = npc.rig.bones.hand_l;
  if (left) {
    left.updateWorldMatrix(true, false);
    left.getWorldPosition(handLAt);
    npc.group.worldToLocal(handLAt);
  }
  poseNpcProps(props, show, { handR: handAt, handL: left ? handLAt : null, t: entry.actTime, seaLevel: WATER_SURFACE_Y - npc.group.position.y, bite, reduceMotion });
}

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
  reaction?: NpcReaction;
  /** 마을에 비가 오는지(비·천둥 번개). 오면 시그니처 우산을 편다. */
  raining?: boolean;
  /** 산책 이웃별 관계 톤 조회(없으면 roaming의 relationship 조회를 사용). */
  relationshipTone?: (id: NeighborId) => NpcRelationshipTone | null;
}

export function VillageRoamers({ resident, roaming, kit, outline, pickTargets, lookAt, motion, reaction, raining = false, relationshipTone }: VillageRoamersProps & { resident: Roamer }) {
  const url = ROAMER_MODELS[resident.id];
  const gltf = useLoader(GLTFLoader, url as unknown as string);
  const built = useMemo(() => buildRoamers(roaming, [gltf], kit, [resident]), [roaming, gltf, kit, resident]);
  const { gl, camera, scene } = useThree();
  useEffect(() => {
    pickTargets.current.push(...built.targets);
    try {
      // 셰이더·그림을 미리 준비해 처음 보일 때 끊기지 않게 한다
      warmUpScenes(gl, camera, [built.root], scene);
    } catch (error) {
      console.warn("[lobby3d] 산책 이웃 셰이더를 미리 준비하지 못했습니다", error);
    }
    return () => {
      pickTargets.current = pickTargets.current.filter(target => target !== built.targets[0]);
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
    poseRoamers(built, roaming, delta, playerLookPoint(lookAt.current?.group, lookPoint), motion.reduceMotion, raining, relationshipTone);
  });
  // eslint-disable-next-line react/no-unknown-property
  return <primitive object={built.root} />;
}

/** 산책 이웃 모델을 읽지 못해도 마을은 그대로 둔다(이웃만 빠진다). */
export class VillageRoamersErrorBoundary extends Component<{ url: number; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 산책 이웃 모델을 읽지 못했습니다", error);
    useLoader.clear(GLTFLoader, this.props.url as unknown as string);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
