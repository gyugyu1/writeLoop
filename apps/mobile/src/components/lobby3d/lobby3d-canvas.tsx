// three보다 먼저 불러와야 한다(Hermes에 없는 FinalizationRegistry 대체).
import "@/lib/lobby3d/hermes-polyfills";
// 모델 파일을 바이트로 바로 읽게 r3f의 파일 읽기를 바꾼다.
import "@/lib/lobby3d/model-file-loader";
import { Canvas, useFrame, useThree } from "@react-three/fiber/native";
import { memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MutableRefObject, type RefObject } from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  CHAIR,
  LobbySim,
  ROOM,
  SHOP_MARK_IDS,
  clothingFloorOf,
  VILLAGE_MARK_IDS,
  activeLobbyLayout,
  cameraPose,
  fittingCameraPose,
  roomPlaceIds,
  type FloorPoint,
  type LobbyArea,
  type PlaceId,
  type PointerHit
} from "@/lib/lobby3d/engine";
import type { PetSim } from "@/lib/lobby3d/pet";
import { DEFAULT_VILLAGE_DATA, type VillageData } from "@/lib/lobby3d/village";
import { SHOP_LABEL_POINTS, shopDisplay, subscribeShopDisplay, type ShopPlaceId } from "@/lib/lobby3d/shop";
import { CLOTHING_LABEL_POINTS, CLOTHING_PLACE_IDS, type ClothingFloor, type ClothingPlaceId } from "@/lib/lobby3d/clothing-shop";
import { clothingProduct } from "@/lib/lobby3d/clothing-stock";
import { prefetchShopFiles, shopProductFiles } from "@/lib/lobby3d/shop-files";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { useItemFiles } from "@/lib/item-files";
import type { WearLook, WearState } from "@/lib/lobby3d/wear";
import { layoutGeometry, layoutItem, type LobbyLayout, type WallSide } from "@/lib/lobby3d/lobby-layout";
import { BASIC_ROOM, currentRoom, outsideExit } from "@/lib/lobby3d/room";
import type { EditMark, EditWallMark, EditZone } from "@/lib/lobby3d/lobby-edit";
import type { Daylight } from "@/lib/lobby3d/daylight";
import { buildPlacements, furniturePlacements, placementKey, type FurniturePlacement } from "@/lib/lobby3d/furniture-layout";
import { BUBBLE_HEIGHT, Character, CharacterErrorBoundary, type CharacterHandle, type ToonKit } from "./lobby3d-character";
import { Pet, PetErrorBoundary, type PetHandle } from "./lobby3d-pet";
import { footstepSurfaceAt, villageFootstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { createVillageFootstepEffects } from "./village-footstep-effects";
import { mountFootsteps, type FootstepGait } from "@/lib/audio/footsteps";
import { PLAYER_RATIO } from "@/lib/lobby3d/player";
import { DaylightRig, createDaylightActivity, createDaylightState, daylightActivityKey, type DaylightState } from "./lobby3d-daylight";
import { warmUpStandInsOf } from "./weather-fx";
import { VillageWeather, useSceneFog } from "./lobby3d-weather";
import { BakedFurniture, BakedFurnitureErrorBoundary } from "./lobby3d-furniture";
import { useLobbyWindowFrames } from "./window-render-pass";
import { BakedRoom, BakedRoomErrorBoundary } from "./lobby3d-room";
import { freezeMatrices } from "./static-matrices";
import type * as VillageModule from "./lobby3d-village";
import type * as ShopModule from "./lobby3d-shop";
import { RESIDENT_INTERIORS, isResidentInterior, type ResidentReaction } from "@/lib/lobby3d/resident-interiors";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import type * as ResidentModule from "./lobby3d-resident-interior";
import type * as ClothingModule from "./lobby3d-clothing-shop";
import { startLobbyFrameLoop } from "@/lib/lobby3d/frame-loop";
import type { BuiltNpc, NpcCue } from "./lobby3d-npc";
import { ProjectionCache, projectToScreen } from "./lobby3d-overlay-projection";

// 3D 로비 그리기. 동작 규칙은 LobbySim(화면이 가진다)에 있고, 여기서는 매 프레임 그 상태를 그림으로 옮긴다.
// 테스트에서는 이 모듈을 가짜로 바꾼다(three·expo-gl은 Jest에서 돌지 않는다).

/** 마을 모델의 메시가 장소가 있는 건물(묶음 이름 bld-<id>, 합친 메시는 bld-<id>-mesh)에 속하면 그 장소. 아니면 null. */
function villageBuildingMark(object: THREE.Object3D): PlaceId | null {
  for (let n: THREE.Object3D | null = object; n; n = n.parent) {
    const id = /^bld-([A-Za-z]+)/.exec(n.name)?.[1];
    if (id) return VILLAGE_MARK_IDS.includes(id as PlaceId) ? (id as PlaceId) : null;
  }
  return null;
}

export interface ToonSettings {
  /** 명암 단계. 2면 거의 평평한 색면, 3이면 웹 시험본과 같다. */
  steps: 2 | 3;
  /** 외곽선 굵기 배율(1 = 웹 시험본). */
  outline: number;
}

export interface LobbyProjection {
  /** 말풍선 꼬리가 닿을 화면 좌표(라이트루프 머리 위). */
  bubble: { x: number; y: number };
  /** 장소 이름표 화면 좌표(지금 구역의 장소만). */
  labels: Partial<Record<PlaceId, { x: number; y: number }>>;
  fps: number;
}

export type LobbyPointerPhase = "down" | "move" | "up" | "cancel";

/** 편집 모드(꾸미기)에서 그릴 것. */
export interface LobbyCanvasEdit {
  /** 편집 중인 배치. 가구를 이 배치대로 옮겨 그린다(방을 다시 만들지 않는다). */
  layout: LobbyLayout;
  /** 바닥에 칠할 칸. */
  marks: EditMark[];
  /** 벽에 칠할 자리(고른 벽 가구). */
  wallMarks: EditWallMark[];
  /** 고른 가구에 딸린 장소의 구역과 서는 자리. 바닥에는 서는 자리만 노랑 점으로 보인다. */
  zone: EditZone | null;
  /** 가구를 끄는 중인지. 끄는 동안은 창밖 장면·창문 빛을 끌기 전 배치로 둔다. */
  dragging: boolean;
  /** 고른 가구. 골라진 줄 알게 띄우고 천천히 출렁이게 한다(바닥 가구는 위로, 벽 가구는 벽에서 앞으로). 그림자는 제자리다. */
  lifted: string | null;
  /** 카메라가 따라갈 점. 없으면 지금 자리에 둔다. */
  focus: FloorPoint | null;
  /** 돌리기 버튼(화면 아래)을 보일 가구. 없으면 숨긴다. */
  handle: string | null;
}

export interface Lobby3dCanvasProps {
  villageData?: VillageData;
  villageLayoutKey?: string;
  villagePreparation?: VillageModule.VillagePreparation;
  roomIdle?: () => boolean;
  sim: LobbySim;
  /** 플레이어를 따라다니는 라룹이 펫(화면이 매 프레임 진행한다). 없으면 펫을 그리지 않는다. */
  pet?: PetSim | null;
  /** 펫을 보일지(개발 화면 시험판에서 끄고 초당 프레임을 견준다). 기본은 보인다. 꾸미기·피팅 중에는 늘 숨는다. */
  petShown?: boolean;
  /** 화면 가로에 보이는 바닥 폭(칸). */
  viewWidth: number;
  toon: ToonSettings;
  /** 매 프레임. 화면이 여기서 sim을 한 단계 진행한다. */
  onFrame: (dt: number, nowMs: number) => void;
  onPointer: (phase: LobbyPointerPhase, hit: PointerHit | null, x: number, y: number) => void;
  onProject: (projection: LobbyProjection) => void;
  /**
   * 매 프레임 말풍선 꼬리가 닿을 화면 좌표와 장소 이름표 화면 좌표. 화면이 다시 그리지 않고 옮겨,
   * 말풍선·이름표가 라이트루프와 카메라를 바로 따라간다.
   */
  onOverlayFrame?: (
    bubble: { x: number; y: number },
    labels: Partial<Record<PlaceId, { x: number; y: number }>>,
    /** 옷집에서 선택한 상품의 이름표 자리(없으면 null). */
    productLabel?: { x: number; y: number } | null,
    /** 라룹이 펫 말풍선 꼬리가 닿을 화면 좌표(펫이 없거나 숨었으면 null). */
    petBubble?: { x: number; y: number } | null
  ) => void;
  /** 화면이 다른 화면 아래에 깔려 있을 때처럼 그리기를 멈출 때. */
  paused?: boolean;
  /** 대화·피팅 시트 너머로 보이는 장면은 정지 중의 속도로 그린다. */
  idleBehindSheet?: boolean;
  /** 지금 시각의 햇빛·하루의 때·계절(daylightAt). 바뀌면 방 색감·창문 빛·천장 조명·창밖이 부드럽게 따라간다. */
  daylight: Daylight;
  /**
   * 개발 화면에서 고른 시각·날씨·연출을 한 줄로 적은 것. 바뀌면 daylight가 크게 바뀐 것으로 보고 활성 속도로 넘어간다.
   * 이것과 하루의 때·날씨가 그대로인 1분 정기 갱신은 정지 속도(30FPS)로 넘어간다.
   */
  daylightSelection?: string;
  /** 개발 화면: 바뀔 때마다(0 빼고) 마을 하늘에 별똥별을 바로 하나 띄운다. */
  meteorRequest?: number;
  /** 가구 배치를 바꿀 때마다(applyLobbyLayout) 바뀌는 수. 바뀌면 가구·이름표·창문 빛을 지금 배치로 다시 만든다. */
  layoutKey?: number;
  /** 편집 모드. 있으면 라이트루프와 발밑 그림자를 숨기고, 가구를 편집 중인 배치대로 그리고, 칠할 칸을 바닥에 보인다. */
  edit?: LobbyCanvasEdit | null;
  /**
   * 편집 모드를 매 프레임 직접 읽는 곳. 있으면 edit 대신 이것을 읽는다.
   * 가구를 끄는 동안에는 3D 그리기와 누르기 처리가 자바스크립트 일꾼을 차지해 화면 다시 그리기가 밀리므로,
   * 다시 그리기를 기다리지 않고 가구·칸 칠·카메라가 바로 따라가게 한다.
   */
  editLive?: MutableRefObject<LobbyCanvasEdit | null>;
  /** 새 GL 장면에서 캐릭터와 현재 구역이 준비되어 처음 보일 때 한 번 알린다. */
  onRoomShown?: () => void;
  /** 이번 방문의 방과 카메라가 안정된 프레임을 그리면 알린다. */
  onRoomReady?: () => void;
  loadOutdoorTrees?: boolean;
  /**
   * 3D 장면을 새로 짓기 시작할 때마다(장면 부분이 들어올 때). 처음 한 번과, GL 화면이 버려졌다 다시 생겨 장면 전체를 새로 지을 때다
   * (Android는 다른 화면이 위에 쌓이면 아래 화면을 떼어 GL 화면을 버리고, 돌아오면 새 GL 화면에 장면을 처음부터 짓는다).
   * 새로 지은 장면이 그려지면 onRoomShown을 다시 알린다.
   */
  onSceneStart?: () => void;
  /** 바뀌면(0 빼고) 그때부터 방이 부드럽게 그려지는지 다시 세어 onRoomSettled로 알린다(꾸미기 '완료' 뒤 로딩 표시). */
  settleKey?: number;
  /** settleKey가 바뀐 뒤 연달아 ROOM_SMOOTH_FRAMES 프레임이 ROOM_SMOOTH_FRAME_S 안에 그려지거나 ROOM_SETTLE_LIMIT_S가 지나면 한 번. */
  onRoomSettled?: () => void;
  /** 지금 구역(방·마을·가구점). 마을·가구점이면 방(껍데기·가구·방 조명)을 숨기고 그 구역을 그린다. 기본은 방. */
  area?: LobbyArea;
  /** 마을 모델이 장면에 들어왔을 때(마을로 바뀔 때마다). 화면이 어두운 전환을 끝내는 때다. */
  onVillageReady?: () => void;
  /** 마을 모델을 불러오지 못했을 때. */
  onVillageFailed?: () => void;
  /** 가구점 실내 모델(실내·아서·진열 상품)이 장면에 들어왔을 때(가구점에 들어올 때마다). */
  onShopReady?: () => void;
  npcReaction?: ResidentReaction;
  onNeighborGreeted?: (id: NeighborId) => void;
  /** 가구점 모델을 불러오지 못했을 때. */
  onShopFailed?: () => void;
  /** 옷집 지금 층의 실내 모델이 장면에 들어왔을 때(옷집에 들어올 때·층을 옮길 때마다). */
  onClothingReady?: () => void;
  /** 옷집 층 모델을 불러오지 못했을 때. */
  onClothingFailed?: () => void;
  /** 옷집에서 선택한 진열 상품(그 진열대 명패를 보이고, 이름표 자리를 onOverlayFrame으로 알린다). */
  clothingSelected?: string | null;
  /** 커튼이 닫힌 옷집 피팅룸의 층(피팅 중). null이면 열려 있다. */
  clothingCurtainClosed?: ClothingFloor | null;
  /** 피팅 중 카메라가 비출 라룹이 자리(피팅룸 안). 있으면 카메라가 그 앞에서 전신을 크게 비추고 그 피팅룸 앞면을 잘라 낸다. */
  clothingFittingFocus?: { x: number; z: number } | null;
  /** 라룹이가 입은 착용 아이템(캐릭터 꾸미기 기술 시험, 개발 화면). */
  wear?: WearState;
  /** 부위 일곱마다 입은 아이템 종류(⑤). 없으면 wear의 넷을 기본 아이템으로 그린다. */
  look?: WearLook | null;
}

const LINE = 0x3d1b0f;

export default function Lobby3dCanvas({ viewWidth, ...props }: Lobby3dCanvasProps) {
  const viewWidthRef = useRef(viewWidth);
  const wakeRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    viewWidthRef.current = viewWidth;
    wakeRef.current?.();
  }, [viewWidth]);
  return <Lobby3dSurface {...props} viewWidthRef={viewWidthRef} wakeRef={wakeRef} />;
}

