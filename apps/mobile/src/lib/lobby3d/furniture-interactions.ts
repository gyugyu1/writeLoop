import { findFurnitureType, fittedModel, surfaceSlots, type LocalPoint } from "./furniture-catalog";
import { layoutItem, type Facing, type FurnitureItem, type LobbyLayout } from "./lobby-layout";

// 내 방 가구를 일반 모드에서 눌렀을 때의 상호작용(눕기·앉기·조명 켜기/끄기·물주기)과 그 버프 등급 레지스트리.
// 가구마다 하드코딩하지 않고 가구 종류 id(type 문자열) → 행동 메타로 둔다. 서버 아이템 목록(items.json)에서 받은 가구점 가구도
// 종류 id만 맞으면 그대로 동작하고, 새 가구는 여기 한 줄(행동 종류·카테고리·등급·높이)만 더하면 된다(추후 sit 등 행동 종류도 더할 수 있다).
// 좌표는 engine과 같다(바닥 한 칸 = 1). 가구 기준 좌표는 앞면이 +z를 보는 모양을 기준으로 적고, 놓인 방향만큼 돌려 방 좌표로 옮긴다.

/** 행동 종류. lie 눕기(침대·이부자리), desk 책상 앞에 앉기, toggleLight 조명 켜기/끄기, waterPlant 화분 물주기. */
export type FurnitureInteractionKind = "lie" | "desk" | "toggleLight" | "waterPlant";

/** 하루 1회 버프 카테고리(서버와 같은 이름). */
export type FurnitureBuffCategory = "BED" | "DESK" | "LIGHT" | "PLANT";

export interface FurnitureInteractionSpec {
  kind: FurnitureInteractionKind;
  category: FurnitureBuffCategory;
  /** 등급(버프 보너스 룹). 실제 지급은 서버가 정하고, 앱은 같은 표로 보여 주기만 한다. */
  bonus: number;
  /** lie: 몸을 누일 매트리스 윗면 높이(칸, 모델 가운데 줄을 위에서 재어 둔 값). */
  restHeight?: number;
  /** 연출 차별화(별지기 침대의 별빛 반짝임). */
  sparkle?: "stars";
  /**
   * 장소(일기 책상)로 이미 들어가는 가구: 누르기는 장소 동작(의자에 앉아 일기 쓰기)이 그대로 맡고,
   * 들어갈 때 같은 카테고리 상호작용 알림만 더한다.
   */
  viaPlace?: "desk";
}

/** 행동 종류별 기본 카테고리. */
export const KIND_CATEGORY: Record<FurnitureInteractionKind, FurnitureBuffCategory> = {
  lie: "BED",
  desk: "DESK",
  toggleLight: "LIGHT",
  waterPlant: "PLANT"
};

const spec = (kind: FurnitureInteractionKind, bonus: number, extra: Partial<FurnitureInteractionSpec> = {}): FurnitureInteractionSpec => ({
  kind,
  category: KIND_CATEGORY[kind],
  bonus,
  ...extra
});

/**
 * 가구 종류 id → 상호작용(명세 room-furniture-interactions의 등급표). 매트리스 높이는 모델(glb)의 가운데 줄을 위에서 잰 값이다
 * (bed 0.70, 이부자리 0.28, 호두 침대 0.65, 별지기 침대 0.74).
 */
export const FURNITURE_INTERACTIONS: Readonly<Record<string, FurnitureInteractionSpec>> = Object.freeze({
  grandmasFloorBedding: spec("lie", 10, { restHeight: 0.28 }),
  bed: spec("lie", 15, { restHeight: 0.7 }),
  walnutBed: spec("lie", 20, { restHeight: 0.65 }),
  stargazerBed: spec("lie", 20, { restHeight: 0.74, sparkle: "stars" }),
  desk: spec("desk", 5, { viaPlace: "desk" }),
  catPostDesk: spec("desk", 15),
  cloudDesk: spec("desk", 15),
  lamp: spec("toggleLight", 5),
  floorLamp: spec("toggleLight", 10),
  smallPlant: spec("waterPlant", 3),
  rainbootPlanter: spec("waterPlant", 5),
  plant: spec("waterPlant", 8)
});

/** 가구 종류의 상호작용. 없으면 undefined(상호작용이 없는 가구). */
export function furnitureInteraction(type: string): FurnitureInteractionSpec | undefined {
  return Object.prototype.hasOwnProperty.call(FURNITURE_INTERACTIONS, type) ? FURNITURE_INTERACTIONS[type] : undefined;
}

/**
 * 3D 장면이 화면(로비)에 알리는 가구 상호작용. 화면은 이것으로 버프 API를 부른다(버프는 서버가 정한다).
 * toggleLight는 켤 때(lightOn: true)만 버프 대상이고, 끌 때도 lightOn: false로 알린다(연출만).
 */
