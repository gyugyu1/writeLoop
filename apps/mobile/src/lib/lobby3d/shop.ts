import { catalogItem } from "@/lib/item-catalog-store";
import LAYOUT from "./shop-layout.json";
import { corridorTone, makeExitCorridor, type ExitCorridor } from "./exit-corridor";

// 마을 가구점 실내(생활 쇼룸)의 데이터: 크기, 걸을 수 없는 곳, 장소, 라룹이가 들어서는 자리, 진열 상품과 지금 진열.
// 배치는 매장 모델과 함께 나온 shop-layout.json 하나에서 읽는다(모델 좌표: 미터, +Y 위, +Z 출입구 쪽).
// 실내 모델(assets/models/shop/furniture-shop-interior.glb)의 노드 자리와 같은지는 테스트가 본다.
// 좌표: 앱 좌표 = 모델 X·Z + 오프셋(LAYOUT.grid.offsetXZ). 오프셋은 여기(at)에서만 한 번 더한다. 한 칸 = 모델 1m.
// 실내는 진열대가 둥글어서, 걸을 수 있는지는 방·마을(1칸)보다 잘게 0.25칸 격자로 본다.
// 3D 그리기와 떨어져 있어 테스트에서 바로 부를 수 있다.

export interface ShopPoint {
  x: number;
  z: number;
}

type XZ = readonly [number, number];
type Rect = readonly [number, number, number, number];

/** 모델 좌표를 앱 좌표로 옮기는 거리. */
export const SHOP_OFFSET = { x: LAYOUT.grid.offsetXZ[0], z: LAYOUT.grid.offsetXZ[1] } as const;

/** 실내 바닥(칸)과 걸을 수 있는지 보는 격자 한 칸의 크기. */
export const SHOP = { width: LAYOUT.grid.width, depth: LAYOUT.grid.depth, cell: LAYOUT.grid.cell } as const;

/** 모델 X·Z를 앱 좌표로(오프셋을 한 번 더한다). */
const at = (x: number, z: number): ShopPoint => ({ x: x + SHOP_OFFSET.x, z: z + SHOP_OFFSET.z });
const atXZ = (p: XZ | readonly number[]): ShopPoint => at(p[0], p[1]);
const NODES = LAYOUT.nodesXYZ;

/** 실내 모델의 자리 노드(앱 좌표). */
export const SHOP_NODES = {
  /** 들어온 직후 라룹이 발 자리(PlayerSpawn). 매장 안쪽(−z)을 본다. */
  playerSpawn: at(NODES.PlayerSpawn[0], NODES.PlayerSpawn[2]),
  /** 오른쪽 초록 문을 지나 마을로 나가는 곳(ExitTrigger). */
  exitTrigger: at(NODES.ExitTrigger[0], NODES.ExitTrigger[2]),
  /** 계산대 뒤 아서의 발 자리(CheckoutNPC). */
  checkoutNpc: at(NODES.CheckoutNPC[0], NODES.CheckoutNPC[2]),
  /** 계산대 앞에서 손님이 서는 자리(CheckoutInteract). */
  checkoutInteract: at(NODES.CheckoutInteract[0], NODES.CheckoutInteract[2])
} as const;

/** 들어설 때 라룹이가 보는 방향: 매장 안쪽(−z). */
export const SHOP_SPAWN_HEADING = Math.PI;

/** 아서가 보는 방향(계산대 앞 손님 쪽). 0 = +z. */
export const SHOPKEEPER_HEADING = Math.atan2(
  SHOP_NODES.checkoutInteract.x - SHOP_NODES.checkoutNpc.x,
  SHOP_NODES.checkoutInteract.z - SHOP_NODES.checkoutNpc.z
);

/** 아서 배율(키 1인 모델). 라룹이 그림 키(2.27)와 같다. */
export const SHOPKEEPER_SCALE = 2.27;

