import { isClosetPlaceId, type ClosetPlaceId } from "../lobby-layout";
import type { NeighborHouseArea } from "../neighbor-house";
import { RESIDENT_MARKS, type ResidentPlace } from "../resident-interiors";
import { currentRoom, outsidePlace } from "../room";
import { DEFAULT_VILLAGE_DATA, VILLAGE_PLACES, type VillageData, type VillagePlaceId } from "../village";
import {
  SHOP_EXIT_CORRIDOR,
  SHOP_NODES,
  SHOP_PLACE_IDS,
  SHOP_SLOTS,
  furnitureCart,
  furnitureCartBlock,
  isShopSlotMismatched,
  isShopSlotVacant,
  shopDisplay,
  shopProduct,
  shopSlotPrice,
  type ShopPlaceId
} from "../shop";
import { CLOTHING_EXIT_CORRIDOR, CLOTHING_FITTING_ROOMS, CLOTHING_NODES, type ClothingFloor, type ClothingPlaceId } from "../clothing-shop";
import { fullBalanceText } from "@/lib/lobby-top-row";
import type { FloorPoint, MarkId, MarkInfo, PlaceId } from "./types";

/** 가구에 딸린 장소의 서는 자리·바라볼 지점은 지금 배치에서 채운다(applyLobbyLayout, lobby-layout). */
const PLACED = { faceTo: { x: 0, z: 0 }, approach: [] as FloorPoint[] };

export const MARKS: Record<MarkId, MarkInfo> = {
  board: {
    id: "board",
    label: "오늘의 질문",
    ...PLACED,
    prompt: "오늘의 질문 게시판이야.\n질문에 답하러 갈까?",
    buttonLabel: "들어가기",
    enterMessage: "질문에 답하기로 들어가요"
  },
  window: {
    id: "window",
    label: "생각 창가",
    ...PLACED,
    prompt: "생각 창가야.\n떠오르는 말을 바로 적어 볼까?",
    buttonLabel: "들어가기",
    enterMessage: "'지금 생각나는 대로'로 들어가요"
  },
  desk: {
    id: "desk",
    label: "일기 책상",
    ...PLACED,
    prompt: "일기 책상이야.\n오늘 일기를 써 볼까?",
    buttonLabel: "들어가기",
    enterMessage: "영어일기로 들어가요"
  },
  door: {
    id: "door",
    label: "밖으로",
    // 지금 방의 출구 통로에서 계산한다(통로 안에 서서 통로 끝 너머를 본다. roomExitCorridor)
    ...outsidePlace(currentRoom()),
    prompt: "밖으로 나가 볼까?",
    buttonLabel: "나가기",
    // '나가기'는 마을로 나가는 전환을 한다(로비 화면). 안내를 띄우지 않는다
    enterMessage: ""
  },
  bookcase: {
    id: "bookcase",
    label: "학습 기록",
    ...PLACED,
    prompt: "지금까지 쓴 기록이 모여 있어.\n기록을 볼까?",
    buttonLabel: "들어가기",
    enterMessage: "학습 기록으로 들어가요"
  }
};

/**
 * 마을 장소의 말풍선. 라룹이 집은 '들어가기'로 방에 돌아가고, 가구점은 '들어가기'로 실내에 들어간다. 마을 시청은 '안내 보기'로 준비 중 안내 카드를 연다.
 * 닫힌 건물은 버튼 없이 안내만 한다(버튼 글이 비어 있으면 버튼이 없다).
 */
