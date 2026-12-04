import * as THREE from "three";
import type { MutableRefObject } from "react";
import {
  SHOP_MARK_IDS,
  VILLAGE_MARK_IDS,
  clothingFloorOf,
  type LobbyArea,
  type PlaceId,
  type PointerHit
} from "@/lib/lobby3d/engine";
import type { VillageData } from "@/lib/lobby3d/village";
import { CLOTHING_PLACE_IDS, type ClothingPlaceId } from "@/lib/lobby3d/clothing-shop";
import { clothingProduct } from "@/lib/lobby3d/clothing-stock";
import { layoutItem } from "@/lib/lobby3d/lobby-layout";
import { RESIDENT_INTERIORS, isResidentInterior } from "@/lib/lobby3d/resident-interiors";
import type { CharacterHandle } from "../lobby3d-character";
import type { PetHandle } from "../lobby3d-pet";
import type * as ShopModule from "../lobby3d-shop";
import type * as ClothingModule from "../lobby3d-clothing-shop";
import { wallUnderRay } from "./edit-overlay";
import type { LobbyCanvasEdit, LobbyPointerPhase } from "./types";
import type { World } from "./world";

/** 마을 모델의 메시가 장소가 있는 건물(묶음 이름 bld-<id>, 합친 메시는 bld-<id>-mesh)에 속하면 그 장소. 아니면 null. */
export function villageBuildingMark(object: THREE.Object3D): PlaceId | null {
  for (let n: THREE.Object3D | null = object; n; n = n.parent) {
    const id = /^bld-([A-Za-z]+)/.exec(n.name)?.[1];
    if (id) return VILLAGE_MARK_IDS.includes(id as PlaceId) ? (id as PlaceId) : null;
  }
  return null;
}

/** 화면 이름표 상자의 반 크기(px). 화면(lobby3d-screen)의 이름표가 가운데에서 (-40, -22)만큼 옮겨 그려진다. */
const LABEL_HALF_WIDTH = 40;
const LABEL_HALF_HEIGHT = 22;

export interface PickerDeps {
  size: { width: number; height: number };
  camera: THREE.Camera;
  raycaster: THREE.Raycaster;
  world: World;
  villageData: VillageData;
  villageLabels: Record<PlaceId, THREE.Vector3>;
  shopLabels: Record<PlaceId, THREE.Vector3>;
  clothingLabels: Record<ClothingPlaceId, THREE.Vector3>;
  areaRef: MutableRefObject<LobbyArea>;
  character: MutableRefObject<CharacterHandle | null>;
  petHandle: MutableRefObject<PetHandle | null>;
  villagePick: MutableRefObject<THREE.Object3D[]>;
  shopPick: MutableRefObject<THREE.Object3D[]>;
  clothingPick: MutableRefObject<THREE.Object3D[]>;
  /** 지금 편집 모습(매 프레임 직접 읽는 곳이 있으면 그것). */
  currentEdit: () => LobbyCanvasEdit | null;
}

