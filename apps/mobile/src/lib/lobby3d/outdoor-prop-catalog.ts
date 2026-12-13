import type { NpcVisitPlaceTag } from "../npc-visit-context";
import type { Interaction, Zone } from "./village-utility";

// 마을 야외 소품 카탈로그(2026-12-13, Pack 1 길·울타리 7종 + Pack 3 아늑한 소품 12종 + Pack 2 숲속·물가 자연 7종 + Pack 4 명소·해변 9종): 소품 하나의 이름·분류·충돌·발소리·밤 빛·
// 앉기·이웃 활용 자리를 한곳에 둔다. 기본 마을 배치(village-enrichment), 걷기 막힘·발소리·밤 빛, 이웃 스마트 슬롯(village-smart-objects)이
// 모두 이 표를 읽는다. 나중에 플레이어가 인벤토리로 직접 놓는 소품(playerProps)도 같은 표를 써서 이웃이 바로 활용한다.
// 좌표는 마을 칸 단위. 모델은 지면 가운데가 원점이고 +Z가 정면이다.

export const OUTDOOR_PROP_IDS = [
  "stepping-stones", "plank-walkway", "cobble-pad", "log-stakes", "fence-wood-rail", "border-stone-curb", "signpost-arrow",
  "picnic-table-set", "log-stool", "diary-journal-set", "mail-parcel-stack", "potting-bench", "apple-barrel-crates",
  "shop-easel-sign", "vintage-bicycle", "wooden-duck", "camp-chair", "outdoor-lantern", "stone-campfire",
  "tree-stump", "mushroom-red-cluster", "mushroom-beige-cluster", "mushroom-giant-cream", "palm-coconut", "pond-lilypads", "daisy-flowerbed",
  "rock-spring-pool", "stone-garden-lantern", "stone-birdbath", "stone-curved-bench", "beach-parasol", "beach-lounge-chair",
  "beach-driftwood-shells", "beach-rope-fence", "pier-bollard-lantern"
] as const;
export type OutdoorPropId = (typeof OUTDOOR_PROP_IDS)[number];

/** 바닥(밟고 지나감)·경계(줄 세우는 울타리류)·좌석·생활 소품·포인트 소품·명소·해변(온천·석등·파라솔 등)·자연(버섯·야자수·수련·꽃밭·유목). */
export type OutdoorPropCategory = "floor" | "border" | "seat" | "living" | "accent" | "landmark" | "nature";

/** 걷기를 막는 모양: 상자는 반폭 × 반깊이, 원은 반지름과 가운데(로컬). */
export type OutdoorPropBlock = { kind: "box"; hx: number; hz: number } | { kind: "circle"; r: number; cx: number; cz: number };

/** 이웃이 앉을 수 있는 소품: 좌석 윗면 높이(m), 엉덩이를 가운데에서 앞으로 둘 거리, 앉으러 서는 거리(정면), 등받이 여부. */
export interface OutdoorSeatMeta {
  height: number;
  forward: number;
  approach: number;
  backSupport: boolean;
}

/** 이웃이 앞에 서서 하는 일: 물주기(원예대)·불 쬐기(화덕)·구경(생활 소품). */
export type OutdoorSlotKind = "water" | "warm" | "observe";

export interface OutdoorNpcSlotMeta {
  kind: OutdoorSlotKind;
  /** 소품 가운데에서 서는 거리(칸). */
  standDistance: number;
  /** front면 정면(+Z)에만 서고, any면 정면 다음 옆·뒤도 본다. */
  sides: "front" | "any";
  zone: Zone;
  offers: readonly Interaction[];
  placeTag?: NpcVisitPlaceTag;
}

export interface OutdoorPropMeta {
  id: OutdoorPropId;
  labelKo: string;
  category: OutdoorPropCategory;
  /** 플레이어가 마을 꾸미기로 직접 놓을 수 있는가(연못 수련잎만 물 위 전용이라 아니다). */
  placeableByPlayer: boolean;
  /** 그림이 덮는 반폭(로컬 x·z, 지하·풀 포함 경계). */
  hx: number;
  hz: number;
  /** 걷기를 막는 모양(없으면 밟고 지나간다). */
  block?: OutdoorPropBlock;
  /** 밟고 지나가는 바닥이면 그 발소리. */
  floor?: "stone" | "wood";
  /** 밤에 따뜻한 빛을 내는 높이(모델 원점에서, 랜턴 유리·화덕 불꽃 가운데). */
  lightY?: number;
  seat?: OutdoorSeatMeta;
  npcSlot?: OutdoorNpcSlotMeta;
}

