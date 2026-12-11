import { useFrame, useLoader, useThree } from "@react-three/fiber/native";
import { Component, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { modelCache, nameplateCache } from "@/lib/lobby3d/asset-cache";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { PlaceId } from "@/lib/lobby3d/engine";
import {
  SHOP_EXIT_CORRIDOR,
  SHOP_HIDDEN_NODES,
  SHOP_OFFSET,
  SHOP_PRODUCTS,
  SHOP_SLOTS,
  SHOPKEEPER_HEADING,
  SHOPKEEPER_SCALE,
  fitsShopSlot,
  setShopSlotMismatch,
  shopDisplay,
  shopProduct,
  subscribeShopDisplay,
  shopVacancy,
  subscribeShopVacancy,
  type ShopProductId
} from "@/lib/lobby3d/shop";
import { buildExitCorridor } from "./exit-corridor-mesh";
import type { ShopProductFiles } from "@/lib/lobby3d/shop-files";
import type { DaylightState } from "./lobby3d-daylight";
import type { CharacterHandle, ToonKit } from "./lobby3d-character";
import { buildNpc, followNpcCue, playerLookPoint, type BuiltNpc, type NpcCue } from "./lobby3d-npc";
import type { NpcReaction } from "@/lib/npc-dialogue";
import { npcRelationshipTone, subscribeNpcRelationships } from "@/lib/npc-relationship-cache";
import type { NpcRelationshipTone } from "@/lib/types";

// 마을 가구점 실내(구역 shop, 생활 쇼룸): 실내 모델, 계산대 뒤 아서, 진열대 여섯의 상품과 그 앞 명패.
// 실내·아서 모델은 앱에 들어 있고, 진열 상품의 모델·명패 그림은 서버 아이템 목록에서 받아 기기에 둔 것을 읽는다(shop-files).
// 상품은 기다리지 않는다: 슬롯마다 받은 상품을 읽고 크기 검사(원본 배율)를 통과하면 그때 이전 상품과 명패를 함께 바꾼다.
// 교체에 실패하면(목록에 없음·받기/읽기 실패·크기 초과) 이전 상품과 명패를 그대로 두고 진열 상태를 되돌린다.
// 실내에 있는 동안만 장면에 있고, 나가면 빠진다(다시 들어오면 새로 붙인다. 모델 파일은 useLoader가 한 번만 읽어 둔다).
// 실내 모델 좌표에 SHOP_OFFSET을 더한 자리에 놓는다(오프셋은 shop.ts의 한 값이다).

/* eslint-disable @typescript-eslint/no-require-imports */
const INTERIOR_ASSET = require("../../../assets/models/shop/furniture-shop-interior.glb");
const SHOPKEEPER_ASSET = require("../../../assets/models/shop/beodeul.glb");
/* eslint-enable @typescript-eslint/no-require-imports */

/** 진열 상품마다 모델·명패 그림의 지금 상태(기기 주소 / loading / missing). */
export type ShopProductFileMap = Record<ShopProductId, ShopProductFiles>;

/** '품절' 안내판: 실내 모델에서 원본이 든 장면·노드 이름, 진열대 받침 기준 자리. */
const SOLD_OUT_SCENE = "ShopNameplateTemplates";
const SOLD_OUT_BOARD = "ShopDisplay_SoldOutBoard";
const SOLD_OUT_POSITION = { x: 0, y: 0.25, z: 0 };

/** 명패 그림을 붙이는 판의 크기(받침 윗면, 새겨진 글자 메시 자리. 가로 5 : 세로 1). */
const NAMEPLATE_SIZE = { width: 1.0, height: 0.2 } as const;
/** 명패 판을 받침 윗면에서 띄우는 높이(받침 면과 겹쳐 깜빡이지 않게). */
const NAMEPLATE_LIFT = 0.003;

/**
 * 실내(가구점·옷집) 건물 밖 배경색. 집(방)처럼 검정으로 통일한다(2026-11-22 사용자 결정).
 * 새로 만드는 실내도 이 색을 쓴다.
 */
export const INDOOR_OUTSIDE_COLOR = 0x000000;

/** 누르기 판정에 쓰는 물체의 표시: 장소가 있으면 그 장소(아서·계산대 → shopCounter, 진열대·상품 → shopSlotN, 문 → shopExit). */
export interface ShopPickData {
  shopPlace?: PlaceId | null;
}

/** 원본 재질(PBR)을 빛을 받는 가벼운 재질로 바꾼다. 유리는 비치게 한다. */
function lambertOf(source: THREE.MeshStandardMaterial, vertexColors: boolean): THREE.MeshLambertMaterial {
  const map = source.map ?? null;
  if (map) map.colorSpace = THREE.SRGBColorSpace;
  const glass = /glass/i.test(source.name) || source.transparent;
  return new THREE.MeshLambertMaterial({
    name: source.name,
    color: source.color?.clone() ?? new THREE.Color(0xffffff),
    map,
    vertexColors,
    transparent: glass,
    opacity: glass ? Math.max(0.18, source.opacity) : 1,
    depthWrite: !glass,
    side: glass ? THREE.DoubleSide : THREE.FrontSide
  });
}

/** 묶음 안 메시의 재질을 모두 가벼운 재질로 바꾸고, 만든 재질을 owned에 모은다(같은 원본 재질은 하나를 함께 쓴다). */
export function convertMaterials(root: THREE.Object3D, owned: THREE.Material[], glows?: Map<THREE.MeshLambertMaterial, number>): void {
  const made = new Map<string, THREE.MeshLambertMaterial>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    const sources = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const vertexColors = mesh.geometry.hasAttribute("color");
    const glow = glows && mesh.name.startsWith("glow-");
    const next = sources.map((m) => {
      const key = `${m.uuid}|${vertexColors}|${Boolean(glow)}`;
      let material = made.get(key);
      if (!material) {
        const source = m as THREE.MeshStandardMaterial;
        material = lambertOf(source, vertexColors);
        if (glow && source.emissive) {
          material.emissive.copy(source.emissive);
          material.emissiveIntensity = 0;
          glows.set(material, source.emissiveIntensity);
        }
        made.set(key, material);
        owned.push(material);
      }
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
}

/** 상품 하나의 진열용 원본: 재질을 바꾼 복제본과 크기(바닥 중앙 기준). 진열 인스턴스는 이것을 복제해 모양·재질을 함께 쓴다. */
interface ProductTemplate {
  id: ShopProductId;
  object: THREE.Object3D;
  box: { minX: number; maxX: number; minZ: number; maxZ: number; height: number };
}

export interface BuiltShop {
  /** 장면에 붙일 뿌리(SHOP_OFFSET 자리). */
  root: THREE.Group;
  /** 아서(뼈대째 복제한 모델을 담은 묶음). */
  shopkeeper: THREE.Group;
  /** 아서 NPC(동작·인사·시선). */
  keeper: BuiltNpc;
  /** 누르기 판정을 받는 물체들. */
  pickTargets: THREE.Object3D[];
  /** 진열대 슬롯 노드(SHOP_SLOTS 순서). */
  slotNodes: THREE.Object3D[];
  /** 지금 슬롯마다 붙은 진열 인스턴스(없으면 null). */
  slotItems: (THREE.Object3D | null)[];
  /** 지금 슬롯마다 붙은 상품(붙이지 못했으면 null). */
  slotProducts: (ShopProductId | null)[];
  /** 슬롯마다 명패 받침(Station_NN_Nameplate)·새겨진 글자(…_Default)·명패 그림 판. */
  nameplates: { holder: THREE.Object3D | null; glyph: THREE.Mesh | null; glyphName: string | null; plate: THREE.Mesh }[];
  /** 슬롯마다 진열대 받침(Station_NN_Pedestal) 가운데에 붙인 '품절' 안내판(모델에 안내판 원본이 없으면 null). 처음에는 숨긴다. */
  soldOutBoards: (THREE.Object3D | null)[];
  /**
   * 진열을 맞춘다: 바뀐 슬롯마다 새 상품을 붙일 수 있으면(진열용 원본이 있고 크기 검사를 통과) 이전 상품을 떼고 새 상품과 명패를 붙인다.
   * 붙일 수 없으면 그 슬롯은 그대로다(이전 상품·명패 유지, 비어 있었으면 빈 채). 바뀐 슬롯 번호를 돌려준다.
   * vacancy[i]가 true(빈 상태 확정)면 그 슬롯의 상품을 떼고 명패를 숨기고 '품절' 안내판을 보인다. 빈 상태가 풀린 슬롯은 상품을 붙인 때에 안내판을 내린다
   * (붙이기 전에는 안내판을 그대로 둔다).
   */
  setStock(stock: readonly (ShopProductId | null)[], vacancy?: readonly boolean[]): number[];
  /** 그 슬롯에 그 상품을 붙일 수 있는지: ready(붙일 수 있음), no-model(진열용 원본이 아직 없음), too-big(크기 검사 실패). */
  canPlace(slot: number, id: ShopProductId): "ready" | "no-model" | "too-big";
  /** 상품 모델이 들어왔을 때(받아서 읽음): 진열용 원본을 만든다(이미 있으면 새 모델로 바꾼다. 붙어 있는 인스턴스는 그대로). */
  addProduct(id: ShopProductId, gltf: GLTF, release?: () => void): void;
  /** 그 상품의 진열용 원본이 있는지. */
  hasProduct(id: ShopProductId): boolean;
  /** 상품의 명패 그림이 들어왔을 때: 그 상품을 진열한 슬롯의 명패를 맞춘다. */
  addNameplate(id: ShopProductId, texture: THREE.Texture, release?: () => void): void;
  /** 그 상품의 명패 그림이 있는지. */
  hasNameplateTexture(id: ShopProductId): boolean;
  /** 진열 중인 상품은 교체될 때까지 보존한다. */
  pruneProducts(requested: ReadonlySet<string>): void;
  /** 외곽선 굵기(배율). */
  setOutline(outline: number): void;
  /** 아서 동작을 delta초만큼 진행하고 머리를 lookAt(세계 좌표, 없으면 정면)으로 돌린다(가게에 있는 동안 프레임마다 부른다). */
  updateShopkeeper(delta: number, lookAt?: THREE.Vector3 | null): void;
  /** 만든 재질을 버리고 아서 동작을 멈춘다(모양은 useLoader의 원본과 함께 쓰므로 버리지 않는다). */
  dispose(): void;
}

/**
 * 실내·아서·상품 모델로 가구점 장면을 짓는다(3D 그리기와 테스트가 부른다). kit의 카툰 명암을 아서에 쓴다.
 * 진열은 처음에 비어 있고, setStock으로 붙인다.
 */
export function buildShop(
  interiorGltf: GLTF,
  shopkeeperGltf: GLTF,
  productGltfs: readonly (GLTF | null | undefined)[],
  kit: ToonKit
): BuiltShop {
  const owned: THREE.Material[] = [];
  const root = new THREE.Group();
  root.name = "shop-root";
  root.position.set(SHOP_OFFSET.x, 0, SHOP_OFFSET.z);
  const pickTargets: THREE.Object3D[] = [];

  // 실내 모델: 원본은 앱 전체가 함께 쓰므로 복제해서 재질을 바꾼다
  const interior = interiorGltf.scene.clone(true);
  interior.name = "shop-interior";
  convertMaterials(interior, owned);
  for (const name of SHOP_HIDDEN_NODES) {
    const hidden = interior.getObjectByName(name);
    if (!hidden) continue;
    hidden.visible = false;
    hidden.traverse((o) => ((o as THREE.Mesh).raycast = () => {}));
  }
  root.add(interior);
  const placeOfNode = (name: string): PlaceId | null => {
    if (/^Checkout/.test(name)) return "shopCounter";
    const station = /^Station_0(\d)_Pedestal/.exec(name);
    if (station) return `shopSlot${station[1]}` as PlaceId;
    if (/^ShopDoor|^Entry_WovenRunner/.test(name)) return "shopExit";
    return null;
  };
  // 모델의 부품 노드는 뿌리 노드(FurnitureShopInterior) 아래에 있다
  const parts = interior.getObjectByName("FurnitureShopInterior") ?? interior;
  for (const child of parts.children) {
    if (SHOP_HIDDEN_NODES.includes(child.name)) continue;
    let mesh = false;
    child.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) mesh = true;
    });
    if (!mesh) continue;
    // 유리·바닥·천장 조명은 누르기 대상에서 뺀다(바닥은 바닥 점으로, 유리는 그 너머가 보인다)
    if (/Glass|ShopFloor|Pendant/.test(child.name)) {
      child.traverse((o) => ((o as THREE.Mesh).raycast = () => {}));
      continue;
    }
    (child.userData as ShopPickData).shopPlace = placeOfNode(child.name);
    child.traverse((o) => {
      (o.userData as ShopPickData).shopPlace = placeOfNode(child.name);
    });
    pickTargets.push(child);
  }

  // 출입문 앞 돌출 현관 통로 발판(뿌리는 오프셋 자리에 있어 그만큼 빼서 놓는다). 누르면 통로 안까지 걸어 들어간다
  const corridor = buildExitCorridor(SHOP_EXIT_CORRIDOR, { offsetX: SHOP_OFFSET.x, offsetZ: SHOP_OFFSET.z, place: "shopExit" });
  root.add(corridor.group);
  pickTargets.push(corridor.group);

  // 아서: 뼈대째 복제해 Idle을 되풀이한다. 라룹이와 같은 카툰 명암·갈색 외곽선, 시선은 라룹이를 따라간다(lobby3d-npc)
  const keeper = buildNpc(shopkeeperGltf, kit, { name: "shopkeeper", scale: SHOPKEEPER_SCALE, heading: SHOPKEEPER_HEADING, bumpId: "arthur" });
  const shopkeeper = keeper.group;
  const npcNode = interior.getObjectByName("CheckoutNPC");
  if (npcNode) shopkeeper.position.copy(npcNode.position);
  // 걷기(Walk)는 아서가 걸을 때 쓰려고 믹서에 붙여만 둔다(지금은 늘 계산대에 서 있다)
  const walkClip = shopkeeperGltf.animations.find((clip) => clip.name === "Walk");
  if (walkClip) keeper.mixer.clipAction(walkClip).setLoop(THREE.LoopRepeat, Infinity);
  const hitMaterial = new THREE.MeshBasicMaterial();
  owned.push(hitMaterial);
  const hitGeometry = new THREE.CapsuleGeometry(0.45, 1.3, 4, 10);
  const hit = new THREE.Mesh(hitGeometry, hitMaterial);
  hit.visible = false;
  hit.position.y = 0.45 + 0.65;
  (hit.userData as ShopPickData).shopPlace = "shopCounter";
  shopkeeper.add(hit);
  pickTargets.push(hit);
  root.add(shopkeeper);

  // 상품 원본: 재질을 한 번 바꾸고 크기를 잰다(지금 있는 상품만. 나머지는 들어오는 대로 addProduct가 만든다)
  const templates = new Map<ShopProductId, ProductTemplate>();
  // 진열 인스턴스도 원본의 기하·텍스처를 빌리므로 슬롯에서 떨어진 뒤 함께 정리한다.
  const productResources = new Map<ShopProductId, (() => void)[]>();
  const own = (id: ShopProductId, release: () => void) => {
    const resources = productResources.get(id) ?? [];
    resources.push(release);
    productResources.set(id, resources);
  };
  const addTemplate = (id: ShopProductId, gltf: GLTF, release?: () => void) => {
    const object = gltf.scene.clone(true);
    const materials: THREE.Material[] = [];
    convertMaterials(object, materials);
    own(id, () => {
      materials.forEach((material) => material.dispose());
      release?.();
    });
    object.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(object);
    templates.set(id, {
      id,
      object,
      box: { minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z, maxZ: bounds.max.z, height: bounds.max.y - Math.min(0, bounds.min.y) }
    });
  };
  SHOP_PRODUCTS.forEach((product, i) => {
    const gltf = productGltfs[i];
    if (gltf) addTemplate(product.id, gltf);
  });

  const slotNodes = SHOP_SLOTS.map((slot) => interior.getObjectByName(slot.node) ?? interior);
  const slotItems: (THREE.Object3D | null)[] = SHOP_SLOTS.map(() => null);
  const slotProducts: (ShopProductId | null)[] = SHOP_SLOTS.map(() => null);
  const pickIndex = (o: THREE.Object3D | null) => (o ? pickTargets.indexOf(o) : -1);

  // 명패: 진열대마다 모델에 새겨진 글자(그 진열대의 이름)와, 명패 그림 판을 받침 윗면(새겨진 글자 자리)에 하나씩 둔다.
  // 처음에는 받침을 모두 숨긴다
  const nameplateTextures = new Map<ShopProductId, THREE.Texture>();
  const plateGeometry = new THREE.PlaneGeometry(NAMEPLATE_SIZE.width, NAMEPLATE_SIZE.height);
  // 판의 +Y(그림 위쪽)가 받침의 −Z(글자 위쪽)를 보고, 판의 앞면이 받침 윗면(+Y)을 보게 눕힌다
  plateGeometry.rotateX(-Math.PI / 2);
  const nameplates = SHOP_SLOTS.map((slot, i) => {
    const holder = interior.getObjectByName(slot.nameplate) ?? null;
    const glyph = (interior.getObjectByName(slot.glyph) as THREE.Mesh | undefined) ?? null;
    const glyphName = glyph ? (glyph.userData as { display_name_ko?: string }).display_name_ko ?? null : null;
    const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    owned.push(material);
    const plate = new THREE.Mesh(plateGeometry, material);
    plate.name = `shop-nameplate-${i + 1}`;
    plate.position.y = NAMEPLATE_LIFT;
    plate.visible = false;
    // 명패를 누르면 그 진열대로 간다(받침·새겨진 글자도 진열대 받침 아래라 같은 장소다)
    (plate.userData as ShopPickData).shopPlace = `shopSlot${i + 1}` as PlaceId;
    holder?.add(plate);
    if (holder) holder.visible = false;
    return { holder, glyph, glyphName, plate };
  });

  // '품절' 안내판: 실내 모델의 다른 장면(ShopNameplateTemplates)에 든 원본을 진열대마다 복제해 받침 가운데에 붙인다.
  // 받침 기준 (0, 0.25, 0)·회전 없음이라 진열대 한가운데에서 +Z(카메라 쪽)를 본다. 진열 슬롯 노드는 좌우 회전이 있어 쓰지 않는다
  const boardSource =
    interiorGltf.scenes?.find((scene) => scene.name === SOLD_OUT_SCENE)?.getObjectByName(SOLD_OUT_BOARD) ?? null;
  const boardTemplate = boardSource ? boardSource.clone(true) : null;
  if (boardTemplate) {
    boardTemplate.position.set(0, 0, 0);
    boardTemplate.quaternion.identity();
    convertMaterials(boardTemplate, owned);
  }
  const soldOutBoards = SHOP_SLOTS.map((slot, i) => {
    const pedestal = interior.getObjectByName(slot.pedestal);
    if (!boardTemplate || !pedestal) return null;
    const board = boardTemplate.clone(true);
    board.name = `shop-soldout-${i + 1}`;
    board.position.set(SOLD_OUT_POSITION.x, SOLD_OUT_POSITION.y, SOLD_OUT_POSITION.z);
    board.quaternion.identity();
    board.visible = false;
    // 안내판을 누르면 그 진열대로 간다
    board.traverse((o) => {
      (o.userData as ShopPickData).shopPlace = `shopSlot${i + 1}` as PlaceId;
    });
    pedestal.add(board);
    return board;
  });
  const vacantShown: boolean[] = SHOP_SLOTS.map(() => false);
  /** 슬롯 i를 비운다: 붙은 상품을 떼고(누르기 대상에서도 뺀다) 명패를 숨기고 안내판을 보인다. */
  const showVacant = (i: number) => {
    const old = slotItems[i];
    if (old) {
      old.removeFromParent();
      const at = pickIndex(old);
      if (at >= 0) pickTargets.splice(at, 1);
    }
    nameplates[i].plate.material.map = null;
    slotItems[i] = null;
    slotProducts[i] = null;
    vacantShown[i] = true;
    const holder = nameplates[i].holder;
    if (holder) holder.visible = false;
    const board = soldOutBoards[i];
    if (board) board.visible = true;
  };

  /** 슬롯 i의 명패를 지금 상품에 맞춘다: 그 진열대에 새겨진 글자가 이름과 같으면 그 글자, 아니면 명패 그림, 그림도 없으면 받침을 숨긴다. */
  const refreshNameplate = (i: number) => {
    const { holder, glyph, glyphName, plate } = nameplates[i];
    plate.material.map = null;
    if (!holder) return;
    const id = slotProducts[i];
    if (!id) {
      holder.visible = false;
      return;
    }
    if (glyph && glyphName === shopProduct(id).name) {
      glyph.visible = true;
      plate.visible = false;
      holder.visible = true;
      return;
    }
    const texture = nameplateTextures.get(id);
    if (glyph) glyph.visible = false;
    if (!texture) {
      holder.visible = false;
      return;
    }
    (plate.material as THREE.MeshBasicMaterial).map = texture;
    (plate.material as THREE.MeshBasicMaterial).needsUpdate = true;
    plate.visible = true;
    holder.visible = true;
  };

  const canPlace = (i: number, id: ShopProductId): "ready" | "no-model" | "too-big" => {
    const template = templates.get(id);
    if (!template) return "no-model";
    return fitsShopSlot(template.box, SHOP_SLOTS[i]) ? "ready" : "too-big";
  };

  const built: BuiltShop = {
    root,
    shopkeeper,
    keeper,
    pickTargets,
    slotNodes,
    slotItems,
    slotProducts,
    nameplates,
    soldOutBoards,
    setStock(stock, vacancy) {
      const changed: number[] = [];
      SHOP_SLOTS.forEach((_, i) => {
        if (vacancy?.[i]) {
          if (!vacantShown[i]) {
            showVacant(i);
            changed.push(i);
          }
          return;
        }
        const want = stock[i] ?? null;
        if (!want || want === slotProducts[i]) return;
        // 붙일 수 없으면(원본이 아직 없거나 크기 초과) 그대로 둔다: 이전 상품과 명패를 유지한다
        if (canPlace(i, want) !== "ready") return;
        const template = templates.get(want)!;
        // 이 슬롯에 붙인 이전 상품만 뗀다(모양·재질은 원본과 함께 쓰므로 버리지 않는다)
        const old = slotItems[i];
        if (old) {
          old.removeFromParent();
          const at = pickIndex(old);
          if (at >= 0) pickTargets.splice(at, 1);
        }
        // 원본 배율 그대로, 슬롯 노드의 자리·회전으로 붙인다(자동 축소 없음)
        const item = template.object.clone(true);
        item.name = `shop-display-${i + 1}`;
        item.scale.setScalar(1);
        item.traverse((o) => {
          (o.userData as ShopPickData).shopPlace = `shopSlot${i + 1}` as PlaceId;
        });
        slotNodes[i].add(item);
        slotItems[i] = item;
        slotProducts[i] = want;
        pickTargets.push(item);
        // 상품을 붙였으니 안내판을 내린다(빈 상태에서 돌아온 슬롯)
        vacantShown[i] = false;
        const board = soldOutBoards[i];
        if (board) board.visible = false;
        refreshNameplate(i);
        changed.push(i);
      });
      return changed;
    },
    canPlace,
    addNameplate(id, texture, release) {
      if (release) own(id, release);
      nameplateTextures.set(id, texture);
      slotProducts.forEach((product, i) => {
        if (product === id) refreshNameplate(i);
      });
    },
    hasNameplateTexture(id) {
      return nameplateTextures.has(id);
    },
    addProduct: addTemplate,
    hasProduct(id) {
      return templates.has(id);
    },
    pruneProducts(requested) {
      for (const [id, releases] of productResources) {
        if (requested.has(id) || slotProducts.includes(id)) continue;
        templates.delete(id);
        nameplateTextures.delete(id);
        productResources.delete(id);
        releases.forEach((release) => release());
      }
    },
    setOutline(outline) {
      keeper.setOutline(outline);
    },
    updateShopkeeper(delta, lookAt = null) {
      keeper.update(delta, lookAt);
    },
    dispose() {
      slotItems.forEach((_, i) => showVacant(i));
      built.pruneProducts(new Set());
      keeper.dispose();
      hitGeometry.dispose();
      plateGeometry.dispose();
      for (const m of owned) m.dispose();
      corridor.dispose();
    }
  };
  return built;
}

