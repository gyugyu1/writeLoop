import * as THREE from "three";
import type { MutableRefObject } from "react";
import {
  SHOP_MARK_IDS,
  VILLAGE_MARK_IDS,
  activeLobbyLayout,
  clothingFloorOf,
  type LobbyArea,
  type PlaceId,
  type PointerHit
} from "@/lib/lobby3d/engine";
import { isNeighborSignId, type VillageData } from "@/lib/lobby3d/village";
import { CLOTHING_PLACE_IDS, type ClothingPlaceId } from "@/lib/lobby3d/clothing-shop";
import { clothingProduct } from "@/lib/lobby3d/clothing-stock";
import { layoutItem } from "@/lib/lobby3d/lobby-layout";
import { furnitureInteraction } from "@/lib/lobby3d/furniture-interactions";
import { RESIDENT_INTERIORS, isResidentInterior } from "@/lib/lobby3d/resident-interiors";
import type { CharacterHandle } from "../lobby3d-character";
import type { PetHandle } from "../lobby3d-pet";
import type * as ShopModule from "../lobby3d-shop";
import type * as ClothingModule from "../lobby3d-clothing-shop";
import type { RoamerPickData } from "../village-roamers";
import type { VillageRoaming } from "@/lib/lobby3d/village-roaming";
import { isNeighborId } from "@/lib/lobby3d/neighbor-house";
import type { SignpostPickData } from "../village-signposts";
import { curvedGroundHit, sceneCurve, worldCurveActive, worldCurveDrop } from "@/lib/lobby3d/world-curve";
import { wallUnderRay } from "./edit-overlay";
import type { LobbyCanvasEdit, LobbyPointerPhase } from "./types";
import type { World } from "./world";
import { WATER_SURFACE_Y } from "@/lib/lobby3d/village-water-depth";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";

/** Sweep only raised footprints. Open ground keeps its analytic curved-plane hit. */
export function terrainGroundHit(ray: THREE.Ray, terrain: IslandTerrain, far: number) {
  const { origin, direction } = ray;
  let best = curvedGroundHit(origin, direction);
  const signedHeight = (t: number) => {
    const x = origin.x + t * direction.x, z = origin.z + t * direction.z;
    return origin.y + t * direction.y + worldCurveDrop(x, z) - terrain.getTerrainHeight(x, z);
  };
  if (best && terrain.getTerrainHeight(best.x, best.z) < 0) {
    // 모래 비탈은 평지 아래로 내려간다. 평지와 해수면 교점 사이에서 발밑 높이를 찾는다.
    const sea = curvedGroundHit(origin, direction, undefined, WATER_SURFACE_Y);
    let lo = best.t, hi = Math.min(far, sea?.t ?? far);
    best = null;
    if (hi >= lo && signedHeight(hi) <= 1e-7) {
      for (let j = 0; j < 20; j++) {
        const mid = (lo + hi) / 2;
        if (signedHeight(mid) > 0) lo = mid;
        else hi = mid;
      }
      best = { x: origin.x + hi * direction.x, z: origin.z + hi * direction.z, t: hi };
    }
  }
  const rectangles = terrain.spec.bridges.map(b => b.rect);
  if (terrain.spec.pier) rectangles.push(terrain.spec.pier.rect);
  if (terrain.terraces) rectangles.push(terrain.terraces.extent);
  for (const [x0, z0, x1, z1] of rectangles) {
    let enter = 0, leave = Math.min(far, best?.t ?? Infinity);
    for (const [p, v, lo, hi] of [[origin.x, direction.x, x0, x1], [origin.z, direction.z, z0, z1]]) {
      if (Math.abs(v) < 1e-12) {
        if (p < lo || p > hi) leave = -1;
      } else {
        const a = (lo - p) / v, b = (hi - p) / v;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
      }
    }
    if (leave <= enter || !Number.isFinite(leave)) continue;
    const steps = Math.max(1, Math.ceil((leave - enter) * Math.hypot(direction.x, direction.z) * 8));
    let prev = enter;
    for (let i = 0; i <= steps; i++) {
      const t = enter + (leave - enter) * i / steps;
      if (signedHeight(t) <= 0) {
        let lo = prev, hi = t;
        for (let j = 0; j < 20; j++) {
          const mid = (lo + hi) / 2;
          if (signedHeight(mid) > 0) lo = mid;
          else hi = mid;
        }
        best = { x: origin.x + hi * direction.x, z: origin.z + hi * direction.z, t: hi };
        break;
      }
      prev = t;
    }
  }
  return best && best.t <= far ? best : null;
}