type Lobby3dSurfaceProps = Omit<Lobby3dCanvasProps, "viewWidth"> & { viewWidthRef: RefObject<number>; wakeRef: RefObject<(() => void) | null> };

// 카메라 거리는 프레임에서 직접 읽는다. 슬라이더를 움직여도 3D 장면을 다시 그리지 않는다.
const Lobby3dSurface = memo(function Lobby3dSurface(props: Lobby3dSurfaceProps) {
  const pickRef = useRef<((x: number, y: number, phase?: LobbyPointerPhase) => PointerHit | null) | null>(null);
  const send = (phase: LobbyPointerPhase, event: GestureResponderEvent) => {
    props.wakeRef.current?.();
    const { locationX, locationY } = event.nativeEvent;
    const hit = phase === "cancel" || phase === "up" ? null : pickRef.current?.(locationX, locationY, phase) ?? null;
    props.onPointer(phase, hit, locationX, locationY);
  };
  return (
    <View
      style={styles.fill}
      onStartShouldSetResponderCapture={() => true}
      onMoveShouldSetResponderCapture={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => send("down", event)}
      onResponderMove={(event) => send("move", event)}
      onResponderRelease={(event) => send("up", event)}
      onResponderTerminate={(event) => send("cancel", event)}
    >
      <Canvas
        style={styles.fill}
        frameloop={props.paused ? "never" : "demand"}
        camera={{ position: [4, 12, 24], fov: ROOM.fovDeg, near: 1, far: 200 }}
        gl={{ antialias: true }}
      >
        <Scene {...props} pickRef={pickRef} />
      </Canvas>
    </View>
  );
});

// ---------- 재질·외곽선 ----------

function gradientTexture(steps: 2 | 3): THREE.DataTexture {
  const tones = steps === 2 ? [175, 255] : [150, 210, 255];
  const data = new Uint8Array(tones.length * 4);
  tones.forEach((tone, i) => data.set([tone, tone, tone, 255], i * 4));
  const texture = new THREE.DataTexture(data, tones.length, 1, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

interface OutlinePart {
  mesh: THREE.Mesh;
  size: THREE.Vector3;
  thickness: number;
}

class WorldKit {
  materials = new Map<number, THREE.MeshLambertMaterial>();
  toonMaterials: THREE.MeshToonMaterial[] = [];
  outlines: OutlinePart[] = [];
  outlineMaterial = new THREE.MeshBasicMaterial({ color: LINE, side: THREE.BackSide });
  gradient = gradientTexture(3);
  /** 마지막으로 적용한 카툰 설정. 나중에 더한 부품(꾸미기 중 붙인 가구)의 테두리도 같은 두께로 맞춘다. */
  toon: ToonSettings | null = null;

  /** 방과 가구는 부드러운 명암을 쓴다. 카툰 명암(toonMaterials)은 라룹이만 쓴다. */
  soft(color: number): THREE.MeshLambertMaterial {
    let material = this.materials.get(color);
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color });
      this.materials.set(color, material);
    }
    return material;
  }

  part(geometry: THREE.BufferGeometry, color: number, outline = 0.03, parent?: THREE.Object3D): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, this.soft(color));
    if (outline > 0) {
      geometry.computeBoundingBox();
      const size = new THREE.Vector3();
      geometry.boundingBox!.getSize(size);
      const shell = new THREE.Mesh(geometry, this.outlineMaterial);
      shell.raycast = () => {};
      mesh.add(shell);
      const part = { mesh: shell, size, thickness: outline };
      this.outlines.push(part);
      if (this.toon) this.scaleOutline(part, this.toon);
    }
    parent?.add(mesh);
    return mesh;
  }

  applyToon(toon: ToonSettings) {
    this.toon = toon;
    this.gradient.dispose();
    this.gradient = gradientTexture(toon.steps);
    this.toonMaterials.forEach((m) => {
      m.gradientMap = this.gradient;
      m.needsUpdate = true;
    });
    this.outlines.forEach((part) => this.scaleOutline(part, toon));
  }

  private scaleOutline({ mesh, size, thickness }: OutlinePart, toon: ToonSettings) {
    const t = thickness * toon.outline;
    mesh.scale.set(1 + (2 * t) / Math.max(size.x, 0.01), 1 + (2 * t) / Math.max(size.y, 0.01), 1 + (2 * t) / Math.max(size.z, 0.01));
  }
}

function seeded(seed: number) {
  let v = seed;
  return () => {
    v = (v * 16807) % 2147483647;
    return v / 2147483647;
  };
}

function rgbaTexture(data: Uint8Array, width: number, height: number, srgb: boolean): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// 나무 널빤지 바닥: 가로로 긴 널빤지를 줄마다 어긋나게 깔고, 널빤지마다 색과 나뭇결을 조금씩 달리한다. 한 장 = 4칸 × 4칸.
// width·depth는 바닥 크기(칸)로, 그림을 몇 번 반복할지 정한다.
function floorTexture(width: number, depth: number): THREE.DataTexture {
  const size = 512;
  const rowPx = 64; // 한 줄(널빤지 폭) = 0.5칸
  const data = new Uint8Array(size * size * 4);
  const base = [0xdc, 0x9c, 0x62];
  const rand = seeded(7);
  for (let row = 0; row < size / rowPx; row += 1) {
    // 이 줄의 널빤지: x마다 몇 번째 널빤지인지, 이음매인지
    const plankOf = new Int16Array(size);
    const seamAt = new Uint8Array(size);
    let next = Math.floor(rand() * 160);
    let plank = 0;
    for (let px = 0; px < size; px += 1) {
      if (px === next) {
        plank += 1;
        next += 160 + Math.floor(rand() * 200);
      }
      plankOf[px] = plank;
    }
    for (let px = 1; px < size; px += 1) {
      if (plankOf[px] !== plankOf[px - 1]) for (const q of [px - 1, px, px + 1]) if (q < size) seamAt[q] = 1;
    }
    const tints = Array.from({ length: plank + 1 }, () => 0.9 + rand() * 0.14);
    const phases = Array.from({ length: plank + 1 }, () => rand() * 100);
    // 나뭇결 가운데 줄 안의 높이(ry)와 상관없는 부분은 x마다 한 번만 계산해 둔다(한 점마다 sin 셋을 하나로. 값은 같다)
    const seamK = new Float64Array(size);
    const tintOf = new Float64Array(size);
    const phaseOf = new Float64Array(size);
    const wave = new Float64Array(size);
    const fine = new Float64Array(size);
    for (let px = 0; px < size; px += 1) {
      const pl = plankOf[px];
      const ph = phases[pl];
      seamK[px] = seamAt[px] ? 0.78 : 1;
      tintOf[px] = tints[pl];
      phaseOf[px] = ph;
      wave[px] = Math.sin(px * 0.02 + ph) * 2.2;
      fine[px] = 0.01 * Math.sin(px * 0.13 + ph);
    }
    for (let y = row * rowPx; y < (row + 1) * rowPx; y += 1) {
      const ry = y - row * rowPx;
      const edge = ry < 2 ? 0.74 : ry === 2 ? 1.05 : 1;
      for (let px = 0; px < size; px += 1) {
        const grain = 1 + 0.02 * Math.sin(ry * 0.3 + wave[px] + phaseOf[px]) + fine[px];
        const k = seamK[px] * edge * tintOf[px] * grain;
        const i = (y * size + px) * 4;
        data[i] = Math.min(255, Math.round(base[0] * k));
        data[i + 1] = Math.min(255, Math.round(base[1] * k));
        data[i + 2] = Math.min(255, Math.round(base[2] * k));
        data[i + 3] = 255;
      }
    }
  }
  const texture = rgbaTexture(data, size, size, true);
  texture.repeat.set(width / 4, depth / 4);
  return texture;
}

// 벽지: 크림색 바탕에 옅은 세로 줄무늬와 작은 점. 가로 한 장 = 1칸, 세로는 벽 높이 전체.
function wallpaperTexture(): THREE.DataTexture {
  const w = 128;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  const base = [0xf4, 0xe6, 0xcf];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const stripe = x % 64 < 32 ? 1 : 0.965;
      const edge = x % 32 === 0 ? 0.95 : 1;
      const dx = (x % 32) - 16;
      const dy = (y % 32) - 16;
      const dot = stripe === 1 && dx * dx + dy * dy < 7 ? 0.93 : 1;
      const k = stripe * edge * dot;
      const i = (y * w + x) * 4;
      data[i] = Math.round(base[0] * k);
      data[i + 1] = Math.round(base[1] * k);
      data[i + 2] = Math.round(base[2] * k);
      data[i + 3] = 255;
    }
  }
  return rgbaTexture(data, w, h, true);
}

// 가운데가 진하고 둘레로 갈수록 투명해지는 둥근 그림자
function blobTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const a = Math.max(0, 1 - r);
      data.set([255, 255, 255, Math.round(255 * a * a * (3 - 2 * a))], (y * size + x) * 4);
    }
  }
  const texture = rgbaTexture(data, size, size, false);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

// 모서리가 둥근 네모 그림자. 가운데 60%는 고르게 진하고, 바깥 40%에서 옅어진다(네모난 가구 밑과 벽에 건 것 뒤에 쓴다).
function softRectTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = Math.abs((x + 0.5) / size - 0.5) * 2;
      const v = Math.abs((y + 0.5) / size - 0.5) * 2;
      const r = Math.hypot(Math.max(0, u - 0.6), Math.max(0, v - 0.6)) / 0.4;
      const a = Math.max(0, 1 - r);
      data.set([255, 255, 255, Math.round(255 * a * a * (3 - 2 * a))], (y * size + x) * 4);
    }
  }
  const texture = rgbaTexture(data, size, size, false);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}


/**
 * 구석 어둠을 꼭짓점 색으로 굽는다(조명은 그대로라 라룹이 명암이 바뀌지 않는다).
 * 바닥·뒷벽·양옆 벽에 가까울수록 어둡고, 벽은 위로 갈수록 조금 밝다. 자기가 붙은 면(거리 0 이하)은 빼고 계산한다.
 */