export interface ShopSlot {
  /** 모델의 슬롯 노드 이름(상품을 붙이는 곳). */
  node: string;
  /** 진열대 받침 노드 이름(누르기 대상)과 명패 받침·새겨진 글자 노드 이름. */
  pedestal: string;
  nameplate: string;
  glyph: string;
  /** 진열대(원) 가운데와 걷기를 막는 반지름. */
  center: ShopPoint;
  pedestalRadius: number;
  /** 상품 크기 검사(원본 배율): 바닥 중앙에서 가장 먼 바닥 모서리까지 safeRadius, 높이 maxHeight 안이어야 진열한다. */
  safeRadius: number;
  maxHeight: number;
  /** 진열대 앞 통로의 서는 자리. */
  approach: ShopPoint;
}

export const SHOP_SLOTS: readonly ShopSlot[] = LAYOUT.slots.map((slot, i) => ({
  node: slot.node,
  pedestal: slot.pedestal,
  nameplate: LAYOUT.nameplates[i].holder,
  glyph: LAYOUT.nameplates[i].glyph,
  center: atXZ(slot.centerXZ),
  pedestalRadius: slot.pedestalRadius,
  safeRadius: slot.safeRadius,
  maxHeight: slot.maxHeight,
  approach: atXZ(slot.approachXZ)
}));

/** 출입문 장소의 서는 자리: 문 안쪽. */
export const SHOP_EXIT_APPROACH = atXZ(LAYOUT.exitApproachXZ);

/** 걸을 수 없는 곳(앱 좌표 사각형). */
interface ShopRect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const rect = (r: Rect | readonly number[]): ShopRect => {
  const a = at(r[0], r[1]);
  const b = at(r[2], r[3]);
  return { x0: a.x, z0: a.z, x1: b.x, z1: b.z };
};

/** 벽 안쪽(이 밖은 걸을 수 없다). */
const INSIDE = rect(LAYOUT.insideXZ);

/** 계산대, 열린 문, 선반, 간판 기둥, 쇼룸 벽장식, 협탁, 명패 여섯(shop-layout.json의 blockedRectsXZ). */
const SHOP_BLOCKS: readonly ShopRect[] = Object.values(LAYOUT.blockedRectsXZ).map(rect);

const inRect = (r: ShopRect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

/** 그 자리가 걸을 수 없는 곳(벽 밖, 계산대, 선반, 문짝, 간판 기둥, 벽장식, 협탁, 명패, 진열대)인지. 몸 둘레는 보지 않는다. */
export function shopSolidAt(x: number, z: number): boolean {
  if (!inRect(INSIDE, x, z)) return true;
  if (SHOP_BLOCKS.some((r) => inRect(r, x, z))) return true;
  return SHOP_SLOTS.some((s) => Math.hypot(x - s.center.x, z - s.center.z) <= s.pedestalRadius);
}

function buildSolidCells(): Set<string> {
  const solid = new Set<string>();
  const cols = Math.round(SHOP.width / SHOP.cell);
  const rows = Math.round(SHOP.depth / SHOP.cell);
  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < rows; r += 1) {
      if (shopSolidAt((c + 0.5) * SHOP.cell, (r + 0.5) * SHOP.cell)) solid.add(`${c},${r}`);
    }
  }
  return solid;
}

/** 걸을 수 없는 격자 칸("열,행", 한 칸 = SHOP.cell). 칸 가운데가 걸을 수 없는 곳이면 막힌다. */
export const SHOP_SOLID_CELLS: ReadonlySet<string> = buildSolidCells();

const [BOUNDS_MIN, BOUNDS_MAX] = LAYOUT.boundsModelXYZ;

/** 카메라가 넘지 않는 실내 끝 상자: 바닥 판과 벽 높이(shop-layout.json의 boundsModelXYZ). */
export const SHOP_BOUNDS = {
  minX: BOUNDS_MIN[0] + SHOP_OFFSET.x,
  maxX: BOUNDS_MAX[0] + SHOP_OFFSET.x,
  minY: BOUNDS_MIN[1],
  maxY: BOUNDS_MAX[1],
  minZ: BOUNDS_MIN[2] + SHOP_OFFSET.z,
  maxZ: BOUNDS_MAX[2] + SHOP_OFFSET.z
};

