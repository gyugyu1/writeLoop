import { useFrame, useLoader, useThree } from "@react-three/fiber/native";
import { Component, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NEIGHBOR_HOUSES, type NeighborHouseArea, type NeighborId, type NeighborReaction } from "@/lib/lobby3d/neighbor-house";
import { buildNpc, followNpcCue, playerLookPoint, type NpcCue } from "./lobby3d-npc";
import type { CharacterHandle, ToonKit } from "./lobby3d-character";
import type { DaylightState } from "./lobby3d-daylight";
import { convertMaterials, INDOOR_OUTSIDE_COLOR } from "./lobby3d-shop";

/* eslint-disable @typescript-eslint/no-require-imports */
const assets = {
  oliverHouse: [require("../../../assets/models/neighbors/oliver-house-interior.glb"), require("../../../assets/models/neighbors/oliver.glb")],
  hazelHouse: [require("../../../assets/models/neighbors/hazel-house-interior.glb"), require("../../../assets/models/neighbors/hazel.glb")]
} satisfies Record<NeighborHouseArea, string[]>;
/* eslint-enable @typescript-eslint/no-require-imports */

export function buildNeighborHouse(area: NeighborHouseArea, interior: GLTF, resident: GLTF, kit: ToonKit) {
  const house = NEIGHBOR_HOUSES[area];
  const root = new THREE.Group();
  const room = interior.scene.clone(true);
  room.position.set(house.grid.offsetXZ[0], 0, house.grid.offsetXZ[1]);
  const owned: THREE.Material[] = [];
  const glows = new Map<THREE.MeshLambertMaterial, number>();
  convertMaterials(room, owned, glows);
  const keeper = buildNpc(resident, kit, { name: house.id, scale: 2.27, heading: house.stand.heading });
  keeper.group.position.set(house.stand.x, house.stand.y, house.stand.z);
  const hitMaterial = new THREE.MeshBasicMaterial();
  const npcHit = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 1.35, 4, 10), hitMaterial);
  npcHit.position.set(house.stand.x, house.stand.y + 1.15, house.stand.z);
  npcHit.userData.shopPlace = house.id;
  const doorHit = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.4, 0.6), hitMaterial);
  doorHit.position.set(house.door.x, house.door.y + 0.2, house.door.z);
  doorHit.userData.shopPlace = house.exit.id;
  const targets = [npcHit, doorHit];
  for (const hit of targets) hit.visible = false;
  const ambient = new THREE.AmbientLight();
  const sun = new THREE.DirectionalLight();
  sun.position.set(room.position.x - 3, 8, room.position.z + 6);
  sun.target.position.copy(room.position);
  root.add(room, keeper.group, ...targets, ambient, sun, sun.target);
  return {
    root, targets, keeper,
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
      for (const hit of targets) hit.geometry.dispose();
      hitMaterial.dispose();
    }
  };
}

export interface NeighborHouseProps {
  area: NeighborHouseArea;
  daylight: DaylightState;
  kit: ToonKit;
  outline: number;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  lookAt: MutableRefObject<CharacterHandle | null>;
  npcCue: NpcCue;
  reaction?: NeighborReaction;
  onGreeted?: (id: NeighborId) => void;
}

export function NeighborHouseModel({ area, daylight, kit, outline, pickTargets, lookAt, npcCue, reaction, onGreeted }: NeighborHouseProps) {
  const [room, resident] = useLoader(GLTFLoader, assets[area]);
  const built = useMemo(() => buildNeighborHouse(area, room, resident, kit), [area, room, resident, kit]);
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
  const id = NEIGHBOR_HOUSES[area].id;
  const clip = reaction?.npcId === id ? reaction.clip : undefined;
  const sequence = reaction?.sequence;
  useEffect(() => {
    if (clip) built.keeper.react(clip);
  }, [built, clip, sequence]);
  useFrame((_, delta) => {
    seenGreets.current = followNpcCue(built.keeper, npcCue, seenGreets.current);
    const greeting = built.keeper.motion() === "greet";
    built.keeper.update(delta, playerLookPoint(lookAt.current?.group, lookPoint));
    built.light(daylight);
    if (greeting && built.keeper.motion() !== "greet") onGreeted?.(id);
  });
  // eslint-disable-next-line react/no-unknown-property
  return <primitive object={built.root} />;
}

export class NeighborHouseErrorBoundary extends Component<{ area: NeighborHouseArea; children: ReactNode; onFailed?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 이웃집을 불러오지 못했습니다", error);
    useLoader.clear(GLTFLoader, assets[this.props.area]);
    this.props.onFailed?.();
  }
  render() { return this.state.failed ? null : this.props.children; }
}