const box = (hx: number, hz: number): OutdoorPropBlock => ({ kind: "box", hx, hz });
const circle = (r: number, cx = 0, cz = 0): OutdoorPropBlock => ({ kind: "circle", r, cx, cz });
const observe = (placeTag?: NpcVisitPlaceTag): OutdoorNpcSlotMeta =>
  ({ kind: "observe", standDistance: 1.15, sides: "any", zone: "yard", offers: ["observe", "hobby"], placeTag });

/** 소품별 카탈로그(그림 넓이·충돌은 notes.md 실측 권장값). */
export const OUTDOOR_PROP_CATALOG: Record<OutdoorPropId, OutdoorPropMeta> = {
  "stepping-stones": { id: "stepping-stones", labelKo: "디딤돌", category: "floor", placeableByPlayer: true, hx: 0.9, hz: 0.575, floor: "stone" },
  "plank-walkway": { id: "plank-walkway", labelKo: "판자길", category: "floor", placeableByPlayer: true, hx: 0.725, hz: 0.65, floor: "wood" },
  "cobble-pad": { id: "cobble-pad", labelKo: "포장석", category: "floor", placeableByPlayer: true, hx: 0.95, hz: 0.95, floor: "stone" },
  "log-stakes": { id: "log-stakes", labelKo: "통나무 말뚝", category: "border", placeableByPlayer: true, hx: 0.825, hz: 0.21, block: box(0.8, 0.17) },
  "fence-wood-rail": { id: "fence-wood-rail", labelKo: "나무 난간", category: "border", placeableByPlayer: true, hx: 0.9, hz: 0.14, block: box(0.9, 0.115) },
  "border-stone-curb": { id: "border-stone-curb", labelKo: "돌 경계석", category: "border", placeableByPlayer: true, hx: 0.825, hz: 0.21, block: box(0.825, 0.18) },
  "signpost-arrow": { id: "signpost-arrow", labelKo: "화살표 이정표", category: "accent", placeableByPlayer: true, hx: 0.54, hz: 0.19, block: circle(0.13, 0, -0.066) },
  "picnic-table-set": { id: "picnic-table-set", labelKo: "소풍 탁자", category: "living", placeableByPlayer: true, hx: 0.775, hz: 0.55, block: box(0.775, 0.55) },
  "log-stool": {
    id: "log-stool", labelKo: "통나무 스툴", category: "seat", placeableByPlayer: true, hx: 0.28, hz: 0.28, block: circle(0.28),
    seat: { height: 0.52, forward: 0, approach: 0.9, backSupport: false }
  },
  "diary-journal-set": { id: "diary-journal-set", labelKo: "일기장 탁자", category: "living", placeableByPlayer: true, hx: 0.48, hz: 0.4, block: box(0.48, 0.4), npcSlot: observe() },
  "mail-parcel-stack": { id: "mail-parcel-stack", labelKo: "소포 더미", category: "living", placeableByPlayer: true, hx: 0.44, hz: 0.36, block: box(0.44, 0.36), npcSlot: observe() },
  "potting-bench": {
    id: "potting-bench", labelKo: "원예대", category: "living", placeableByPlayer: true, hx: 0.84, hz: 0.42, block: box(0.84, 0.42),
    npcSlot: { kind: "water", standDistance: 1.05, sides: "front", zone: "flower", offers: ["water", "hobby"], placeTag: "FLOWERS" }
  },
  "apple-barrel-crates": { id: "apple-barrel-crates", labelKo: "사과 통·상자", category: "living", placeableByPlayer: true, hx: 0.78, hz: 0.49, block: box(0.78, 0.49), npcSlot: observe() },
  "shop-easel-sign": { id: "shop-easel-sign", labelKo: "가게 입간판", category: "living", placeableByPlayer: true, hx: 0.37, hz: 0.32, block: box(0.37, 0.32), npcSlot: observe("SHOP") },
  "vintage-bicycle": { id: "vintage-bicycle", labelKo: "옛날 자전거", category: "living", placeableByPlayer: true, hx: 0.83, hz: 0.31, block: box(0.83, 0.31), npcSlot: observe() },
  "wooden-duck": { id: "wooden-duck", labelKo: "나무 오리", category: "accent", placeableByPlayer: true, hx: 0.26, hz: 0.36, block: box(0.26, 0.36), npcSlot: observe("WATERFRONT") },
  "camp-chair": {
    id: "camp-chair", labelKo: "캠핑 의자", category: "seat", placeableByPlayer: true, hx: 0.44, hz: 0.43, block: box(0.44, 0.43),
    seat: { height: 0.4, forward: 0.03, approach: 1.05, backSupport: true }
  },
  "outdoor-lantern": { id: "outdoor-lantern", labelKo: "마당 랜턴", category: "accent", placeableByPlayer: true, hx: 0.22, hz: 0.22, block: circle(0.22), lightY: 0.29 },
  "stone-campfire": {
    id: "stone-campfire", labelKo: "돌 화덕", category: "accent", placeableByPlayer: true, hx: 0.59, hz: 0.59, block: circle(0.59), lightY: 0.49,
    npcSlot: { kind: "warm", standDistance: 1.25, sides: "any", zone: "campfire", offers: ["warm", "observe"] }
  },
  // Pack 2 숲속·물가(notes.md 실측): 그루터기는 등받이 없는 좌석, 큰 버섯은 꽃 구경 자리, 야자수는 줄기만 막고 수관 아래는 지나간다.
  // 수련잎은 물 위 전용이라 플레이어가 땅에 놓지 않는다(물은 원래 걷지 못한다)
  "tree-stump": {
    id: "tree-stump", labelKo: "나무 그루터기", category: "seat", placeableByPlayer: true, hx: 0.56, hz: 0.53, block: circle(0.39),
    seat: { height: 0.54, forward: 0, approach: 0.95, backSupport: false }
  },
  "mushroom-red-cluster": { id: "mushroom-red-cluster", labelKo: "붉은 버섯 군락", category: "nature", placeableByPlayer: true, hx: 0.4, hz: 0.37 },
  "mushroom-beige-cluster": { id: "mushroom-beige-cluster", labelKo: "야생 버섯 군락", category: "nature", placeableByPlayer: true, hx: 0.39, hz: 0.36 },
  "mushroom-giant-cream": {
    id: "mushroom-giant-cream", labelKo: "큰 크림 버섯", category: "nature", placeableByPlayer: true, hx: 0.45, hz: 0.45, block: circle(0.28),
    npcSlot: { kind: "observe", standDistance: 1.15, sides: "any", zone: "flower", offers: ["observe", "hobby"], placeTag: "FLOWERS" }
  },
  "palm-coconut": { id: "palm-coconut", labelKo: "코코넛 야자수", category: "nature", placeableByPlayer: true, hx: 1.6, hz: 1.5, block: circle(0.35) },
  "pond-lilypads": { id: "pond-lilypads", labelKo: "연못 수련잎", category: "nature", placeableByPlayer: false, hx: 0.78, hz: 0.71 },
  "daisy-flowerbed": { id: "daisy-flowerbed", labelKo: "데이지 꽃밭", category: "nature", placeableByPlayer: true, hx: 0.61, hz: 0.56 },
  // Pack 4 명소·해변(notes.md 실측): 유목과 조개만 순수 자연물이라 기본 마을 모래사장에 놓고, 나머지 8종은 플레이어 소지품 전용이다.
  // 석등·부두 등불은 밤에 빛나고(lightY), 곡선 돌 벤치·비치 라운지 체어는 이웃이 앉는다. 파라솔은 기둥만 막고 캐노피 아래는 지나간다
  "rock-spring-pool": {
    id: "rock-spring-pool", labelKo: "돌샘 온천", category: "landmark", placeableByPlayer: true, hx: 1.075, hz: 0.925, block: box(1.075, 0.925),
    npcSlot: { kind: "observe", standDistance: 1.45, sides: "any", zone: "waterfront", offers: ["observe", "hobby"], placeTag: "WATERFRONT" }
  },
  "stone-garden-lantern": {
    id: "stone-garden-lantern", labelKo: "이끼 석등", category: "landmark", placeableByPlayer: true, hx: 0.39, hz: 0.39, block: box(0.28, 0.28), lightY: 1.02
  },
  "stone-birdbath": { id: "stone-birdbath", labelKo: "돌 수반", category: "landmark", placeableByPlayer: true, hx: 0.38, hz: 0.38, block: circle(0.36), npcSlot: observe() },
  "stone-curved-bench": {
    id: "stone-curved-bench", labelKo: "곡선 돌 벤치", category: "seat", placeableByPlayer: true, hx: 0.84, hz: 0.36, block: box(0.83, 0.345),
    seat: { height: 0.5, forward: -0.1, approach: 1.05, backSupport: false }
  },
  "beach-parasol": { id: "beach-parasol", labelKo: "해변 파라솔", category: "landmark", placeableByPlayer: true, hx: 0.98, hz: 0.98, block: circle(0.1) },
  "beach-lounge-chair": {
    id: "beach-lounge-chair", labelKo: "비치 라운지 체어", category: "seat", placeableByPlayer: true, hx: 0.47, hz: 0.81, block: box(0.47, 0.81),
    seat: { height: 0.42, forward: -0.18, approach: 1.25, backSupport: true }
  },
  "beach-driftwood-shells": {
    id: "beach-driftwood-shells", labelKo: "유목과 조개", category: "nature", placeableByPlayer: true, hx: 0.79, hz: 0.52, block: box(0.775, 0.235)
  },
  "beach-rope-fence": { id: "beach-rope-fence", labelKo: "해변 밧줄 목책", category: "border", placeableByPlayer: true, hx: 0.9, hz: 0.15, block: box(0.9, 0.095) },
  "pier-bollard-lantern": {
    id: "pier-bollard-lantern", labelKo: "부두 등불 말뚝", category: "landmark", placeableByPlayer: true, hx: 0.39, hz: 0.39, block: circle(0.27), lightY: 0.84
  }
};