const VILLAGE_PROMPTS: Record<VillagePlaceId, { prompt: string; buttonLabel: string }> = {
  home: { prompt: "집으로 들어갈까?", buttonLabel: "들어가기" },
  furnitureShop: { prompt: "가구점에 들어갈까?", buttonLabel: "들어가기" },
  oliverHouse: { prompt: "올리버의 집에 들어갈까?", buttonLabel: "들어가기" },
  oliverMailbox: { prompt: "올리버의 우체통이야.\n오늘의 엽서를 열어 볼까?", buttonLabel: "엽서 열기" },
  hazelHouse: { prompt: "헤이즐의 온실에 들어갈까?", buttonLabel: "들어가기" },
  miloHouse: { prompt: "마일로의 빵 오두막에 들어갈까?", buttonLabel: "들어가기" },
  lunaHouse: { prompt: "루나의 초승달 오두막에 들어갈까?", buttonLabel: "들어가기" },
  kyleHouse: { prompt: "카일의 통나무집에 들어갈까?", buttonLabel: "들어가기" },
  clothingShop: { prompt: "옷집에 들어갈까?", buttonLabel: "들어가기" },
  hairSalon: { prompt: "미용실에 들어갈까?", buttonLabel: "들어가기" },
  makeupShop: { prompt: "메이크업 숍에 들어갈까?", buttonLabel: "들어가기" },
  interiorShop: { prompt: "인테리어 공방에 들어갈까?", buttonLabel: "들어가기" },
  // 마을 시청(1단계): 아직 들어가지 않고 '안내 보기'로 준비 중 안내 카드를 연다(로비 화면).
  // 다른 장소 말풍선처럼 라룹이의 친근한 반말 한 문체로 말한다(전해 들은 말 '~대'·문어체 '~다'를 섞지 않는다, 2026-12-06 실기기 QA)
  townHall: { prompt: "마을 시청이야.\n이웃들이 모일 공간을 준비하고 있어.", buttonLabel: "안내 보기" },
  // 시청 오른쪽 현관의 건의 게시판: '게시판 보기'로 건의 게시판 시트를 연다(로비 화면의 onOpenSuggestionBoard)
  suggestionBoard: { prompt: "마을 건의 게시판이야.\n바라는 점을 남겨 볼까?", buttonLabel: "게시판 보기" },
  // 이웃 집 앞 표지판(2026-12-06): 버튼 없이 누구네 집인지만 알린다. 외출 여부는 말하지 않는다(문을 두드려 알게 된다)
  oliverHouseSign: { prompt: "올리버네 집이다!", buttonLabel: "" },
  hazelHouseSign: { prompt: "헤이즐네 집이다!", buttonLabel: "" },
  miloHouseSign: { prompt: "마일로네 집이다!", buttonLabel: "" },
  lunaHouseSign: { prompt: "루나네 집이다!", buttonLabel: "" },
  kyleHouseSign: { prompt: "카일네 집이다!", buttonLabel: "" }
};

/** 마을의 장소(건물 문 앞). */
function buildVillageMarks(data: VillageData) {
  return Object.fromEntries(
    Object.values(data.places).map((place) => [
      place.id,
      { id: place.id, label: place.label, faceTo: place.faceTo, approach: place.approach, ...VILLAGE_PROMPTS[place.id], enterMessage: "" }
    ])
  ) as Record<VillagePlaceId, MarkInfo<VillagePlaceId>>;
}
export const VILLAGE_MARKS = buildVillageMarks(DEFAULT_VILLAGE_DATA);
let village = DEFAULT_VILLAGE_DATA;
let villageMarks = VILLAGE_MARKS;

export function applyVillageData(data: VillageData) {
  if (village === data) return;
  village = data;
  villageMarks = data === DEFAULT_VILLAGE_DATA ? VILLAGE_MARKS : buildVillageMarks(data);
}

/** 지금 마을 데이터(applyVillageData로 바꾼 것). */
export function activeVillage(): VillageData {
  return village;
}

/** 지금 마을 데이터의 장소들. */
export function activeVillageMarks(): Record<VillagePlaceId, MarkInfo<VillagePlaceId>> {
  return villageMarks;
}

const NEIGHBOR_NAMES: Record<NeighborHouseArea, string> = {
  oliverHouse: "올리버", hazelHouse: "헤이즐", miloHouse: "마일로", lunaHouse: "루나", kyleHouse: "카일"
};
let awayHouseIds: ReadonlySet<NeighborHouseArea> = new Set();

/**
 * 마을을 산책하느라 집을 비운 이웃(홈의 산책 스케줄). 그 집 문 앞 말풍선도 집에 있을 때와 같은 '들어가기'다(노크할 때까지는 있는지 모른다).
 * 들어가기를 누르면 문을 두드려도 대답이 없고, 플레이어 클로즈업과 혼잣말(awayHouseMonologue)로 이어진다. 밤에는 창 불빛을 켜지 않는다.
 */