function bakeCornerShade(geometry: THREE.BufferGeometry) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const near = (d: number) => (d > 0.01 ? 1 - 0.34 * Math.exp(-d / 0.5) : 1);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let k = near(y) * near(z) * near(x) * near(ROOM.width - x);
    if (y > 0.01) k *= 0.9 + 0.1 * Math.min(1, y / ROOM.wallHeight);
    colors.set([k, k, k], i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/** 벽에 건 가구 뒤 그림자를 걸린 벽 안쪽 면 바로 앞에 둔다(뒷벽 z = 0, 왼벽 x = 0, 오른벽 x = 방 폭). 앞면이 방 안쪽을 본다. */
function placeWallShadow(m: THREE.Object3D, place: { x: number; y: number; z: number; rotY: number }) {
  const inward = { x: Math.sin(place.rotY), z: Math.cos(place.rotY) };
  const along = { x: Math.cos(place.rotY), z: -Math.sin(place.rotY) };
  const onWall =
    Math.abs(inward.z) > 0.5 ? { x: place.x, z: 0 } : inward.x > 0 ? { x: 0, z: place.z } : { x: ROOM.width, z: place.z };
  m.rotation.set(0, place.rotY, 0);
  m.position.set(onWall.x + inward.x * 0.01 + along.x * 0.07, place.y - 0.1, onWall.z + inward.z * 0.01 + along.z * 0.07);
}

// ---------- 방과 라이트루프 ----------

/** 이름표 자리: 장소 가구(옷장 포함)는 배치를 따라가고, 밖으로 가는 입구 발판은 고정이다. */
function computeLabelPoints(layout: LobbyLayout): Partial<Record<PlaceId, THREE.Vector3>> {
  const geometry = layoutGeometry(layout, ROOM.width);
  const places = geometry.places;
  const at = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
  const points: Partial<Record<PlaceId, THREE.Vector3>> = {
    board: at(places.board.label),
    window: at(places.window.label),
    door: new THREE.Vector3(outsideExit(currentRoom()).x, 0.4, ROOM.depth + ROOM.stepDepth / 2),
    desk: at(places.desk.label),
    bookcase: at(places.bookcase.label)
  };
  for (const closet of geometry.closets) points[closet.id] = at(closet.label);
  return points;
}

interface World {
  root: THREE.Group;
  /** 방에만 있는 것(껍데기, 가구와 그 그림자, 방 조명). 마을에서는 통째로 숨긴다. 라룹이 발밑 그림자는 root에 따로 있다. */
  room: THREE.Group;
  kit: WorldKit;
  /** 라이트루프 발밑 그림자. 모델은 따로 불러와 붙인다(lobby3d-character). */
  shadow: THREE.Mesh;
  markObjects: { id: PlaceId; object: THREE.Object3D }[];
  /** 방의 장소 이름표 자리(옷장은 놓인 것만). 배치를 바꾸면 통째로 다시 계산한다. */
  labelPoints: Partial<Record<PlaceId, THREE.Vector3>>;
  floor: THREE.Mesh;
  /** 바닥 크기(칸). 바닥 그림은 처음 그릴 때 만드니, 그림의 반복은 방을 지을 때의 크기로 정한다. */
  floorSize: { width: number; depth: number };
  /** 코드로 지은 방 껍데기(바닥, 벽, 걸레받이, 바닥판, 입구 발판). 구운 방(lobby3d-room)이 뜨면 숨긴다. */
  shell: THREE.Group;
  /** 장소가 아닌 가구. 누르면 움직이지 않는다. */
  blockers: THREE.Object3D[];
  /** 편집 모드에서 누르기 판정을 받는 가구(입구 발판 빼고 모두). */
  pieceObjects: THREE.Object3D[];
  /** 코드로 만든 대체 가구. Kenney 가구 묶음(lobby3d-furniture)이 뜨면 숨기지만, 보이지 않는 채로 누르기 판정을 맡는다. */
  furniture: THREE.Group;
  /** 방 조명. 하루의 때에 따라 색·세기가 바뀐다(lobby3d-daylight). */
  ambient: THREE.AmbientLight;
  sun: THREE.DirectionalLight;
  /** 이미 만든 가구 자리(placementKey). 꾸미기 중 새 가구를 붙일 때 겹쳐 만들지 않게 한다. */
  builtKeys: Set<string>;
  /** 가구 밑·벽 그림자 그림(가구를 붙일 때도 함께 쓴다). */
  softRect: THREE.Texture;
}

/** 보관함 가구의 3D 물체를 숨기거나 보인다. 숨긴 물체는 누르기 판정도 받지 않는다(userData.stowed). */
function setStowed(object: THREE.Object3D, stowed: boolean) {
  object.visible = !stowed;
  object.traverse((o) => {
    o.userData.stowed = stowed;
  });
}

function buildWorld(layout: LobbyLayout): World {
  // 가구 자리는 받은 배치에서 계산한다. 보관함 가구도 만들어 숨겨 둔다(꾸미기에서 꺼내면 보인다)
  const placements = buildPlacements(layout);
  const kit = new WorldKit();
  const root = new THREE.Group();
  const room = new THREE.Group();
  room.name = "home-room";
  root.add(room);
  const W = ROOM.width;
  const H = ROOM.wallHeight;

  // 앞이 트인 상자 같은 방(디오라마): 바닥, 뒷벽, 양옆 벽(두께와 윗면), 걸레받이, 앞 가운데 입구 발판. 그 밖은 검정.
  // 바닥과 벽은 꼭짓점 색으로 구석 어둠을 굽기 위해 잘게 나누고, 모양을 월드 좌표로 옮겨 둔다.
  const D = ROOM.depth;
  const T = ROOM.wallThickness;
  const floorGeometry = new THREE.PlaneGeometry(W, D, 32, 44);
  floorGeometry.rotateX(-Math.PI / 2);
  floorGeometry.translate(W / 2, 0, D / 2);
  bakeCornerShade(floorGeometry);
  const shell = new THREE.Group();
  room.add(shell);
  // 바닥 그림은 코드로 지은 방이 처음 그려질 때 만든다(paintShownFloor). 기본 방에서 구운 방 껍데기가 먼저 들어오면 만들지 않는다
  const floor = new THREE.Mesh(floorGeometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  shell.add(floor);
  // 바닥판의 두께(앞쪽 잘린 면이 보인다). 윗면을 바닥보다 조금 낮춰, 멀리서 둘이 겹쳐 번갈아 그려지지 않게 한다.
  kit.part(new THREE.BoxGeometry(W + T * 2, 0.22, D + T), 0x8a5230, 0, shell).position.set(W / 2, -0.13, (D - T) / 2);
  // 벽: 안쪽 면만 벽지, 윗면·잘린 면은 벽 단면 색
  const paper = wallpaperTexture();
  const cut = new THREE.MeshLambertMaterial({ color: 0xc4a47c, vertexColors: true });
  const wall = (w: number, h: number, d: number, center: THREE.Vector3, inner: number, length: number) => {
    const geometry = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w * 4)), 16, Math.max(1, Math.round(d * 4)));
    geometry.translate(center.x, center.y, center.z);
    bakeCornerShade(geometry);
    const map = paper.clone();
    map.repeat.set(length, 1);
    map.needsUpdate = true;
    const papered = new THREE.MeshLambertMaterial({ map, vertexColors: true });
    // BoxGeometry 면 순서: +x, -x, +y, -y, +z, -z
    const materials = [0, 1, 2, 3, 4, 5].map((face) => (face === inner ? papered : cut));
    shell.add(new THREE.Mesh(geometry, materials));
  };
  wall(W + T * 2, H, T, new THREE.Vector3(W / 2, H / 2, -T / 2), 4, W + T * 2);
  wall(T, H, D + T, new THREE.Vector3(-T / 2, H / 2, (D - T) / 2), 0, D + T);
  wall(T, H, D + T, new THREE.Vector3(W + T / 2, H / 2, (D - T) / 2), 1, D + T);
  // 걸레받이
  kit.part(new RoundedBoxGeometry(W, 0.2, 0.06, 2, 0.02), 0xb57a45, 0, shell).position.set(W / 2, 0.1, 0.03);
  for (const bx of [0.03, W - 0.03]) kit.part(new RoundedBoxGeometry(0.06, 0.2, D, 2, 0.02), 0xb57a45, 0, shell).position.set(bx, 0.1, D / 2);
  // 앞 가운데 입구 발판(바닥보다 조금 낮다)
  const step = outsideExit(currentRoom());
  kit.part(new RoundedBoxGeometry(step.width, 0.16, step.depth, 2, 0.04), 0x8a5a3b, 0, shell).position.set(step.x, -0.14, D + step.depth / 2);

  // 가구 밑과 벽에 건 것 뒤의 옅은 그림자, 라룹이 발밑 그림자
  const blob = blobTexture();
  const softRect = softRectTexture();
  const furniture = new THREE.Group();
  room.add(furniture);
  // 이름표 자리는 가구를 따라간다(받은 배치에서 계산). 밖으로 가는 입구 발판은 고정이다
  const labelPoints = computeLabelPoints(layout);

  // 방 조명. 해는 앞쪽 왼편 위에서 가구 앞면을 비춘다(실제 해 방향은 바닥의 창문 빛이 맡는다). 색·세기는 하루의 때를 따른다.
  const ambient = new THREE.AmbientLight(0xffffff, 1.35);
  room.add(ambient);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-3, 8, 6);
  room.add(sun);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15 * 0.8, 1.15 * 0.8),
    new THREE.MeshBasicMaterial({ map: blob, color: 0x2b1810, transparent: true, opacity: 0.38, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  shadow.name = "player-shadow";
  root.add(shadow);

  const world: World = {
    root,
    room,
    kit,
    shadow,
    markObjects: [],
    blockers: [],
    pieceObjects: [],
    labelPoints,
    floor,
    floorSize: { width: W, depth: D },
    shell,
    furniture,
    ambient,
    sun,
    builtKeys: new Set(),
    softRect
  };
  addWorldPieces(world, placements);
  return world;
}

/**
 * 코드로 지은 방이 보이면 그 프레임을 그리기 전에 바닥 그림을 만들어 붙인다(한 번만).
 * 512×512를 JS로 계산해 0.25초쯤 걸려서, 방을 지을 때 미리 만들지 않는다.
 */
function paintShownFloor(world: World) {
  const material = world.floor.material as THREE.MeshLambertMaterial;
  if (material.map || !world.shell.visible) return;
  material.map = floorTexture(world.floorSize.width, world.floorSize.depth);
  material.needsUpdate = true;
}

/**
 * 가구 자리들의 대체 가구(누르기 판정 포함)와 옅은 그림자를 만들어 방에 더한다. 이미 만든 자리는 건너뛴다.
 * 방을 지을 때 모든 가구에 쓰고, 꾸미기 중 미리 만들지 않은 가구가 나오면 그 가구만 더할 때도 쓴다(방을 다시 짓지 않는다).
 */
function addWorldPieces(world: World, placements: FurniturePlacement[]) {
  const { room: root, kit, furniture, markObjects, blockers, pieceObjects, softRect } = world;
  const fresh = placements.filter((place) => !world.builtKeys.has(placementKey(place)));
  for (const place of fresh) world.builtKeys.add(placementKey(place));
  // 가구마다 까는 옅은 그림자(실시간 아님, 카탈로그 값). floor는 바닥에 닿은 넓이(가구 앞면 기준 가로·깊이), wall은 벽에 건 것 뒤 벽에 비치는 넓이(가로·세로)다.
  for (const place of fresh) {
    const shade = place.shadow;
    if (!shade) continue;
    if (shade.floor) {
      const [w, d, opacity] = shade.floor;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({ map: softRect, color: 0x3a2214, transparent: true, opacity, depthWrite: false })
      );
      m.rotation.set(-Math.PI / 2, place.rotY, 0, "YXZ");
      m.position.set(place.x, 0.006, place.z);
      m.raycast = () => {};
      // 편집 모드에서 가구를 따라 옮긴다(poseFurniture)
      m.userData.shadowOf = placementKey(place);
      if (place.stowed) setStowed(m, true);
      root.add(m);
    }
    if (shade.wall) {
      // 벽에 건 것은 걸린 벽 안쪽 면 바로 앞에 둔다(뒷벽 z = 0, 왼벽 x = 0, 오른벽 x = 방 폭). 앞면이 방 안쪽을 본다
      const [w, h, opacity] = shade.wall;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: softRect, color: 0x3a2214, transparent: true, opacity, depthWrite: false })
      );
      placeWallShadow(m, place);
      m.raycast = () => {};
      m.userData.shadowOf = placementKey(place);
      m.userData.shadowWall = true;
      if (place.stowed) setStowed(m, true);
      root.add(m);
    }
  }

  // 가구. Kenney 가구 묶음(lobby3d-furniture)이 뜨기 전이나 불러오지 못했을 때 보이는 간단한 모양이고,
  // 묶음이 뜬 뒤에도 보이지 않는 채로 남아 장소·가구를 누르는 판정을 맡는다(three의 누르기 판정은 보이는지와 상관없다).
  // 자리는 받은 배치를 따르고, 크기는 칸에 맞춘 모델 크기다.
  const makePiece = (place: FurniturePlacement): THREE.Group => {
    const g = new THREE.Group();
    if (place.piece === "exit") {
      // 입구 발판(지금 방의 출입구 폭·깊이, 윗면은 바닥보다 조금 낮다)만 덮는 보이지 않는 상자. 방 앞쪽 바닥은 덮지 않는다.
      // 보이지 않아도 누르기 판정은 받는다.
      const step = outsideExit(currentRoom());
      const hit = new THREE.Mesh(new THREE.BoxGeometry(step.width, 0.3, step.depth), new THREE.MeshBasicMaterial());
      hit.position.y = -0.1;
      hit.visible = false;
      g.add(hit);
      return g;
    }
    // 가구마다 따로 짓지 않고 모델 실제 크기만 한 상자로 만든다(벽 가구는 기준점이 가운데, 바닥 가구는 바닥 가운데)
    const box = place.box ?? { width: 1, height: 1, depth: 1 };
    const radius = Math.min(0.04, box.width / 4, box.height / 4, box.depth / 4);
    const part = kit.part(new RoundedBoxGeometry(box.width, Math.max(0.02, box.height), box.depth, 2, radius), 0xe39a64, 0.03, g);
    part.position.y = place.mount === "wall" ? 0 : box.height / 2;
    // 작은 소품(탁상형)은 모델보다 넓은 보이지 않는 상자로도 누른다(누르기 판정은 보이는지와 상관없다)
    if (place.pickBox) {
      const pick = new THREE.Mesh(new THREE.BoxGeometry(place.pickBox.width, place.pickBox.height, place.pickBox.depth), new THREE.MeshBasicMaterial());
      pick.position.y = place.pickBox.height / 2;
      pick.visible = false;
      // 넓힌 판정은 꾸미기에서만 쓴다(꾸미기 밖에서는 모델 크기로만 누른다)
      pick.userData.widePick = true;
      g.add(pick);
    }
    return g;
  };
  for (const place of fresh) {
    const g = makePiece(place);
    g.position.set(place.x, place.y, place.z);
    g.rotation.y = place.rotY;
    if (place.companion) g.userData.chairBase = { x: place.x, z: place.z };
    furniture.add(g);
    if (place.piece !== "exit") {
      g.userData.furnitureOf = placementKey(place);
      g.userData.view = Boolean(place.view);
      // 누르면 그 가구(딸린 의자는 책상)를 고른다
      const id = place.item;
      g.traverse((o) => {
        o.userData.pickPiece = id;
      });
      pieceObjects.push(g);
    }
    if (place.mark) {
      const id = place.mark;
      g.traverse((o) => {
        o.userData.mark = id;
      });
      markObjects.push({ id, object: g });
    }
    if (place.blocker) {
      g.traverse((o) => {
        o.userData.blocker = true;
      });
      blockers.push(g);
    }
    if (place.stowed) setStowed(g, true);
  }
}