/** 출입문(ExitTrigger) 앞 돌출 통로: 벽 안쪽 앞끝에서 시작해 바닥 받침 앞끝 너머로 나온다(exit-corridor). */
export const SHOP_EXIT_CORRIDOR: ExitCorridor = makeExitCorridor({
  x: SHOP_NODES.exitTrigger.x,
  width: 1.5,
  frontEdge: INSIDE.z1,
  outerFace: SHOP_BOUNDS.maxZ,
  tone: corridorTone("shop")
});

/** 내려다보는 카메라에서 매장 앞쪽을 가로로 가려 숨기는 앞쪽 노드. */
export const SHOP_HIDDEN_NODES: readonly string[] = LAYOUT.hiddenFrontNodes;

// ---------- 장소 ----------

export type ShopPlaceId = "shopExit" | "shopCounter" | "shopSlot1" | "shopSlot2" | "shopSlot3" | "shopSlot4" | "shopSlot5" | "shopSlot6";

export const SHOP_SLOT_PLACES: readonly ShopPlaceId[] = SHOP_SLOTS.map((_, i) => `shopSlot${i + 1}` as ShopPlaceId);

export const SHOP_PLACE_IDS: readonly ShopPlaceId[] = ["shopExit", "shopCounter", ...SHOP_SLOT_PLACES];

export function isShopPlaceId(id: string): id is ShopPlaceId {
  return (SHOP_PLACE_IDS as readonly string[]).includes(id);
}

/** 진열대 장소의 슬롯 번호(0~5). 진열대가 아니면 -1. */
export function shopSlotIndex(id: string): number {
  return (SHOP_SLOT_PLACES as readonly string[]).indexOf(id);
}

/** 장소 이름표 자리(앱 좌표와 높이): 출입문은 문 위, 아서는 머리 위, 진열대는 상품 위. 아서 인사 말풍선도 아서 이름표 위에 뜬다. */
export const SHOP_LABEL_POINTS: Record<ShopPlaceId, { x: number; y: number; z: number }> = {
  shopExit: { x: SHOP_NODES.exitTrigger.x, y: 2.9, z: SHOP_NODES.exitTrigger.z - 0.4 },
  shopCounter: { x: SHOP_NODES.checkoutNpc.x, y: SHOPKEEPER_SCALE + 0.45, z: SHOP_NODES.checkoutNpc.z },
  ...(Object.fromEntries(SHOP_SLOTS.map((slot, i) => [`shopSlot${i + 1}`, { x: slot.center.x, y: 2.6, z: slot.center.z }])) as Record<
    Exclude<ShopPlaceId, "shopExit" | "shopCounter">,
    { x: number; y: number; z: number }
  >)
};

/** 아서 인사 말풍선과 보이는 시간. */
export const SHOPKEEPER_GREETING = "어서 오세요. 찬찬히 만듦새를 살펴보시지요.";
export const SHOPKEEPER_GREETING_MS = 3000;

// ---------- 진열 상품 ----------
// 진열은 서버가 계정마다 정해 내려준다(GET /api/furniture-shop, 이미 가진 가구는 빠지고 남는 후보가 없는 진열대는 빈다).
// 진열대에서 상품을 바꾸는 기능은 없앴다(2026-11-29 사용자 요청). 서버 진열을 받기 전과 개발 화면은 처음 진열(SHOP_PRODUCTS)을 가격 없이 보인다.

/** 상품 id(서버 가구 id). 앱에 든 기본 상품(SHOP_PRODUCTS) 밖의 가구도 서버가 진열하면 그 id로 온다. */
export type ShopProductId = string;

export interface ShopProduct {
  id: ShopProductId;
  /** 이름(애셋 폴더 이름을 띄어 씀). 서버 목록에 이름이 있으면 그것을 쓴다(shopProductName). */
  name: string;
  description: string;
}