export function setAwayNeighborHouses(ids: ReadonlySet<NeighborHouseArea>): void {
  awayHouseIds = ids;
}

/** 이 마을 장소가 산책으로 비어 있는 이웃 집인지. */
export function isAwayNeighborHouse(id: string): id is NeighborHouseArea {
  return awayHouseIds.has(id as NeighborHouseArea);
}

/** 외출 중인 이웃 집 문을 두드려도 대답이 없을 때 플레이어가 하는 혼잣말(이름 받침에 따라 '이/가'). */
export function awayHouseMonologue(id: NeighborHouseArea): string {
  const name = NEIGHBOR_NAMES[id];
  return `지금은 ${name}${endsWithBatchim(name) ? "이" : "가"} 집에 없나 봐... 마을을 산책하고 있을지도 몰라!`;
}

/** 낱말 끝 글자에 받침이 있는지(한글이 아니면 없다고 본다). 이야/야, 이/가를 고른다. */
function endsWithBatchim(word: string): boolean {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}

/** 가구점 진열대 말풍선 글(진열·가격·장바구니·로그인에 따라). 서버 진열을 받기 전(가격 모름)에는 이름만 말한다. */
export function shopSlotPrompt(index: number, signedIn: boolean): string {
  const id = shopDisplay()[index];
  if (!id || isShopSlotVacant(index) || isShopSlotMismatched(index)) return "다음 가구를 준비하고 있어.";
  const name = shopProduct(id).name;
  const head = `${name}${endsWithBatchim(name) ? "이야" : "야"}.`;
  const price = shopSlotPrice(index);
  if (price === null) return head;
  if (!signedIn) return `${head} ${fullBalanceText(price)}.\n로그인하면 살 수 있어`;
  if (furnitureCart().includes(id)) return `${head} ${fullBalanceText(price)}.\n장바구니에 담았어`;
  return `${head} ${fullBalanceText(price)}.\n장바구니에 담을까?`;
}

/** 가구점 진열대 장소(index 0~5). 말풍선은 지금 진열 상품 이름·가격으로 만들고, 담을 수 있을 때만 '담기' 버튼이 있다. */
function slotMark(index: number): MarkInfo<ShopPlaceId> {
  const slot = SHOP_SLOTS[index];
  return {
    id: `shopSlot${index + 1}` as ShopPlaceId,
    label: "진열대",
    faceTo: slot.center,
    approach: [slot.approach],
    get prompt() {
      return shopSlotPrompt(index, closetSignedIn);
    },
    get buttonLabel() {
      return closetSignedIn && furnitureCartBlock(index) === null ? "담기" : "";
    },
    enterMessage: ""
  };
}

/** 가구점 계산대(아서) 말풍선(로그인했는지에 따라). 손님은 전처럼 아서에게 인사한다. */
export const SHOP_CHECKOUT_PROMPT = { prompt: "계산할까?", buttonLabel: "계산하기" } as const;
export const SHOP_GREET_PROMPT = { prompt: "아서에게 인사할까?", buttonLabel: "인사하기" } as const;

/** 가구점 실내의 장소: 출입문, 아서(계산대), 진열대 여섯. */
export const SHOP_MARKS: Record<ShopPlaceId, MarkInfo<ShopPlaceId>> = {
  shopExit: {
    id: "shopExit",
    label: "마을로",
    // 출입문 앞 돌출 통로 안에 서서 통로 끝 너머(마을 쪽)를 본다(exit-corridor)
    faceTo: SHOP_EXIT_CORRIDOR.faceTo,
    approach: [SHOP_EXIT_CORRIDOR.stand],
    prompt: "마을로 나갈까?",
    buttonLabel: "나가기",
    enterMessage: ""
  },
  shopCounter: {
    id: "shopCounter",
    label: "아서",
    faceTo: SHOP_NODES.checkoutNpc,
    approach: [SHOP_NODES.checkoutInteract],
    ...SHOP_CHECKOUT_PROMPT,
    enterMessage: ""
  },
  ...(Object.fromEntries(SHOP_SLOTS.map((_, i) => [`shopSlot${i + 1}`, slotMark(i)])) as Record<
    Exclude<ShopPlaceId, "shopExit" | "shopCounter">,
    MarkInfo<ShopPlaceId>
  >)
};