export interface ShopModelProps {
  /** 진열 상품마다 모델·명패 그림의 지금 상태. 바뀌면(새로 받음·실패) 슬롯을 다시 맞춘다. */
  products: ShopProductFileMap;
  daylight: DaylightState;
  kit: ToonKit;
  outline: number;
  /** 누르기 판정을 받을 물체(3D 화면이 가구점에서 누른 곳을 찾을 때 쓴다). */
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  /** 아서가 바라볼 플레이어(라룹이). 없으면 정면을 본다. */
  lookAt?: MutableRefObject<CharacterHandle | null>;
  /** 아서 인사 신호(들어올 때·나갈 때·'인사하기')와 동작 줄이기. */
  npcCue?: NpcCue;
  /** 대화창이 보낸 반응(Talk·Surprised). 아서에게 온 것만 한다. */
  reaction?: NpcReaction;
  /** 아서 관계 톤(없으면 관계 캐시를 구독해 동기화). */
  relationshipTone?: NpcRelationshipTone | null;
}

/**
 * 가구점 실내를 읽어 장면에 붙인다. 실내·아서(앱 자산)을 다 읽을 때까지는 아무것도 그리지 않는다(Suspense).
 * 진열 상품은 기다리지 않는다: 지금 진열(서버가 내려준 것)의 상품 모델·명패 그림을 받아 읽는 대로 슬롯을 맞춘다.
 * 붙일 수 없는 상품(목록에 없음·받기/읽기 실패·크기 초과)의 슬롯은 그대로 둔다.
 */