/** 마을 모델의 메시가 장소가 있는 건물(묶음 이름 bld-<id>, 합친 메시는 bld-<id>-mesh)에 속하면 그 장소. 아니면 null. */
export function villageBuildingMark(object: THREE.Object3D): PlaceId | null {
  for (let n: THREE.Object3D | null = object; n; n = n.parent) {
    const id = /^bld-([A-Za-z]+)/.exec(n.name)?.[1];
    if (id) return VILLAGE_MARK_IDS.includes(id as PlaceId) ? (id as PlaceId) : null;
  }
  return null;
}

/** 건의 게시판 누르기 상자(village-suggestion-board)인지. */
export function isSuggestionBoardObject(object: THREE.Object3D): boolean {
  return (object.userData as { suggestionBoard?: boolean }).suggestionBoard === true;
}

/** 산책 이웃 누르기 캡슐 앞에 이만큼(m) 안쪽에서 맞은 소품(앉은 벤치·팻말)은 이웃을 가리지 않는 것으로 본다. */
export const ROAMER_OCCLUDER_SLACK = 1.2;

/**
 * 광선이 맞은 것들(가까운 순)에서 누른 산책 이웃. 맨 앞이 이웃 캡슐이거나, 캡슐 앞에 맞은 것이 건의 게시판 투명 상자 또는
 * 캡슐 바로 앞(ROAMER_OCCLUDER_SLACK 안)의 소품뿐이면 그 이웃이다. 플레이어·라룹이나 더 앞의 건물이 가리면 null.
 */
export function roamerUnderRay(hits: readonly THREE.Intersection[]): NonNullable<RoamerPickData["roamer"]> | null {
  const at = hits.findIndex((h) => Boolean((h.object.userData as RoamerPickData).roamer));
  if (at < 0) return null;
  const capsule = hits[at];
  for (const h of hits.slice(0, at)) {
    const data = h.object.userData as { isCharacter?: boolean; isPet?: boolean };
    if (data.isCharacter || data.isPet) return null;
    if (isSuggestionBoardObject(h.object)) continue;
    if (capsule.distance - h.distance > ROAMER_OCCLUDER_SLACK) return null;
  }
  return (capsule.object.userData as RoamerPickData).roamer ?? null;
}

/**
 * 둥근 지평선(world-curve)이 켜져 있을 때 광선이 굽어 그려진 물체에 맞는지 본다. 물체는 그 자리의 곡률만큼 내려 그려지므로,
 * 광선을 그만큼 올려 평평한 물체에 쏘면 같다. 처음에는 굽은 땅에 닿는 점의 높이로 올려 쏘고, 맞은 자리의 높이로 다시 쏜다(두세 번이면 맞는다).
 * 맞은 자리(point)는 평평한 세계 좌표다. 곡률이 꺼져 있으면 그대로 쏜다.
 */
export function intersectCurved(raycaster: THREE.Raycaster, targets: THREE.Object3D[]): THREE.Intersection[] {
  if (!worldCurveActive()) return raycaster.intersectObjects(targets, true);
  const origin = raycaster.ray.origin.clone();
  try {
    // 첫 어림이 물체를 넘겨 빗나가면 다음 어림으로 다시 쏜다
    for (const start of liftGuesses(origin, raycaster.ray.direction)) {
      let lift = start;
      let hits: THREE.Intersection[] = [];
      for (let i = 0; i < 3; i += 1) {
        raycaster.ray.origin.set(origin.x, origin.y + lift, origin.z);
        hits = raycaster.intersectObjects(targets, true);
        const first = hits[0];
        if (!first) break;
        const next = worldCurveDrop(first.point.x, first.point.z);
        if (Math.abs(next - lift) < 0.02) break;
        lift = next;
      }
      if (hits.length > 0) return hits;
    }
    return [];
  } finally {
    raycaster.ray.origin.copy(origin);
  }
}

/**
 * 올려 쏠 높이 어림(차례대로): 광선이 굽은 땅에 닿으면 그 자리의 곡률, 그리고 광선이 굽은 땅에 가장 가까이 지나는 자리
 * (땅 위 높이 y + 곡률이 가장 작은 곳, 지평선 위로 솟은 먼 건물을 누를 때)의 곡률.
 */
function liftGuesses(origin: THREE.Vector3, dir: THREE.Vector3): number[] {
  const guesses: number[] = [];
  const ground = curvedGroundHit(origin, dir);
  if (ground) guesses.push(worldCurveDrop(ground.x, ground.z));
  const c = sceneCurve;
  const ox = origin.x - c.z;
  const oz = origin.z - c.w;
  const a = c.x * dir.z * dir.z + c.y * dir.x * dir.x;
  const b = 2 * (c.x * oz * dir.z + c.y * ox * dir.x) + dir.y;
  const t = a > 1e-12 ? Math.max(0, -b / (2 * a)) : 0;
  const closest = worldCurveDrop(origin.x + dir.x * t, origin.z + dir.z * t);
  if (guesses.every((g) => Math.abs(g - closest) >= 0.02)) guesses.push(closest);
  return guesses;
}