/** 옷집 계산대 말풍선(로그인했는지에 따라). 손님은 버튼 없이 안내만 한다. */
export const CLOTHING_CHECKOUT_PROMPT = { prompt: "계산할까?", buttonLabel: "계산하기" } as const;
export const CLOTHING_CHECKOUT_GUEST_PROMPT = { prompt: "로그인하면 옷을 살 수 있어", buttonLabel: "" } as const;

/** 층마다 피팅룸 장소: 그 방 앞에 서서 방 안쪽을 본다. */
function fittingMark(id: "clothingFitting1" | "clothingFitting2", floor: ClothingFloor): MarkInfo<ClothingPlaceId> {
  const room = CLOTHING_FITTING_ROOMS[floor];
  return {
    id,
    label: "피팅룸",
    faceTo: { x: room.inside.x, z: room.inside.z },
    approach: [{ x: room.approach.x, z: room.approach.z }],
    prompt: "피팅룸에 들어갈까?",
    buttonLabel: "들어가기",
    enterMessage: ""
  };
}

/** 마을 옷집 실내의 장소: 1층 출입문·2층 계단·피팅룸, 2층의 1층 계단·피팅룸. */
export const CLOTHING_MARKS: Record<ClothingPlaceId, MarkInfo<ClothingPlaceId>> = {
  clothingExit: {
    id: "clothingExit",
    label: "마을로",
    // 1층 출입문 앞 돌출 통로 안에 서서 통로 끝 너머(마을 쪽)를 본다(exit-corridor)
    faceTo: CLOTHING_EXIT_CORRIDOR.faceTo,
    approach: [CLOTHING_EXIT_CORRIDOR.stand],
    prompt: "마을로 나갈까?",
    buttonLabel: "나가기",
    enterMessage: ""
  },
  clothingUp: {
    id: "clothingUp",
    label: "2층",
    // 계단 아래에서 계단(−z) 쪽을 본다
    faceTo: { x: CLOTHING_NODES.stairsUp.x, z: CLOTHING_NODES.stairsUp.z - 1 },
    approach: [{ x: CLOTHING_NODES.stairsUp.x, z: CLOTHING_NODES.stairsUp.z }],
    prompt: "2층으로 올라갈까?",
    buttonLabel: "올라가기",
    enterMessage: ""
  },
  clothingFitting1: fittingMark("clothingFitting1", 1),
  clothingCheckout: {
    id: "clothingCheckout",
    label: "계산대",
    // 손님 자리에서 계산대(점원 자리) 쪽을 본다
    faceTo: { x: CLOTHING_NODES.checkoutNpc.x, z: CLOTHING_NODES.checkoutNpc.z },
    approach: [{ x: CLOTHING_NODES.checkoutInteract.x, z: CLOTHING_NODES.checkoutInteract.z }],
    ...CLOTHING_CHECKOUT_PROMPT,
    enterMessage: ""
  },
  clothingFitting2: fittingMark("clothingFitting2", 2),
  clothingDown: {
    id: "clothingDown",
    label: "1층",
    // 계단 위에서 계단(+z) 쪽을 본다
    faceTo: { x: CLOTHING_NODES.stairsDown.x, z: CLOTHING_NODES.stairsDown.z + 1 },
    approach: [{ x: CLOTHING_NODES.stairsDown.x, z: CLOTHING_NODES.stairsDown.z }],
    prompt: "1층으로 내려갈까?",
    buttonLabel: "내려가기",
    enterMessage: ""
  }
};

/** 옷장 말풍선(로그인했는지에 따라). 로그인하면 대사 없이 '들어가기' 버튼만(2026-11-13 사용자 결정), 손님은 버튼 없이 안내만 한다. */
export const CLOSET_PROMPT = { prompt: "", buttonLabel: "들어가기" } as const;
export const CLOSET_GUEST_PROMPT = { prompt: "로그인하면 라룹이 옷을\n갈아입힐 수 있어", buttonLabel: "" } as const;