/** 앱에 든 기본 상품(처음 진열 순서). 이름은 서버 아이템 목록을 받기 전에 쓴다. */
export const SHOP_PRODUCTS: readonly ShopProduct[] = [
  { id: "rainbootPlanter", name: "장화 화분", description: "장화 화분과 작은 종 모양 꽃" },
  { id: "catPostDesk", name: "고양이 편지 책상", description: "고양이 귀 실루엣, 편지 표식과 선반" },
  { id: "stargazerBed", name: "별지기 침대", description: "푸른 반쪽 천막과 초승달 모빌" },
  { id: "walnutBed", name: "호두 침대", description: "갈라진 호두껍질 굴곡에 파스텔 녹색 이불을 덮었어요." },
  { id: "grandmasFloorBedding", name: "이부자리", description: "방바닥에 포근한 요를 펴고 솜이불과 베개를 놓았어요." },
  { id: "cloudDesk", name: "구름 책상", description: "구름 모양 상판에 하늘색으로 포인트를 줬어요." }
];

/** 상품 정보: 서버 아이템 목록의 이름·설명, 없으면 앱에 든 기본 상품, 그것도 없으면 id를 이름으로. */
export function shopProduct(id: ShopProductId): ShopProduct {
  const item = catalogItem(id);
  const builtIn = SHOP_PRODUCTS.find((p) => p.id === id);
  return {
    id,
    name: item?.shopName ?? builtIn?.name ?? id,
    description: item?.description ?? builtIn?.description ?? ""
  };
}

/** 처음 진열: 슬롯 01~06. */
export const DEFAULT_SHOP_DISPLAY: readonly ShopProductId[] = SHOP_PRODUCTS.map((p) => p.id);

/** 서버가 내려준 진열대 하나(빈 진열대는 null). */
export interface ShopStockSlot {
  type: ShopProductId;
  price: number;
}

let display: readonly (ShopProductId | null)[] = DEFAULT_SHOP_DISPLAY;
/** 서버가 내려준 진열 상품의 가구점 가격(서버 진열을 받기 전과 개발 화면은 비어 있어 살 수 없다). */
let prices: Readonly<Record<ShopProductId, number>> = {};
/** 지금 진열이 서버에서 받은 것인지(처음 진열이면 false). */
let fromServer = false;
const displayListeners = new Set<() => void>();

function notifyDisplay(): void {
  for (const listener of [...displayListeners]) listener();
}

/** 지금 진열(슬롯 순서, 빈 진열대는 null). 서버 진열을 받을 때마다 바뀐다. */
export function shopDisplay(): readonly (ShopProductId | null)[] {
  return display;
}

/** 지금 진열에서 그 슬롯 상품의 가구점 가격(서버 진열을 받지 않았거나 빈 진열대면 null). */
export function shopSlotPrice(slot: number): number | null {
  const id = display[slot];
  return id ? (prices[id] ?? null) : null;
}

/** 서버 진열을 적용한다: 슬롯마다 상품과 가격, 빈 진열대는 '품절' 안내판(빈 상태). 슬롯 수가 다르면 모자란 슬롯은 빈다. 장바구니에서 진열에 없는 상품은 뺀다. */
export function setShopStock(slots: readonly (ShopStockSlot | null)[]): void {
  display = SHOP_SLOTS.map((_, i) => slots[i]?.type ?? null);
  const nextPrices: Record<ShopProductId, number> = {};
  for (const slot of slots) if (slot) nextPrices[slot.type] = slot.price;
  prices = nextPrices;
  fromServer = true;
  vacancy = SHOP_SLOTS.map((_, i) => !slots[i]);
  notifyDisplay();
  for (const listener of [...vacancyListeners]) listener();
  const kept = cart.filter((id) => display.includes(id));
  if (kept.length !== cart.length) {
    cart = kept;
    notifyCart();
  }
}

/** 지금 진열이 서버에서 받은 것인지(계정이 바뀌거나 받지 못하면 resetShopDisplay로 처음 진열로 되돌린다). */
export function isShopStockFromServer(): boolean {
  return fromServer;
}