export interface FurnitureInteractionEvent {
  /** 배치한 가구 id(서버 lobby_layout의 가구 id). */
  itemId: string;
  /** 가구 종류(카탈로그 id). */
  type: string;
  kind: FurnitureInteractionKind;
  category: FurnitureBuffCategory;
  /** 등급표의 보너스(룹). 보여 주기용이다. */
  bonus: number;
  /** toggleLight만: 이번 누르기로 켰으면 true, 껐으면 false. */
  lightOn?: boolean;
}

export function furnitureInteractionEvent(itemId: string, type: string, extra: { lightOn?: boolean } = {}): FurnitureInteractionEvent | null {
  const meta = furnitureInteraction(type);
  if (!meta) return null;
  return { itemId, type, kind: meta.kind, category: meta.category, bonus: meta.bonus, ...(extra.lightOn !== undefined ? { lightOn: extra.lightOn } : {}) };
}

// ---------- 자리 계산 ----------

interface FloorPose {
  x: number;
  z: number;
  facing: Facing;
}

const FACING_ROT: Record<Facing, { rotY: number; cos: number; sin: number }> = {
  0: { rotY: 0, cos: 1, sin: 0 },
  1: { rotY: Math.PI / 2, cos: 0, sin: 1 },
  2: { rotY: Math.PI, cos: -1, sin: 0 },
  3: { rotY: -Math.PI / 2, cos: 0, sin: -1 }
};

const round = (v: number) => Math.round(v * 1e6) / 1e6;

function toRoom(pose: FloorPose, local: LocalPoint): { x: number; z: number } {
  const { cos, sin } = FACING_ROT[pose.facing];
  return { x: round(pose.x + local.x * cos + local.z * sin), z: round(pose.z - local.x * sin + local.z * cos) };
}

/** 가구에서 이만큼(칸) 떨어진 곳에 선다. */
const STAND_GAP = 0.5;
/** 책상 앞 의자(코드로 만든 둥근 의자) 높이와 책상 앞면에서 떨어진 거리(칸). 일기 책상 의자와 같은 앉은 높이다. */
export const DESK_STOOL = { seatHeight: 0.67, gap: 0.42 } as const;
/** 누운 몸이 매트리스에 묻히지 않게 더 띄우는 높이(칸, 등 두께의 반쯤). */
export const LIE_BACK_LIFT = 0.12;
/** 누운 몸의 발 기준점을 매트리스 가운데에서 발치 쪽으로 옮기는 거리(칸). 머리가 베개(침대 뒤쪽)에 온다. */
const LIE_FOOT_OFFSET = 0.95;

/** 몸을 놓을 자리: 바닥 좌표, 높이(들린 높이), 바라보는 방향(heading). */
export interface FurnitureAnchor {
  x: number;
  z: number;
  y: number;
  heading: number;
}

/** 가구를 쓰려고 갈 곳과 쓰는 자리(모두 방 좌표). */
export interface FurnitureUseTarget {
  itemId: string;
  type: string;
  spec: FurnitureInteractionSpec;
  /** 서는 자리 후보(가까운 순서가 아니다. 걸을 수 있는 곳만 길 찾기가 고른다). */
  approach: { x: number; z: number }[];
  /** 서서 바라볼 점(가구 가운데, 탁상형은 소품 자리). */
  faceTo: { x: number; z: number };
  /** 받침 가구가 장소(일기 책상)면 그 장소로 걸어간다(장소 안내도 그대로 뜬다). */
  viaMark?: "desk";
  /** lie·desk: 몸을 놓을 자리. */
  anchor?: FurnitureAnchor;
  /** 효과(빛·물방울)를 띄울 높이(가구 윗면 근처, 칸). */
  effectY: number;
}

/** 바닥 가구 둘레의 서는 자리(가구 기준): 앞, 양옆 가운데, 앞 모서리, 뒤. 눕기는 침대 옆이 먼저다. */
function aroundLocal(width: number, depth: number, sidesFirst: boolean): LocalPoint[] {
  const front = { x: 0, z: depth / 2 + STAND_GAP };
  const sides = [
    { x: -(width / 2 + STAND_GAP), z: 0 },
    { x: width / 2 + STAND_GAP, z: 0 },
    { x: -(width / 2 + STAND_GAP), z: depth / 4 },
    { x: width / 2 + STAND_GAP, z: depth / 4 }
  ];
  const corners = [
    { x: -(width / 2 + STAND_GAP) + 0.25, z: depth / 2 + STAND_GAP },
    { x: width / 2 + STAND_GAP - 0.25, z: depth / 2 + STAND_GAP }
  ];
  const back = { x: 0, z: -(depth / 2 + STAND_GAP) };
  return sidesFirst ? [...sides, front, ...corners, back] : [front, ...corners, ...sides, back];
}