/** 플레이어 소품 층에서 놓을 수 있는 소품. */
export const PLAYER_PLACEABLE_PROPS: readonly OutdoorPropId[] = OUTDOOR_PROP_IDS.filter((id) => OUTDOOR_PROP_CATALOG[id].placeableByPlayer);

/** 마을에 놓인 야외 소품 하나(기본 배치 층 base, 플레이어가 놓은 층 player). y를 비우면 땅 높이에 붙인다. */
export interface PlacedOutdoorProp {
  id?: string;
  part: OutdoorPropId;
  x: number;
  y?: number;
  z: number;
  rotationY: number;
  source: "base" | "player";
  group?: string;
}

/**
 * 소품 앞에 이웃이 서는 후보 자리(정면 먼저, any면 옆·뒤 차례)와 그 자리에서 소품을 보는 방향(heading, atan2(dx, dz)).
 * 좌석은 앉으러 서는 자리(정면 approach), 등받이가 있으면 옆까지, 없으면(스툴) 뒤까지 본다(탁자를 바라보는 스툴은 바깥에서 앉는다).
 */
export function outdoorPropAccess(p: { part: OutdoorPropId; x: number; z: number; rotationY: number }, use: "seat" | "slot"): { x: number; z: number; heading: number }[] {
  const meta = OUTDOOR_PROP_CATALOG[p.part];
  const c = Math.cos(p.rotationY), n = Math.sin(p.rotationY);
  const world = (u: number, v: number) => ({ x: p.x + u * c + v * n, z: p.z - u * n + v * c });
  const out: { x: number; z: number; heading: number }[] = [];
  if (use === "seat") {
    const seat = meta.seat;
    if (!seat) return out;
    const dirs: [number, number][] = seat.backSupport ? [[0, 1], [1, 0], [-1, 0]] : [[0, 1], [0, -1], [1, 0], [-1, 0]];
    for (const [u, v] of dirs) out.push({ ...world(u * seat.approach, v * seat.approach), heading: p.rotationY });
    return out;
  }
  const slot = meta.npcSlot;
  if (!slot) return out;
  const dirs: [number, number][] = slot.sides === "front" ? [[0, 1]] : [[0, 1], [1, 0], [-1, 0], [0, -1]];
  for (const [u, v] of dirs) {
    const at = world(u * slot.standDistance, v * slot.standDistance);
    out.push({ ...at, heading: Math.atan2(p.x - at.x, p.z - at.z) });
  }
  return out;
}