// 진열·장바구니의 주인(계정)과 진열 요청 차례. 로비 화면이 다시 붙어도(탭을 오가 홈이 새로 그려짐) 이어지게 화면 밖에 둔다.
let owner: string | number | null | undefined = undefined;
let ownerGeneration = 0;
let loadSequence = 0;

/**
 * 진열·장바구니의 주인을 알린다(홈이 로그인한 계정으로). 주인이 바뀌면 처음 진열로 되돌리고, 앞 계정의 진열 요청과 주문 응답을 버리게 한다.
 * 같은 계정이면 아무것도 하지 않는다(탭을 오가도 장바구니가 남는다).
 */
export function setShopOwner(id: string | number | null): void {
  if (owner === id) return;
  owner = id;
  ownerGeneration += 1;
  loadSequence += 1;
  resetShopDisplay();
}

/** 주인이 바뀐 횟수(주문을 보낼 때 적어 두고, 응답이 왔을 때 같은지 본다). */
export function shopOwnerGeneration(): number {
  return ownerGeneration;
}

/** 진열 요청을 시작한다: 차례 번호를 돌려준다. 응답이 오면 isLatestShopLoad로 가장 나중 요청인지 본다. */
export function beginShopLoad(): number {
  loadSequence += 1;
  return loadSequence;
}

export function isLatestShopLoad(request: number): boolean {
  return request === loadSequence;
}

/** 지금까지 보낸 진열 요청의 응답을 모두 버리게 한다(구매로 진열이 바뀐 뒤). */
export function invalidateShopLoads(): void {
  loadSequence += 1;
}

export function subscribeShopDisplay(listener: () => void): () => void {
  displayListeners.add(listener);
  return () => {
    displayListeners.delete(listener);
  };
}

/** 처음 진열(가격 없음)로 되돌린다(계정이 바뀔 때, 진열을 받지 못할 때, 개발 화면, 시험용). 빈 상태와 장바구니도 푼다. */
export function resetShopDisplay(): void {
  display = DEFAULT_SHOP_DISPLAY;
  prices = {};
  fromServer = false;
  notifyDisplay();
  resetShopVacancy();
  clearFurnitureCart();
}

/**
 * 슬롯별 '빈 상태 확정'(SHOP_SLOTS 순서). 확정된 슬롯은 상품을 비우고 가운데 '품절' 안내판을 보인다.
 * 받는 중·파일 없음·읽기 실패·크기 초과는 빈 상태가 아니다(이전 상품·명찰을 둔다). 서버 진열의 빈 진열대가 채우고, 개발 화면 시험판도 바꾼다.
 */
const NO_VACANCY: readonly boolean[] = SHOP_SLOTS.map(() => false);
let vacancy: readonly boolean[] = NO_VACANCY;
const vacancyListeners = new Set<() => void>();

export function shopVacancy(): readonly boolean[] {
  return vacancy;
}

/** 그 슬롯이 빈 상태로 확정됐는지(빈 슬롯은 살 수 없다). */
export function isShopSlotVacant(slot: number): boolean {
  return vacancy[slot] === true;
}

export function setShopSlotVacant(slot: number, vacant: boolean): void {
  if (slot < 0 || slot >= SHOP_SLOTS.length || vacancy[slot] === vacant) return;
  const next = [...vacancy];
  next[slot] = vacant;
  vacancy = next;
  for (const listener of [...vacancyListeners]) listener();
}

export function subscribeShopVacancy(listener: () => void): () => void {
  vacancyListeners.add(listener);
  return () => {
    vacancyListeners.delete(listener);
  };
}

/** 빈 상태를 모두 푼다(시험용). */
export function resetShopVacancy(): void {
  vacancy = NO_VACANCY;
  for (const listener of [...vacancyListeners]) listener();
}

/**
 * 슬롯별 '보이는 상품이 진열과 다름'(3D 가구점이 알린다): 진열의 새 상품을 아직 붙이지 못해(받는 중·없음·크기 초과) 이전 상품이 보이거나 빈 슬롯.
 * 그 진열대는 담을 수 없고 준비 중이라고 말한다(보이는 가구와 담기는 가구가 다르지 않게). 3D 가구점이 없으면(빠졌거나 시험) 모두 false다.
 */