/** 고른 가구를 띄우는 높이와 벽 가구를 벽에서 내미는 거리(칸), 출렁이는 폭(칸)과 한 번 오르내리는 시간(초). */
const LIFT_HEIGHT = 0.6;
const LIFT_OUT = 0.35;
const BOB_AMPLITUDE = 0.06;
const BOB_SECONDS = 1.5;

/** 띄운 가구 하나: 띄우기 전 자리와 벽 가구인지. 매 프레임 이 자리에서 띄우고 출렁인다. */
interface LiftedObject {
  object: THREE.Object3D;
  base: { x: number; y: number; z: number; rotY: number };
  wall: boolean;
}

/**
 * 가구(대체 모양과 가구 묶음)와 바닥 그림자를 placements 자리로 옮긴다. 편집 모드에서 방을 다시 만들지 않고 가구만 옮길 때 쓴다.
 * 의자는 '들어가기' 때 빼는 기준 자리도 옮긴다(매 프레임 그 자리에서 뺀다).
 * lifted 가구(의자는 책상을 따라)는 제자리에 두고 목록으로 돌려준다. 띄우기와 출렁임은 매 프레임 liftObjects가 한다.
 */
function poseFurniture(scene: THREE.Object3D, placements: FurniturePlacement[], lifted: string | null = null): LiftedObject[] {
  const raised: LiftedObject[] = [];
  const byKey = new Map(placements.map((p) => [placementKey(p), p]));
  scene.traverse((o) => {
    const of = o.userData.furnitureOf as string | undefined;
    const shadowOf = o.userData.shadowOf as string | undefined;
    if (of === undefined && shadowOf === undefined) return;
    const place = byKey.get((of ?? shadowOf) as string);
    // 배치에 없는 가구(보관함)는 숨기고, 다시 놓이면 보인다
    if (!place) {
      if (!o.userData.stowed) setStowed(o, true);
      return;
    }
    if (o.userData.stowed) setStowed(o, false);
    if (of) {
      o.position.set(place.x, place.y, place.z);
      o.rotation.y = place.rotY;
      // 받침 가구를 띄우면 위의 소품도 함께 뜬다
      if (lifted !== null && (place.item === lifted || place.parent === lifted)) {
        raised.push({ object: o, base: { x: place.x, y: place.y, z: place.z, rotY: place.rotY }, wall: place.mount === "wall" });
      }
      if (place.companion) o.userData.chairBase = { x: place.x, z: place.z };
    } else if (o.userData.shadowWall) {
      placeWallShadow(o, place);
    } else {
      o.position.set(place.x, 0.006, place.z);
      o.rotation.set(-Math.PI / 2, place.rotY, 0, "YXZ");
    }
  });
  return raised;
}

/** 띄운 가구를 띄우고 출렁이게 한다. 바닥 가구는 위로, 벽 가구는 방 안쪽(앞면이 보는 쪽)으로 내민다. 의자의 x·z는 매 프레임 의자 빼기가 정한다. */
function liftObjects(list: LiftedObject[], seconds: number, windowLift: { x: number; y: number; z: number }) {
  const bob = Math.sin((seconds / BOB_SECONDS) * Math.PI * 2) * BOB_AMPLITUDE;
  windowLift.x = 0;
  windowLift.y = 0;
  windowLift.z = 0;
  for (const { object, base, wall } of list) {
    const out = wall ? LIFT_OUT : 0;
    const offset = { x: Math.sin(base.rotY) * out, y: (wall ? 0 : LIFT_HEIGHT) + bob, z: Math.cos(base.rotY) * out };
    object.position.set(base.x + offset.x, base.y + offset.y, base.z + offset.z);
    // 창문이 뜨면 창밖 장면도 같은 만큼 옮긴다(lobby3d-furniture)
    if (object.userData.view) Object.assign(windowLift, offset);
  }
}

/** 모서리가 둥근 사각형(가운데가 원점, 가로 w·세로 h, 모서리 반지름 r). 칠한 칸에 쓴다. */
function roundedRectGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const rr = Math.min(r, w / 2, h / 2);
  const x = -w / 2;
  const y = -h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + rr, y);
  shape.lineTo(x + w - rr, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + rr);
  shape.lineTo(x + w, y + h - rr);
  shape.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  shape.lineTo(x + rr, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - rr);
  shape.lineTo(x, y + rr);
  shape.quadraticCurveTo(x, y, x + rr, y);
  return new THREE.ShapeGeometry(shape, 6);
}

/**
 * 바닥의 장소 구역 모양: from을 중심으로 한 반지름 r 원이 to까지 이어진 길쭉한 모양(to가 없거나 같으면 원).
 * 바닥(y = 0)에 눕힐 모양이라 바닥 좌표 (x, z)를 모양 좌표 (x, −z)로 둔다(눕히면 −z가 다시 z가 된다).
 */
function zoneGeometry(from: FloorPoint, to: FloorPoint | null, r: number): THREE.ShapeGeometry {
  const end = to ?? from;
  const dx = end.x - from.x;
  const dz = end.z - from.z;
  const angle = Math.atan2(dz, dx);
  const shape = new THREE.Shape();
  const at = (p: FloorPoint, a: number) => ({ x: p.x + Math.cos(a) * r, y: -(p.z + Math.sin(a) * r) });
  const steps = 16;
  // 끝(to) 쪽 반원, 시작(from) 쪽 반원 순서로 둘레를 잇는다
  for (let i = 0; i <= steps; i += 1) {
    const p = at(end, angle - Math.PI / 2 + (Math.PI * i) / steps);
    if (i === 0) shape.moveTo(p.x, p.y);
    else shape.lineTo(p.x, p.y);
  }
  for (let i = 0; i <= steps; i += 1) {
    const p = at(from, angle + Math.PI / 2 + (Math.PI * i) / steps);
    shape.lineTo(p.x, p.y);
  }
  return new THREE.ShapeGeometry(shape);
}

/**
 * 편집 모드 격자. 바닥은 칸 경계를 흰 실선으로 긋고,
 * 뒷벽·양옆 벽은 벽 가구를 맞추는 반 칸 간격으로 옅게 긋는다.
 */
function buildEditGrid(): THREE.Group {
  const W = ROOM.width;
  const D = ROOM.depth;
  const H = ROOM.wallHeight;
  const group = new THREE.Group();
  const lines = (points: number[], material: THREE.LineBasicMaterial) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    const segments = new THREE.LineSegments(geometry, material);
    segments.raycast = () => {};
    segments.renderOrder = 1;
    group.add(segments);
  };
  const y = 0.012;
  const floor: number[] = [];
  for (let x = 0; x <= W; x += 1) floor.push(x, y, 0, x, y, D);
  for (let z = 0; z <= D; z += 1) floor.push(0, y, z, W, y, z);
  lines(floor, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
  const wall: number[] = [];
  const off = 0.008;
  for (let x = 0; x <= W; x += 0.5) wall.push(x, 0, off, x, H, off);
  for (let z = 0; z <= D; z += 0.5) wall.push(off, 0, z, off, H, z, W - off, 0, z, W - off, H, z);
  for (let h = 0.5; h <= H; h += 0.5) wall.push(0, h, off, W, h, off, off, h, 0, off, h, D, W - off, h, 0, W - off, h, D);
  lines(wall, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }));
  group.visible = false;
  return group;
}

/** 바닥 칸 칠의 높이(칸). 깔개 윗면(약 0.03칸)보다 높아야 깔개에 가려지지 않는다. */
const MARK_LIFT = 0.045;

/** 칠한 칸 모서리 반지름과 장소 구역·서는 자리 색(칸). */
const MARK_CORNER = 0.16;
const ZONE_COLOR = 0xffd23f;


/** 화면을 누른 곳의 벽: 누른 광선이 방 안쪽 벽 면(뒷벽·양옆 벽, 바닥~벽 높이)에 닿는 가장 가까운 곳. 없으면 null. */
function wallUnderRay(ray: THREE.Ray): { wall: WallSide; along: number } | null {
  const planes: { wall: WallSide; plane: THREE.Plane }[] = [
    { wall: "back", plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), 0) },
    { wall: "left", plane: new THREE.Plane(new THREE.Vector3(1, 0, 0), 0) },
    { wall: "right", plane: new THREE.Plane(new THREE.Vector3(-1, 0, 0), ROOM.width) }
  ];
  let best: { wall: WallSide; along: number; distance: number } | null = null;
  const at = new THREE.Vector3();
  for (const { wall, plane } of planes) {
    if (!ray.intersectPlane(plane, at)) continue;
    if (at.y < 0 || at.y > ROOM.wallHeight) continue;
    const along = wall === "back" ? at.x : at.z;
    if (along < 0 || along > (wall === "back" ? ROOM.width : ROOM.depth)) continue;
    const distance = at.distanceTo(ray.origin);
    if (!best || distance < best.distance) best = { wall, along, distance };
  }
  return best ? { wall: best.wall, along: best.along } : null;
}

// ---------- 장면 ----------