export function ShopModel({ products, daylight, kit, outline, pickTargets, lookAt, npcCue, reaction, relationshipTone }: ShopModelProps) {
  const interiorGltf = useLoader(GLTFLoader, INTERIOR_ASSET as string) as GLTF;
  const shopkeeperGltf = useLoader(GLTFLoader, SHOPKEEPER_ASSET as string) as GLTF;
  const built = useMemo(() => buildShop(interiorGltf, shopkeeperGltf, [], kit), [interiorGltf, shopkeeperGltf, kit]);
  useEffect(() => () => built.dispose(), [built]);
  const stock = useSyncExternalStore(subscribeShopDisplay, shopDisplay, shopDisplay);
  const vacancy = useSyncExternalStore(subscribeShopVacancy, shopVacancy, shopVacancy);
  // 상품 모델·명패 그림을 다 읽거나 읽지 못하면 슬롯을 다시 맞추게 하는 수
  const [loadTick, setLoadTick] = useState(0);
  // 읽지 못한 상품 모델(받은 파일이 깨졌을 때). 이번에 들어와 있는 동안 그 상품은 다시 읽지 않는다
  const failedModels = useRef(new Set<ShopProductId>());
  // 받아 둔 상품 모델·명패 그림을 읽는다(주소마다 한 번)
  const fileKey = Object.entries(products)
    .map(([id, files]) => `${id}:${files.model}|${files.nameplate}`)
    .join(";");
  useEffect(() => {
    // 아직 장면에 넘기지 않은 참조만 effect가 소유한다.
    const pending = new Set<() => void>();
    for (const [id, files] of Object.entries(products)) {
      const isUri = (v: string) => v !== "loading" && v !== "missing";
      if (isUri(files.model) && !built.hasProduct(id) && !failedModels.current.has(id)) {
        const lease = modelCache.acquire(files.model);
        pending.add(lease.release);
        void lease.ready.then((gltf) => {
          if (!pending.delete(lease.release)) return;
          built.addProduct(id, gltf, lease.release);
          setLoadTick((t) => t + 1);
        }, (error: unknown) => {
          if (!pending.delete(lease.release)) return;
          lease.release();
          console.warn("[lobby3d] 가구점 상품 모델을 읽지 못했습니다", error);
          failedModels.current.add(id);
          setLoadTick((t) => t + 1);
        });
      }
      if (isUri(files.nameplate) && !built.hasNameplateTexture(id)) {
        const lease = nameplateCache.acquire(files.nameplate);
        pending.add(lease.release);
        void lease.ready.then((texture) => {
          if (pending.delete(lease.release)) built.addNameplate(id, texture, lease.release);
        }, (error: unknown) => {
          if (!pending.delete(lease.release)) return;
          lease.release();
          console.warn("[lobby3d] 가구점 명패 그림을 읽지 못했습니다", error);
        });
      }
    }
    return () => {
      pending.forEach((release) => release());
      pending.clear();
    };
    // 파일 상태가 바뀔 때만 다시 본다(products 객체는 그릴 때마다 새로 만들어진다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, fileKey]);
  // 진열을 맞춘다: 붙일 수 있는 슬롯은 붙이고, 빈 진열대는 '품절' 안내판을 보인다. 아직 받는 중이면 기다린다(이전 상품·명패가 그대로 보인다)
  useEffect(() => {
    built.setStock(stock, vacancy);
    built.pruneProducts(new Set(Object.keys(products)));
    pickTargets.current = [...built.pickTargets];
    // 진열의 새 상품을 아직 붙이지 못한 슬롯(이전 상품이 보이거나 빈 슬롯)을 알린다. 그 진열대는 담을 수 없다
    setShopSlotMismatch(stock.map((id, i) => !vacancy[i] && id !== null && built.slotProducts[i] !== id));
    // fileKey·loadTick은 받은 모델·명패가 들어왔을 때 다시 맞추게 하는 값이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, stock, vacancy, fileKey, loadTick, pickTargets]);
  useEffect(
    () => () => {
      pickTargets.current = [];
      setShopSlotMismatch([]);
    },
    [pickTargets]
  );
  useEffect(() => built.setOutline(outline), [built, outline]);

  // 실내 빛(방과 같은 시각별 색감)과 건물 밖 배경(집처럼 검정). 실내를 나가면 검정으로 되돌린다(방과 같다)
  const { scene } = useThree();
  const lights = useMemo(() => {
    const ambient = new THREE.AmbientLight(0xffffff, 1.35);
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(SHOP_OFFSET.x - 3, 8, SHOP_OFFSET.z + 6);
    sun.target.position.set(SHOP_OFFSET.x, 0, SHOP_OFFSET.z);
    return { ambient, sun };
  }, []);
  const outside = useMemo(() => new THREE.Color(INDOOR_OUTSIDE_COLOR), []);
  useEffect(() => {
    scene.background = outside;
    return () => {
      scene.background = new THREE.Color(0x000000);
    };
  }, [scene, outside]);
  const lookPoint = useMemo(() => new THREE.Vector3(), []);
  // 붙을 때의 인사 요청 수(그 뒤에 늘면 인사한다. 들어올 때는 밝아지기 시작할 때 는다)
  const seenGreets = useRef(npcCue?.npcGreets ?? 0);
  const cachedTone = useSyncExternalStore(
    subscribeNpcRelationships,
    () => npcRelationshipTone("arthur"),
    () => npcRelationshipTone("arthur")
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
  const clip = reaction?.npcId === "arthur" ? reaction.clip : undefined;
  const sequence = reaction?.sequence;
  useEffect(() => {
    if (clip) built.keeper.react(clip);
  }, [built, clip, sequence]);
  useFrame((_, delta) => {
    built.keeper.setRelationshipTone(toneRef.current);
    seenGreets.current = followNpcCue(built.keeper, npcCue, seenGreets.current);
    built.updateShopkeeper(delta, playerLookPoint(lookAt?.current?.group, lookPoint));
    const a = daylight.ambience;
    lights.ambient.color.setHex(a.ambientColor);
    lights.ambient.intensity = a.ambientIntensity;
    lights.sun.color.setHex(a.sunColor);
    lights.sun.intensity = a.sunIntensity;
  });

  return (
    <>
      {/* react-three-fiber의 three 객체 속성(object)이라 RN 린트 규칙이 모르는 속성으로 본다. */}
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={built.root} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={lights.ambient} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={lights.sun} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={lights.sun.target} />
    </>
  );
}

/** 실내·아서 모델(앱 자산)을 읽지 못하면 아무것도 그리지 않고 알린다(로비 화면이 마을로 되돌린다). 다음에 다시 읽게 캐시를 비운다. */
export class ShopModelErrorBoundary extends Component<{ children: ReactNode; onFailed?: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 가구점 모델을 불러오지 못했습니다", error);
    useLoader.clear(GLTFLoader, INTERIOR_ASSET as string);
    useLoader.clear(GLTFLoader, SHOPKEEPER_ASSET as string);
    this.props.onFailed?.();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