const NO_MISMATCH: readonly boolean[] = SHOP_SLOTS.map(() => false);
let mismatch: readonly boolean[] = NO_MISMATCH;

export function isShopSlotMismatched(slot: number): boolean {
  return mismatch[slot] === true;
}

export function setShopSlotMismatch(next: readonly boolean[]): void {
  if (next.length === mismatch.length && next.every((v, i) => v === mismatch[i])) return;
  mismatch = SHOP_SLOTS.map((_, i) => next[i] === true);
  for (const listener of [...displayListeners]) listener();
}

// ---------- 장바구니 ----------
// 진열대 '담기'로 담고 아서 계산대 '계산하기'의 장바구니 창에서 한 번에 산다(옷집과 같다). 앱을 켜 둔 동안만 둔다.

let cart: readonly ShopProductId[] = [];
const cartListeners = new Set<() => void>();

function notifyCart(): void {
  for (const listener of [...cartListeners]) listener();
}

/** 장바구니(상품 id, 담은 순서. 바뀔 때마다 새 배열). */
export function furnitureCart(): readonly ShopProductId[] {
  return cart;
}

/** 담을 수 없는 이유(null이면 담을 수 있다): 빈 진열대·보이는 상품이 진열과 다름·가격 모름(서버 진열을 받지 못함)·이미 담음. */
export type FurnitureCartBlock = "vacant" | "not-shown" | "no-price" | "in-cart" | null;

export function furnitureCartBlock(slot: number): FurnitureCartBlock {
  const id = display[slot];
  if (!id || isShopSlotVacant(slot)) return "vacant";
  if (isShopSlotMismatched(slot)) return "not-shown";
  if (shopSlotPrice(slot) === null) return "no-price";
  if (cart.includes(id)) return "in-cart";
  return null;
}

/** 그 슬롯 상품을 장바구니에 담는다. 담을 수 없으면(furnitureCartBlock) false. */
export function addSlotToFurnitureCart(slot: number): boolean {
  if (furnitureCartBlock(slot) !== null) return false;
  cart = [...cart, display[slot] as ShopProductId];
  notifyCart();
  return true;
}

export function removeFromFurnitureCart(id: ShopProductId): void {
  if (!cart.includes(id)) return;
  cart = cart.filter((c) => c !== id);
  notifyCart();
}

/** 장바구니를 비운다(산 뒤). */
export function clearFurnitureCart(): void {
  if (cart.length === 0) return;
  cart = [];
  notifyCart();
}

export function subscribeFurnitureCart(listener: () => void): () => void {
  cartListeners.add(listener);
  return () => {
    cartListeners.delete(listener);
  };
}

/** 장바구니의 주문 줄(종류·가구점 가격·이름, 담은 순서). 지금 진열에 가격이 없는 상품은 뺀다. */
export function furnitureCartOrder(): { type: ShopProductId; price: number; name: string }[] {
  const rows: { type: ShopProductId; price: number; name: string }[] = [];
  for (const id of cart) {
    const price = prices[id];
    if (price === undefined) continue;
    rows.push({ type: id, price, name: shopProduct(id).name });
  }
  return rows;
}

/** 상품 모델의 크기(바닥 중앙 기준): 바닥 윤곽 상자와 높이. */
export interface ProductBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

/** 원본 배율로 그 슬롯에 진열할 수 있는지: 가장 먼 바닥 모서리가 safeRadius 안이고 높이가 maxHeight 안이다. */
export function fitsShopSlot(box: ProductBox, slot: Pick<ShopSlot, "safeRadius" | "maxHeight">): boolean {
  const radius = Math.max(...[box.minX, box.maxX].flatMap((x) => [box.minZ, box.maxZ].map((z) => Math.hypot(x, z))));
  return radius <= slot.safeRadius && box.height <= slot.maxHeight;
}