function Scene({
  villageData = DEFAULT_VILLAGE_DATA,
  villageLayoutKey,
  villagePreparation,
  roomIdle,
  sim,
  pet = null,
  petShown = true,
  viewWidthRef,
  wakeRef,
  paused,
  idleBehindSheet,
  toon,
  onFrame,
  onProject,
  onOverlayFrame,
  daylight,
  daylightSelection = "",
  meteorRequest = 0,
  layoutKey = 0,
  edit = null,
  editLive,
  onRoomShown,
  onRoomReady,
  loadOutdoorTrees,
  onSceneStart,
  settleKey = 0,
  onRoomSettled,
  area = "room",
  onVillageReady,
  onVillageFailed,
  onShopReady,
  npcReaction,
  onNeighborGreeted,
  onShopFailed,
  onClothingReady,
  onClothingFailed,
  clothingSelected = null,
  clothingCurtainClosed = null,
  clothingFittingFocus = null,
  wear,
  look,
  pickRef
}: Lobby3dSurfaceProps & { pickRef: MutableRefObject<((x: number, y: number, phase?: LobbyPointerPhase) => PointerHit | null) | null> }) {
  // 3D 가구는 지금 배치(보관함 가구는 숨겨서)로 만들고, 배치 표시 수(layoutKey)가 바뀌면 다시 만든다(서버 배치 받기 등).
  // 그 밖에는 다시 만들지 않는다. 끌기·돌리기는 자리만, 치우기·꺼내기는 보이기만 바꾼다(poseFurniture).
  // 꾸미기 '완료'로 지금 배치가 바뀌어도(layoutKey는 그대로) 꾸미던 3D를 그대로 쓰고, poseFurniture가 지금 배치로 맞춘다.
  // 미리 만들지 않은 가구가 방에 나오면(새로 더한 가구 등) 그 가구의 3D만 만들어 붙인다(added). 취소하면 붙인 가구는 숨긴 채 둔다(다시 더하면 같은 id라 그 3D를 다시 쓴다).
  const live = activeLobbyLayout();
  const built = useRef<{ layout: LobbyLayout; layoutKey: number; ids: Set<string>; added: FurniturePlacement[] } | null>(null);
  if (!built.current || built.current.layoutKey !== layoutKey) {
    const from = edit?.layout ?? live;
    // 실제로 3D를 만든 가구만 센다(받침 가구가 없어 만들지 않은 탁상형 보관함 가구는 꺼낼 때 붙인다)
    built.current = { layout: from, layoutKey, ids: new Set(buildPlacements(from).map((place) => place.item)), added: [] };
  } else {
    const current = built.current;
    const want = edit?.layout ?? live;
    const missing = new Set(want.items.filter((item) => !current.ids.has(item.id)).map((item) => item.id));
    if (missing.size > 0) {
      // 그 배치에서 그 가구(딸린 의자 포함)의 자리만 골라 붙인다. 자리는 그 뒤 poseFurniture가 맞춘다
      const fresh = buildPlacements(want).filter((place) => missing.has(place.item));
      built.current = { ...current, ids: new Set([...current.ids, ...missing]), added: [...current.added, ...fresh] };
    }
  }
  const furnitureLayout = built.current.layout;
  const addedPieces = built.current.added;
  const world = useMemo(() => buildWorld(furnitureLayout), [furnitureLayout]);
  // 붙일 가구의 대체 모양(누르기 판정)과 그림자를 방에 더한다. 이미 만든 자리는 건너뛰어 여러 번 불러도 같다
  useMemo(() => addWorldPieces(world, addedPieces), [world, addedPieces]);
  // 꾸미기 밖에서는 이름표 자리를 지금 배치로 맞춘다(꾸미기 '완료'로 다시 짓지 않고 배치가 바뀐 때). 꾸미기 중에는 그대로 둔다
  const labelLayout = edit ? null : live;
  useMemo(() => {
    if (!labelLayout || labelLayout === furnitureLayout) return;
    const nextLabels = computeLabelPoints(labelLayout);
    for (const id of Object.keys(world.labelPoints) as PlaceId[]) if (!(id in nextLabels)) delete world.labelPoints[id];
    Object.assign(world.labelPoints, nextLabels);
  }, [world, labelLayout, furnitureLayout]);
  // 시각에 따른 빛: 지금 보이는 색감(부드럽게 넘어가는 중인 값)과 구운 방에 곱하는 색
  const daylightState = useMemo(() => createDaylightState(daylight), []); // eslint-disable-line react-hooks/exhaustive-deps
  const roomTint = useMemo(() => new THREE.Color(0xffffff), []);
  const { camera, gl, size, scene, internal, advance, get: getRootState } = useThree();
  // 장면은 늘 안개를 단다(맑으면 아주 멀다). 마을 날씨가 안개를 당겨도 재질 셰이더를 다시 짓지 않게 처음부터 단다
  useSceneFog(scene);
  // 마을 날씨(비·눈·꽃잎·섬광·별똥별)가 빨리 움직이는 중인지. 그동안은 화면이 쉬지 않고 그린다
  const weatherActivity = useRef<(() => boolean) | null>(null);
  // 마을 날씨의 숨은 셰이더 대역을 만드는 함수(VillageWeather가 둔다). 방·마을 준비 때 함께 미리 compile한다
  const weatherStandIns = useRef<(() => THREE.Object3D[]) | null>(null);
  // 1분 정기 갱신(하루의 때·날씨·개발 화면 선택이 그대로)은 활성 속도로 올리지 않는다
  const daylightKey = daylightActivityKey(daylight, daylightSelection);
  const daylightActivity = useMemo(() => createDaylightActivity(), []);
  useLayoutEffect(() => {
    daylightActivity.mark();
  }, [daylightActivity, daylightKey]);
  const warmOutdoor = useCallback((outdoor: THREE.Scene, eye: THREE.Camera) => {
    warmUpScenes(gl, eye, [outdoor]);
    warmUpStandIns(gl, eye, warmUpStandInsOf(outdoor), outdoor);
  }, [gl]);
  const warmPet = useCallback((root: THREE.Object3D) => {
    try {
      warmUpScenes(gl, camera, [root], scene);
    } catch (error) {
      console.warn("[lobby3d] 펫 셰이더·그림을 미리 준비하지 못했습니다", error);
    }
    wakeRef.current?.();
  }, [gl, camera, scene, wakeRef]);
  // 위치 행렬: 장면 루트와 3D 묶음(방·그림자를 담은 것)은 움직이지 않으니 한 번 계산해 두고 다시 계산하지 않는다.
  // 장면이 자동 갱신이면 아래 모든 물체가 프레임마다 다시 곱해진다. 그림자는 라룹이를 따라 움직이고, 방은 아래에서 따로 다룬다
  useEffect(() => {
    scene.matrixAutoUpdate = false;
    scene.updateMatrix();
    scene.matrixWorldNeedsUpdate = true;
    const thaw = freezeMatrices(world.root, [world.shadow, world.room]);
    return () => {
      thaw();
      scene.matrixAutoUpdate = true;
    };
  }, [scene, world]);
  // JSX 모델은 계속 마운트해 두고, 방 전용 자식은 같은 Three 묶음 아래에 붙인다.
  const roomOnly = useMemo(() => {
    const parts = new THREE.Group();
    parts.name = "room-models";
    return parts;
  }, [world]);
  const attachRoomParts = useCallback((_: THREE.Object3D, parts: THREE.Object3D) => {
    world.room.add(parts);
    return () => { world.room.remove(parts); };
  }, [world]);
  const inRoom = area === "room";
  const windowActive = useLobbyWindowFrames(gl, inRoom && !paused, daylight, idleBehindSheet);
  useLayoutEffect(() => {
    if (inRoom && world.room.parent !== world.root) world.root.add(world.room);
    if (!inRoom) world.room.removeFromParent();
  }, [world, inRoom]);
  const target = useRef(new THREE.Vector3(sim.x, 0, sim.z));
  const character = useRef<CharacterHandle | null>(null);
  const petHandle = useRef<PetHandle | null>(null);
  const petPoint = useMemo(() => new THREE.Vector3(), []);
  const bubbleFallback = useMemo(() => new THREE.Vector3(), []);
  const overlayView = useRef({ bubble: { x: 0, y: 0 }, pet: { x: 0, y: 0 } });
  const labelCache = useRef(new ProjectionCache<{ labels: Partial<Record<PlaceId, { x: number; y: number }>>; productLabel: { x: number; y: number } | null }>());
  const fps = useRef({ frames: 0, since: 0, value: 0, lastSent: 0 });
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const editRef = useRef(edit);
  editRef.current = edit;
  const areaRef = useRef(area);
  areaRef.current = area;
  // 발소리: 발을 디딘 자리의 바닥 재질(구역·계절·방의 깔개)로 소리를 고른다. 로비를 떠나면 플레이어를 놓는다
  const seasonRef = useRef(daylight.season);
  seasonRef.current = daylight.season;
  const weatherRef = useRef(daylight.weather?.condition);
  weatherRef.current = daylight.weather?.condition;
  const footsteps = useRef<ReturnType<typeof mountFootsteps> | null>(null);
  const footEffects = useRef<ReturnType<typeof createVillageFootstepEffects> | null>(null);
  const footPoint = useMemo(() => new THREE.Vector3(), []);
  useLayoutEffect(() => {
    if (area !== "village") return;
    const effects = createVillageFootstepEffects();
    scene.add(effects.mesh);
    footEffects.current = effects;
    return () => {
      footEffects.current = null;
      effects.dispose();
    };
  }, [area, scene, villageLayoutKey]);
  useEffect(() => {
    const session = mountFootsteps();
    footsteps.current = session;
    return () => {
      footsteps.current = null;
      session.release();
    };
  }, []);
  const onFootstep = useCallback(
    (gait: FootstepGait, loudness: number, foot: THREE.Object3D | undefined) => {
      const where = areaRef.current;
      const surface = footstepSurfaceAt({ villageData, area: where, x: sim.x, z: sim.z, season: seasonRef.current, weather: weatherRef.current, layout: where === "room" ? activeLobbyLayout() : null });
      footsteps.current?.playFootstep(surface, gait, loudness);
      if (where === "village" && foot && footEffects.current) {
        foot.getWorldPosition(footPoint);
        const season = seasonRef.current;
        // 발소리와 같은 규칙(눈이 내리면 풀밭에서도 눈가루가 튄다)
        const ground = villageFootstepSurfaceAt(footPoint.x, footPoint.z, season, villageData, weatherRef.current);
        footEffects.current.pool.spawn(ground, season, footPoint.x, footPoint.z, sim.heading, gait, loudness, Math.random());
      }
    },
    [sim, villageData, footPoint]
  );
  // 마을에서 누르기 판정을 받는 건물·소품(마을 모델이 채운다)
  const villagePick = useRef<THREE.Object3D[]>([]);
  // 가구점에서 누르기 판정을 받는 실내 부품·아서·진열 상품(가구점 모델이 채운다)과 이름표 자리
  const shopPick = useRef<THREE.Object3D[]>([]);
  // 옷집 지금 층의 누르기 대상과 장소 이름표 자리
  const clothingPick = useRef<THREE.Object3D[]>([]);
  const clothingBuilt = useRef<ClothingModule.BuiltClothingFloor | null>(null);
  const clothingSelectedRef = useRef<string | null>(clothingSelected);
  const fittingFocusRef = useRef(clothingFittingFocus);
  fittingFocusRef.current = clothingFittingFocus;
  clothingSelectedRef.current = clothingSelected;
  const clothingLabels = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(CLOTHING_LABEL_POINTS) as ClothingPlaceId[]).map((id) => [
          id,
          new THREE.Vector3(CLOTHING_LABEL_POINTS[id].x, CLOTHING_LABEL_POINTS[id].y, CLOTHING_LABEL_POINTS[id].z)
        ])
      ) as Record<ClothingPlaceId, THREE.Vector3>,
    []
  );
  const shopLabels = useMemo(
    () =>
      Object.fromEntries(
        [
          ...(Object.keys(SHOP_LABEL_POINTS) as ShopPlaceId[]).map((id) => [id, new THREE.Vector3(SHOP_LABEL_POINTS[id].x, SHOP_LABEL_POINTS[id].y, SHOP_LABEL_POINTS[id].z)]),
          ...Object.values(RESIDENT_INTERIORS).flatMap((h) => [
            [h.exit.id, new THREE.Vector3(h.door.x, 0.55, h.door.z)],
            [h.id, new THREE.Vector3(h.stand.x, h.id === "oliver" || h.id === "leo" ? 2.7 : 2.3, h.stand.z)]
          ])
        ]
      ) as Record<PlaceId, THREE.Vector3>,
    []
  );
  // 마을 이름표 자리(문 위)
  const villageLabels = useMemo(
    () =>
      Object.fromEntries(
        Object.values(villageData.places).map((place) => [place.id, new THREE.Vector3(place.labelPoint.x, place.labelPoint.y, place.labelPoint.z)])
      ) as Record<PlaceId, THREE.Vector3>,
    [villageData]
  );
  const editLiveRef = useRef(editLive);
  editLiveRef.current = editLive;
  /** 지금 편집 모습(매 프레임 직접 읽는 곳이 있으면 그것). */
  const currentEdit = () => (editLiveRef.current ? editLiveRef.current.current : editRef.current);

  useEffect(() => {
    scene.background = new THREE.Color(0x000000);
  }, [scene]);

  // 구역을 바꾸면 카메라가 새 자리로 바로 옮긴다(옛 자리에서 미끄러져 오지 않게)
  useLayoutEffect(() => {
    target.current.set(sim.x, 0, sim.z);
  }, [area, villageLayoutKey, sim]);

  useEffect(() => {
    world.kit.applyToon(toon);
  }, [world, toon]);

  useEffect(
    () => () => {
      const disposeMesh = (o: THREE.Object3D) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const materials = Array.isArray(o.material) ? o.material : [o.material];
          materials.forEach((m) => {
            (m as THREE.MeshBasicMaterial).map?.dispose();
            m.dispose();
          });
        }
      };
      for (const child of world.room.children) {
        if (child !== roomOnly) child.traverse(disposeMesh);
      }
      disposeMesh(world.shadow);
      world.kit.gradient.dispose();
    },
    [world, roomOnly]
  );

  // 누르기 판정. 장면 부분이 다시 만들어질 때 새 것이 먼저 넣고 옛 것의 정리가 뒤에 돌 수 있어, 정리는 자기가 넣은 판정일 때만 지운다
  useEffect(() => {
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
    pickRef.current = pick;
    return () => {
      if (pickRef.current === pick) pickRef.current = null;
    };
  }, [camera, size, raycaster, world, pickRef, villageData, villageLabels, shopLabels, clothingLabels]);

  // 일기 책상 의자(대체 모양과 가구 묶음). 가구 묶음은 나중에 불러와지므로 가끔 다시 찾는다.
  const chairs = useRef<{ list: THREE.Object3D[]; scannedAt: number }>({ list: [], scannedAt: -Infinity });
  useEffect(() => {
    chairs.current = { list: [], scannedAt: -Infinity };
  }, [world]);

  // 편집 모드: 가구를 편집 중인 배치대로 옮긴다. 가구 묶음은 나중에 불러와지므로 편집하는 동안 가끔 다시 옮긴다.
  // 편집을 마치면 지금 배치로 되돌린다(배치가 바뀌었으면 방을 다시 만들어 어차피 지금 배치다).
  const posed = useRef<{ layout: LobbyLayout | null; lifted: string | null; at: number; raised: LiftedObject[] }>({
    layout: null,
    lifted: null,
    at: 0,
    raised: []
  });
  useEffect(() => {
    posed.current = { layout: null, lifted: null, at: 0, raised: [] };
  }, [world]);
  // 바닥에 칠한 칸과 벽에 칠한 자리. 칠할 것이 바뀌면 매 프레임(다시 그리기를 기다리지 않고) 다시 만든다
  const markGroup = useMemo(() => new THREE.Group(), []);
  // 편집 모드에서만 보이는 격자(바닥 칸, 벽 반 칸)
  const editGrid = useMemo(buildEditGrid, []);
  useEffect(
    () => () => {
      editGrid.traverse((o) => {
        if (o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    },
    [editGrid]
  );
  const shownMarks = useRef<{ marks: EditMark[] | undefined; wallMarks: EditWallMark[] | undefined; zone: EditZone | null | undefined }>({
    marks: undefined,
    wallMarks: undefined,
    zone: undefined
  });
  const drawMarks = (editMarks: EditMark[] | undefined, editWallMarks: EditWallMark[] | undefined, zone: EditZone | null | undefined) => {
    for (const child of [...markGroup.children]) {
      const m = child as THREE.Mesh;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      markGroup.remove(m);
    }
    for (const mark of editMarks ?? []) {
      const w = mark.maxX - mark.minX;
      const d = mark.maxZ - mark.minZ;
      const m = new THREE.Mesh(
        roundedRectGeometry(Math.max(0.1, w - 0.06), Math.max(0.1, d - 0.06), MARK_CORNER),
        new THREE.MeshBasicMaterial({ color: mark.ok ? 0x8fe3b0 : 0xff4a3d, transparent: true, opacity: 0.55, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      // 깔개 윗면(약 0.03칸)보다 위에 깐다(깔개 위의 가구 칸이 깔개에 가려지지 않게)
      // 탁상형 소품의 자리는 받침 가구 윗면에 칠한다
      m.position.set((mark.minX + mark.maxX) / 2, (mark.y ?? 0) + MARK_LIFT, (mark.minZ + mark.maxZ) / 2);
      m.raycast = () => {};
      m.renderOrder = 2;
      markGroup.add(m);
    }
    for (const mark of editWallMarks ?? []) {
      // 벽 가구가 걸린 높이 범위에서 위아래로 조금 넉넉하게 칠한다
      const y = (mark.bottom + mark.top) / 2;
      const height = mark.top - mark.bottom + 0.2;
      const m = new THREE.Mesh(
        roundedRectGeometry(Math.max(0.1, mark.to - mark.from), height, MARK_CORNER),
        new THREE.MeshBasicMaterial({ color: mark.ok ? 0x8fe3b0 : 0xff4a3d, transparent: true, opacity: 0.45, depthWrite: false })
      );
      const mid = (mark.from + mark.to) / 2;
      // 벽 안쪽 면 바로 앞, 방 안쪽을 보게 둔다
      if (mark.wall === "back") m.position.set(mid, y, 0.012);
      else if (mark.wall === "left") {
        m.position.set(0.012, y, mid);
        m.rotation.y = Math.PI / 2;
      } else {
        m.position.set(ROOM.width - 0.012, y, mid);
        m.rotation.y = -Math.PI / 2;
      }
      m.raycast = () => {};
      m.renderOrder = 2;
      markGroup.add(m);
    }
    if (zone) {
      // 서는 자리(노랑 점). 장소 구역은 칠하지 않는다(사용자 결정)
      for (const spot of zone.approach) {
        const dot = new THREE.Mesh(
          zoneGeometry(spot, null, 0.14),
          new THREE.MeshBasicMaterial({ color: ZONE_COLOR, transparent: true, opacity: 0.9, depthWrite: false })
        );
        dot.rotation.x = -Math.PI / 2;
        dot.position.y = MARK_LIFT + 0.006;
        dot.raycast = () => {};
        dot.renderOrder = 3;
        markGroup.add(dot);
      }
    }
  };

  // 창밖 장면·창문 빛이 따를 배치: 편집 중이면 놓인 배치(끄는 동안은 끌기 전 배치), 아니면 지금 배치
  const lightLayout = useRef<LobbyLayout>(activeLobbyLayout());
  // 고른 창문이 떠 있는 만큼(창밖 장면도 함께 옮긴다)
  const windowLift = useRef({ x: 0, y: 0, z: 0 });

  // GL 장면을 새로 지을 때 현재 구역이 처음 보이면 알린다(onRoomShown).
  // 방은 부분마다 모델이 장면에 들어오거나 못 읽어 대신 그리게 되면 끝난 것으로 센다.
  // 다 끝나면 화면이 준비 표시로 가린 동안 셰이더와 그림을 미리 준비하고(warmUpScenes), 프레임이 고르게 그려지면
  // (연달아 ROOM_SMOOTH_FRAMES 프레임이 각각 ROOM_SMOOTH_FRAME_S 안) 알린다. 다 끝난 때부터 ROOM_SHOW_LIMIT_S가 지나면 고르지 않아도 알린다.
  // 그 뒤로는 방을 다시 지어도 알리지 않는다(장면 부분이 새로 들어오면, 곧 GL 화면이 바뀌어 장면을 다시 지으면 다시 센다)
  const sceneReadiness = useRef({ settled: new Set<string>(), told: false, roomWarmed: false });
  // 장면을 새로 짓기 시작했음을 알린다(처음과 GL 화면이 바뀌어 장면을 다시 지을 때). 이 장면 부분이 들어올 때 한 번
  const sceneStart = useRef(onSceneStart);
  sceneStart.current = onSceneStart;
  const [roomDetailsReady, setRoomDetailsReady] = useState(false);
  const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutEffect(() => {
    sceneStart.current?.();
    return () => {
      if (readyTimer.current !== null) clearTimeout(readyTimer.current);
    };
  }, []);
  const outdoorScene = useRef<THREE.Scene | null>(null);
  const roomSettled = useCallback(() => {
    sceneReadiness.current.settled.add("room");
  }, []);
  const furnitureSettled = useCallback(() => {
    sceneReadiness.current.settled.add("furniture");
  }, []);
  const characterSettled = useCallback(() => {
    sceneReadiness.current.settled.add("character");
  }, []);
  // 방문마다 별도 준비 상태를 둬서 이전 방문의 콜백이 새 구역의 프레임을 감속하지 않게 한다.
  const visitKey = area === "village" ? `village:${villageLayoutKey ?? "default"}` : area;
  const visit = useMemo(() => ({ key: visitKey, pending: true, warmed: false, since: 0, smooth: 0, frames: 0 }), [visitKey]);
  const onReady = area === "village" ? onVillageReady : clothingFloorOf(area) ? onClothingReady : onShopReady;
  useFrame((state, delta) => {
    const shown = sceneReadiness.current;
    if ((shown.told && !visit.pending) || !shown.settled.has("character")) return;
    if (visit.pending && visit.key === "room") {
      if (!shown.settled.has("furniture") || (currentRoom().id === BASIC_ROOM.id && !shown.settled.has("room"))) return;
      if (!visit.warmed) {
        visit.warmed = true;
        try {
          // 방은 마을에 있는 동안에도 마운트되어 GL 자원이 유지된다.
          if (!shown.roomWarmed) {
            warmUpScenes(state.gl, state.camera, [state.scene, outdoorScene.current]);
            // 아직 장면에 없거나 숨은 날씨(마을 비·눈·꽃잎·낙엽·하늘 띠·별·무지개·별똥별, 창밖 빗줄기)도 첫 날씨 전환에서 끊기지 않게 함께 만든다
            warmUpStandIns(state.gl, state.camera, weatherStandIns.current?.() ?? [], state.scene);
            warmUpStandIns(state.gl, state.camera, warmUpStandInsOf(outdoorScene.current), outdoorScene.current);
            shown.roomWarmed = true;
          }
        } catch (error) {
          console.warn("[lobby3d] 방 셰이더·그림을 미리 준비하지 못했습니다", error);
        }
        return;
      }
      if (!framesSettled(visit, delta)) return;
      visit.pending = false;
      onRoomReady?.();
    } else if (visit.pending && visit.warmed && framesSettled(visit, delta)) {
      // 이동 중 GL이 재생성되어 플레이어가 목적지보다 늦게 들어온 경우.
      visit.pending = false;
      onReady?.();
    }
    if (visit.pending || shown.told) return;
    shown.told = true;
    readyTimer.current = setTimeout(() => {
      onRoomShown?.();
      setRoomDetailsReady(true);
    }, 0);
  });

  const onFailed = area === "village" ? onVillageFailed : clothingFloorOf(area) ? onClothingFailed : onShopFailed;
  const finishVisit = useCallback(() => {
    visit.warmed = true;
    if (!sceneReadiness.current.settled.has("character")) return;
    visit.pending = false;
    onReady?.();
  }, [visit, onReady]);
  const failVisit = useCallback(() => {
    visit.pending = false;
    onFailed?.();
  }, [visit, onFailed]);
  const residentNpc = useRef<BuiltNpc | null>(null);
  // settleKey가 바뀌면(꾸미기 '완료' 뒤) 방이 부드럽게 그려지는지 다시 센다
  const settle = useRef({ key: settleKey, since: 0, smooth: 0, told: true });
  useFrame((_, delta) => {
    const s = settle.current;
    if (s.key !== settleKey) {
      settle.current = { key: settleKey, since: 0, smooth: 0, told: settleKey === 0 };
      return;
    }
    if (s.told) return;
    s.since += delta;
    s.smooth = delta <= ROOM_SMOOTH_FRAME_S ? s.smooth + 1 : 0;
    if (s.smooth < ROOM_SMOOTH_FRAMES && s.since < ROOM_SETTLE_LIMIT_S) return;
    s.told = true;
    setTimeout(() => onRoomSettled?.(), 0);
  });

  const frameActivity = useRef<() => boolean>(() => false);
  useLayoutEffect(() => {
    frameActivity.current = () => {
      const editing = currentEdit();
      const follow = editing ? editing.focus ?? target.current : sim;
      const petVisible = petShown && !editing && !clothingFittingFocus;
      const npc = residentNpc.current ?? clothingBuilt.current?.staff;
      const nowMs = Date.now();
      return !sceneReadiness.current.told || !settle.current.told || visit.pending ||
        sim.hasRenderActivity(nowMs) || Boolean(footEffects.current?.pool.active) || Boolean(npc && npc.motion() !== "idle") ||
        Boolean(petVisible && pet?.hasRenderActivity(nowMs)) ||
        Math.abs(follow.x - target.current.x) + Math.abs(follow.z - target.current.z) > 0.001 ||
        Boolean(editing?.dragging || editing?.lifted || clothingFittingFocus) || daylightActivity.busy(daylightState) ||
        daylightState.flash > 0 || Boolean(weatherActivity.current?.());
    };
  });
  const frameLoop = useRef<ReturnType<typeof startLobbyFrameLoop> | null>(null);
  useLayoutEffect(() => {
    if (!advance) return;
    // 렌더는 이 루프가 직접 그린다. R3F 내부 invalidate(속성 변경·저장소 변경 등)가 따로 프레임을
    // 만들어 60FPS 상한을 넘기지 못하게 internal.frames도 맡긴다.
    const loop = startLobbyFrameLoop(() => {
      const state = getRootState();
      // 새 GL 루트가 아직 활성화되기 전이거나 화면이 멈춘 동안은 그리지 않는다.
      if (!state.internal.active || state.frameloop === "never") return false;
      advance(performance.now() / 1000, true);
    }, () => frameActivity.current(), internal);
    frameLoop.current = loop;
    wakeRef.current = loop.wake;
    return () => {
      loop.stop();
      frameLoop.current = null;
      if (wakeRef.current === loop.wake) wakeRef.current = null;
    };
  }, [advance, getRootState, internal, wakeRef]);
  useLayoutEffect(() => {
    frameLoop.current?.setMode(paused ? "paused" : idleBehindSheet ? "idle" : "normal");
  }, [advance, getRootState, internal, wakeRef, paused, idleBehindSheet]);
  useLayoutEffect(() => {
    wakeRef.current?.();
  }, [wakeRef, area, size.width, size.height, settleKey, layoutKey, edit, daylightKey, meteorRequest, npcReaction,
    clothingSelected, clothingCurtainClosed, clothingFittingFocus, toon, wear, look, petShown]);

  useFrame((_, delta) => {
    if (inRoom) paintShownFloor(world);
    const nowMs = Date.now();
    const dt = Math.min(0.05, delta);
    onFrame(dt, nowMs);
    const editing = currentEdit();
    if (inRoom) {
      if (editing?.marks !== shownMarks.current.marks || editing?.wallMarks !== shownMarks.current.wallMarks || editing?.zone !== shownMarks.current.zone) {
        drawMarks(editing?.marks, editing?.wallMarks, editing?.zone);
        shownMarks.current = { marks: editing?.marks, wallMarks: editing?.wallMarks, zone: editing?.zone };
      }
      const want = editing?.layout ?? null;
      const lifted = editing?.lifted ?? null;
      if (want !== posed.current.layout || lifted !== posed.current.lifted || (want && nowMs - posed.current.at > 500)) {
        const raised = poseFurniture(scene, furniturePlacements(want ?? activeLobbyLayout()), lifted);
        posed.current = { layout: want, lifted, at: nowMs, raised };
      }
      liftObjects(posed.current.raised, nowMs / 1000, windowLift.current);
      if (!editing) lightLayout.current = activeLobbyLayout();
      else if (!editing.dragging) lightLayout.current = editing.layout;
    }
    if (character.current) character.current.group.visible = !editing;
    editGrid.visible = Boolean(editing);
    world.shadow.visible = !editing;
    const lift = character.current?.update(sim, dt, nowMs / 1000) ?? 0;
    footEffects.current?.update(delta);
    // 라룹이 펫: 꾸미기·피팅 중에는 숨긴다(숨긴 동안은 믹서도 돌지 않는다)
    const petVisible = pet !== null && petShown && !editing && fittingFocusRef.current === null;
    if (petHandle.current) {
      petHandle.current.setVisible(petVisible);
      if (pet && petVisible) petHandle.current.update(pet, dt);
    }
    // '들어가기' 때 의자를 책상 밑에서 뒤로 뺀다
    if (inRoom && chairs.current.list.length < 2 && nowMs - chairs.current.scannedAt > 1000) {
      const list: THREE.Object3D[] = [];
      scene.traverse((o) => {
        if (o.userData.chairBase) list.push(o);
      });
      chairs.current = { list, scannedAt: nowMs };
    }
    // 책상 앞쪽으로 뺀다
    if (inRoom) {
      const pull = sim.chairPull() * CHAIR.pull;
      for (const chair of chairs.current.list) {
        const base = chair.userData.chairBase as { x: number; z: number };
        chair.position.x = base.x + CHAIR.pullDir.x * pull;
        chair.position.z = base.z + CHAIR.pullDir.z * pull;
      }
    }
    // 도형 캐릭터 때와 같이, 몸이 들리면 그림자가 작아진다(들린 높이를 그때 단위 1.25로 나눠 같은 비율로).
    // 크기·들린 높이 단위는 라룹이 때 값을 플레이어 키 비율로 옮긴다
    const shrink = 1 - (lift / (1.25 * PLAYER_RATIO)) * 0.35;
    world.shadow.position.set(sim.x, 0.01, sim.z);
    world.shadow.scale.set(1.15 * PLAYER_RATIO * shrink, 0.8 * PLAYER_RATIO * shrink, 1);

    // 카메라: 따라갈 점(라룹이 자리)을 부드럽게 옮기고, 그 점으로 cameraPose가 정한 원근 카메라 자리를 그대로 쓴다.
    // 매 프레임 자리를 cameraPose가 정하므로 따라가는 도중에도 방 끝 너머는 보이지 않는다.
    const persp = camera as THREE.PerspectiveCamera;
    const aspect = size.width / Math.max(1, size.height);
    const k = Math.min(1, dt * 4);
    const follow = editing ? editing.focus ?? target.current : sim;
    target.current.x += (follow.x - target.current.x) * k;
    target.current.z += (follow.z - target.current.z) * k;
    // 피팅 중에는 라룹이 앞(매장 앞쪽)에서 전신을 크게 비춘다(피팅 창이 화면 아래쪽을 덮어 라룹이가 화면 위쪽에 오게 아래를 본다)
    const focus = fittingFocusRef.current;
    const pose = focus ? fittingCameraPose(focus, aspect, FITTING_SHEET_COVER) : { ...cameraPose(target.current, viewWidthRef.current, aspect), near: CAMERA_NEAR };
    if (Math.abs(persp.fov - pose.fovDeg) > 0.01 || Math.abs(persp.aspect - aspect) > 0.001 || Math.abs(persp.near - pose.near) > 0.001) {
      persp.fov = pose.fovDeg;
      persp.aspect = aspect;
      persp.near = pose.near;
      persp.updateProjectionMatrix();
    }
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
    camera.updateMatrixWorld();

    // 말풍선(플레이어·펫)은 움직이므로 매 프레임 투영하되 벡터·결과 객체는 재사용한다.
    // 정적 이름표(장소 라벨·상품 이름표)는 카메라 상태·구역·화면 크기가 바뀔 때만 다시 투영하고, 정지 중에는 지난 결과를 그대로 쓴다.
    const ov = overlayView.current;
    projectToScreen(character.current?.bubblePoint() ?? bubbleFallback.set(sim.x, BUBBLE_HEIGHT, sim.z), camera, size.width, size.height, ov.bubble);
    const bubble = ov.bubble;
    const areaNow = areaRef.current;
    const selectedId = clothingSelectedRef.current;
    const staticLabels = labelCache.current.get(
      camera,
      size.width,
      size.height,
      [areaNow, world, labelLayout, roomPlaceIds(), villageLabels, shopLabels, clothingLabels, selectedId, clothingBuilt.current],
      () => {
        const labels: Partial<Record<PlaceId, { x: number; y: number }>> = {};
        const toScreen = (v: THREE.Vector3) => {
          const at = { x: 0, y: 0 };
          projectToScreen(v, camera, size.width, size.height, at);
          return at;
        };
        if (areaNow === "village") {
          for (const id of VILLAGE_MARK_IDS) labels[id] = toScreen(villageLabels[id]);
        } else if (areaNow === "shop" || isResidentInterior(areaNow)) {
          const ids = areaNow === "shop" ? SHOP_MARK_IDS : RESIDENT_INTERIORS[areaNow].labelIds;
          for (const id of ids) labels[id] = toScreen(shopLabels[id]);
        } else if (clothingFloorOf(areaNow)) {
          for (const id of CLOTHING_PLACE_IDS[clothingFloorOf(areaNow)!]) labels[id] = toScreen(clothingLabels[id]);
        } else {
          for (const id of roomPlaceIds()) {
            const point = world.labelPoints[id];
            if (point) labels[id] = toScreen(point);
          }
        }
        // 옷집에서 선택한 상품의 이름표 자리(그 진열대 textAnchor). 이 층에 없거나 화면 뒤면 null
        let productLabel: { x: number; y: number } | null = null;
        if (selectedId && clothingFloorOf(areaNow)) {
          const point = clothingBuilt.current?.textAnchorPoint(selectedId) ?? null;
          if (point) {
            const at = { x: 0, y: 0 };
            if (projectToScreen(point, camera, size.width, size.height, at) < 1) productLabel = at;
          }
        }
        return { labels, productLabel };
      }
    );
    const labels = staticLabels.labels;
    const productLabel = staticLabels.productLabel;
    let petBubble: { x: number; y: number } | null = null;
    if (petVisible && petHandle.current) {
      projectToScreen(petHandle.current.bubblePoint(petPoint), camera, size.width, size.height, ov.pet);
      petBubble = ov.pet;
    }
    onOverlayFrame?.(bubble, labels, productLabel, petBubble);

    // 초당 프레임 수, 말풍선·이름표 위치(초당 약 15번 보낸다)
    const f = fps.current;
    f.frames += 1;
    if (nowMs - f.since >= 1000) {
      f.value = Math.round((f.frames * 1000) / Math.max(1, nowMs - f.since));
      f.frames = 0;
      f.since = nowMs;
    }
    if (nowMs - f.lastSent >= 66) {
      f.lastSent = nowMs;
      // 소비자(튜토리얼)가 보관하므로 재사용 객체가 아닌 복사본을 넘긴다
      onProject({ bubble: { x: bubble.x, y: bubble.y }, labels, fps: f.value });
    }
  });

  return (
    <>
      {/* react-three-fiber의 three 객체 속성(object)이라 RN 린트 규칙이 모르는 속성으로 본다. */}
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={world.root} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={roomOnly} attach={attachRoomParts} visible={inRoom}>
        {/* eslint-disable-next-line react/no-unknown-property */}
        <primitive object={markGroup} />
        {/* eslint-disable-next-line react/no-unknown-property */}
        <primitive object={editGrid} />
        <DaylightRig
          key={`daylight-${layoutKey}`}
          active={inRoom}
          state={daylightState}
          daylight={daylight}
          ambient={world.ambient}
          sun={world.sun}
          roomTint={roomTint}
          lightLayout={lightLayout}
        />
        <BakedFurnitureErrorBoundary onFailed={furnitureSettled}>
          <Suspense fallback={null}>
            <BakedFurniture
              key={`furniture-${layoutKey}`}
              active={windowActive}
              layout={furnitureLayout}
              added={addedPieces}
              fallback={world.furniture}
              daylight={daylightState}
              lightLayout={lightLayout}
              windowLift={windowLift}
              outdoorRef={outdoorScene}
              loadOutdoorTrees={loadOutdoorTrees ?? roomDetailsReady}
              onOutdoorTreesReady={gl ? warmOutdoor : undefined}
            />
            <Settled onSettled={furnitureSettled} />
          </Suspense>
        </BakedFurnitureErrorBoundary>
        {/* 구운 방 껍데기는 기본 방 전용이다(다른 방은 코드로 지은 방이 보인다. 다른 방의 껍데기는 확장 기능 때 정한다) */}
        {currentRoom().id === BASIC_ROOM.id ? (
          <BakedRoomErrorBoundary onFailed={roomSettled}>
            <Suspense fallback={null}>
              <BakedRoom fallback={world.shell} tint={roomTint} />
              <Settled onSettled={roomSettled} />
            </Suspense>
          </BakedRoomErrorBoundary>
        ) : null}
      </primitive>
      {inRoom && roomIdle && villagePreparation && villagePreparation.readySeason !== daylight.season ? (
        <RoomVillagePrewarm key={villageLayoutKey} data={villageData} preparation={villagePreparation} season={daylight.season} idle={roomIdle} />
      ) : null}
      {/* 날씨 묶음은 한 번 짓고 계속 둔다(마을에서만 장면에 붙인다). 마을에 다시 들어올 때 셰이더·그림을 다시 만들지 않는다 */}
      <VillageWeather daylight={daylightState} active={area === "village"} activity={weatherActivity} standIns={weatherStandIns} meteorRequest={meteorRequest} />
      {area === "village" ? (
        <VillageLayer key={villageLayoutKey} preparation={villagePreparation} villageData={villageData} sim={sim} daylight={daylightState} pickTargets={villagePick} weatherStandIns={weatherStandIns} onReady={finishVisit} onFailed={failVisit} />
      ) : null}
      {isResidentInterior(area) ? (
        <ResidentLayer key={area} area={area} daylight={daylightState} kit={world.kit} outline={toon.outline} pickTargets={shopPick}
          keeperRef={residentNpc} lookAt={character} npcCue={sim} reaction={npcReaction} onGreeted={onNeighborGreeted} onReady={finishVisit} onFailed={failVisit} />
      ) : null}
      {area === "shop" ? (
        <ShopLayer daylight={daylightState} kit={world.kit} outline={toon.outline} pickTargets={shopPick} lookAt={character} npcCue={sim} onReady={finishVisit} onFailed={failVisit} />
      ) : null}
      {clothingFloorOf(area) ? (
        <ClothingLayer
          key={area}
          floor={clothingFloorOf(area)!}
          daylight={daylightState}
          pickTargets={clothingPick}
          builtRef={clothingBuilt}
          selected={clothingSelected}
          curtainClosed={clothingCurtainClosed === clothingFloorOf(area)}
          fittingCut={clothingFittingFocus !== null}
          kit={world.kit}
          outline={toon.outline}
          lookAt={character}
          npcCue={sim}
          onReady={finishVisit}
          onFailed={failVisit}
        />
      ) : null}
      <CharacterErrorBoundary onFailed={characterSettled}>
        <Suspense fallback={null}>
          <Character kit={world.kit} outline={toon.outline} handleRef={character} wear={wear} look={look} onFootstep={onFootstep} />
          <Settled onSettled={characterSettled} />
        </Suspense>
      </CharacterErrorBoundary>
      {/* 라룹이 펫은 따로 불러온다(늦거나 불러오지 못해도 방·플레이어가 뜨는 것을 기다리게 하지 않는다) */}
      {pet && roomDetailsReady ? (
        <PetErrorBoundary>
          <Suspense fallback={null}>
            <Pet kit={world.kit} outline={toon.outline} handleRef={petHandle} shadowSource={world.shadow} onVisualReady={warmPet} />
          </Suspense>
        </PetErrorBoundary>
      ) : null}
    </>
  );
}

/** 피팅 창이 덮는 화면 아래 비율(창 높이 52%와 아래 여백). 피팅 카메라가 라룹이 전신을 그 위에 넣는다. */
const FITTING_SHEET_COVER = 0.53;
/** 평소 카메라의 가까운 자르는 면(Canvas camera near와 같다). */
const CAMERA_NEAR = 1;

/** 화면 이름표 상자의 반 크기(px). 화면(lobby3d-screen)의 이름표가 가운데에서 (-40, -22)만큼 옮겨 그려진다. */
const LABEL_HALF_WIDTH = 40;
const LABEL_HALF_HEIGHT = 22;

// 방을 처음 보이기 전, 프레임이 고르게 그려지는지 보는 기준(사용자 결정: 연달아 5프레임이 각각 34ms 안, 늦어도 3초)
const ROOM_SMOOTH_FRAMES = 5;
const ROOM_SMOOTH_FRAME_S = 0.034;
const ROOM_SHOW_LIMIT_S = 3;

function framesSettled(state: { since: number; smooth: number; frames: number }, delta: number) {
  state.frames++;
  state.since += delta;
  state.smooth = delta <= ROOM_SMOOTH_FRAME_S ? state.smooth + 1 : 0;
  return state.smooth >= ROOM_SMOOTH_FRAMES || (state.frames >= 2 && state.since >= ROOM_SHOW_LIMIT_S);
}
/** 꾸미기 '완료' 뒤 부드럽게 그려지지 않아도 이만큼 지나면 알린다(로딩 표시를 내린다). */
const ROOM_SETTLE_LIMIT_S = 1.5;

// GPU 자원은 GL 컨텍스트마다 별개다. 방·창밖은 처음 한 번, 마을은 그 방문의 마을 뿌리만 훑는다.
const rendererWarmth = new WeakMap<THREE.WebGLRenderer, {
  materials: WeakSet<THREE.Material>;
  textures: WeakMap<THREE.Texture, number>;
}>();

function warmUpScenes(gl: THREE.WebGLRenderer, camera: THREE.Camera, roots: (THREE.Object3D | null)[], lighting?: THREE.Scene) {
  let warmth = rendererWarmth.get(gl);
  if (!warmth) {
    warmth = { materials: new WeakSet(), textures: new WeakMap() };
    rendererWarmth.set(gl, warmth);
  }
  const { materials, textures } = warmth;
  for (const root of roots) {
    if (!root) continue;
    const pending = new THREE.Scene();
    const compiling = new Set<THREE.Material>();
    root.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      if (!material) return;
      let needsCompile = false;
      for (const m of Array.isArray(material) ? material : [material]) {
        if (lighting) {
          const gpu = gl.properties?.get?.(m) as { currentProgram?: unknown; __version?: number } | undefined;
          if (gpu) {
            // 일반 렌더·인스턴스 준비가 먼저 끝났을 수도 있고, 나간 사이 재질이 dispose됐을 수도 있다.
            if (gpu.currentProgram && (gpu.__version === undefined || gpu.__version === m.version)) materials.add(m);
            else materials.delete(m);
          }
          if (!materials.has(m)) {
            compiling.add(m);
            needsCompile = true;
          }
        }
        if (typeof gl.initTexture !== "function") continue;
        for (const value of Object.values(m)) {
          if (!(value instanceof THREE.Texture) || value.isRenderTargetTexture) continue;
          const gpu = gl.properties?.get?.(value) as { __version?: number } | undefined;
          if ((gpu ? gpu.__version : textures.get(value)) === value.version) continue;
          gl.initTexture(value);
          textures.set(value, value.version);
        }
      }
      // compile은 읽기만 한다. 실제 메시의 부모와 인스턴스·모프 속성을 보존한다.
      if (needsCompile) pending.children.push(o.children.length ? o.clone(false) : o);
    });
    if (typeof gl.compile !== "function") continue;
    if (!lighting) gl.compile(root, camera);
    else if (pending.children.length) {
      gl.compile(pending, camera, lighting);
      for (const material of compiling) materials.add(material);
    }
  }
}

/**
 * 장면에 붙지 않은 대역(아직 숨은 날씨 셰이더)을 lighting 장면의 빛·안개로 미리 compile한다. 이미 만든 재질은 건너뛴다(warmUpScenes).
 * 대역은 도형·재질만 원본 것을 빌린 물체라 다 쓰면 버린다.
 */
function warmUpStandIns(gl: THREE.WebGLRenderer, camera: THREE.Camera, standIns: THREE.Object3D[], lighting: THREE.Scene | null) {
  if (!lighting || standIns.length === 0) return;
  const warm = new THREE.Scene();
  for (const standIn of standIns) warm.add(standIn);
  warmUpScenes(gl, camera, [warm], lighting);
}

/**
 * 방이 안정되고 입력이 멈춘 뒤에 마을 모듈을 읽는다. 별도 타이머 없이 방의 기존 프레임 구독을 따른다.
 */
function RoomVillagePrewarm(props: {
  data: VillageData; preparation: VillageModule.VillagePreparation; season: Daylight["season"]; idle: () => boolean;
}) {
  const [started, setStarted] = useState(false);
  const quietSince = useRef<number | null>(null);
  useFrame(() => {
    if (started) return;
    if (!props.idle()) {
      quietSince.current = null;
      return;
    }
    const now = performance.now();
    quietSince.current ??= now;
    if (now - quietSince.current >= 750) setStarted(true);
  });
  if (!started) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const village = require("./lobby3d-village") as typeof VillageModule;
  return (
    <village.VillageModelErrorBoundary>
      <Suspense fallback={null}><village.VillageIdleAssets {...props} /></Suspense>
    </village.VillageModelErrorBoundary>
  );
}

function VillageLayer({
  villageData,
  preparation,
  sim,
  daylight,
  pickTargets,
  weatherStandIns,
  onReady,
  onFailed
}: {
  villageData: VillageData;
  preparation?: VillageModule.VillagePreparation;
  sim: LobbySim;
  daylight: DaylightState;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  /** 마을 날씨의 숨은 셰이더 대역(마을에서 처음 시작할 때도 준비 표시가 가린 동안 함께 만든다) */
  weatherStandIns?: MutableRefObject<(() => THREE.Object3D[]) | null>;
  onReady?: () => void;
  onFailed?: () => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const village = require("./lobby3d-village") as typeof VillageModule;
  const root = useMemo(() => new THREE.Group(), []);
  return (
    <primitive object={root}>
      <Suspense fallback={null}>
        <village.VillageNature preparation={preparation} villageData={villageData} daylight={daylight} />
        <village.VillageModelErrorBoundary onFailed={onFailed}>
          <village.VillageModel preparation={preparation} villageData={villageData} sim={sim} daylight={daylight} pickTargets={pickTargets} />
          <VillageWarmUp root={root} preparation={preparation} standIns={weatherStandIns} onReady={onReady ?? noop} />
        </village.VillageModelErrorBoundary>
      </Suspense>
    </primitive>
  );
}

const noop = () => undefined;

function ResidentLayer({ onReady, onFailed, ...props }: ResidentModule.ResidentInteriorProps & { onReady?: () => void; onFailed?: () => void }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const model = require("./lobby3d-resident-interior") as typeof ResidentModule;
  return (
    <model.ResidentInteriorErrorBoundary area={props.area} onFailed={onFailed}>
      <Suspense fallback={null}>
        <model.ResidentInteriorModel {...props} />
        <VillageWarmUp onReady={onReady ?? noop} />
      </Suspense>
    </model.ResidentInteriorErrorBoundary>
  );
}

/**
 * 마을 가구점 실내(실내 모델·아서·진열 상품과 실내 빛). 가구점 모듈은 가구점에 처음 들어올 때 불러온다.
 * 실내·아서(앱 자산)을 읽어 장면에 들어오면 마을과 같이 셰이더·그림을 미리 준비하고 알린다(VillageWarmUp). 읽지 못하면 onFailed.
 * 진열 상품 셋의 모델은 서버에서 받는다(shop-files). 기다리지 않고, 받아 둔 상품만 그 슬롯에 붙이며 받는 대로 나타난다
 * (목록에 없거나 받지 못한 상품의 슬롯은 빈다).
 */
function ShopLayer({
  daylight,
  kit,
  outline,
  pickTargets,
  lookAt,
  npcCue,
  onReady,
  onFailed
}: {
  daylight: DaylightState;
  kit: ToonKit;
  outline: number;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  lookAt: MutableRefObject<CharacterHandle | null>;
  npcCue: NpcCue;
  onReady?: () => void;
  onFailed?: () => void;
}) {
  // 목록·받은 파일·진열이 바뀌면 다시 본다(받은 상품이 생기면 그 슬롯에 붙는다. 서버 진열에 새 상품이 오면 그 파일도 받는다)
  const catalog = useItemCatalog();
  useItemFiles();
  const display = useSyncExternalStore(subscribeShopDisplay, shopDisplay, shopDisplay);
  const products = shopProductFiles();
  // 진열이나 아이템 목록이 바뀌면(목록이 진열보다 늦게 와 파일 주소가 생김) 아직 없는 파일을 받는다
  useEffect(() => {
    prefetchShopFiles();
  }, [display, catalog]);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const shop = require("./lobby3d-shop") as typeof ShopModule;
  return (
    <shop.ShopModelErrorBoundary onFailed={onFailed}>
      <Suspense fallback={null}>
        <shop.ShopModel products={products} daylight={daylight} kit={kit} outline={outline} pickTargets={pickTargets} lookAt={lookAt} npcCue={npcCue} />
        <VillageWarmUp onReady={onReady ?? noop} />
      </Suspense>
    </shop.ShopModelErrorBoundary>
  );
}

/** 옷집 지금 층(층을 옮기면 key가 바뀌어 새로 붙는다. 1층이면 계산대 뒤 클로이까지 함께 읽는다). 다 뜨면 가구점처럼 미리 준비한 뒤 알린다. */
function ClothingLayer({
  floor,
  daylight,
  pickTargets,
  builtRef,
  selected,
  curtainClosed,
  fittingCut,
  kit,
  outline,
  lookAt,
  npcCue,
  onReady,
  onFailed
}: {
  floor: ClothingFloor;
  daylight: DaylightState;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  builtRef: MutableRefObject<ClothingModule.BuiltClothingFloor | null>;
  selected: string | null;
  curtainClosed: boolean;
  fittingCut: boolean;
  kit: ToonKit;
  outline: number;
  lookAt: MutableRefObject<CharacterHandle | null>;
  npcCue: NpcCue;
  onReady?: () => void;
  onFailed?: () => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const clothing = require("./lobby3d-clothing-shop") as typeof ClothingModule;
  return (
    <clothing.ClothingFloorErrorBoundary floor={floor} onFailed={onFailed}>
      <Suspense fallback={null}>
        <clothing.ClothingFloorModel
          floor={floor}
          daylight={daylight}
          pickTargets={pickTargets}
          selected={selected}
          builtRef={builtRef}
          curtainClosed={curtainClosed}
          fittingCut={fittingCut}
          kit={kit}
          outline={outline}
          lookAt={lookAt}
          npcCue={npcCue}
        />
        <VillageWarmUp onReady={onReady ?? noop} />
      </Suspense>
    </clothing.ClothingFloorErrorBoundary>
  );
}

/**
 * 마을 모델을 다 읽고(같은 Suspense) 장면에 들어오면, 화면이 검게 가려진 동안 마을의 셰이더를 미리 만들고 그림을 모두 그래픽 메모리에 올린 뒤
 * (화면 밖 가게·유리·분수까지. 처음 그릴 때 하면 그 프레임들이 끊긴다), 프레임이 고르게 그려지면(방과 같은 기준) 알린다.
 * 준비를 시작하고 ROOM_SHOW_LIMIT_S가 지나면 고르지 않아도 알린다. 미리 준비에 실패해도 알린다(그때는 처음 그릴 때 준비된다).
 */
function VillageWarmUp({ onReady, root, preparation, standIns }: {
  onReady: () => void; root?: THREE.Group; preparation?: VillageModule.VillagePreparation;
  standIns?: MutableRefObject<(() => THREE.Object3D[]) | null>;
}) {
  const state = useRef({ warmed: false, told: false, since: 0, smooth: 0, frames: 0 });
  // 형제 레이어가 마운트 후 재질과 위치 행렬을 적용한 다음 프레임부터 준비한다.
  const committed = useRef(false);
  useEffect(() => {
    committed.current = true;
    return () => { committed.current = false; };
  }, []);
  useFrame((frame, delta) => {
    const s = state.current;
    if (!committed.current || s.told) return;
    if (!s.warmed) {
      s.warmed = true;
      const timing = __DEV__ ? preparation?.timing : undefined;
      const start = timing ? performance.now() : 0;
      try {
        if (root) warmUpScenes(frame.gl, frame.camera, [root], frame.scene);
        else warmUpScenes(frame.gl, frame.camera, [frame.scene]);
        // 이미 만든 날씨 재질은 건너뛴다(방에서 먼저 만들었으면 아무것도 하지 않는다)
        warmUpStandIns(frame.gl, frame.camera, standIns?.current?.() ?? [], frame.scene);
      } catch (error) {
        console.warn("[lobby3d] 마을 셰이더·그림을 미리 준비하지 못했습니다", error);
      } finally {
        if (timing) timing.warmUpMs += performance.now() - start;
      }
      return;
    }
    if (!framesSettled(s, delta)) return;
    s.told = true;
    onReady();
  });
  return null;
}

/** 같은 Suspense 안의 부분과 함께 장면에 들어오면(모델을 다 읽으면) 알린다. */
function Settled({ onSettled }: { onSettled: () => void }) {
  useEffect(() => {
    onSettled();
  }, [onSettled]);
  return null;
}

const styles = StyleSheet.create({
  fill: {
    flex: 1
  }
});