/** 이름표 점을 화면 정규 좌표로 투영한다(둥근 지평선이 켜져 있으면 그림과 같게 곡률만큼 내린다). */
function projectLabel(point: THREE.Vector3, camera: THREE.Camera): THREE.Vector3 {
  const p = point.clone();
  p.y -= worldCurveDrop(point.x, point.z);
  return p.project(camera);
}

/**
 * 일반 모드에서 누르면 쓰는 방 가구(침대·책상·조명·화분)인지: 지금 배치의 그 가구 종류에 상호작용이 있고,
 * 장소 동작이 맡는 가구(일기 책상)가 아니면 그 가구 id. 아니면 null.
 */
export function interactiveFurnitureId(pieceId: unknown): string | null {
  if (typeof pieceId !== "string") return null;
  const item = layoutItem(activeLobbyLayout(), pieceId);
  const meta = item ? furnitureInteraction(item.type) : undefined;
  return meta && !meta.viaPlace ? pieceId : null;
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
  /** 마을을 산책하는 이웃의 누르기 판정(보이지 않는 캡슐). 없으면 빈 목록. */
  roamerPick?: MutableRefObject<THREE.Object3D[]>;
  roaming?: VillageRoaming | null;
  /** 지금 편집 모습(매 프레임 직접 읽는 곳이 있으면 그것). */
  currentEdit: () => LobbyCanvasEdit | null;
  /** 마을 야외 꾸미기 편집 중인지(땅 좌표만 판정한다). */
  outdoorEditingRef?: MutableRefObject<boolean>;
}

