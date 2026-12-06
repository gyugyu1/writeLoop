import type { VillagePreparation } from "@/components/lobby3d/lobby3d-village";
import { ROOM_MARK_IDS, SHOP_MARK_IDS, VILLAGE_MARK_IDS, clothingFloorOf, hasPlaceBubble, roomPlaceIds, type LobbyArea, type MarkId, type PlaceId } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { CLOTHING_NODES, CLOTHING_PLACE_IDS } from "@/lib/lobby3d/clothing-shop";
import { clothingCatalogPrice } from "@/components/lobby3d/clothing-product-sheet";
import { clothingPriceText, clothingProduct } from "@/lib/lobby3d/clothing-stock";
import { CLERK_ROOMS, RESIDENT_INTERIORS, isClerkRoom, isResidentInterior, isMirrorRoom } from "@/lib/lobby3d/resident-interiors";
import { SHOP_NODES } from "@/lib/lobby3d/shop";
import { isNeighborHouse } from "@/lib/lobby3d/neighbor-house";
import type { PetSpeech } from "@/lib/lobby3d/pet";
import { ALL_PLACE_IDS } from "./constants";
import { type ViewState } from "./types";

export function reportVillageLoad(preparation: VillagePreparation) {
  const timing = preparation.timing;
  if (!__DEV__ || !timing?.ready || !timing.revealed) return;
  const totalMs = Math.round(performance.now() - timing.started);
  const prewarmed = timing.prewarmed;
  const buildMs = Math.round(timing.buildMs);
  const warmUpMs = Math.round(timing.warmUpMs);
  console.log('[VILLAGE_LOAD]', JSON.stringify({ totalMs, prewarmed, buildMs, warmUpMs }));
  preparation.timing = undefined;
}

/** 3D 장면을 (다시) 짓는 동안 덮개에 보이는 글. 처음 열 때는 늘 방이고, 다른 화면에서 돌아와 다시 지을 때는 그 자리 이름이다. */
export function preparingTextOf(area: LobbyArea, villageData = DEFAULT_VILLAGE_DATA): string {
  if (isMirrorRoom(area)) return area === "hairSalon" ? "미용실을 준비하고 있어요" : "메이크업 숍을 준비하고 있어요";
  if (area === "interiorShop") return "인테리어 공방을 준비하고 있어요";
  if (isNeighborHouse(area)) return `${villageData.places[area].label}을 준비하고 있어요`;
  if (area === "village") return "마을을 준비하고 있어요";
  if (area === "shop") return "가구점을 준비하고 있어요";
  if (area === "clothing1" || area === "clothing2") return "옷집을 준비하고 있어요";
  return "방을 준비하고 있어요";
}

/** 옷집 상품 이름표 글: "이름 · 80룹"(미등록 "판매 준비 중", 가진 옷 "가진 옷", 가격을 아직 모르면 이름만). */
export function productLabelText(id: string, owned: ReadonlySet<string>): string {
  const product = clothingProduct(id);
  if (!product) return "";
  const price = clothingCatalogPrice(id);
  const text = clothingPriceText(product, price, Boolean(product.catalogId && owned.has(product.catalogId)));
  return text ? `${product.name} · ${text}` : product.name;
}

/** 그 구역의 장소들(방은 지금 배치의 옷장 포함). */
export function placesOf(area: LobbyArea): readonly PlaceId[] {
  if (isResidentInterior(area)) return RESIDENT_INTERIORS[area].labelIds;
  if (area === "shop") return SHOP_MARK_IDS;
  const floor = clothingFloorOf(area);
  if (floor) return CLOTHING_PLACE_IDS[floor];
  return area === "village" ? VILLAGE_MARK_IDS : roomPlaceIds();
}

/** 장소마다 만들어 두는 값. 고정 장소는 처음에 만들고, 옷장 장소는 처음 쓸 때 만든다(옷장은 배치에 따라 늘고 준다). */
export function placeValues<T>(make: () => T): Record<PlaceId, T> {
  const values = new Map<PlaceId, T>(ALL_PLACE_IDS.map((id) => [id, make()]));
  return new Proxy({} as Record<PlaceId, T>, {
    get(_target, key) {
      if (typeof key !== "string") return undefined;
      const id = key as PlaceId;
      let value = values.get(id);
      if (value === undefined) {
        value = make();
        values.set(id, value);
      }
      return value;
    },
    ownKeys: () => [...values.keys()],
    getOwnPropertyDescriptor: (_target, key) =>
      typeof key === "string" && values.has(key as PlaceId) ? { enumerable: true, configurable: true, value: values.get(key as PlaceId) } : undefined
  });
}

/** 방의 장소인지(홈이 들어가기를 맡는 장소). */
export function isRoomMark(id: PlaceId): id is MarkId {
  return (ROOM_MARK_IDS as readonly PlaceId[]).includes(id);
}

export function clockText(hours: number) {
  const whole = Math.floor(hours);
  const minutes = Math.round((hours - whole) * 60);
  return `${whole}:${String(minutes).padStart(2, "0")}`;
}

/**
 * 머리 위에 보일 라룹이 한마디. 문 앞·사물 앞 안내 말풍선(들어가기·나가기·계산하기·꾸미기 등)이 떠 있는 동안은
 * 같은 자리 위쪽에 겹쳐 버튼을 가리므로 숨긴다(한 번에 한 말풍선, 안내가 먼저). 라룹이를 직접 눌러 건 대화(held)는
 * 장소 안내를 숨기고 아래 대화창으로 보이므로 그대로 둔다.
 */
export function visiblePetSpeech(speech: PetSpeech | null, place: PlaceId | null): PetSpeech | null {
  if (!speech) return null;
  if (placePromptShown(place) && !speech.held) return null;
  return speech;
}

/** 문 앞·사물 앞 안내 말풍선(글이나 버튼이 있는 장소)이 떠 있는지. 이동안 라룹이 자동 한마디는 미룬다. */
export function placePromptShown(place: PlaceId | null): boolean {
  return place !== null && hasPlaceBubble(place);
}

export function sameView(a: ViewState, b: ViewState) {
  return (
    a.bubbleText === b.bubbleText &&
    a.bubbleButton === b.bubbleButton &&
    a.place === b.place &&
    a.idleBubble === b.idleBubble &&
    a.npcText === b.npcText &&
    a.petText === b.petText &&
    a.petButton?.label === b.petButton?.label &&
    a.petButton?.kind === b.petButton?.kind
  );
}

/** 이 구역의 가게 NPC(아서·클로이·레오·셀린·브루노)가 서 있는 바닥 자리. 가게가 아니면 null(대화 카메라·마주 보기에 쓴다). */
export function shopNpcSpot(area: LobbyArea): { x: number; z: number } | null {
  if (area === "shop") return SHOP_NODES.checkoutNpc;
  if (area === "clothing1") return CLOTHING_NODES.checkoutNpc;
  if (isClerkRoom(area)) return CLERK_ROOMS[area].stand;
  return null;
}
