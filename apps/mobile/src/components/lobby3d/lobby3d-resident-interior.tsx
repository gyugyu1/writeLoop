import { useFrame, useLoader, useThree } from "@react-three/fiber/native";
import { Component, useEffect, useMemo, useRef, useSyncExternalStore, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RESIDENT_INTERIORS, type ResidentArea } from "@/lib/lobby3d/resident-interiors";
import type { NpcReaction } from "@/lib/npc-dialogue";
import { npcRelationshipTone, subscribeNpcRelationships } from "@/lib/npc-relationship-cache";
import type { NpcRelationshipTone } from "@/lib/types";
import { isNeighborId, type NeighborId } from "@/lib/lobby3d/neighbor-house";
import { buildNpc, followNpcCue, neighborGreetOpenNow, playerLookPoint, type BuiltNpc, type NpcCue } from "./lobby3d-npc";
import type { CharacterHandle, ToonKit } from "./lobby3d-character";
import type { DaylightState } from "./lobby3d-daylight";
import { convertMaterials, INDOOR_OUTSIDE_COLOR } from "./lobby3d-shop";
import { buildExitCorridor } from "./exit-corridor-mesh";

/* eslint-disable @typescript-eslint/no-require-imports */
const assets = {
  hairSalon: [require("../../../assets/models/neighbors/hair-salon-interior.glb"), require("../../../assets/models/neighbors/leo.glb")],
  makeupShop: [require("../../../assets/models/neighbors/makeup-shop-interior.glb"), require("../../../assets/models/neighbors/celine.glb")],
  oliverHouse: [require("../../../assets/models/neighbors/oliver-house-interior.glb"), require("../../../assets/models/neighbors/oliver.glb")],
  hazelHouse: [require("../../../assets/models/neighbors/hazel-house-interior.glb"), require("../../../assets/models/neighbors/hazel.glb")],
  miloHouse: [require("../../../assets/models/neighbors/milo-house-interior.glb"), require("../../../assets/models/neighbors/milo.glb")],
  lunaHouse: [require("../../../assets/models/neighbors/luna-house-interior.glb"), require("../../../assets/models/neighbors/luna.glb")],
  kyleHouse: [require("../../../assets/models/neighbors/kyle-house-interior.glb"), require("../../../assets/models/neighbors/kyle.glb")],
  interiorShop: [require("../../../assets/models/neighbors/interior-shop-interior.glb"), require("../../../assets/models/neighbors/bruno.glb")]
} satisfies Record<ResidentArea, string[]>;
/* eslint-enable @typescript-eslint/no-require-imports */

export function buildResidentInterior(area: ResidentArea, interior: GLTF, resident: GLTF, kit: ToonKit, occupied = true) {
  const house = RESIDENT_INTERIORS[area];
  const root = new THREE.Group();
  const room = interior.scene.clone(true);
  room.position.set(house.grid.offsetXZ[0], 0, house.grid.offsetXZ[1]);
  const owned: THREE.Material[] = [];
  const glows = new Map<THREE.MeshLambertMaterial, number>();
  convertMaterials(room, owned, glows);
  const keeper = buildNpc(resident, kit, { name: house.id, scale: 2.27, heading: house.stand.heading, bumpId: house.id });
  keeper.group.position.set(house.stand.x, house.stand.y, house.stand.z);
  const hitMaterial = new THREE.MeshBasicMaterial();
  const npcHit = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 1.35, 4, 10), hitMaterial);
  npcHit.position.set(house.stand.x, house.stand.y + 1.15, house.stand.z);
  npcHit.userData.shopPlace = house.id;
  const doorHit = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.4, 0.6), hitMaterial);
  doorHit.position.set(house.door.x, house.door.y + 0.2, house.door.z);
  doorHit.userData.shopPlace = house.exit.id;
  const hitboxes = [npcHit, doorHit];
  for (const hit of hitboxes) hit.visible = false;
  // 출구 앞 돌출 현관 통로 발판: 누르면 통로 안까지 걸어 들어간다(문을 누른 것과 같다)
  const corridor = buildExitCorridor(house.corridor, { place: house.exit.id });
  keeper.group.visible = occupied;
  const targets: THREE.Object3D[] = occupied ? [...hitboxes] : [doorHit];
  if ("stations" in house) {
    for (const station of house.stations) {
      const group = room.getObjectByName(station.node);
      if (!group) throw new Error(`거울 노드를 찾을 수 없습니다: ${station.node}`);
      group.traverse((part) => { part.userData.shopPlace = station.id; });
      targets.push(group);
    }
  }
  // 통로 발판은 누르기 대상 맨 뒤(문·주민·거울 다음)
  targets.push(corridor.group);
  const ambient = new THREE.AmbientLight();
  const sun = new THREE.DirectionalLight();
  sun.position.set(room.position.x - 3, 8, room.position.z + 6);
  sun.target.position.copy(room.position);
  root.add(room, corridor.group, keeper.group, ...hitboxes, ambient, sun, sun.target);
  return {
    root, targets, keeper, corridor: corridor.group,
    light(daylight: DaylightState) {
      const a = daylight.ambience;
      ambient.color.setHex(a.ambientColor);
      ambient.intensity = a.ambientIntensity;
      sun.color.setHex(a.sunColor);
      sun.intensity = a.sunIntensity;
      for (const [material, strength] of glows) material.emissiveIntensity = strength * daylight.ceiling;
    },
    dispose() {
      keeper.dispose();
      for (const material of owned) material.dispose();
      for (const hit of hitboxes) hit.geometry.dispose();
      hitMaterial.dispose();
      corridor.dispose();
    }
  };
}