/** 화면을 누른 곳을 구역별로 판정하는 함수를 만든다(장면 부분이 다시 만들어질 때마다 새로 만든다). */
export function createPicker(deps: PickerDeps): (x: number, y: number, phase?: LobbyPointerPhase) => PointerHit | null {
  const { size, camera, raycaster, world, villageData, villageLabels, shopLabels, clothingLabels, areaRef, character, petHandle, villagePick, shopPick, clothingPick, roamerPick, roaming, currentEdit, outdoorEditingRef } = deps;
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
    let groundHit: ReturnType<typeof terrainGroundHit> | undefined;
    const villageGround = () => {
      if (groundHit === undefined) groundHit = villageData.terrain
        ? terrainGroundHit(raycaster.ray, villageData.terrain, (camera as THREE.PerspectiveCamera).far) : null;
      return groundHit;
    };
    const floorPoint = () => {
      if (areaRef.current === "village" && villageData.terrain) {
        const hit = villageGround();
        return hit ? { x: hit.x, z: hit.z } : null;
      }
      // 둥근 지평선에서는 굽은 땅에 닿는 점(x·z는 평평한 세계 좌표 그대로)
      if (worldCurveActive()) {
        const hit = curvedGroundHit(raycaster.ray.origin, raycaster.ray.direction);
        return hit ? { x: hit.x, z: hit.z } : null;
      }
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
        if (isNeighborId(id) && roaming?.roamer(id)) continue;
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
    // 마을: 야외 꾸미기 중에는 땅 좌표만 판정한다(건물·이웃·표지판·펫 누르기 생략).
    if (areaRef.current === "village" && outdoorEditingRef?.current) {
      return { point: floorPoint(), mark: null, onCharacter: false };
    }
    // 마을: 이름표를 누르면 그 장소, 라룹이 아니면 맞은 건물·소품의 그 자리(없으면 바닥)를 누른 곳으로 본다. 걸어갈 수 없는 곳이면 sim이 가장 가까운 곳으로 간다
    if (areaRef.current === "village") {
      const exposed = (roamerPick?.current ?? []).filter(target => {
        const id = (target.userData as RoamerPickData).roamer;
        return id && (!roaming || roaming.roamer(id));
      });
      const targets: THREE.Object3D[] = [...actorTargets(), ...exposed, ...villagePick.current];
      let hitList: THREE.Intersection[] | null = null;
      const allHits = () => {
        if (hitList) return hitList;
        const floor = villageGround();
        hitList = intersectCurved(raycaster, targets);
        if (floor && villageData.terrain?.terraces?.height(floor.x, floor.z)) {
          hitList = hitList.filter(hit => hit.distance <= floor.t + 0.02);
        }
        return hitList;
      };
      // 산책 이웃: 누르기 캡슐이 맨 앞에 맞으면 장소 이름표·건의 게시판보다 먼저다. 이름표 자리는 화면에 그리지 않아, 집 앞·문 근처를 지나는 이웃을 누르면
      // 이름표가 먼저 잡혀 그 집 문 앞으로만 걸어가고 대화가 시작되지 않았다(2026-12-06 사용자 제보).
      // 누르고 있어도 끌기가 되지 않게 물체를 누른 것으로 본다(톡하면 화면이 그 이웃 곁으로 걸어가 대화한다)
      // 앉은 이웃(벤치)·게시판 옆 이웃은 건의 게시판의 넉넉한 투명 누르기 상자나 앉은 벤치가 캡슐보다 조금 앞에 맞아, 게시판이 대신 열리거나
      // 벤치 자리로만 걸어갔다(2026-12-06 실기기 QA B6). 그래서 캡슐 앞에 맞은 것이 투명 게시판 상자이거나 캡슐 바로 앞(ROAMER_OCCLUDER_SLACK 안)의
      // 소품뿐이면 이웃이 먼저다. 플레이어·라룹이가 앞에 있으면 그쪽이 먼저다
      if (roamerPick?.current.length) {
        const roamer = roamerUnderRay(allHits());
        if (roamer) return { point: floorPoint(), mark: null, onCharacter: false, onScenery: true, building: null, roamer };
      }
      // 이름표(화면 이름표 상자: 가운데에서 가로 ±40, 세로 ±22)는 3D 물체가 아니라 화면 자리로 본다
      // 이웃 집 앞 표지판은 이름표 자리 대신 표지판의 보이지 않는 누르기 상자로 누른다(문 이름표와 겹쳐 문 누르기를 빼앗지 않게)
      for (const id of VILLAGE_MARK_IDS) {
        if (!villageLabels[id] || isNeighborSignId(id)) continue;
        const p = projectLabel(villageLabels[id], camera);
        const lx = ((p.x + 1) / 2) * size.width;
        const ly = ((1 - p.y) / 2) * size.height;
        if (p.z < 1 && Math.abs(x - lx) <= LABEL_HALF_WIDTH && Math.abs(y - ly) <= LABEL_HALF_HEIGHT) return { point: floorPoint(), mark: id, onCharacter: false };
      }
      const hits = allHits();
      const hit = hits[0];
      if (onPet(hit)) return { point: floorPoint(), mark: null, onCharacter: false, onPet: true };
      if (hit && (hit.object.userData as { isCharacter?: boolean }).isCharacter) return { point: floorPoint(), mark: null, onCharacter: true };
      // 이웃 집 앞 표지판: 그 표지판 앞으로 걸어가 바라보고 누구네 집인지 말풍선을 띄운다(누르고 있어도 끌기가 되지 않게 물체를 누른 것으로 본다)
      const sign = (hit?.object.userData as SignpostPickData | undefined)?.villageSign;
      if (sign) return { point: floorPoint(), mark: sign, onCharacter: false, onScenery: true, building: null };
      // 시청 건의 게시판: 광선이 게시판 누르기 상자를 지나면 시청 건물(정문)보다 먼저 게시판으로 본다(서는 자리로 걸어가 연다)
      if (hits.some((h) => isSuggestionBoardObject(h.object))) return { point: floorPoint(), mark: null, onCharacter: false, onScenery: true, building: "suggestionBoard" };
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
    const first = hits[0]?.object.userData as { mark?: PlaceId; isCharacter?: boolean; blocker?: boolean; pickPiece?: string } | undefined;
    if (first?.isCharacter) onCharacter = true;
    else if (first?.mark) mark = first.mark;
    // 상호작용 가구(침대·책상·조명·화분): 누르고 있어도 끌기가 되지 않게 물체를 누른 것으로 보고, 톡하면 그 가구 앞으로 가서 쓴다.
    // 일기 책상 위 스탠드처럼 받침 가구가 장소면 장소도 그대로 넘긴다(책상 앞으로 가서 장소 안내와 함께 불을 켠다)
    const furniture = first && !first.isCharacter ? interactiveFurnitureId(first.pickPiece) : null;
    // 장소가 아닌 가구(화분)를 누르면 그 뒤 바닥으로 걸어가지 않게 바닥 점을 주지 않는다.
    if (first?.blocker) return furniture ? { point: null, mark: null, onCharacter: false, onScenery: true, furniture } : { point: null, mark: null, onCharacter: false };
    if (furniture) return { point: floorPoint(), mark, onCharacter, onScenery: true, furniture };
    return { point: floorPoint(), mark, onCharacter };
  };
  return pick;
}