/** 화면을 누른 곳을 구역별로 판정하는 함수를 만든다(장면 부분이 다시 만들어질 때마다 새로 만든다). */
export function createPicker(deps: PickerDeps): (x: number, y: number, phase?: LobbyPointerPhase) => PointerHit | null {
  const { size, camera, raycaster, world, villageData, villageLabels, shopLabels, clothingLabels, areaRef, character, petHandle, villagePick, shopPick, clothingPick, currentEdit } = deps;
  // 누를 수 있는 인물: 플레이어와 (보이는) 라룹이 펫. 모델을 다 불러오기 전에는 누를 수 없다(그 자리는 바닥으로 본다)
  const actorTargets = (): THREE.Object3D[] => {
    const list: THREE.Object3D[] = [];
    if (character.current) list.push(character.current.group);
    if (petHandle.current?.group.visible) list.push(petHandle.current.group);
    return list;
  };
  const onPet = (hit: THREE.Intersection | undefined) => Boolean(hit && (hit.object.userData as { isPet?: boolean }).isPet);
  const pick = (x: number, y: number, phase?: LobbyPointerPhase): PointerHit | null => {
    if (size.width <= 0 || size.height <= 0) return null;
    const ndc = new THREE.Vector2((x / size.width) * 2 - 1, -(y / size.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const floorPoint = () => {
      const floorHit = new THREE.Vector3();
      return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), floorHit) ? { x: floorHit.x, z: floorHit.z } : null;
    };
    // 편집 모드: 가구만 누르기 판정을 받는다(라이트루프는 숨어 있다). 가장 앞에 맞은 가구를 고르되,
    // 탁상형 소품의 판정 앞에 맞은 것이 그 소품이 지금 올라간 받침 가구(딸린 의자 포함)뿐이면 소품을 먼저 고른다.
    // 받침 가구는 편집 중 배치에서 읽는다(꾸미기 중 다른 받침 가구로 옮기거나 꺼내도 3D는 다시 만들지 않는다).
    const editing = currentEdit();
    if (editing) {
      const hits = raycaster.intersectObjects(world.pieceObjects, true).filter((h) => !h.object.userData.stowed);
      const parentOf = (piece: unknown) => (typeof piece === "string" ? layoutItem(editing.layout, piece)?.on?.parent : undefined);
      const at = hits.findIndex((h) => parentOf(h.object.userData.pickPiece));
      const onParent = at > 0 && hits.slice(0, at).every((h) => h.object.userData.pickPiece === parentOf(hits[at].object.userData.pickPiece));
      const first = (onParent ? hits[at] : hits[0])?.object.userData as { pickPiece?: string } | undefined;
      return { point: floorPoint(), mark: null, onCharacter: false, piece: first?.pickPiece ?? null, wall: wallUnderRay(raycaster.ray) };
    }
    // 누르고 있거나 끄는 동안(이동)은 손가락 아래 바닥 점만 본다. 끌기는 바닥 점만 쓰는데, 이동 이벤트가 초당 수십 번 와서
    // 그때마다 라룹이·건물로 광선 판정을 하면(한 번 4~6ms, 가끔 60ms) 프레임이 끊겼다. 누르는 순간·꾸미기 편집은 아래 판정 그대로다
    if (phase === "move") return { point: floorPoint(), mark: null, onCharacter: false };
    // 가구점: 이름표를 누르면 그 장소, 아서·계산대·진열대(상품)·문을 누르면 그 장소, 그 밖의 실내 부품(벽·선반)은 맞은 자리를 누른 곳으로 본다.
    // 걸어갈 수 없는 곳이면 sim이 가장 가까운 곳으로 간다
    const indoor = areaRef.current;
    if (indoor === "shop" || isResidentInterior(indoor)) {
      for (const id of indoor === "shop" ? SHOP_MARK_IDS : RESIDENT_INTERIORS[indoor].labelIds) {
        const p = shopLabels[id].clone().project(camera);
        const lx = ((p.x + 1) / 2) * size.width;
        const ly = ((1 - p.y) / 2) * size.height;
        if (p.z < 1 && Math.abs(x - lx) <= LABEL_HALF_WIDTH && Math.abs(y - ly) <= LABEL_HALF_HEIGHT) return { point: floorPoint(), mark: id, onCharacter: false };
      }
      const targets: THREE.Object3D[] = [...actorTargets(), ...shopPick.current];
      const hit = raycaster.intersectObjects(targets, true)[0];
      if (onPet(hit)) return { point: floorPoint(), mark: null, onCharacter: false, onPet: true };
      if (hit && (hit.object.userData as { isCharacter?: boolean }).isCharacter) return { point: floorPoint(), mark: null, onCharacter: true };
      const place = (hit?.object.userData as ShopModule.ShopPickData | undefined)?.shopPlace ?? null;
      if (place) return { point: floorPoint(), mark: place, onCharacter: false };
      if (hit) return { point: { x: hit.point.x, z: hit.point.z }, mark: null, onCharacter: false, onScenery: true, building: null };
      return { point: floorPoint(), mark: null, onCharacter: false };
    }
    // 옷집: 이름표를 누르면 그 장소, 라룹이면 라룹이, 실내 부품이면 맞은 자리(걸어갈 수 없으면 sim이 가장 가까운 곳으로), 아니면 바닥
    const clothingFloor = clothingFloorOf(areaRef.current);
    if (clothingFloor) {
      for (const id of CLOTHING_PLACE_IDS[clothingFloor]) {
        const p = clothingLabels[id].clone().project(camera);
        const lx = ((p.x + 1) / 2) * size.width;
        const ly = ((1 - p.y) / 2) * size.height;
        if (p.z < 1 && Math.abs(x - lx) <= LABEL_HALF_WIDTH && Math.abs(y - ly) <= LABEL_HALF_HEIGHT) return { point: floorPoint(), mark: id, onCharacter: false };
      }
      const targets: THREE.Object3D[] = [...actorTargets(), ...clothingPick.current];
      const hit = raycaster.intersectObjects(targets, true)[0];
      if (onPet(hit)) return { point: floorPoint(), mark: null, onCharacter: false, onPet: true };
      if (hit && (hit.object.userData as { isCharacter?: boolean }).isCharacter) return { point: floorPoint(), mark: null, onCharacter: true };
      // 진열 상품: 그 상품의 서는 자리로 걸어간다(누르고 있어도 끌기가 되지 않게 물체를 누른 것으로 본다)
      const productId = (hit?.object.userData as ClothingModule.ClothingPickData | undefined)?.clothingProduct;
      const product = productId ? clothingProduct(productId) : undefined;
      if (product) return { point: { ...product.approach }, mark: null, onCharacter: false, onScenery: true, building: null, product: product.id };
      const place = (hit?.object.userData as ShopModule.ShopPickData | undefined)?.shopPlace ?? null;
      if (place) return { point: floorPoint(), mark: place, onCharacter: false };
      if (hit) return { point: { x: hit.point.x, z: hit.point.z }, mark: null, onCharacter: false, onScenery: true, building: null };
      return { point: floorPoint(), mark: null, onCharacter: false };
    }
    // 마을: 이름표를 누르면 그 장소, 라룹이 아니면 맞은 건물·소품의 그 자리(없으면 바닥)를 누른 곳으로 본다. 걸어갈 수 없는 곳이면 sim이 가장 가까운 곳으로 간다
    if (areaRef.current === "village") {
      // 이름표(화면 이름표 상자: 가운데에서 가로 ±40, 세로 ±22)는 3D 물체가 아니라 화면 자리로 본다
      for (const id of VILLAGE_MARK_IDS) {
        const p = villageLabels[id].clone().project(camera);
        const lx = ((p.x + 1) / 2) * size.width;
        const ly = ((1 - p.y) / 2) * size.height;
        if (p.z < 1 && Math.abs(x - lx) <= LABEL_HALF_WIDTH && Math.abs(y - ly) <= LABEL_HALF_HEIGHT) return { point: floorPoint(), mark: id, onCharacter: false };
      }
      const targets: THREE.Object3D[] = [...actorTargets(), ...villagePick.current];
      const hit = raycaster.intersectObjects(targets, true)[0];
      if (onPet(hit)) return { point: floorPoint(), mark: null, onCharacter: false, onPet: true };
      if (hit && (hit.object.userData as { isCharacter?: boolean }).isCharacter) return { point: floorPoint(), mark: null, onCharacter: true };
      // 건물·소품: 장소가 있는 건물(bld-<id>)이면 그 장소(문 앞으로 간다), 아니면 맞은 자리
      if (hit) return { point: { x: hit.point.x, z: hit.point.z }, mark: null, onCharacter: false, onScenery: true, building: villageBuildingMark(hit.object) };
      // 분수 물은 누르기 대상이 아니고(모양이 움직임) 돌 수조에는 안쪽 바닥이 없어, 물을 누르면 광선이 땅에 닿는다. 그 점이 분수 둘레 안이면 분수를 누른 것이다
      const ground = floorPoint();
      if (ground && Math.hypot(ground.x - villageData.layout.fountain.x, ground.z - villageData.layout.fountain.z) <= villageData.layout.fountain.radius) return { point: ground, mark: null, onCharacter: false, onScenery: true, building: null };
      return { point: ground, mark: null, onCharacter: false };
    }
    // 모델을 다 불러오기 전에는 캐릭터를 누를 수 없다(그 자리는 바닥으로 본다).
    const objects: THREE.Object3D[] = [...actorTargets(), ...world.markObjects.map((m) => m.object), ...world.blockers];
    const hits = raycaster.intersectObjects(objects, true).filter((h) => !h.object.userData.stowed && !h.object.userData.widePick);
    if (onPet(hits[0])) return { point: floorPoint(), mark: null, onCharacter: false, onPet: true };
    let mark: PlaceId | null = null;
    let onCharacter = false;
    const first = hits[0]?.object.userData as { mark?: PlaceId; isCharacter?: boolean; blocker?: boolean } | undefined;
    if (first?.isCharacter) onCharacter = true;
    else if (first?.mark) mark = first.mark;
    // 장소가 아닌 가구(화분)를 누르면 그 뒤 바닥으로 걸어가지 않게 바닥 점을 주지 않는다.
    if (first?.blocker) return { point: null, mark: null, onCharacter: false };
    return { point: floorPoint(), mark, onCharacter };
  };
  return pick;
}