/**
 * 가구 상호작용의 갈 곳·쓰는 자리. 배치에 없거나, 보관함 가구이거나, 상호작용이 없는 가구면 null.
 * 장소 가구로 들어가는 일기 책상(viaPlace)도 null이다(장소 동작이 맡는다).
 */
export function furnitureUseTarget(layout: LobbyLayout, itemId: string): FurnitureUseTarget | null {
  const item = layoutItem(layout, itemId);
  if (!item) return null;
  const meta = furnitureInteraction(item.type);
  const type = findFurnitureType(item.type);
  if (!meta || !type || meta.viaPlace) return null;
  if (item.on) return tabletopTarget(layout, item, meta);
  if (!item.floor || type.mount !== "floor") return null;
  const pose = item.floor;
  const { width, depth } = type.size;
  const fit = fittedModel(type);
  const center = toRoom(pose, fit.drawAt);
  const rotY = FACING_ROT[pose.facing].rotY;
  const base: FurnitureUseTarget = {
    itemId,
    type: item.type,
    spec: meta,
    approach: aroundLocal(width, depth, meta.kind === "lie").map((p) => toRoom(pose, p)),
    faceTo: center,
    effectY: type.height.top
  };
  if (meta.kind === "lie") {
    // 발 기준점: 매트리스 가운데에서 발치(+z)로. 머리는 침대 뒤(-z)를 향하고 얼굴은 위를 본다
    const feet = toRoom(pose, { x: fit.drawAt.x, z: fit.drawAt.z + LIE_FOOT_OFFSET });
    return {
      ...base,
      anchor: { x: feet.x, z: feet.z, y: (meta.restHeight ?? type.height.top) + LIE_BACK_LIFT, heading: rotY },
      effectY: (meta.restHeight ?? type.height.top) + 0.6
    };
  }
  if (meta.kind === "desk") {
    // 책상 앞면(모델 앞) 바로 앞의 둥근 의자에 앉아 책상(뒤쪽 -z)을 본다. 서는 자리는 칸 모양 앞이다
    const deskFront = fit.drawAt.z + fit.box.depth / 2;
    const seat = toRoom(pose, { x: fit.drawAt.x, z: Math.min(depth / 2 - 0.05, deskFront + DESK_STOOL.gap) });
    return {
      ...base,
      approach: [toRoom(pose, { x: fit.drawAt.x, z: depth / 2 + STAND_GAP }), ...base.approach],
      anchor: { x: seat.x, z: seat.z, y: DESK_STOOL.seatHeight, heading: rotY + Math.PI },
      effectY: type.height.top
    };
  }
  // 조명·화분(바닥형): 앞에 서서 가구를 본다. 빛·물방울은 가구 윗부분에 띄운다
  return { ...base, effectY: meta.kind === "toggleLight" ? type.height.top * 0.86 : type.height.top * 0.8 };
}

/** 탁상형 소품: 받침 가구 앞(받침 가구가 장소면 그 장소)으로 가서 소품을 본다. */
function tabletopTarget(layout: LobbyLayout, item: FurnitureItem, meta: FurnitureInteractionSpec): FurnitureUseTarget | null {
  const parent = item.on ? layoutItem(layout, item.on.parent) : undefined;
  const parentType = parent ? findFurnitureType(parent.type) : undefined;
  const type = findFurnitureType(item.type);
  if (!parent?.floor || !parentType || !type || !item.on) return null;
  const slot = surfaceSlots(parentType)[item.on.slot];
  if (!slot) return null;
  const at = toRoom(parent.floor, slot);
  const { width, depth } = parentType.size;
  // 소품 자리 앞쪽(받침 가구 앞면 밖)부터 보고, 막혔으면 받침 가구 둘레
  const approach = [toRoom(parent.floor, { x: slot.x, z: depth / 2 + STAND_GAP }), ...aroundLocal(width, depth, false).map((p) => toRoom(parent.floor!, p))];
  const top = parentType.height.top;
  return {
    itemId: item.id,
    type: item.type,
    spec: meta,
    approach,
    faceTo: at,
    ...(parentType.place?.id === "desk" ? { viaMark: "desk" as const } : {}),
    effectY: top + type.height.top * (meta.kind === "toggleLight" ? 0.8 : 0.85)
  };
}

/** 방에 놓인(보관함이 아닌) 가구 중 장소로 들어가는 상호작용 가구(일기 책상). 없으면 undefined. */
export function placeInteractionItem(layout: LobbyLayout, place: "desk"): FurnitureItem | undefined {
  return layout.items.find((item) => furnitureInteraction(item.type)?.viaPlace === place && findFurnitureType(item.type)?.place?.id === place);
}