/** 지금 배치의 옷장 장소(배치 순서). 배치를 바꾸면(applyLobbyLayout) 다시 만든다. */
export const closetMarks = new Map<ClosetPlaceId, MarkInfo<ClosetPlaceId>>();
let closetSignedIn = true;

/** 옷장 말풍선을 로그인한 사용자용으로 할지(손님이면 false). 홈이 로그인 상태가 바뀔 때 알린다. */
export function setClosetSignedIn(signedIn: boolean): void {
  closetSignedIn = signedIn;
  // 옷집·가구점 계산대도 로그인했는지에 따라 안내가 다르다(가구점 진열대 말풍선은 그릴 때 closetSignedIn을 본다)
  Object.assign(CLOTHING_MARKS.clothingCheckout, signedIn ? CLOTHING_CHECKOUT_PROMPT : CLOTHING_CHECKOUT_GUEST_PROMPT);
  Object.assign(SHOP_MARKS.shopCounter, signedIn ? SHOP_CHECKOUT_PROMPT : SHOP_GREET_PROMPT);
  for (const mark of closetMarks.values()) Object.assign(mark, signedIn ? CLOSET_PROMPT : CLOSET_GUEST_PROMPT);
}

/** 옷장 말풍선이 로그인한 사용자용인지(setClosetSignedIn으로 바꾼다). */
export function isClosetSignedIn(): boolean {
  return closetSignedIn;
}

/** 이름표·누르기·서는 자리를 아직 모르는(배치에 없는) 옷장 장소에 쓰는 빈 정보. */
const MISSING_CLOSET: MarkInfo<ClosetPlaceId> = {
  id: "closet:",
  label: "옷장",
  faceTo: { x: 0, z: 0 },
  approach: [],
  ...CLOSET_PROMPT,
  enterMessage: ""
};

/** 장소 안내 말풍선이 있는 장소인지(대사나 버튼 중 하나라도 있으면). */
export function hasPlaceBubble(id: PlaceId): boolean {
  const info = markInfo(id);
  return info.prompt !== "" || info.buttonLabel !== "";
}

/** 장소 하나의 정보(방·마을 어느 쪽이든). */
export function markInfo(id: PlaceId): MarkInfo<PlaceId> {
  if (isClosetPlaceId(id)) return closetMarks.get(id) ?? MISSING_CLOSET;
  const residentMark = RESIDENT_MARKS.get(id as ResidentPlace);
  if (residentMark) return residentMark;
  if (id in SHOP_MARKS) return SHOP_MARKS[id as ShopPlaceId];
  if (id in CLOTHING_MARKS) return CLOTHING_MARKS[id as ClothingPlaceId];
  if (id in villageMarks) {
    return villageMarks[id as VillagePlaceId];
  }
  return MARKS[id as MarkId];
}

/** 방의 장소(옷장은 뺀 고정 장소). */
export const ROOM_MARK_IDS: readonly MarkId[] = ["board", "window", "desk", "door", "bookcase"];

let roomPlaces: readonly PlaceId[] = ROOM_MARK_IDS;

/** 방의 장소: 고정 장소 다섯과 지금 배치의 옷장들. 배치가 바뀔 때만 새 목록이 된다. */
export function roomPlaceIds(): readonly PlaceId[] {
  return roomPlaces;
}
/** 방의 장소를 지금 배치의 것으로 바꾼다(applyLobbyLayout만 부른다). */
export function setRoomPlaceIds(ids: readonly PlaceId[]): void {
  roomPlaces = ids;
}
/** 마을의 장소. */
export const VILLAGE_MARK_IDS: readonly PlaceId[] = Object.keys(VILLAGE_PLACES) as VillagePlaceId[];
/** 가구점 실내의 장소. */
export const SHOP_MARK_IDS: readonly PlaceId[] = SHOP_PLACE_IDS;

/** 도착한 방 가구와 짝이 되는 메뉴만 강조한다. 이웃과의 대화는 별도 콜백으로 연다. */
export const MENU_FOR_MARK: Partial<Record<PlaceId, "question" | "diary" | "thought" | "records">> = {
  board: "question",
  desk: "diary",
  window: "thought",
  bookcase: "records"
};