export interface ResidentInteriorProps {
  area: ResidentArea;
  occupied?: boolean;
  daylight: DaylightState;
  kit: ToonKit;
  outline: number;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  lookAt: MutableRefObject<CharacterHandle | null>;
  npcCue: NpcCue;
  keeperRef?: MutableRefObject<BuiltNpc | null>;
  reaction?: NpcReaction;
  relationshipTone?: NpcRelationshipTone | null;
  onGreeted?: (id: NeighborId) => void;
}

export function ResidentInteriorModel({ area, occupied = true, daylight, kit, outline, pickTargets, lookAt, npcCue, keeperRef, reaction, relationshipTone, onGreeted }: ResidentInteriorProps) {
  const [room, resident] = useLoader(GLTFLoader, assets[area]);
  const built = useMemo(() => buildResidentInterior(area, room, resident, kit, occupied), [area, room, resident, kit, occupied]);
  useEffect(() => {
    if (keeperRef) keeperRef.current = built.keeper;
    return () => {
      if (keeperRef?.current === built.keeper) keeperRef.current = null;
    };
  }, [built, keeperRef]);
  const scene = useThree().scene;
  useEffect(() => {
    scene.background = new THREE.Color(INDOOR_OUTSIDE_COLOR);
    pickTargets.current = built.targets;
    return () => {
      if (pickTargets.current === built.targets) pickTargets.current = [];
      built.dispose();
    };
  }, [scene, built, pickTargets]);
  useEffect(() => built.keeper.setOutline(outline), [built, outline]);
  const seenGreets = useRef(npcCue.npcGreets);
  const lookPoint = useMemo(() => new THREE.Vector3(), []);
  const wasGreeting = useRef(false);
  const greetOpened = useRef(false);
  const id = RESIDENT_INTERIORS[area].id;
  const cachedTone = useSyncExternalStore(
    subscribeNpcRelationships,
    () => npcRelationshipTone(id),
    () => npcRelationshipTone(id)
  );
  const tone = relationshipTone !== undefined ? relationshipTone : cachedTone;
  const toneRef = useRef(tone);
  toneRef.current = tone;
  const prevTone = useRef<NpcRelationshipTone | null>(tone);
  useEffect(() => {
    built.keeper.setRelationshipTone(tone);
    if (prevTone.current !== null && tone === null) built.keeper.pulseHappy();
    prevTone.current = tone;
  }, [built, tone]);
  const clip = reaction?.npcId === id ? reaction.clip : undefined;
  const sequence = reaction?.sequence;
  useEffect(() => {
    if (clip) built.keeper.react(clip);
  }, [built, clip, sequence]);
  useFrame((_, delta) => {
    built.keeper.setRelationshipTone(toneRef.current);
    seenGreets.current = followNpcCue(built.keeper, npcCue, seenGreets.current);
    built.keeper.update(delta, playerLookPoint(lookAt.current?.group, lookPoint));
    built.light(daylight);
    if (!isNeighborId(id)) return;
    // 인사를 끝까지 기다리지 않고 손 흔들기가 보일 만큼만 기다렸다 대화창을 연다
    const greeting = built.keeper.motion() === "greet";
    if (neighborGreetOpenNow(built.keeper.motion(), built.keeper.motionTime(), wasGreeting.current, greetOpened.current)) {
      greetOpened.current = true;
      onGreeted?.(id);
    }
    if (!greeting) greetOpened.current = false;
    wasGreeting.current = greeting;
  });
  // eslint-disable-next-line react/no-unknown-property
  return <primitive object={built.root} />;
}

export class ResidentInteriorErrorBoundary extends Component<{ area: ResidentArea; children: ReactNode; onFailed?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 실내를 불러오지 못했습니다", error);
    useLoader.clear(GLTFLoader, assets[this.props.area]);
    this.props.onFailed?.();
  }
  render() { return this.state.failed ? null : this.props.children; }
}
