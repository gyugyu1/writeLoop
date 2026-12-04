import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MutableRefObject } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View, useAnimatedValue, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { afterNextPaint, LobbyStartupReady, RoomLaunchCover } from "@/components/launch-loading";
import MapIrisTransition, { IRIS_LOADER_DELAY_MS, travelLoadingTextOf, useIrisController } from "@/components/lobby3d/map-iris-transition";
import HangingSignRow, { type HangingSignItem } from "@/components/lobby-hud/hanging-sign-row";
import HudRoundButton, { HUD_ROUND_SLOT_HEIGHT, HUD_ROUND_WIDTH } from "@/components/lobby-hud/hud-round-button";
import { HudMenuBackdrop, HudMenuHeading, HudMenuPanel, HudMenuRow, HudMenuSeparator, HudMenuSwitchRow } from "@/components/lobby-hud/hud-menu";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import BalancePill from "@/components/lobby-hud/balance-pill";
import StreakHero, { STREAK_HERO_HEIGHT, streakHeroHeight } from "@/components/lobby-hud/streak-hero";
import { formatBalance, lobbyTopRowLayout } from "@/lib/lobby-top-row";
import { useHudIdleMotion, useReduceMotion } from "@/components/lobby-hud/use-hud-motion";
import { buildStreakHero, type StreakStatusInput } from "@/lib/streak-hero";
import { setSoundSetting, useSoundSettings } from "@/lib/audio/sound-settings";
import { fontFamilyFor } from "@/theme/fonts";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";
import { colors, minTouch, type } from "@/theme/loop-card";
import Lobby3dCanvas, {
  type Lobby3dCanvasProps,
  type LobbyCanvasEdit,
  type LobbyPointerPhase,
  type LobbyProjection,
  type ToonSettings
} from "@/components/lobby3d/lobby3d-canvas";
import type { VillagePreparation } from "./lobby3d-village";
import SimpleSlider from "@/components/lobby3d/simple-slider";
import {
  LobbySim,
  MARKS,
  MENU_FOR_MARK,
  ROOM_MARK_IDS,
  SHOP_MARK_IDS,
  VILLAGE_MARK_IDS,
  applyArea,
  applyVillageData,
  clothingFloorOf,
  hasPlaceBubble,
  isClosetPlaceId,
  roomPlaceIds,
  setClosetSignedIn,
  markInfo,
  NPC_FAREWELL_MS,
  VIEW_WIDTH_DEFAULT,
  VIEW_WIDTH_MAX,
  VIEW_WIDTH_MIN,
  activeLobbyLayout,
  applyLobbyLayout,
  clampViewWidth,
  roomFitViewWidth,
  type ActionType,
  type LobbySnapshot,
  type LobbyArea,
  type MarkId,
  type PlaceId,
  type PointerHit
} from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA, type VillageData } from "@/lib/lobby3d/village";
import {
  CLOTHING_FITTING_ROOMS,
  CLOTHING_NODES,
  CLOTHING_PLACE_IDS,
  clothingFittingFloorOf,
  setClothingCurtainClosed,
  type ClothingFloor
} from "@/lib/lobby3d/clothing-shop";
import {
  SHOP_NODES,
  SHOP_SLOTS,
  SHOP_SPAWN_HEADING,
  addSlotToFurnitureCart,
  beginShopLoad,
  furnitureCart,
  invalidateShopLoads,
  isLatestShopLoad,
  isShopStockFromServer,
  shopOwnerGeneration,
  removeFromFurnitureCart,
  resetShopDisplay,
  setShopSlotVacant,
  setShopStock,
  shopSlotIndex,
  shopVacancy,
  subscribeFurnitureCart,
  subscribeShopVacancy
} from "@/lib/lobby3d/shop";
import { retryShopFiles } from "@/lib/lobby3d/shop-files";
import { npcBubbleLift, npcBubbleOffset } from "@/lib/lobby3d/npc-bubble-layout";
import { PetSim, type PetButtonKind, type PetLeader } from "@/lib/lobby3d/pet";
import { petLine } from "@/lib/lobby3d/pet-lines";
import type { LearningStatus } from "@/lib/lobby3d/lobby-greeting";
import type { MirrorShop } from "@/components/appearance/mirror-sheet";
import ShopBounce from "./shop-bounce";
import FurnitureCartSheet from "@/components/lobby3d/furniture-cart-sheet";
import ClothingProductSheet, { ClothingItemImage, clothingCatalogPrice } from "@/components/lobby3d/clothing-product-sheet";
import ClothingFittingSheet, { fittingItemId, outfitPieces, ownsWearable } from "@/components/lobby3d/clothing-fitting-sheet";
import ClothingCartSheet from "@/components/lobby3d/clothing-cart-sheet";
import {
  CLOTHING_PRODUCTS,
  clothingCart,
  clothingDisplayed,
  clothingPriceText,
  clothingInteractDistance,
  clothingProduct,
  addToClothingCart,
  clearClothingCart,
  setClothingDisplayed,
  subscribeClothingCart,
  subscribeClothingDisplay
} from "@/lib/lobby3d/clothing-stock";
import { DEFAULT_APPEARANCE, usePlayerAppearance } from "@/lib/lobby3d/appearance";
import { formatShopLine, shopChatterLine, shopNpcName, shopNpcOf, type ShopChatterProgress, type ShopChatterState } from "@/lib/lobby3d/shop-chatter";
import { DEFAULT_LOOK, EXTRA_WEAR_SLOTS, NO_LOOK, NO_WEAR, WEAR_SLOTS, itemsInSlot, shownLook, wearOfLook, wearableSlotOf, type WearLook, type WearState } from "@/lib/lobby3d/wear";
import type { FurnitureShop, WardrobeSlot } from "@/lib/types";
import { DAY_PHASES, daylightAt, phasePresetHours, type DayPhase } from "@/lib/lobby3d/daylight";
import { WEATHER_CONDITIONS, type WeatherCondition } from "@/lib/lobby3d/weather";
import { useVillageWeather } from "@/lib/lobby3d/use-village-weather";
import { requestLightningFlash, useLightningFlash } from "@/lib/lobby3d/weather-events";
import { LobbyEditor } from "@/lib/lobby3d/lobby-edit";
import { catalogItem, useItemCatalog } from "@/lib/item-catalog-store";
import { useItemFiles } from "@/lib/item-files";
import { furnitureType } from "@/lib/lobby3d/furniture-catalog";
import { furnitureIcon } from "@/lib/lobby3d/furniture-icons";
import { sameLobbyLayout, storedItems, withFixedPlacements, type LobbyLayout, type StoredItem } from "@/lib/lobby3d/lobby-layout";
import { useLobbyClock, type ClockOverride } from "@/lib/lobby3d/use-lobby-clock";
import { loadLobbyViewWidth, resetLobbyViewWidth, saveLobbyViewWidth } from "@/lib/lobby3d/view-storage";
import { playSfx, releaseSfx, travelSfx } from "@/lib/audio/sfx";
import { scheduleVillageThunder, setVillageBgmArea, setVillageBgmWeather } from "@/lib/audio/village-bgm";
import { RESIDENT_INTERIORS, MIRROR_ROOMS, isResidentInterior, isMirrorRoom, type ResidentReaction } from "@/lib/lobby3d/resident-interiors";
import { NEIGHBOR_HOUSES, isNeighborHouse, type NeighborId, type NeighborReaction } from "@/lib/lobby3d/neighbor-house";

// 3D 로비(라이트루프의 방). 3D 그리기(Lobby3dCanvas) 위에 말풍선·이름표·메뉴·설정을 겹친다.
// 홈은 시험판 없이 쓰고(devPanel=false), 개발 진입 화면(/dev/lobby-3d)은 시험판을 켠 기본값 그대로 쓴다.

const ACCENT = "#E36A00";
const LINE = "#3D1B0F";
const VILLAGE_GUIDE_KEY = "writeloop.village-guide.v1";
const VILLAGE_GUIDE = "가고 싶은 곳을 누르면 그곳으로 걸어가요.";
const TOAST_MS = 1800;
/** 꾸미기 '완료' 뒤 로딩 표시를 늦어도 이만큼 뒤에는 내린다. */
const RETURN_SETTLE_LIMIT_MS = 1500;
const SCENE_RETRY_DELAY_MS = 15000;

export const ACTION_LABELS: Record<ActionType, string> = {
  wave: "손 흔들기",
  jump: "신나게 점프",
  hop: "깡충깡충",
  point: "가리키기",
  spin: "한 바퀴",
  look: "두리번",
  poke: "눌렀을 때 반응"
};
const TEST_ACTIONS: ActionType[] = ["wave", "jump", "hop", "point", "spin", "look"];
/** 방·마을·가구점·옷집의 장소 모두(이름표·말풍선 자리를 미리 만들어 둔다). */
const ALL_PLACE_IDS: readonly PlaceId[] = [...ROOM_MARK_IDS, ...VILLAGE_MARK_IDS, ...SHOP_MARK_IDS, ...CLOTHING_PLACE_IDS[1], ...CLOTHING_PLACE_IDS[2],
  ...Object.values(RESIDENT_INTERIORS).flatMap((h) => h.placeIds)];
function reportVillageLoad(preparation: VillagePreparation) {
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
  if (isNeighborHouse(area)) return `${villageData.places[area].label}을 준비하고 있어요`;
  if (area === "village") return "마을을 준비하고 있어요";
  if (area === "shop") return "가구점을 준비하고 있어요";
  if (area === "clothing1" || area === "clothing2") return "옷집을 준비하고 있어요";
  return "방을 준비하고 있어요";
}
const VILLAGE_LOADING = travelLoadingTextOf("village");
/** 가구점에서 산 뒤 아서의 말. */
const SHOPKEEPER_THANKS = "고마워! 예쁘게 꾸며 보렴.";
/** 마을·가구점 모델을 이만큼 넘게 기다릴 때만 "…중"을 보인다(이미 읽었으면 바로 떠서 보이지 않는다. 조리개가 닫힌 뒤 0.2초라 누른 뒤 약 0.44초). */
const VILLAGE_LOADING_DELAY_MS = IRIS_LOADER_DELAY_MS;
const VILLAGE_FAILED = "마을을 불러오지 못했어요. 잠시 뒤 다시 나가 주세요";
const SHOP_FAILED = "가구점을 불러오지 못했어요";
const CLOTHING_FAILED = "옷집에 들어가지 못했어요";
/** 옷집 층을 옮기지 못했을 때(가려던 층마다). */
const CLOTHING_FLOOR_FAILED: Record<ClothingFloor, string> = { 1: "1층으로 가지 못했어요", 2: "2층으로 가지 못했어요" };

/** 진열대 앞 상호작용 칸이 뜨는 거리: 진열 상품의 서는 자리에서 이만큼 안(m). */
const INTERACT_RADIUS = 0.9;

/** 옷집 상품 이름표의 폭(px). */
const PRODUCT_LABEL_WIDTH = 180;
/** 이름표 자리가 화면 가장자리에서 이만큼(픽셀) 넘게 벗어나면 네이티브 값을 바꾸지 않는다(이름표 위 말풍선이 화면에 걸칠 여유 포함). */
const OVERLAY_OFFSCREEN_MARGIN = 240;

/** 옷집 상품 이름표 글: "이름 · 80룹"(미등록 "판매 준비 중", 가진 옷 "가진 옷", 가격을 아직 모르면 이름만). */
function productLabelText(id: string, owned: ReadonlySet<string>): string {
  const product = clothingProduct(id);
  if (!product) return "";
  const price = clothingCatalogPrice(id);
  const text = clothingPriceText(product, price, Boolean(product.catalogId && owned.has(product.catalogId)));
  return text ? `${product.name} · ${text}` : product.name;
}

/** 시험판의 구역 버튼. */
/** 가구점은 마을 이름표 "가구점"과 헷갈리지 않게 "가구점 실내"로 쓴다. */
const AREA_LABELS: Record<LobbyArea, string> = { room: "방", village: "마을", shop: "가구점 실내", clothing1: "옷집 실내", clothing2: "옷집 실내 2층", oliverHouse: "올리버 집 실내", hazelHouse: "헤이즐 집 실내", hairSalon: "미용실 실내", makeupShop: "메이크업 숍 실내" };
/** 시험판 구역 버튼(옷집은 1층으로 들어간다. 마을 이름표 "옷집"과 헷갈리지 않게 "옷집 실내"로 쓴다). */
const DEV_AREAS: readonly LobbyArea[] = ["room", "village", "shop", "clothing1", "oliverHouse", "hazelHouse", "hairSalon", "makeupShop"];

/** 그 구역의 장소들(방은 지금 배치의 옷장 포함). */
function placesOf(area: LobbyArea): readonly PlaceId[] {
  if (isResidentInterior(area)) return RESIDENT_INTERIORS[area].labelIds;
  if (area === "shop") return SHOP_MARK_IDS;
  const floor = clothingFloorOf(area);
  if (floor) return CLOTHING_PLACE_IDS[floor];
  return area === "village" ? VILLAGE_MARK_IDS : roomPlaceIds();
}

/** 장소마다 만들어 두는 값. 고정 장소는 처음에 만들고, 옷장 장소는 처음 쓸 때 만든다(옷장은 배치에 따라 늘고 준다). */
function placeValues<T>(make: () => T): Record<PlaceId, T> {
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
function isRoomMark(id: PlaceId): id is MarkId {
  return (ROOM_MARK_IDS as readonly PlaceId[]).includes(id);
}

/** 편집 모드('꾸미기')의 안내와 짧은 알림. */
const EDIT_GUIDE = "가구를 눌러 고르고, 끌어서 옮겨요";
const EDIT_RED_FIRST = "빨간 가구부터 옮겨 주세요";
const EDIT_RED_FINISH = "빨간 가구를 놓을 수 있는 자리로 옮기거나 돌려 주세요";
const EDIT_SAVE_FAILED = "배치를 저장하지 못했어요. 다시 눌러 주세요";
const EDIT_CANNOT_PLACE = "여기에는 놓을 수 없어요. 원래 자리로 돌려놓았어요";
const EDIT_CANNOT_MOVE_HERE = "여기에는 둘 수 없어요";
const EDIT_FIXED = "창문은 옮길 수 없어요";
const EDIT_NO_ROOM = "놓을 자리가 없어요. 가구를 옮기거나 치운 뒤 다시 꺼내 주세요";
const STORAGE_EMPTY = "보관함이 비었어요";

/** 편집 모드에서 그릴 것과 '완료'를 누를 수 있는지, '치우기' 버튼을 띄울지, 보관함에 든 가구(치운 순서). */
interface EditView extends LobbyCanvasEdit {
  canFinish: boolean;
  storable: string | null;
  stored: StoredItem[];
}

/** 보관함 줄 머리의 돌리기·치우기 아이콘 버튼 크기. */
const TRAY_ACTION_SIZE = 44;

/** 로비 할 일. records는 아래 팻말에는 없고 책장 장소(학습 기록 책장)의 말풍선 버튼이 쓴다. */
export type LobbyMenuId = "question" | "diary" | "thought" | "records";

type SignMenuId = Exclude<LobbyMenuId, "records">;

/** 아래 할 일 팻말 셋(같은 크기). 질문에 답하기만 주황 팻말이다. */
const MENU: readonly HangingSignItem<SignMenuId>[] = [
  { id: "question", label: "질문에 답하기", primary: true, icon: { ios: "questionmark.bubble", android: "contact_support", web: "contact_support" } },
  { id: "diary", label: "영어일기", icon: { ios: "book.closed", android: "menu_book", web: "menu_book" } },
  { id: "thought", label: "지금 생각나는 대로", icon: { ios: "cloud", android: "cloud", web: "cloud" } }
];

/** 오른쪽 세로줄 둥근 버튼이 여는 메뉴. */
type HudMenuId = "profile" | "decorate" | "options";

/** 내정보 메뉴 한 줄(홈이 정한다: 작문 기록·내 계정(손님이면 로그인)·의견 보내기·이용 안내). */
export interface LobbyProfileMenuItem {
  key: string;
  label: string;
  icon: HangingSignItem<string>["icon"];
  onPress: () => void;
}

const HUD_ICONS = {
  profile: { ios: "person.fill", android: "person", web: "person" },
  decorate: { ios: "house.fill", android: "home", web: "home" },
  options: { ios: "gearshape.fill", android: "settings", web: "settings" },
  mailbox: { ios: "envelope.fill", android: "mail", web: "mail" },
  brush: { ios: "paintbrush.fill", android: "brush", web: "brush" },
  bag: { ios: "bag.fill", android: "shopping_bag", web: "shopping_bag" },
  camera: { ios: "camera.fill", android: "photo_camera", web: "photo_camera" },
  music: { ios: "music.note", android: "music_note", web: "music_note" },
  sfx: { ios: "speaker.wave.2.fill", android: "volume_up", web: "volume_up" }
} as const satisfies Record<string, HangingSignItem<string>["icon"]>;
/** 둥근 버튼 줄: 화면 오른쪽 여백, 버튼 사이 간격, 메뉴 판 폭. */
const HUD_COLUMN_RIGHT = 12;
const HUD_COLUMN_GAP = 12;
const HUD_MENU_WIDTH = 228;
/** 메뉴 판 오른쪽 끝: 둥근 버튼 줄 왼쪽에서 꼬리만큼 띄운다. */
const HUD_MENU_RIGHT = HUD_COLUMN_RIGHT + HUD_ROUND_WIDTH + 6 + 12;
/** 연속 칩 아래 둥근 버튼 줄까지 띄우는 높이(칩 아래 말풍선 자리). */
const HUD_BELOW_HERO = 14;

interface ViewState {
  bubbleText: string;
  bubbleButton: string | null;
  place: PlaceId | null;
  idleBubble: boolean;
  /** 가구점 아서의 말풍선 글(없으면 빈 글). */
  npcText: string;
  /** 라룹이 펫의 말풍선 글(없으면 빈 글)과 버튼. */
  petText: string;
  petButton: { label: string; kind: PetButtonKind } | null;
}

/** 홈의 카툰 명암(3단)과 외곽선(1배). 시험판에서만 바꿀 수 있다. */
const HOME_TOON: ToonSettings = { steps: 3, outline: 1 };

const EMPTY_HIT: PointerHit = { point: null, mark: null, onCharacter: false };

/** 시각(0~24시)을 "7:15"처럼 쓴다. */
/** 시험판 하루의 때(8단계) 단추 이름 */
const DAY_PHASE_LABEL: Record<DayPhase, string> = {
  predawn: "깊은새벽",
  dawn: "여명",
  morning: "아침",
  day: "한낮",
  golden_hour: "골든아워",
  sunset: "석양",
  dusk: "어스름",
  night: "밤"
};

/** 시험판 날씨 단추 이름 */
const WEATHER_LABEL: Record<WeatherCondition, string> = {
  CLEAR: "맑음",
  PARTLY_CLOUDY: "구름 많음",
  OVERCAST: "흐림",
  FOG: "안개",
  RAIN: "비",
  THUNDERSTORM: "폭우·천둥",
  SNOW: "눈"
};

function clockText(hours: number) {
  const whole = Math.floor(hours);
  const minutes = Math.round((hours - whole) * 60);
  return `${whole}:${String(minutes).padStart(2, "0")}`;
}

function sameView(a: ViewState, b: ViewState) {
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

/** 값 하나를 갖고, 바뀌면 구독한 부분만 다시 그리게 알리는 작은 저장소(화면 상태로 두면 화면 전체가 다시 그려진다). */
interface Store<T> {
  get(): T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}

function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

interface CameraDistance {
  viewWidth: number;
  /** 꾸미기에 들어갈 때 방이 가로로 다 보이게 잠시 물러난 거리. */
  editViewWidth: number | null;
}

function CameraDistanceControls({ store, onClose }: { store: Store<CameraDistance>; onClose?: () => void }) {
  const { viewWidth } = useStore(store);
  // 슬라이더는 왼쪽이 멀리(넓게 보임), 오른쪽이 가까이다.
  const closeness = VIEW_WIDTH_MAX + VIEW_WIDTH_MIN - viewWidth;
  const percent = Math.round(((closeness - VIEW_WIDTH_MIN) / (VIEW_WIDTH_MAX - VIEW_WIDTH_MIN)) * 100);
  const valueText = `${percent}%`;
  const applyWidth = (next: number) => {
    const current = store.get();
    if (next !== current.viewWidth || current.editViewWidth !== null) {
      store.set({ viewWidth: next, editViewWidth: null });
    }
  };
  const changeDistance = (value: number) => {
    const next = clampViewWidth(VIEW_WIDTH_MAX + VIEW_WIDTH_MIN - value);
    applyWidth(next);
    void saveLobbyViewWidth(next);
  };
  const resetDistance = () => {
    applyWidth(VIEW_WIDTH_DEFAULT);
    void resetLobbyViewWidth();
  };
  const slider = (
    <SimpleSlider
      testID="lobby3d-zoom-slider"
      label="카메라 거리"
      value={closeness}
      min={VIEW_WIDTH_MIN}
      max={VIEW_WIDTH_MAX}
      step={0.1}
      valueText={valueText}
      onChange={changeDistance}
    />
  );

  return onClose ? (
    <>
      <View style={styles.rowBetween}>
        <Text style={styles.popTitle}>카메라 거리</Text>
        <Text style={styles.popValue}>{valueText}</Text>
      </View>
      {slider}
      <View style={styles.rowBetween}>
        <Text style={styles.smallMuted}>멀리</Text>
        <Text style={styles.smallMuted}>가까이</Text>
      </View>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={[styles.popButton, styles.popGhost]} onPress={resetDistance}>
          <Text style={styles.popGhostText}>기본값</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={[styles.popButton, styles.popSolid]} onPress={onClose}>
          <Text style={styles.popSolidText}>닫기</Text>
        </Pressable>
      </View>
    </>
  ) : (
    <>
      <HudMenuHeading icon={HUD_ICONS.camera} label="카메라 거리" value={valueText} />
      <View style={styles.hudSlider}>
        {slider}
        <View style={styles.rowBetween}>
          <Text style={styles.smallMuted}>멀리</Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={resetDistance}>
            <Text style={styles.hudResetText}>기본값</Text>
          </Pressable>
          <Text style={styles.smallMuted}>가까이</Text>
        </View>
      </View>
    </>
  );
}

function PlaceBubbleMotion({ active, reduceMotion, children }: {
  active: boolean; reduceMotion: boolean; children: React.ReactNode;
}) {
  // 방이 준비되기 전에 이미 도착했다면, 덮개가 걷힐 때 해당 안내도 제자리에 보인다.
  const progress = useAnimatedValue(active ? 1 : 0);
  const previous = useRef(active);
  useLayoutEffect(() => {
    const target = active ? 1 : 0;
    const changed = active !== previous.current;
    previous.current = active;
    if (!changed || reduceMotion) {
      progress.setValue(target);
      return;
    }
    const animation = Animated.timing(progress, { toValue: target, duration: 180, useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [active, reduceMotion, progress]);
  return (
    <Animated.View pointerEvents="box-none" style={[styles.bubbleMotion, !reduceMotion && { transform: fadeSlide(progress).transform }]}>
      {children}
    </Animated.View>
  );
}

interface LobbyBubblesProps {
  viewStore: Store<ViewState>;
  /** 말풍선 자리가 멈출 때마다 늘어나는 수. 바뀌면 말풍선 묶음을 다시 그려 버튼을 누르는 자리를 실제 자리와 맞춘다. */
  settleStore: Store<number>;
  area: LobbyArea;
  hidden: boolean;
  reduceMotion: boolean;
  sim: LobbySim;
  bubbleLeft: Animated.Value;
  bubbleTop: Animated.Value;
  bubbleOpacity: Animated.Value;
  placeOpacity: Record<PlaceId, Animated.Value>;
  renderedLine: MutableRefObject<string>;
  applyOverlay: (snap: LobbySnapshot) => void;
  idleButton: { label: string; onPress: () => void } | null;
  onPlaceButton: (id: PlaceId) => void;
  /** 가구점 아서 이름표 화면 자리(아서 말풍선을 그 위에 띄운다). */
  npcAnchor: { left: Animated.Value; top: Animated.Value };
  /** 화면 위 안전 영역 높이(올린 NPC 말풍선이 이 밑으로 나가지 않게 한다). */
  topInset: number;
  /** 라룹이 펫 머리 위 화면 자리와 보임(펫이 숨으면 0). */
  petAnchor: { left: Animated.Value; top: Animated.Value; shown: Animated.Value };
  /** 펫 말풍선 버튼을 눌렀을 때. */
  onPetButton: (kind: PetButtonKind) => void;
}

/**
 * 장소 안내 말풍선(장소마다 미리 만들어 두고 지금 장소의 것만 네이티브 쪽 투명도로 보인다)과 인사·짧은 말 말풍선.
 * 말풍선 상태(viewStore)를 구독해 이 부분만 다시 그린다. 자리·투명도는 로비 화면이 프레임마다 네이티브 값으로 옮긴다.
 */
const LobbyBubbles = memo(function LobbyBubbles({
  viewStore,
  settleStore,
  area,
  hidden,
  reduceMotion,
  sim,
  bubbleLeft,
  bubbleTop,
  bubbleOpacity,
  placeOpacity,
  renderedLine,
  applyOverlay,
  idleButton,
  onPlaceButton,
  npcAnchor,
  topInset,
  petAnchor,
  onPetButton
}: LobbyBubblesProps) {
  const view = useStore(viewStore);
  useStore(settleStore);
  // 말풍선 높이(재어 본 값). 꼬리 끝이 머리 위 점에 오도록 이만큼 올린다.
  const [bubbleHeight, setBubbleHeight] = useState(60);
  const [npcHeight, setNpcHeight] = useState(48);
  const [petHeight, setPetHeight] = useState(80);
  // 재지 않은 장소(처음 보이는 옷장)는 80으로 본다
  const [placeHeights, setPlaceHeights] = useState<Partial<Record<PlaceId, number>>>(
    () => Object.fromEntries(ALL_PLACE_IDS.map((id) => [id, 80])) as Record<PlaceId, number>
  );
  // 장소 안내가 아닌 말(인사·짧은 말). 장소 안내는 아래에서 장소마다 미리 만든 말풍선이 보인다.
  const lineText = view.place === null ? view.bubbleText : "";
  const line = useOverlayTransition(lineText || null, reduceMotion || hidden);
  const npc = useOverlayTransition(view.npcText || null, reduceMotion);
  // 상점 NPC·이웃의 말풍선이 새로 뜨면 작은 '뽁' 소리를 낸다(연달아 뜨는 말은 sfx.ts의 쿨다운이 겹침을 막는다)
  useEffect(() => {
    if (view.npcText && !hidden) playSfx("npcBubble");
  }, [view.npcText, hidden]);
  const pet = useOverlayTransition(view.petText || null, reduceMotion);
  const showIdleButton = Boolean(idleButton) && view.idleBubble;
  // 계산대·점원 앞에서 장소 말풍선("계산하기" 등)이 함께 보이면 NPC 말풍선을 그 높이 + 여백만큼 올려 겹치지 않게 한다.
  // 올린 자리는 화면 위 안전 영역 밑으로 막는다(npcBubbleTop과 같은 계산을 네이티브 값 위에서 한다).
  const placeShownHeight = view.place !== null && hasPlaceBubble(view.place) ? placeHeights[view.place] ?? 80 : null;
  const npcOffset = npcBubbleOffset(npcHeight, npcBubbleLift(placeShownHeight !== null, placeShownHeight ?? 0));
  const npcTopClamped = useMemo(
    () =>
      npcAnchor.top.interpolate({
        inputRange: [topInset - npcOffset, topInset - npcOffset + 1],
        outputRange: [topInset, topInset + 1],
        extrapolateLeft: "clamp"
      }),
    [npcAnchor.top, npcOffset, topInset]
  );
  // 그린 뒤 그린 글을 적어 두고 보임을 다시 맞춘다(프레임을 기다리지 않게)
  useLayoutEffect(() => {
    renderedLine.current = lineText;
    applyOverlay(sim.snapshot(Date.now()));
  });
  return (
    <>
      {/* 대사도 버튼도 없는 장소는 말풍선이 없다. 대사가 없는 장소(옷장)는 버튼만 있는 말풍선이다 */}
      {hidden ? null : placesOf(area).filter((id) => hasPlaceBubble(id)).map((id) => {
        const active = view.place === id;
        return (
          <Animated.View
            key={`place-${id}`}
            // 닫힘 전환 중인 말풍선도 누르기와 화면 읽기에서 바로 뺀다
            pointerEvents={active ? "box-none" : "none"}
            accessibilityElementsHidden={!active}
            importantForAccessibility={active ? "auto" : "no-hide-descendants"}
            onLayout={(e) => {
              const h = Math.round(e.nativeEvent.layout.height);
              if (h > 0 && h !== (placeHeights[id] ?? 80)) setPlaceHeights((prev) => ({ ...prev, [id]: h }));
            }}
            style={[
              styles.bubbleWrap,
              {
                opacity: placeOpacity[id],
                transform: [{ translateX: bubbleLeft }, { translateY: bubbleTop }, { translateY: -(placeHeights[id] ?? 80) - 12 }]
              }
            ]}
          >
            <PlaceBubbleMotion active={active} reduceMotion={reduceMotion}>
              <View style={styles.bubble} pointerEvents="box-none">
                {markInfo(id).prompt ? (
                  <View pointerEvents="none">
                    <Text style={styles.bubbleText}>{markInfo(id).prompt}</Text>
                  </View>
                ) : null}
                {markInfo(id).buttonLabel ? (
                <Pressable
                  accessibilityRole="button"
                  style={styles.bubbleButton}
                  onPress={() => onPlaceButton(id)}
                >
                  <Text style={styles.bubbleButtonText}>{markInfo(id).buttonLabel}</Text>
                </Pressable>
                ) : null}
              </View>
              <View style={styles.bubbleTail} pointerEvents="none" />
            </PlaceBubbleMotion>
          </Animated.View>
        );
      })}

      {line.shown && !hidden ? (
        <Animated.View
          pointerEvents={lineText ? "box-none" : "none"}
          accessibilityElementsHidden={!lineText}
          importantForAccessibility={lineText ? "auto" : "no-hide-descendants"}
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== bubbleHeight) setBubbleHeight(h);
          }}
          style={[
            styles.bubbleWrap,
            {
              opacity: bubbleOpacity,
              transform: [{ translateX: bubbleLeft }, { translateY: bubbleTop }, { translateY: -bubbleHeight - 12 }]
            }
          ]}
        >
          <Animated.View pointerEvents="box-none" style={[styles.bubbleMotion, fadeSlide(line.progress)]}>
            {/* 글 부분은 누르기를 받지 않고(뒤의 방이 받는다) 버튼만 누를 수 있다 */}
            <View style={styles.bubble} pointerEvents="box-none">
              <View pointerEvents="none">
                <Text style={styles.bubbleText}>{line.shown}</Text>
              </View>
              {showIdleButton && idleButton ? (
                <Pressable
                  accessibilityRole="button"
                  style={styles.bubbleButton}
                  onPress={() => {
                    // 누른 순간 인사 말풍선을 보이는 중일 때만 누른다(걷기 시작해 숨었는데 아직 다시 그리기 전이면 누르지 않은 것으로 본다)
                    if (sim.snapshot(Date.now()).idleBubble) idleButton.onPress();
                  }}
                >
                  <Text style={styles.bubbleButtonText}>{idleButton.label}</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.bubbleTail} pointerEvents="none" />
          </Animated.View>
        </Animated.View>
      ) : null}

      {/* 가구점 아서의 인사 말풍선: 아서 이름표 바로 위(이름표 상자 위 끝에서 꼬리가 닿는다) */}
      {npc.shown && !hidden ? (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden={!view.npcText}
          importantForAccessibility={view.npcText ? "auto" : "no-hide-descendants"}
          accessibilityLiveRegion="polite"
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== npcHeight) setNpcHeight(h);
          }}
          style={[
            styles.bubbleWrap,
            {
              transform: [{ translateX: npcAnchor.left }, { translateY: npcTopClamped }, { translateX: -BUBBLE_WIDTH / 2 }]
            }
          ]}
        >
          <Animated.View pointerEvents="box-none" style={[styles.bubbleMotion, fadeSlide(npc.progress)]}>
            <View style={styles.bubble}>
              <Text style={styles.npcName}>{shopNpcName(shopNpcOf(area) ?? "arthur")}</Text>
              {npc.shown.split("\n").map((text, index) => (
                <Text key={index} style={index === 0 ? styles.bubbleText : styles.bubbleSub}>{text}</Text>
              ))}
            </View>
            <View style={styles.bubbleTail} />
          </Animated.View>
        </Animated.View>
      ) : null}

      {/* 라룹이 펫 말풍선: 펫 머리 위. 모양은 라룹이 말풍선(loop-card의 MascotBubble)과 같은 흰 바탕·진갈색 테두리다 */}
      {pet.shown && !hidden ? (
        <Animated.View
          testID="lobby-pet-bubble"
          pointerEvents={view.petText ? "box-none" : "none"}
          accessibilityElementsHidden={!view.petText}
          importantForAccessibility={view.petText ? "auto" : "no-hide-descendants"}
          accessibilityLiveRegion="polite"
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== petHeight) setPetHeight(h);
          }}
          style={[
            styles.bubbleWrap,
            {
              opacity: petAnchor.shown,
              transform: [
                { translateX: petAnchor.left },
                { translateY: petAnchor.top },
                { translateX: -BUBBLE_WIDTH / 2 },
                { translateY: -petHeight - 12 }
              ]
            }
          ]}
        >
          <Animated.View pointerEvents="box-none" style={[styles.bubbleMotion, fadeSlide(pet.progress)]}>
            <View style={[styles.bubble, styles.petBubble]} pointerEvents="box-none">
              <View pointerEvents="none">
                <Text style={styles.npcName}>라룹이</Text>
                <Text style={styles.bubbleText}>{pet.shown}</Text>
              </View>
              {view.petButton ? (
                <Pressable accessibilityRole="button" style={styles.bubbleButton} onPress={() => onPetButton(view.petButton!.kind)}>
                  <Text style={styles.bubbleButtonText}>{view.petButton.label}</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={[styles.bubbleTail, styles.petBubbleTail]} pointerEvents="none" />
          </Animated.View>
        </Animated.View>
      ) : null}
    </>
  );
});

/** 아래 할 일 팻말 줄. 지금 장소에 맞는 팻말을 강조한다(강조 테두리는 로비 화면이 네이티브 쪽 투명도로 바로 바꾸고, 화면 읽기의 선택 상태는 여기서 그린다). */
const LobbySigns = memo(function LobbySigns({
  viewStore,
  menuLitOpacity,
  width,
  swaying,
  onPress
}: {
  viewStore: Store<ViewState>;
  menuLitOpacity: Record<SignMenuId, Animated.Value>;
  width: number;
  swaying: boolean;
  onPress: (item: HangingSignItem<SignMenuId>) => void;
}) {
  const place = useStore(viewStore).place;
  const litMenu = place ? MENU_FOR_MARK[place] ?? null : null;
  return (
    <View style={styles.signs}>
      <HangingSignRow
        items={MENU}
        width={width}
        swaying={swaying}
        onPress={onPress}
        litOpacity={menuLitOpacity}
        litId={litMenu === "records" ? null : litMenu}
      />
    </View>
  );
});

export interface Lobby3dScreenProps {
  villageData?: VillageData;
  villageLayoutKey?: string;
  villageLayoutReady?: boolean;
  /** 시험판(동작 버튼·속도·명암·외곽선 조절). 기본은 켬(개발 화면). */
  devPanel?: boolean;
  /** 초당 프레임·동작 표시. 기본은 시험판과 같다(홈은 개발 빌드에서만 켠다). */
  showFps?: boolean;
  /** 맨 윗줄 연속 칩의 오늘 작문 상태(연속 일수·오늘 썼는지·서울 날짜). 기본은 시험판의 고정 값(1일, 오늘 씀). */
  streak?: StreakStatusInput | null;
  /** 연속 칩을 눌렀을 때(홈: 작문 기록). */
  onStreakPress?: () => void;
  /** 오른쪽 세로줄 '내정보' 메뉴의 줄. 없으면 '내정보' 버튼이 없다(개발 화면). */
  profileMenu?: readonly LobbyProfileMenuItem[];
  /** 아래 할 일 팻말을 눌렀을 때. 없으면 시험판처럼 짧은 안내만 띄운다. */
  onMenu?: (id: LobbyMenuId) => void;
  /** 장소에 도착해 말풍선 버튼을 눌렀을 때. true를 돌려주면 처리한 것이고, 아니면 장소 안내(enterMessage)를 띄운다. */
  onEnterMark?: (mark: MarkId) => boolean;
  /** 로비 인사 말풍선에 붙일 버튼(예: 이어 쓰기). 인사를 거두면 보이지 않는다. */
  idleButton?: { label: string; onPress: () => void } | null;
  /** 로비에 들어올 때의 인사. key가 바뀔 때마다 라이트루프가 이 말과 동작으로 인사한다(lobby-greeting). */
  greeting?: { line: string; action: ActionType; key: number } | null;
  /** 홈: 학습 상태. 라룹이 펫을 누르면 이 상태로 할 말(쓰기 권유·연속 칭찬·영어 팁)을 고른다. 없으면 모르는 상태의 말(쓰기 권유)이다. */
  petStatus?: LearningStatus | null;
  /** 시트를 연 동안처럼 로비 누르기를 막을 때. */
  inputBlocked?: boolean;
  /** 장소 이름표·말풍선의 화면 좌표(로비 안내가 장소를 짚을 때 쓴다). */
  onProjection?: (projection: LobbyProjection) => void;
  /** 아래 여백. 기본은 기기 아래 안전 영역(홈은 내비게이션 바가 맡아 0). */
  bottomInset?: number;
  /** 다른 화면 아래에 깔려 있는 동안 3D 그리기를 멈춘다(그 화면이 무거워지지 않게). */
  paused?: boolean;
  /** 가구 배치. 바뀌면 방에 적용하고 다시 그린다. 없으면 지금 배치(activeLobbyLayout) 그대로다(개발 화면). 편집 모드 동안은 나올 때 적용한다. */
  layout?: LobbyLayout;
  /** 처음 지을 배치가 정해졌는지(홈이 기억해 둔 배치를 읽는 동안 false). false인 동안은 3D 방을 짓지 않고 기다린다. 없으면 true다. */
  layoutReady?: boolean;
  /** 편집 모드('꾸미기')의 저장. 있으면 방에서 오른쪽 '꾸미기' 버튼(방 꾸미기)이 보인다. 저장한 배치를 돌려주고, 실패하면 던진다. */
  onSaveLayout?: (layout: LobbyLayout) => Promise<LobbyLayout>;
  /** 편집 모드에 들어가고 나올 때(홈이 아래 탭바를 숨긴다). */
  onEditingChange?: (editing: boolean) => void;
  /** 라룹 홈쇼핑을 연다. 있고 꾸미기를 쓸 수 있으면 '꾸미기' 메뉴에 '홈쇼핑'이 보인다. */
  onOpenShop?: () => void;
  /** 룹 잔액. 숫자면 '꾸미기' 메뉴의 '홈쇼핑' 아래에 "N룹 있어요"가 보이고, 옷집 계산 창이 쓴다. null이면 모른다(불러오는 중·실패). */
  shopBalance?: number | null;
  /**
   * 홈쇼핑 '바로 놓기': key가 바뀌면 꾸미기를 열고 그 가구(보관함의 itemId)를 꺼낸 채로 시작한다.
   * 홈이 주문 뒤 배치(layout)를 먼저 넘긴 다음 렌더에서 함께 바꾼다.
   */
  placeRequest?: { key: number; itemId: string; type: string } | null;
  /** 홈: 라룹이가 입은 것(서버에 저장된 입은 아이템). 개발 화면(시험판)은 이 값 대신 '착용 시험' 버튼을 쓴다. */
  wear?: WearState;
  /** 홈: 부위 일곱마다 입은 아이템 종류(⑤). 없으면 wear의 넷을 기본 아이템으로 그린다. */
  look?: WearLook | null;
  /** 옷장의 '들어가기'(홈이 꾸미기 화면을 연다). 없으면(개발 화면) 아무것도 열지 않는다. */
  onEnterCloset?: () => void;
  /** 실내 점원 또는 거울 앞에서 홈의 거울 창을 열고, 외모 저장 성공을 점원에게 알린다. */
  onOpenMirror?: (shop: MirrorShop, onApplied: () => void) => void;
  /** 주민에게 다가가 인사를 마치면 호출한다. 대화 중에는 sequence를 늘려 표정을 재생한다. */
  onOpenNpcMission?: (npcId: NeighborId) => void;
  npcReaction?: NeighborReaction;
  /** 오늘의 엽서 창 열기(홈의 우체통 버튼과 마을 올리버 집 앞 우체통이 함께 쓴다). 없으면(개발 화면·손님) 버튼도 우체통도 동작하지 않는다. */
  onOpenPostcard?: () => void;
  /** 오늘 엽서를 아직 열지 않았는지(우체통 버튼의 새 엽서 점) */
  postcardUnopened?: boolean;
  /** 상점 NPC(아서·클로이·레오·셀린)가 반응할 오늘 학습 상태. 없으면 그 반응은 건너뛴다. */
  chatterProgress?: ShopChatterProgress;
  /** 로그인했는지. 손님이면 옷장 말풍선이 로그인 안내만 하고 버튼이 없다. 주지 않으면 로그인한 것으로 본다(개발 화면). */
  signedIn?: boolean;
  /** 홈: 가진 옷(옷장의 아이템 종류). 옷집이 가진 옷을 가린다. 주지 않거나 null이면 가진 옷이 없는 것으로 본다(개발 화면 시험판은 늘 없음). */
  ownedItems?: readonly string[] | null;
  /** 홈: 옷집 피팅룸 '끝내기'에서 가진 옷으로 바꾼 착장을 옷장에 저장한다(실패하면 거부). 개발 화면은 주지 않는다(시험 착장만 바꾼다). */
  onSaveLook?: (look: WearLook) => Promise<void>;
  /** 홈: 옷집 계산대 구매(장바구니를 한 번에 서버에 주문하고 잔액·옷장을 맞춘다). 실패하면 서버 안내 글로 거부. 개발 화면은 주지 않는다. */
  onClothingOrder?: (items: { type: string; price: number }[]) => Promise<void>;
  /** 홈: 가구점 진열을 서버에서 받는다(마을에 나갈 때·가구점에 들어갈 때). 개발 화면은 주지 않는다(처음 진열을 가격 없이 보인다). */
  onFurnitureShopLoad?: () => Promise<FurnitureShop>;
  /**
   * 홈: 가구점 계산대 구매(장바구니를 한 번에 서버에 주문하고 잔액·배치를 맞춘다). 주문 뒤 진열(읽지 못했으면 null)을 돌려준다.
   * 실패하면 서버 안내 글로 거부. 개발 화면은 주지 않는다.
   */
  onFurnitureOrder?: (items: { type: string; price: number }[]) => Promise<FurnitureShop | null>;
  /**
   * 방에서 Android 뒤로 키를 누르면 종료 확인 창을 띄운다(홈: 앱 스택의 첫 화면이라 뒤로 갈 곳이 없어 기기가 앱을 닫는다).
   * 주지 않으면(개발 화면처럼 스택 위에 쌓인 화면) 방에서는 뒤로 키를 가로채지 않아 내비게이션이 뒤로 간다.
   */
  confirmExitOnBack?: boolean;
}

/** 꾸미기 보관함 줄의 가구 한 칸: 가구 모양 그림(없으면 이름 첫 글자)과 이름. 보관함은 가구 하나마다 한 칸이다. */
function FurnitureTile({ type, label, onPress }: { type: string; label?: string; onPress: () => void }) {
  // 이름은 아이템 목록의 name(목록이 바뀌면 다시 그린다). 목록에 없으면 앱 가구 목록의 이름
  useItemCatalog();
  // 아이콘을 받으면 다시 그린다(받기 전에는 이름 첫 글자 칸)
  useItemFiles();
  const name = catalogItem(type)?.name ?? furnitureType(type).name;
  const icon = furnitureIcon(type);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? name} style={styles.tile} onPress={onPress}>
      <View style={styles.tileBox}>
        {icon ? <Image source={icon} style={styles.tileImage} resizeMode="contain" /> : <Text style={styles.tileInitial}>{name.slice(0, 1)}</Text>}
      </View>
      <Text style={styles.tileName} numberOfLines={1}>
        {name}
      </Text>
    </Pressable>
  );
}

/** 개발 화면(시험판)의 연속 칩: 1일, 오늘 씀. */
const DEV_STREAK: StreakStatusInput = { completed: true, streakDays: 1 };

export default function Lobby3dScreen({
  villageData = DEFAULT_VILLAGE_DATA,
  villageLayoutKey,
  villageLayoutReady = true,
  devPanel = true,
  showFps = devPanel,
  streak = DEV_STREAK,
  onStreakPress,
  profileMenu,
  onMenu,
  onEnterMark,
  idleButton = null,
  greeting = null,
  petStatus = null,
  inputBlocked = false,
  onProjection,
  bottomInset,
  paused = false,
  layout,
  layoutReady = true,
  onSaveLayout,
  onEditingChange,
  onOpenShop,
  shopBalance = null,
  placeRequest = null,
  wear: wearProp,
  look: lookProp = null,
  onEnterCloset,
  onOpenMirror,
  onOpenNpcMission,
  npcReaction,
  onOpenPostcard,
  postcardUnopened = false,
  chatterProgress,
  signedIn = true,
  ownedItems = null,
  onSaveLook,
  onClothingOrder,
  onFurnitureShopLoad,
  onFurnitureOrder,
  confirmExitOnBack = false
}: Lobby3dScreenProps = {}) {
  // 옷장 말풍선(로그인 안내인지)은 그리기 전에 맞춘다
  setClosetSignedIn(signedIn);
  const insets = useSafeAreaInsets();
  const bottomPad = bottomInset ?? insets.bottom;
  const inputBlockedRef = useRef(inputBlocked);
  inputBlockedRef.current = inputBlocked;
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const simRef = useRef<LobbySim | null>(null);
  if (!simRef.current) {
    // 로비는 늘 방에서 시작한다(앞 로비가 마을에 있다 사라졌어도)
    applyArea("room");
    simRef.current = new LobbySim();
  }
  const sim = simRef.current;
  const sceneActive = useRef(false);
  useLayoutEffect(() => {
    sceneActive.current = true;
    applyVillageData(villageData);
    return () => {
      sceneActive.current = false;
      applyVillageData(DEFAULT_VILLAGE_DATA);
    };
  }, [villageData]);
  // 플레이어를 따라다니는 라룹이 펫(처음 프레임에 플레이어 옆에 선다)
  const petRef = useRef<PetSim | null>(null);
  if (!petRef.current) petRef.current = new PetSim();
  const pet = petRef.current;
  const petStatusRef = useRef(petStatus);
  petStatusRef.current = petStatus;
  // 펫을 누른 횟수(상태 말과 영어 팁을 번갈아 한다)
  const petTaps = useRef(0);
  // 지금 누르기가 펫에서 시작했는지
  const petDownRef = useRef(false);
  /** 펫이 따라갈 플레이어의 지금 모습. */
  const petLeader = useCallback(
    (): PetLeader => ({ x: sim.x, z: sim.z, heading: sim.heading, moving: sim.walking || sim.dragging || Math.hypot(sim.vx, sim.vz) > 0.3 }),
    [sim]
  );
  // 지금 구역(방·마을·가구점). 방의 '나가기'·마을 집의 '들어가기'·가구점의 '들어가기'·'나가기'(검게 어두워지는 전환)와
  // 개발 화면 시험판(바로 바뀜)에서 바꾼다
  const [area, setArea] = useState<LobbyArea>("room");
  const areaRef = useRef<LobbyArea>("room");
  const [mirrorReaction, setMirrorReaction] = useState<ResidentReaction>();
  const reactClerk = useCallback((npcId: "leo" | "celine", clip: ResidentReaction["clip"]) => {
    setMirrorReaction((prev) => ({ npcId, clip, sequence: (prev?.sequence ?? 0) + 1 }));
  }, []);
  const mirrorDown = useRef<PlaceId | null>(null);
  const mirrorVisit = useRef<{ mark: PlaceId; openAt?: number } | null>(null);
  const nearClerk = useRef(false);
  const neighborDown = useRef<NeighborId | null>(null);
  const visit = useRef<{ id: NeighborId; greeting: boolean } | null>(null);
  // 라룹이가 입은 것: 개발 화면 시험판은 '착용 시험' 버튼으로(서버와 상관없이), 홈은 받은 값(wear)으로
  // 시험판은 부위 일곱마다 아이템을 고른다(①의 넷 버튼은 켜면 그 부위의 첫 아이템, ⑤의 '바꾸기'는 그 부위 아이템을 차례로)
  const [testLook, setTestLook] = useState<WearLook>(DEFAULT_LOOK);
  // 가구점 진열대별 빈 상태(시험판 '품절' 버튼이 바꾼다. 재고가 생기면 재고가 채운다)
  const shopVacant = useSyncExternalStore(subscribeShopVacancy, shopVacancy, shopVacancy);
  // 옷집 피팅 중 임시 착장(피팅 창이 바꾼다)
  const [fittingLook, setFittingLook] = useState<WearLook | null>(null);
  // 옷집 임시 착장(진열 상품 '입어보기'): 옷집에 들어올 때의 착장에서 시작하고, 옷집을 나가면 버린다(저장하지 않는다)
  const [shopLook, setShopLook] = useState<WearLook | null>(null);
  const shopBaseRef = useRef<WearLook | null>(null);
  // 피팅 중 카메라가 라룹이 앞을 비추고 피팅룸 앞면을 잘라 낼 때 그 자리(커튼이 닫힌 뒤)
  const [fittingFocus, setFittingFocus] = useState<{ x: number; z: number } | null>(null);
  const baseWear = devPanel ? wearOfLook(testLook) : wearProp ?? NO_WEAR;
  const baseLook = devPanel ? testLook : lookProp;
  // 피팅 중에는 피팅 착장, 옷집 안에서는 옷집 임시 착장을 그린다
  const drawnLook = fittingLook ?? shopLook;
  const wear = drawnLook ? wearOfLook(drawnLook) : baseWear;
  const look = drawnLook ?? baseLook;
  const toggleTestSlot = (slot: WardrobeSlot) =>
    setTestLook((current) => ({ ...current, [slot]: current[slot] ? null : itemsInSlot(slot)[0] ?? null }));
  const cycleTestSlot = (slot: WardrobeSlot) =>
    setTestLook((current) => {
      const list = itemsInSlot(slot);
      const at = current[slot] ? list.indexOf(current[slot]!) : -1;
      return { ...current, [slot]: list[(at + 1) % list.length] ?? null };
    });
  // 전환 중(조리개가 닫히는 동안·마을을 읽는 동안·열리는 동안)에는 로비를 누르지 못한다
  const iris = useIrisController();
  const [traveling, setTraveling] = useState(false);
  const travelingRef = useRef(false);
  // 마을·가구점 모델을 기다리는 동안 어두운 화면에 보이는 글("마을로 나가는 중…" 등). 없으면 null
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const villagePreparation = useMemo<VillagePreparation>(() => ({}), [villageData]);
  const touch = useRef({ down: false, last: 0 });
  const roomIdle = useCallback(() => {
    const now = Date.now();
    return sceneActive.current && areaRef.current === "room" && !travelingRef.current && !inputBlockedRef.current &&
      !sim.scene && !touch.current.down && now - touch.current.last >= 500 && !sim.hasRenderActivity(now);
  }, [sim]);
  const waitingForScene = useRef<{ area: LobbyArea; reveal: () => void; recovering: boolean } | null>(null);
  // 전환 전에 서 있던 구역·자리·방향(마을·가구점을 못 읽어 되돌아갈 때 쓴다)
  const travelFrom = useRef<{ area: LobbyArea; x: number; z: number; heading: number } | null>(null);
  const loadingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 가게 출입문 '나가기'에서 NPC가 손을 흔드는 동안 기다렸다 나가기 시작하는 타이머
  const farewellTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopLoadingText = () => {
    if (loadingTimer.current) clearTimeout(loadingTimer.current);
    loadingTimer.current = null;
    setLoadingText(null);
  };
  // 옷집: 선택한 진열 상품(이름표·명패), 연 상품 창, 상품을 누르고 걸어가는 중인 상품
  // 진열대 앞 상호작용 칸의 상품(= 선택한 상품: 이름표·명패). 멈춰 서 있을 때 누른 상품(멀어질 때까지) 또는 가장 가까운 상품
  const [clothingSelected, setClothingSelected] = useState<string | null>(null);
  // 뒤로 키로 닫은 상품 창의 상품(그 상품이 상호작용 칸에 있는 동안 창을 숨긴다)
  const [dismissedProduct, setDismissedProduct] = useState<string | null>(null);
  const clothingSelectedRef = useRef<string | null>(null);
  const pinnedProductRef = useRef<string | null>(null);
  // 옷집 피팅룸: 들어가는 중(walk-in)·안(inside)·나오는 중(walk-out)과 들어오기 전 착장, 피팅 중 임시 착장
  const fittingRef = useRef<{ floor: ClothingFloor; phase: "walk-in" | "inside" | "walk-out"; base: WearLook } | null>(null);
  const [curtainFloor, setCurtainFloor] = useState<ClothingFloor | null>(null);
  // 피팅 회전판 안내(들어갈 때마다 보이고, 한 번 돌리면 사라진다)
  const [rotateHint, setRotateHint] = useState(false);
  // 옷집·가구점 계산대 장바구니 창(지금 구역의 창이 뜬다)과 주문 중. 연 동안 로비를 누르지 못한다
  const [cartOpen, setCartOpen] = useState(false);
  const [buying, setBuying] = useState(false);
  const cartOpenRef = useRef(false);
  cartOpenRef.current = cartOpen;
  const productDownRef = useRef<string | null>(null);
  const pendingProductRef = useRef<string | null>(null);
  const ownedSet = useMemo(() => new Set(devPanel ? [] : ownedItems ?? []), [devPanel, ownedItems]);
  const clothingDisplayedNow = useSyncExternalStore(subscribeClothingDisplay, clothingDisplayed, clothingDisplayed);
  const clothingCartNow = useSyncExternalStore(subscribeClothingCart, clothingCart, clothingCart);
  const furnitureCartNow = useSyncExternalStore(subscribeFurnitureCart, furnitureCart, furnitureCart);
  // 지금 있는 가게의 장바구니 개수(옷집이면 옷, 가구점이면 가구, 그 밖은 0)
  const shopCartCount = clothingFloorOf(area) ? clothingCartNow.length : area === "shop" ? furnitureCartNow.length : 0;
  useEffect(
    () => () => {
      if (loadingTimer.current) clearTimeout(loadingTimer.current);
      if (farewellTimer.current) clearTimeout(farewellTimer.current);
    },
    []
  );

  // 말풍선·장소 안내·메뉴 강조의 상태. 화면 상태로 두면 바뀔 때마다 로비 화면 전체가 다시 그려져(개발 빌드에서 한 번 26~34ms) 한 프레임이 끊겼다.
  // 그래서 화면 밖 저장소에 두고, 그 상태를 쓰는 말풍선 묶음(LobbyBubbles)과 아래 팻말 줄(LobbySigns)만 구독해 다시 그린다
  const viewStore = useRef(
    createStore<ViewState>({ bubbleText: "", bubbleButton: null, place: null, idleBubble: false, npcText: "", petText: "", petButton: null })
  ).current;
  // 초당 프레임 표시. 값이 바뀔 때만 다시 그린다(이름표·말풍선 자리는 아래 Animated 값으로 옮긴다).
  // 초당 프레임 수는 작은 표시(FpsText)만 다시 그린다(로비 화면 전체를 1초마다 다시 그리면 그때마다 프레임이 끊겼다)
  const fpsListener = useRef<((fps: number) => void) | null>(null);
  // 지금 동작(개발용 표시)도 같은 까닭으로 표시만 바꾼다(화면 상태에 두면 걷기·몸짓이 바뀔 때마다 화면 전체를 다시 그렸다)
  const actionListener = useRef<((type: ActionType | null) => void) | null>(null);
  const cameraDistance = useMemo(() => createStore<CameraDistance>({ viewWidth: VIEW_WIDTH_DEFAULT, editViewWidth: null }), []);
  const [toon, setToon] = useState<ToonSettings>(HOME_TOON);
  const [speed, setSpeed] = useState(sim.settings.speed);
  const [turn, setTurn] = useState(sim.settings.turn);
  // 꾸미기 중 위 줄 돋보기의 카메라 거리 판(꾸미기가 아닐 때는 옵션 메뉴 안에 있다)
  const [cameraOpen, setCameraOpen] = useState(false);
  // 오른쪽 세로줄 둥근 버튼이 연 메뉴(내정보·꾸미기·옵션). 한 번에 하나만 연다
  const [hudMenu, setHudMenu] = useState<HudMenuId | null>(null);
  const sound = useSoundSettings();
  const reduceMotion = useReduceMotion();
  const [panelOpen, setPanelOpen] = useState(false);
  // 시험판: 라룹이 펫 보이기(끄고 켜며 초당 프레임을 견준다)
  const [petShown, setPetShown] = useState(true);
  const [cartAddition, setCartAddition] = useState(0);
  const [purchasedItem, setPurchasedItem] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Android 뒤로 키로 방·마을에서 나가려 할 때 뜨는 종료 확인 시트
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  // 방의 시각: 폰의 지금 시각. 시험판에서 시각·달을 고르면 "지금 시각으로"를 누르기 전까지 그 시각으로 본다.
  const [clockOverride, setClockOverride] = useState<ClockOverride | null>(null);
  const clock = useLobbyClock(clockOverride);
  const clockMinute = Math.floor(clock.getTime() / 60_000);
  // 날씨: 서울 실시간(서버). 시험판에서 날씨를 고르면 그 날씨로 보고, 무지개·별똥별을 조건과 관계없이 켤 수 있다
  const liveWeather = useVillageWeather();
  const [weatherOverride, setWeatherOverride] = useState<WeatherCondition | null>(null);
  const [forceRainbow, setForceRainbow] = useState(false);
  const [forceMeteors, setForceMeteors] = useState(false);
  const [meteorRequest, setMeteorRequest] = useState(0);
  const weatherCondition = weatherOverride ?? liveWeather.condition;
  const recentRainEnded = liveWeather.recentRainEnded;
  const daylight = useMemo(
    () => daylightAt(new Date(clockMinute * 60_000), { condition: weatherCondition, recentRainEnded, force: { rainbow: forceRainbow, meteors: forceMeteors } }),
    [clockMinute, weatherCondition, recentRainEnded, forceRainbow, forceMeteors]
  );
  // 개발 화면에서 고른 시각·날씨·연출. 바뀌면 장면이 활성 속도로 넘어간다(1분 정기 갱신은 정지 속도로 넘어간다)
  const daylightSelection = `${clockOverride ? `${clockOverride.hours}/${clockOverride.month}` : "now"}|${weatherOverride ?? "live"}|${+forceRainbow}${+forceMeteors}`;
  // 상점 NPC 한마디: 앱이 이미 가진 상태(입은 옷·외모·방 가구 수·시각·오늘 학습)만 읽는다. 렌더마다 ref에 담아 두고 말할 때만 읽는다(다시 그리지 않는다)
  const playerAppearance = usePlayerAppearance();
  const chatterState = useRef<ShopChatterState | null>(null);
  const wornLook = devPanel ? testLook : lookProp;
  chatterState.current = {
    hour: clock.getHours(),
    wornCount: wornLook ? Object.values(wornLook).filter((id) => id !== null).length : null,
    appearance: playerAppearance ?? DEFAULT_APPEARANCE, // 외모를 정하지 않았으면(null) 기본 외모로 본다
    furnitureCount: layout ? layout.items.length : null,
    writingDone: chatterProgress?.writingDone ?? null,
    diaryDone: chatterProgress?.diaryDone ?? null,
    missionDone: chatterProgress?.missionDone ?? null,
    streakDays: chatterProgress?.streakDays ?? null
  };
  const chatterTurn = useRef(0);
  const chatterAt = useRef(0);
  /** 이 가게 NPC가 지금 상태에 맞는 영어+한국어 한마디를 한다(너무 자주 하지 않게 몇 초 쉰다). */
  const sayShopNpc = useCallback((where: LobbyArea, nowMs: number, force = false) => {
    const npc = shopNpcOf(where);
    if (!npc) return;
    if (!force && nowMs - chatterAt.current < 8000) return;
    chatterAt.current = nowMs;
    sim.sayNpc(formatShopLine(shopChatterLine(npc, chatterState.current, chatterTurn.current)), nowMs);
    chatterTurn.current += 1;
  }, [sim]);
  // 배경음악: 구역(마을·방·가구점·옷가게·미용실·메이크업 숍)과 하루의 때를 알린다(같은 값이면 곡은 그대로). 방은 낮·밤 없이 방 곡, 가게 안은 가게 곡이다. 로비가 닫히면 구역이 없다.
  useEffect(() => {
    const place = area === "clothing1" || area === "clothing2" ? "clothing" : area;
    setVillageBgmArea(place, daylight.phase);
  }, [area, daylight.phase]);
  useEffect(() => () => setVillageBgmArea(null, "day"), []);
  // 날씨 소리: 날씨를 알리고(흐림·안개·눈은 바람, 비·폭우는 빗소리), 번개가 치면 조금 뒤 천둥을 붙인다
  useEffect(() => {
    setVillageBgmWeather(weatherCondition);
  }, [weatherCondition]);
  useEffect(() => () => setVillageBgmWeather(null), []);
  useLightningFlash((flash) => {
    scheduleVillageThunder(flash.strength);
  });
  // 효과음(문·계단·커튼) 플레이어는 로비가 닫히면 놓는다
  useEffect(() => () => releaseSfx(), []);
  // 가구점 진열: 마을에 나갈 때(미리 받기)와 가구점에 들어갈 때 서버에서 받는다. 가장 나중 요청의 응답만 쓴다(차례는 화면 밖 shop.ts에 있어,
  // 앞 로비 화면·앞 계정의 요청, 구매 전에 보낸 요청의 응답은 버린다). 받지 못하면 처음 진열(가격 없음, 살 수 없음)로 되돌린다.
  // 개발 화면(받는 함수 없음)은 처음 진열을 쓴다
  const loadShop = useCallback(() => {
    if (!onFurnitureShopLoad) {
      if (isShopStockFromServer()) resetShopDisplay();
      return;
    }
    const request = beginShopLoad();
    onFurnitureShopLoad()
      .then((shop) => {
        if (isLatestShopLoad(request)) setShopStock(shop.slots);
      })
      .catch(() => {
        if (isLatestShopLoad(request)) resetShopDisplay();
      });
  }, [onFurnitureShopLoad]);
  useEffect(() => {
    if (area === "village" || area === "shop") loadShop();
  }, [area, loadShop]);
  // 로비 화면이 빠지면(탭을 오감) 이 화면이 보낸 진열 요청의 응답을 버린다(늦은 실패가 장바구니를 비우지 않게)
  useEffect(() => () => invalidateShopLoads(), []);
  // 옷집: 층을 옮기거나 나가면 선택한 상품과 상품 창, 걸어가던 상품을 잊는다
  useEffect(() => {
    setClothingSelected(null);
    clothingSelectedRef.current = null;
    pinnedProductRef.current = null;
    setCartOpen(false);
    pendingProductRef.current = null;
  }, [area]);
  // 옷집 임시 착장: 옷집(어느 층이든)에 처음 들어오면 그때 착장으로 시작하고, 옷집 밖으로 나가면 버린다. 층을 옮겨도 그대로다
  const inClothingShop = clothingFloorOf(area) !== null;
  const CartChip = inClothingShop ? Pressable : View;
  useEffect(() => {
    if (!inClothingShop) {
      shopBaseRef.current = null;
      setShopLook(null);
      return;
    }
    if (shopBaseRef.current) return;
    const start = shownLook(baseWear, baseLook);
    shopBaseRef.current = start;
    setShopLook(start);
    // 들어올 때 한 번만 정한다(그 뒤 홈 착장이 바뀌어도 옷집 안 착장은 그대로)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inClothingShop]);
  // 피팅 중에 로비 화면이 사라지면 커튼 닫힘(그 방 입구를 막는 임시 충돌)을 풀어 둔다. 다음에 들어와도 방이 막혀 있지 않게
  useEffect(() => () => setClothingCurtainClosed(null), []);
  // 진열을 해제한 상품이면 선택과 상품 창을 거둔다
  useEffect(() => {
    if (clothingSelected && !clothingDisplayedNow[clothingSelected]) {
      setClothingSelected(null);
      clothingSelectedRef.current = null;
    }
    if (pinnedProductRef.current && !clothingDisplayedNow[pinnedProductRef.current]) pinnedProductRef.current = null;
    if (pendingProductRef.current && !clothingDisplayedNow[pendingProductRef.current]) pendingProductRef.current = null;
    // 진열을 해제한 상품을 옷집 임시 착장에 입고 있었으면 그 부위는 옷집에 들어오기 전 옷으로
    setShopLook((current) => {
      const base = shopBaseRef.current;
      if (!current || !base) return current;
      let next = current;
      for (const product of CLOTHING_PRODUCTS) {
        if (clothingDisplayedNow[product.id]) continue;
        const id = fittingItemId(product);
        const slot = (Object.keys(current) as WardrobeSlot[]).find((s) => current[s] === id);
        if (slot) next = { ...next, [slot]: base[slot] };
      }
      return next;
    });
  }, [clothingDisplayedNow, clothingSelected]);
  // 마을에 나가면 가구점 진열 상품 모델 셋을 뒤에서 미리 받기 시작한다(기기에 있으면 받지 않고, 이번 실행에서 실패한 것은 다시 받아 본다. 방에 있는 동안은 받지 않는다)
  useEffect(() => {
    if (area === "village") retryShopFiles();
  }, [area]);
  const shownHours = clockOverride?.hours ?? Math.round((clock.getHours() + clock.getMinutes() / 60) * 4) / 4;
  const shownMonth = clockOverride?.month ?? clock.getMonth() + 1;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncView = useCallback((given?: LobbySnapshot) => {
    const snap = given ?? sim.snapshot(Date.now());
    const petSays = pet.bubble(Date.now());
    const next: ViewState = {
      bubbleText: snap.bubbleText,
      bubbleButton: snap.bubbleButton,
      place: snap.place,
      idleBubble: snap.idleBubble,
      npcText: snap.npcText,
      petText: petSays?.line ?? "",
      petButton: petSays?.button ?? null
    };
    if (!sameView(viewStore.get(), next)) viewStore.set(next);
    actionListener.current?.(snap.action?.type ?? null);
  }, [sim, pet, viewStore]);

  // 편집 모드('꾸미기'). editorRef가 편집 중인 배치와 고른 가구를 갖고, editView는 그릴 때 쓰는 그 모습이다(바뀔 때만 다시 그린다).
  const editorRef = useRef<LobbyEditor | null>(null);
  const [editView, setEditView] = useState<EditView | null>(null);
  const editing = editView !== null;
  const storedCount = editView ? editView.stored.length : 0;
  // 보관함 줄 머리(개발 빌드는 '보관함' 탭) 이름: 보관함 전체 개수, 0이면 개수 없이
  const storageTitle = storedCount > 0 ? `보관함 ${storedCount}` : "보관함";
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  savingRef.current = saving;
  // 3D 그리기가 매 프레임 직접 읽는 편집 모습. 끄는 동안 다시 그리기가 밀려도 가구가 바로 따라가게 한다
  const editLive = useRef<LobbyCanvasEdit | null>(null);
  const editShape = useRef<{ layout: LobbyLayout; selected: string | null; red: string | null; dragging: string | null } | null>(null);
  const refreshEdit = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) {
      editShape.current = null;
      editLive.current = null;
      setEditView(null);
      return;
    }
    const prev = editShape.current;
    if (prev && prev.layout === editor.layout && prev.selected === editor.selected && prev.red === editor.red && prev.dragging === editor.dragging) return;
    editShape.current = { layout: editor.layout, selected: editor.selected, red: editor.red, dragging: editor.dragging };
    const next: EditView = {
      layout: editor.layout,
      marks: editor.marks(),
      wallMarks: editor.wallMarks(),
      zone: editor.zone(),
      dragging: editor.dragging !== null,
      lifted: editor.selected,
      focus: editor.focus(),
      handle: editor.handle,
      canFinish: editor.canFinish,
      storable: editor.storable,
      stored: storedItems(editor.layout)
    };
    editLive.current = next;
    setEditView(next);
  }, []);

  // 가구 배치가 바뀌면 방에 적용하고, 라이트루프를 멈춰 막히지 않은 자리에 세운 뒤 3D를 다시 그린다.
  // 같은 배치를 다시 받았으면(홈에 들어올 때마다 불러온다) 아무것도 하지 않는다. 편집하는 동안 받은 배치는 나온 뒤 적용한다.
  // 꾸미기 '완료'로 저장한 배치는 3D를 다시 짓지 않는다(keepScene). 꾸미던 3D가 이미 그 배치로 그려져 있어, 3D 그리기가 가구 자리·이름표만 맞춘다.
  const [layoutKey, setLayoutKey] = useState(0);
  const applyLayout = useCallback(
    (received: LobbyLayout, keepScene = false, storedOnly = false) => {
      // 붙박이(창문)는 늘 제자리다(다른 자리로 저장된 옛 배치를 받아도 제자리에 둔다)
      const next = withFixedPlacements(received);
      if (sameLobbyLayout(next, activeLobbyLayout())) return;
      applyLobbyLayout(next);
      // 보관함만 바뀌었으면(구매로 보관함에 가구가 더해짐) 방 자리가 그대로라 라룹이·아서의 동작을 멈추지 않는다
      if (!storedOnly) sim.relayout(Date.now());
      syncView();
      if (!keepScene) setLayoutKey((key) => key + 1);
    },
    [sim, syncView]
  );
  useEffect(() => {
    if (!layout || editing) return;
    // 보관함만 바뀐 배치(예: 홈쇼핑 주문으로 보관함에 가구가 더해짐)는 3D를 다시 짓지 않는다. 보관함 가구는 꺼낼 때 3D를 붙인다
    const current = activeLobbyLayout();
    const storedOnly = sameLobbyLayout({ ...layout, stored: storedItems(current) }, current);
    applyLayout(layout, storedOnly, storedOnly);
  }, [layout, editing, applyLayout]);
  // 3D 방은 처음 지을 배치가 정해진 뒤 그린다. 정해진 배치를 먼저 적용하고(위 효과) 다음 그리기에서 짓게 해, 기본 배치로 먼저 짓지 않는다
  const [roomReady, setRoomReady] = useState(layoutReady);
  useEffect(() => {
    if (layoutReady) setRoomReady(true);
  }, [layoutReady]);
  // 현재 구역이 보였는지(3D 그림판이 알린다). 그 전에는 준비 표시를 띄우고 이름표·장소 안내·말풍선을 숨긴다. 한 번 보이면 배치를 바꿔 다시 지어도 다시 띄우지 않는다.
  // 다만 3D 그림판이 장면 전체를 새로 지으면(다른 화면에서 돌아와 GL 화면이 새로 생김) 새 장면이 그려질 때까지 다시 띄운다.
  // 그러지 않으면 새 장면을 짓는 몇 초 동안 검은 3D 위에 이름표·말풍선만 떠 있다
  const [sceneStatus, setSceneStatus] = useState<"preparing" | "slow" | "shown">("preparing");
  const [canvasKey, setCanvasKey] = useState(0);
  const roomShown = sceneStatus === "shown";
  // 첫 방은 준비 신호 뒤에도 크림 페이드가 끝나야 HUD를 연다. 이후 GL 재생성은 새 준비 신호만 기다린다.
  const [launchDismissed, setLaunchDismissed] = useState(false);
  const dismissLaunch = useCallback(() => setLaunchDismissed(true), []);
  const showRoomCover = area === "room" && (!roomShown || !launchDismissed);
  const startup = useContext(LobbyStartupReady);
  const villagePreloadStarted = useRef(false);
  useEffect(() => {
    if (!roomShown || !startup?.preloadVillageModels || villagePreloadStarted.current) return;
    const preload = startup.preloadVillageModels;
    return afterNextPaint(() => {
      villagePreloadStarted.current = true;
      preload();
    });
  }, [roomShown, startup]);
  const showRoom = useCallback(() => setSceneStatus("shown"), []);
  const restartScene = useCallback(() => setSceneStatus("preparing"), []);
  // GL 프레임이 멎어도 RN 타이머와 버튼은 동작한다. 느린 기기는 기다리는 동안에도 준비를 마칠 수 있다.
  useEffect(() => {
    if (paused || !roomReady || sceneStatus !== "preparing") return;
    const timer = setTimeout(() => {
      setSceneStatus((status) => status === "preparing" ? "slow" : status);
    }, SCENE_RETRY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [paused, roomReady, sceneStatus, canvasKey]);
  const retryScene = () => {
    restartScene();
    setCanvasKey((key) => key + 1);
  };
  // 꾸미기 '완료'로 나온 뒤 방이 부드럽게 그려질 때까지 띄우는 작은 로딩 표시. 3D 그리기가 settleKey가 바뀐 뒤 부드러운 프레임을 세어 알리고,
  // 알리지 못해도 늦어도 RETURN_SETTLE_LIMIT_MS 뒤에는 내린다. 떠 있는 동안 이름표·장소 안내·말풍선을 숨긴다
  const [returning, setReturning] = useState(false);
  const [settleKey, setSettleKey] = useState(0);
  const returnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleRoom = useCallback(() => {
    if (returnTimer.current) clearTimeout(returnTimer.current);
    returnTimer.current = null;
    setReturning(false);
  }, []);
  const startReturning = () => {
    setReturning(true);
    setSettleKey((key) => key + 1);
    if (returnTimer.current) clearTimeout(returnTimer.current);
    returnTimer.current = setTimeout(settleRoom, RETURN_SETTLE_LIMIT_MS);
  };
  useEffect(
    () => () => {
      if (returnTimer.current) clearTimeout(returnTimer.current);
    },
    []
  );

  // 손을 흔드는 NPC의 이름을 같은 자리에서 잠깐 키운다.
  const greetingProgress = useRef(new Animated.Value(0)).current;
  const cueNpcGreet = useCallback(() => {
    if (!sim.cueNpcGreet()) return false;
    greetingProgress.setValue(0);
    Animated.timing(greetingProgress, { toValue: 1, duration: 800, useNativeDriver: true, isInteraction: false }).start();
    return true;
  }, [sim, greetingProgress]);
  useEffect(() => {
    greetingProgress.setValue(0);
    return () => greetingProgress.stopAnimation();
  }, [area, reduceMotion, greetingProgress]);
  const npcLabel = isResidentInterior(area) ? RESIDENT_INTERIORS[area].id
    : area === "shop" ? "shopCounter" : area === "clothing1" ? "clothingCheckout" : null;
  const greetingScale = greetingProgress.interpolate({ inputRange: [0, 0.2, 0.65, 1], outputRange: [1, 1.18, 1.18, 1] });

  // 로비 인사: 홈이 새 인사를 줄 때마다(key) 한 번 한다
  const greetingKey = greeting?.key;
  useEffect(() => {
    if (!greeting) return;
    sim.greet(greeting.line, greeting.action, Date.now());
    syncView();
    // 같은 인사를 다시 하지 않게 key가 바뀔 때만 돈다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [greetingKey, sim, syncView]);

  const showToast = useCallback((message: string, itemId?: string) => {
    setPurchasedItem(itemId ?? null);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  // 가구점 진열 교체에 실패하면(목록에 없음·받기/읽기 실패·크기 초과) 안내한다(3D 그리기가 진열을 이전 상품으로 되돌린다)

  // 화면에 들어오면 손을 한 번 흔든다. "동작 줄이기"는 큰 동작만 막는다.
  useEffect(() => {
    let alive = true;
    sim.startAction("wave");
    syncView();
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (alive) {
          sim.reduceMotion = enabled;
          pet.reduceMotion = enabled;
        }
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
      sim.reduceMotion = enabled;
      pet.reduceMotion = enabled;
    });
    return () => {
      alive = false;
      subscription?.remove();
    };
  }, [sim, pet, syncView]);

  useEffect(() => {
    let alive = true;
    void loadLobbyViewWidth().then((value) => {
      if (!alive) return;
      const current = cameraDistance.get();
      if (current.viewWidth !== value) cameraDistance.set({ ...current, viewWidth: value });
    });
    return () => {
      alive = false;
    };
  }, [cameraDistance]);

  useEffect(() => {
    sim.settings = { speed, turn };
  }, [sim, speed, turn]);

  // 말풍선 자리와 보임. 화면 전체를 다시 그리는 것은 3D가 바쁠 때 늦어져, 말풍선이 라이트루프를 늦게 따라가거나 걷는 동안에도 남았다.
  // 그래서 자리·보임은 매 프레임 값만 바꾸고(다시 그리지 않음), 글은 바뀔 때만 다시 그린다.
  // 값은 네이티브 애니메이션 쪽에 두어(useNativeDriver) 바꿀 때 화면 구조를 다시 맞추지 않고, 반 픽셀 넘게 바뀔 때만 보낸다.
  // (자바스크립트 쪽 값으로 매 프레임 열 개 넘게 바꾸면 초당 프레임이 절반쯤으로 떨어졌다.)
  const nativeValue = (v: number) => new Animated.Value(v, { useNativeDriver: true });
  const bubbleLeft = useRef(nativeValue(0)).current;
  const bubbleTop = useRef(nativeValue(320)).current;
  const bubbleOpacity = useRef(nativeValue(1)).current;
  // 장소 안내와 아래 메뉴 강조는 스냅숏에 맞춰 네이티브 값만 바꾼다.
  // 손을 떼지 않고 끄는 동안에는 3D 그리기와 누르기 처리가 자바스크립트 일꾼을 차지해 화면 다시 그리기가 밀리므로(손을 떼거나
  // 몇 초 뒤에야 반영됐다), 다시 그리기를 기다리지 않고 바꿀 수 있게 한다.
  const [placeOpacity] = useState(() => placeValues(() => nativeValue(0)));
  const visiblePlace = useRef<PlaceId | null>(null);
  const menuLitOpacity = useRef(
    Object.fromEntries(MENU.map((item) => [item.id, nativeValue(0)])) as Record<SignMenuId, Animated.Value>
  ).current;
  // 화면에 그려 둔 인사·짧은 말 말풍선의 글. 다시 그리기가 밀려 글이 지금 말과 다르면 그 말풍선을 보이지 않는다.
  const renderedLine = useRef("");
  const lastSent = useRef(new Map<Animated.Value, number>()).current;
  // 네이티브 쪽 값은 그림만 옮기고 화면 구조(누르기 자리를 재는 곳)는 그대로 둔다. 말풍선 자리가 멈추면 한 번 다시 그려
  // 말풍선 버튼을 누르는 자리가 실제 자리와 맞게 한다(누른 채 손가락이 살짝 움직여도 눌림이 취소되지 않게).
  // 서 있거나 앉아 있을 때도 머리가 숨 쉬듯 1~2픽셀 오르내리므로, 마지막으로 다시 그린 자리에서 4픽셀 넘게 옮겨졌을 때만 다시 그린다
  // (눌림이 취소되는 여유 20픽셀보다 충분히 작다).
  // 다시 그리는 것은 말풍선 묶음뿐이다(LobbyBubbles가 이 수를 구독한다)
  const settleStore = useRef(createStore(0)).current;
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settledAt = useRef({ left: Number.NaN, top: Number.NaN });
  const petSettledAt = useRef({ left: Number.NaN, top: Number.NaN });
  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    []
  );
  const send = useCallback(
    (value: Animated.Value, next: number, epsilon: number): boolean => {
      const prev = lastSent.get(value);
      if (prev !== undefined && Math.abs(prev - next) <= epsilon) return false;
      lastSent.set(value, next);
      value.setValue(next);
      return true;
    },
    [lastSent]
  );
  const screenWidthRef = useRef(screenWidth);
  screenWidthRef.current = screenWidth;
  // 장소 이름표 자리도 같은 까닭으로 매 프레임 값만 바꾼다(카메라가 움직여도 화면 전체를 다시 그리지 않는다)
  const labelPos = useRef(placeValues(() => ({ left: nativeValue(0), top: nativeValue(0) }))).current;
  // 옷집에서 선택한 상품의 화면 이름표 자리(그 진열대 textAnchor를 따라간다)
  const productLabelPos = useRef({ left: nativeValue(0), top: nativeValue(0), shown: nativeValue(0) }).current;
  // 라룹이 펫 말풍선 자리(펫 머리 위)와 보임(펫이 숨으면 0). 플레이어 말풍선처럼 자리가 멈추면 한 번 다시 그려 버튼 누르는 자리를 맞춘다
  const petAnchor = useRef({ left: nativeValue(0), top: nativeValue(0), shown: nativeValue(0) }).current;
  const screenHeightRef = useRef(screenHeight);
  screenHeightRef.current = screenHeight;
  // 이름표·말풍선이 가려진 때(꾸미기·로딩 중 등)는 값을 바꾸지 않는다. 다시 보일 때 마지막 자리를 한 번에 보낸다
  const overlayHiddenRef = useRef(false);
  overlayHiddenRef.current = editing || !roomShown || returning;
  // 마지막으로 받은 자리(가려 둔 동안 못 보낸 값을 다시 보일 때 보내려고 기억한다)
  const lastOverlay = useRef<{
    labels: Partial<Record<PlaceId, { x: number; y: number }>>;
    productLabel: { x: number; y: number } | null;
    bubble: { left: number; top: number } | null;
    pet: { left: number; top: number } | null;
  }>({ labels: {}, productLabel: null, bubble: null, pet: null }).current;
  // 지금 말풍선(장소 안내·인사)이 보이는지. 안 보이는 동안은 자리를 보내지 않고 보일 때 한 번에 보낸다
  const bubbleVisibleRef = useRef(false);
  // 자리가 멈추면 한 번 다시 그리는 타이머는 하나뿐이다(플레이어·펫 말풍선이 함께 쓴다)
  const scheduleSettle = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      const bl = lastSent.get(bubbleLeft);
      const bt = lastSent.get(bubbleTop);
      if (bl !== undefined && bt !== undefined) settledAt.current = { left: bl, top: bt };
      const pl = lastSent.get(petAnchor.left);
      const pt = lastSent.get(petAnchor.top);
      if (pl !== undefined && pt !== undefined) petSettledAt.current = { left: pl, top: pt };
      settleStore.set(settleStore.get() + 1);
    }, 150);
  }, [bubbleLeft, bubbleTop, petAnchor, lastSent, settleStore]);
  const pushBubble = useCallback(
    (left: number, top: number) => {
      const movedLeft = send(bubbleLeft, left, 0.5);
      const movedTop = send(bubbleTop, top, 0.5);
      const moved = movedLeft || movedTop;
      const settled = settledAt.current;
      if (moved && !(Math.abs(left - settled.left) <= 4 && Math.abs(top - settled.top) <= 4)) scheduleSettle();
    },
    [bubbleLeft, bubbleTop, send, scheduleSettle]
  );
  const pushPet = useCallback(
    (left: number, top: number) => {
      const movedLeft = send(petAnchor.left, left, 0.5);
      const movedTop = send(petAnchor.top, top, 0.5);
      const moved = movedLeft || movedTop;
      const settled = petSettledAt.current;
      if (moved && !(Math.abs(left - settled.left) <= 4 && Math.abs(top - settled.top) <= 4)) scheduleSettle();
    },
    [petAnchor, send, scheduleSettle]
  );
  // 이름표는 화면 밖(여유 포함)이면 값을 바꾸지 않는다. 다시 화면 안에 들어오면 그때 보낸다
  const pushLabels = useCallback(
    (labels: Partial<Record<PlaceId, { x: number; y: number }>>, productLabel: { x: number; y: number } | null) => {
      const w = screenWidthRef.current;
      const h = screenHeightRef.current;
      const near = (at: { x: number; y: number }) =>
        at.x > -OVERLAY_OFFSCREEN_MARGIN && at.x < w + OVERLAY_OFFSCREEN_MARGIN && at.y > -OVERLAY_OFFSCREEN_MARGIN && at.y < h + OVERLAY_OFFSCREEN_MARGIN;
      for (const id of Object.keys(labels) as PlaceId[]) {
        const at = labels[id];
        if (!at || !near(at)) continue;
        send(labelPos[id].left, at.x, 0.5);
        send(labelPos[id].top, at.y, 0.5);
      }
      if (productLabel && near(productLabel)) {
        send(productLabelPos.left, productLabel.x, 0.5);
        send(productLabelPos.top, productLabel.y, 0.5);
      }
      send(productLabelPos.shown, productLabel ? 1 : 0, 0);
    },
    [labelPos, productLabelPos, send]
  );
  const onOverlayFrame = useCallback(
    (
      bubble: { x: number; y: number },
      labels: Partial<Record<PlaceId, { x: number; y: number }>>,
      productLabel?: { x: number; y: number } | null,
      petBubble?: { x: number; y: number } | null
    ) => {
      const hidden = overlayHiddenRef.current;
      const left = Math.max(8, Math.min(bubble.x - BUBBLE_WIDTH / 2, screenWidthRef.current - BUBBLE_WIDTH - 8));
      const top = Math.max(120, bubble.y);
      lastOverlay.bubble = { left, top };
      if (!hidden && bubbleVisibleRef.current) pushBubble(left, top);
      // 정지 중에는 카메라 캐시가 같은 labels를 다시 주므로 투영 값이 같으면 건너뛴다
      const nextProduct = productLabel ?? null;
      if (labels !== lastOverlay.labels || nextProduct !== lastOverlay.productLabel) {
        lastOverlay.labels = labels;
        lastOverlay.productLabel = nextProduct;
        if (!hidden) pushLabels(labels, nextProduct);
      }
      if (petBubble) {
        const petLeft = Math.max(8 + BUBBLE_WIDTH / 2, Math.min(petBubble.x, screenWidthRef.current - BUBBLE_WIDTH / 2 - 8));
        const petTop = Math.max(120, petBubble.y);
        lastOverlay.pet = { left: petLeft, top: petTop };
        if (!hidden) pushPet(petLeft, petTop);
      } else {
        lastOverlay.pet = null;
      }
      send(petAnchor.shown, petBubble ? 1 : 0, 0);
    },
    [lastOverlay, pushBubble, pushLabels, pushPet, petAnchor, send]
  );
  // 가려져 있다가 다시 보일 때, 가려 둔 동안 못 보낸 이름표·말풍선 자리를 한 번에 보낸다
  const overlayHidden = editing || !roomShown || returning;
  useLayoutEffect(() => {
    if (overlayHidden) return;
    pushLabels(lastOverlay.labels, lastOverlay.productLabel);
    if (lastOverlay.bubble && bubbleVisibleRef.current) pushBubble(lastOverlay.bubble.left, lastOverlay.bubble.top);
    if (lastOverlay.pet) pushPet(lastOverlay.pet.left, lastOverlay.pet.top);
  }, [overlayHidden, lastOverlay, pushLabels, pushBubble, pushPet]);

  /** 스냅숏대로 장소 안내 말풍선·인사 말풍선·메뉴 강조의 보임을 네이티브 쪽에서 바로 바꾼다. */
  const applyOverlay = useCallback(
    (snap: LobbySnapshot) => {
      const place = snap.place;
      if (place !== visiblePlace.current) {
        if (visiblePlace.current !== null) send(placeOpacity[visiblePlace.current], 0, 0);
        if (place !== null) send(placeOpacity[place], 1, 0);
        visiblePlace.current = place;
      }
      const lineShown = place === null && snap.bubbleText !== "" && snap.bubbleText === renderedLine.current;
      // 새 대사를 그릴 때까지 앞 대사를 가린다. 대사가 끝나면 마지막 글은 퇴장 전환이 거둔다.
      send(bubbleOpacity, !snap.bubbleText || lineShown || place !== null ? 1 : 0, 0);
      // 말풍선이 보이기 시작하면 보이지 않는 동안 못 보낸 자리를 바로 보낸다
      const bubbleVisible = place !== null || lineShown;
      const becameVisible = bubbleVisible && !bubbleVisibleRef.current;
      bubbleVisibleRef.current = bubbleVisible;
      if (becameVisible && lastOverlay.bubble && !overlayHiddenRef.current) pushBubble(lastOverlay.bubble.left, lastOverlay.bubble.top);
      const lit = place ? MENU_FOR_MARK[place] ?? null : null;
      for (const item of MENU) send(menuLitOpacity[item.id], lit === item.id ? 1 : 0, 0);
    },
    [send, placeOpacity, bubbleOpacity, menuLitOpacity, lastOverlay, pushBubble]
  );

  /** 장소에 들어간다(판 열기·기록 화면 등은 홈이 맡는다). 홈이 맡지 않으면(개발 화면) 들어갈 때 안내를 띄우고 false. */
  const enterPlace = useCallback(
    (id: PlaceId) => {
      if (isRoomMark(id) && onEnterMark?.(id)) return true;
      if (isClosetPlaceId(id)) {
        onEnterCloset?.();
        return Boolean(onEnterCloset);
      }
      showToast(markInfo(id).enterMessage);
      return false;
    },
    [onEnterMark, onEnterCloset, showToast]
  );
  const enterPlaceRef = useRef(enterPlace);
  enterPlaceRef.current = enterPlace;

  const beginVillageLoad = (next: LobbyArea, revealed: boolean) => {
    const timing = __DEV__ && areaRef.current === "room" && next === "village" ? {
      started: performance.now(), buildMs: 0, warmUpMs: 0, ready: false, revealed,
      prewarmed: villagePreparation.readySeason === daylight.season
    } : undefined;
    villagePreparation.timing = timing;
    return timing;
  };
  /**
   * 구역을 바꾼다(개발 화면 시험판). 마을이면 라룹이 집 문 앞에서 카메라 쪽을 보고, 방이면 입구 발판 안쪽에서 방 안쪽을 보고,
   * 가구점이면 들어서는 자리에서 매장 안쪽을 보고 선다. 꾸미기 중에는 바꾸지 않는다.
   */
  const switchArea = (next: LobbyArea) => {
    if (next === "village" && !villageLayoutReady) return;
    if (editorRef.current || travelingRef.current || next === areaRef.current) return;
    beginVillageLoad(next, true);
    placeInArea(next);
  };
  /**
   * 구역을 바꾸고 라룹이를 그 구역의 들어서는 자리에 세운다. 가구점에서 마을로 나오면 가구점 문 앞에서 카메라 쪽을 본다
   * (그 밖에 마을로 나오면 라룹이 집 문 앞).
   */
  const placeInArea = (next: LobbyArea, from: LobbyArea = areaRef.current) => {
    visit.current = null;
    neighborDown.current = null;
    mirrorDown.current = null;
    mirrorVisit.current = null;
    nearClerk.current = false;
    setMirrorReaction(undefined);
    applyArea(next);
    areaRef.current = next;
    const nowMs = Date.now();
    if (next === "village") {
      const building = isResidentInterior(from) ? from : from === "shop" ? "furnitureShop" : clothingFloorOf(from) ? "clothingShop" : "home";
      sim.placeAt(villageData.places[building].approach[0], villageData.start.heading, nowMs);
    } else if (isResidentInterior(next)) {
      const { spawn } = RESIDENT_INTERIORS[next];
      sim.placeAt(spawn, spawn.heading, nowMs);
    } else if (next === "shop") sim.placeAt(SHOP_NODES.playerSpawn, SHOP_SPAWN_HEADING, nowMs);
    else if (next === "clothing1") {
      // 2층에서 내려오면 계단 아래, 그 밖(마을·시험판)은 출입문 안쪽 입장 자리
      const at = from === "clothing2" ? CLOTHING_NODES.fromUpper : CLOTHING_NODES.entranceSpawn;
      sim.placeAt(at, at.heading, nowMs);
    } else if (next === "clothing2") sim.placeAt(CLOTHING_NODES.fromLower, CLOTHING_NODES.fromLower.heading, nowMs);
    else sim.placeAt(MARKS.door.approach[0], Math.PI, nowMs);
    // 라룹이 펫도 함께 와서 플레이어 옆에 선다
    pet.placeBeside(petLeader(), nowMs);
    setArea(next);
    syncView();
  };
  /** 모델을 기다리는 닫힌 화면에서, 조금 넘게 걸리면(IRIS_LOADER_DELAY_MS) 목적지 글과 로더를 보인다. 동작 줄이기도 같다. */
  const showLoadingLater = (text: string) => {
    if (loadingTimer.current) clearTimeout(loadingTimer.current);
    loadingTimer.current = setTimeout(() => {
      loadingTimer.current = null;
      if (waitingForScene.current) setLoadingText(text);
    }, VILLAGE_LOADING_DELAY_MS);
  };
  /**
   * 얼굴 조리개가 닫히면 구역을 바꾸고, 이번 방문의 모델·카메라·렌더 준비가 끝나면 연다.
   * 기다림이 길면 목적지 문구를 보인다. 동작 줄이기 설정은 이동을 시작할 때의 페이드 방식을 끝까지 쓴다.
   * after는 밝아진 뒤 한다(마을·가구점에서 '바로 놓기': 방으로 와서 꾸미기를 연다).
   * 마을에서 가구점·옷집 1층으로 들어오면 밝아지기 시작할 때 그 가게 NPC가 손을 흔든다(옷집 층 사이는 하지 않는다).
   */
  const travel = (next: LobbyArea, after?: () => void) => {
    if (next === "village" && !villageLayoutReady) {
      showToast(VILLAGE_LOADING);
      return;
    }
    if (travelingRef.current || editorRef.current || next === areaRef.current) return;
    const timing = beginVillageLoad(next, false);
    const reduceTravelMotion = sim.reduceMotion;
    const greetOnArrive = (next === "shop" || next === "clothing1" || isMirrorRoom(next)) && !clothingFloorOf(areaRef.current);
    travelingRef.current = true;
    setTraveling(true);
    sim.pointerCancel();
    // 문을 열고(어두워질 때) 밝아질 때 닫는다. 옷가게 층 사이는 계단 소리 한 번
    const sfx = travelSfx(areaRef.current, next);
    playSfx(sfx.start);
    const finish = () => {
      if (!sceneActive.current) return;
      travelingRef.current = false;
      setTraveling(false);
      setLoadingText(null);
      if (__DEV__ && timing && villagePreparation.timing === timing && areaRef.current === "village") {
        timing.revealed = true;
        reportVillageLoad(villagePreparation);
      }
      after?.();
    };
    const reveal = () => {
      if (sfx.end) playSfx(sfx.end);
      // 가게에 들어왔으면(못 읽어 되돌아간 때는 빼고) NPC가 인사한다
      if (greetOnArrive && areaRef.current === next) {
        cueNpcGreet();
        sayShopNpc(next, Date.now(), true);
      }
      iris.open(reduceTravelMotion, finish);
    };
    const swap = () => {
      if (!sceneActive.current) return;
      const from = areaRef.current;
      travelFrom.current = { area: from, x: sim.x, z: sim.z, heading: sim.heading };
      iris.hold(reduceTravelMotion);
      waitingForScene.current = { area: next, reveal, recovering: false };
      if (!clothingFloorOf(next) || !clothingFloorOf(from)) showLoadingLater(travelLoadingTextOf(next, villageData));
      placeInAreaRef.current(next);
    };
    iris.close(reduceTravelMotion, swap);
  };
  const travelRef = useRef(travel);
  travelRef.current = travel;
  /**
   * 가게(가구점, 옷집 1층) 출입문 '나가기': 그 가게 NPC가 손을 흔들기 시작하고 NPC_FAREWELL_MS 뒤 마을로 어두워지기 시작한다.
   * 기다리는 동안도 전환 중으로 보아 다시 누르거나 다른 전환·꾸미기가 끼지 않는다. "동작 줄이기"면 기다리지 않고 바로 나간다.
   */
  const leaveShop = () => {
    if (travelingRef.current || editorRef.current || farewellTimer.current) return;
    if (!cueNpcGreet()) {
      travel("village");
      return;
    }
    travelingRef.current = true;
    setTraveling(true);
    sim.pointerCancel();
    const from = areaRef.current;
    farewellTimer.current = setTimeout(() => {
      farewellTimer.current = null;
      travelingRef.current = false;
      if (areaRef.current === from) travelRef.current("village");
      // 나가기를 시작하지 못했으면(이미 다른 곳) 막아 둔 것을 푼다
      if (!travelingRef.current) setTraveling(false);
    }, NPC_FAREWELL_MS);
  };
  const arrival = waitingForScene.current;
  const sceneReady = useCallback((destination: LobbyArea) => {
    if (!arrival || waitingForScene.current !== arrival || arrival.area !== destination || areaRef.current !== destination) return;
    waitingForScene.current = null;
    stopLoadingText();
    arrival.reveal();
  }, [arrival]);
  const onRoomReady = useCallback(() => sceneReady("room"), [sceneReady]);
  const onVillageReady = useCallback(() => {
    if (waitingForScene.current !== arrival) return;
    if (__DEV__ && villagePreparation.timing && areaRef.current === "village") {
      villagePreparation.timing.ready = true;
      reportVillageLoad(villagePreparation);
    }
    sceneReady("village");
  }, [arrival, sceneReady, villagePreparation]);
  const onInteriorReady = useCallback(() => sceneReady(area), [sceneReady, area]);

  // 실패한 장면 대신 돌아갈 장면도 같은 덮개 아래에서 준비한다. 복귀마저 실패하면 상주하는 방으로 간다.
  const recoverTravel = useCallback((destination: LobbyArea, restorePosition: boolean) => {
    const waiting = waitingForScene.current;
    const from = travelFrom.current;
    if (waiting?.recovering) destination = "room";
    if (waiting) waitingForScene.current = { area: destination, reveal: waiting.reveal, recovering: true };
    stopLoadingText();
    placeInAreaRef.current(destination);
    if (restorePosition && from?.area === destination) {
      sim.placeAt({ x: from.x, z: from.z }, from.heading, Date.now(), true);
      syncView();
    }
  }, [sim, syncView]);
  const onVillageFailed = useCallback(() => {
    if (areaRef.current !== "village" || waitingForScene.current !== arrival) return;
    villagePreparation.timing = undefined;
    villagePreparation.geometry = undefined;
    villagePreparation.readySeason = undefined;
    if (waitingForScene.current) recoverTravel(travelFrom.current?.area ?? "room", true);
    showToast(VILLAGE_FAILED);
  }, [arrival, recoverTravel, showToast, villagePreparation]);
  const onShopFailed = useCallback(() => {
    if (areaRef.current !== area || waitingForScene.current !== arrival) return;
    recoverTravel("village", false);
    showToast(isMirrorRoom(area) ? "가게 실내를 불러오지 못했어요" : isNeighborHouse(area) ? "이웃집을 불러오지 못했어요" : SHOP_FAILED);
  }, [area, arrival, recoverTravel, showToast]);
  const onClothingFailed = useCallback(() => {
    if (areaRef.current !== area || waitingForScene.current !== arrival) return;
    const from = travelFrom.current;
    const failedFloor = clothingFloorOf(area);
    if (from && clothingFloorOf(from.area) && failedFloor) {
      recoverTravel(from.area, true);
      showToast(CLOTHING_FLOOR_FAILED[failedFloor]);
    } else {
      recoverTravel("village", false);
      showToast(CLOTHING_FAILED);
    }
  }, [area, arrival, recoverTravel, showToast]);
  const placeInAreaRef = useRef(placeInArea);
  placeInAreaRef.current = placeInArea;
  useLayoutEffect(() => {
    if (areaRef.current === "village") placeInAreaRef.current("village", "room");
  }, [villagePreparation, villageLayoutKey]);

  const onNeighborGreeted = useCallback((id: NeighborId) => {
    if (visit.current?.id !== id || !visit.current.greeting) return;
    visit.current = null;
    if (travelingRef.current || inputBlockedRef.current || paused) return;
    if (onOpenNpcMission) onOpenNpcMission(id);
    else showToast("이웃과의 대화는 준비 중이에요");
  }, [onOpenNpcMission, paused, showToast]);

  const onFrame = useCallback(
    (dt: number, nowMs: number) => {
      sim.update(dt, nowMs);
      pet.update(dt, nowMs, petLeader());
      // '들어가기' 동작이 끝나면 들어간다. 맡을 판이 없으면(개발 화면) 안내만 띄우고 바로 제자리로 돌아온다
      const entered = sim.consumeSceneEntered();
      if (entered && !enterPlaceRef.current(entered)) sim.endScene();
      const snap = sim.snapshot(Date.now());
      const pendingVisit = visit.current;
      const here = areaRef.current;
      if (isMirrorRoom(here) && !paused && !inputBlockedRef.current && !travelingRef.current) {
        const room = MIRROR_ROOMS[here];
        const distance = Math.hypot(sim.x - room.stand.x, sim.z - room.stand.z);
        if (!nearClerk.current && distance <= 1.8) {
          nearClerk.current = true;
          cueNpcGreet();
          sayShopNpc(here, Date.now());
        } else if (distance > 2.2) nearClerk.current = false;
        const visit = mirrorVisit.current;
        if (visit && !sim.walking && snap.arrived === visit.mark) {
          if (visit.mark === room.exit.id) {
            mirrorVisit.current = null;
            travelRef.current("village");
          } else if (visit.mark === room.id && visit.openAt === undefined) {
            sim.greetShopkeeper(nowMs, here === "hairSalon" ? "어떤 머리로 바꿔 볼까?" : "어떤 모습이 마음에 들어?");
            reactClerk(room.id, "Talk");
            visit.openAt = nowMs + (sim.reduceMotion ? 0 : 900);
          } else if (nowMs >= (visit.openAt ?? 0)) {
            mirrorVisit.current = null;
            if (onOpenMirror) onOpenMirror(here === "hairSalon" ? "salon" : "makeup", () => {
              if (sceneActive.current && areaRef.current === here) reactClerk(room.id, "Surprised");
            });
            else showToast("홈에서 외모를 바꿀 수 있어요");
          }
        }
      }
      // 가구점·옷집 1층: 계산대 앞(점원 앞)에 다가서면 점원이 지금 상태에 맞는 한마디를 한다(떠나면 다음에 다시 다가설 때 또 한다)
      const counter = here === "shop" ? SHOP_NODES.checkoutInteract : here === "clothing1" ? CLOTHING_NODES.checkoutInteract : null;
      if (counter && !paused && !inputBlockedRef.current && !travelingRef.current && !fittingRef.current) {
        const distance = Math.hypot(sim.x - counter.x, sim.z - counter.z);
        if (!nearClerk.current && distance <= 1.6) {
          nearClerk.current = true;
          sayShopNpc(here, Date.now());
        } else if (distance > 2.4) nearClerk.current = false;
      }
      if (pendingVisit && !pendingVisit.greeting && isNeighborHouse(here) && snap.arrived === pendingVisit.id && !sim.walking) {
        const { heading } = NEIGHBOR_HOUSES[here].interact;
        if (Math.cos(snap.heading - heading) > 0.995) {
          pendingVisit.greeting = true;
          if (!cueNpcGreet()) onNeighborGreeted(pendingVisit.id);
        }
      }
      // 옷집 피팅룸: 방 안까지 걸어 들어가 멈추면 그 방향으로 서고 커튼을 닫고(입구를 막음) 피팅 창을 연다. 나오는 길이 끝나면 피팅을 마친다
      const fitting = fittingRef.current;
      if (fitting && !sim.walking && !snap.moving) {
        const room = CLOTHING_FITTING_ROOMS[fitting.floor];
        if (fitting.phase === "walk-in") {
          if (Math.hypot(snap.x - room.inside.x, snap.z - room.inside.z) <= 0.1) {
            fitting.phase = "inside";
            // 커튼을 닫고, 라룹이가 카메라 쪽(매장 앞쪽 +z)으로 돌아서고, 카메라가 라룹이 앞을 비춘다(피팅룸 앞면은 잘라 낸다)
            sim.placeAt(room.inside, 0, Date.now(), true);
            playSfx("curtainClose");
            setClothingCurtainClosed(fitting.floor);
            setCurtainFloor(fitting.floor);
            setFittingFocus({ x: room.inside.x, z: room.inside.z });
            setRotateHint(true);
            setFittingLook(fitting.base);
          } else fittingRef.current = null;
        } else if (fitting.phase === "walk-out") fittingRef.current = null;
      }
      // 옷집: 누른 진열 상품 앞에 멈춰 섰으면 그 상품을 상호작용 칸의 상품으로 붙든다(멀어질 때까지. 못 가고 멈췄으면 잊는다)
      const pending = pendingProductRef.current;
      if (pending && !sim.walking && !snap.moving) {
        pendingProductRef.current = null;
        const product = clothingProduct(pending);
        if (product && Math.hypot(snap.x - product.approach.x, snap.z - product.approach.z) <= 0.1) pinnedProductRef.current = pending;
      }
      // 진열대 앞 상호작용 칸: 멈춰 서 있으면 붙든 상품(가까이 있는 동안), 아니면 가장 가까운 진열 상품(상품~서는 자리 선분에서 0.9m 안).
      // 걷는 중·피팅 중·계산대 창·전환 중에는 없다
      const floorNow = clothingFloorOf(areaRef.current);
      let interact: string | null = null;
      const pinned = pinnedProductRef.current ? clothingProduct(pinnedProductRef.current) : undefined;
      if (pinned && clothingInteractDistance(pinned, snap) > INTERACT_RADIUS) pinnedProductRef.current = null;
      if (floorNow && !snap.moving && !sim.walking && !fittingRef.current && !cartOpenRef.current && !travelingRef.current) {
        const displayed = clothingDisplayed();
        if (pinnedProductRef.current && displayed[pinnedProductRef.current]) interact = pinnedProductRef.current;
        else {
          let best = Infinity;
          for (const product of CLOTHING_PRODUCTS) {
            if (product.floor !== floorNow || !displayed[product.id]) continue;
            const d = clothingInteractDistance(product, snap);
            // 같은 거리면 stock.json 순서로 앞의 것(마네킹 네 벌)
            if (d <= INTERACT_RADIUS && d < best - 1e-6) {
              best = d;
              interact = product.id;
            }
          }
        }
      }
      if (interact !== clothingSelectedRef.current) {
        clothingSelectedRef.current = interact;
        setClothingSelected(interact);
      }
      applyOverlay(snap);
      syncView(snap);
    },
    [sim, pet, petLeader, syncView, applyOverlay, cueNpcGreet, sayShopNpc, onNeighborGreeted, onOpenMirror, paused, reactClerk, showToast]
  );

  // 판을 닫았거나 기록 화면에서 돌아와 로비를 다시 누를 수 있게 되면, '들어가기' 동작을 마치고 제자리로 돌아온다
  const interactive = !inputBlocked && !paused;
  useEffect(() => {
    if (!interactive) {
      mirrorVisit.current = null;
      mirrorDown.current = null;
      visit.current = null;
      neighborDown.current = null;
    }
    if (interactive && sim.scene?.phase === "hold") sim.endScene();
  }, [interactive, sim]);
  // 들어가는 동작 중에 다른 화면으로 가면 들어가기를 거두고 원래 자리에 선다(돌아와 남은 동작이 끝나며 판이 열리지 않게)
  useEffect(() => {
    if (paused && sim.scene?.phase === "in") sim.cancelScene();
  }, [paused, sim]);

  const onPointer = useCallback(
    (phase: LobbyPointerPhase, hit: PointerHit | null, x: number, y: number) => {
      // 편집 모드: 가구를 고르고 끈다. 저장하는 동안에는 누르지 못한다
      const editor = editorRef.current;
      if (editor) {
        if (savingRef.current) return;
        if (phase === "down") {
          setCameraOpen(false);
          if (editor.pointerDown(hit ?? EMPTY_HIT, x, y) === "red-first") showToast(EDIT_RED_FIRST);
        } else if (phase === "move") editor.pointerMove(hit ?? EMPTY_HIT, x, y);
        else if (phase === "up") {
          // 끌어 놓았거나(놓을 수 있는 자리), 고른 가구를 눌러 옮겼으면 놓는 소리를 낸다
          const before = editor.layout;
          const wasDragging = editor.dragging !== null;
          const notice = editor.pointerUp();
          if (notice === "cannot-place") showToast(EDIT_CANNOT_PLACE);
          else if (notice === "cannot-move-here") showToast(EDIT_CANNOT_MOVE_HERE);
          else if (notice === "fixed") showToast(EDIT_FIXED);
          else if (wasDragging || editor.layout !== before) playSfx("furniturePlace");
        }
        else editor.pointerCancel();
        refreshEdit();
        return;
      }
      // 시트를 연 동안에는 로비를 누르지 못한다. 막는 중에 누른 것이 남지 않게 지금 누르기도 거둔다.
      // 시트를 연 동안과 '들어가기' 동작을 하는 동안에는 로비를 누르지 못한다
      if (inputBlockedRef.current || sim.scene || travelingRef.current || fittingRef.current || cartOpenRef.current) {
        if (phase !== "move") sim.pointerCancel();
        return;
      }
      const now = Date.now();
      if (phase === "down") {
        setCameraOpen(false);
        // 새로 누르면 걸어가던 상품은 잊는다. 진열 상품을 눌렀으면 톡으로 끝날 때 그 상품 앞으로 간다
        pendingProductRef.current = null;
        visit.current = null;
        mirrorVisit.current = null;
        const here = areaRef.current;
        mirrorDown.current = isMirrorRoom(here) && hit?.mark && MIRROR_ROOMS[here].placeIds.some((id) => id === hit.mark) ? hit.mark : null;
        neighborDown.current = hit?.mark === "oliver" || hit?.mark === "hazel" ? hit.mark : null;
        productDownRef.current = hit?.product ?? null;
        // 펫이 아닌 곳을 누르면 펫 말풍선을 거둔다
        petDownRef.current = hit?.onPet === true;
        if (!petDownRef.current) pet.hush();
        sim.pointerDown(hit ?? EMPTY_HIT, x, y, now);
      } else if (phase === "move") sim.pointerMove(hit ?? EMPTY_HIT, x, y);
      else if (phase === "up") {
        const result = sim.pointerUp(now);
        if (result === "walk" && mirrorDown.current) mirrorVisit.current = { mark: mirrorDown.current };
        mirrorDown.current = null;
        if (result === "walk" && neighborDown.current) visit.current = { id: neighborDown.current, greeting: false };
        neighborDown.current = null;
        pendingProductRef.current = result === "walk" ? productDownRef.current : null;
        productDownRef.current = null;
        petDownRef.current = false;
        // 펫을 톡 누르면 학습 상태에 맞는 말(짝수 번째)과 영어 팁(홀수 번째)을 번갈아 한다
        if (result === "pet") {
          const said = petLine(petStatusRef.current, petTaps.current);
          petTaps.current += 1;
          pet.talk({ line: said.line, button: said.button }, said.action, now);
        }
      } else {
        productDownRef.current = null;
        petDownRef.current = false;
        sim.pointerCancel();
      }
      syncView();
    },
    [sim, pet, syncView, showToast, refreshEdit]
  );

  // ---------- 편집 모드 ----------
  const aliveRef = useRef(true);
  useEffect(
    () => () => {
      aliveRef.current = false;
    },
    []
  );
  const startEdit = () => {
    if (editorRef.current) return;
    // 앞 '완료'의 로딩 표시가 남아 있으면 내린다(꾸미기에서 '취소'로 나올 때 남은 표시가 보이지 않게)
    settleRoom();
    // 걷기·'들어가기' 동작을 거두고 선다(편집하는 동안 라이트루프는 숨는다)
    sim.relayout(Date.now());
    syncView();
    setCameraOpen(false);
    editorRef.current = new LobbyEditor(activeLobbyLayout());
    const { viewWidth } = cameraDistance.get();
    const editViewWidth = Math.max(viewWidth, roomFitViewWidth(screenWidth / Math.max(1, screenHeight)));
    cameraDistance.set({ viewWidth, editViewWidth });
    refreshEdit();
  };
  /**
   * 편집 모드에서 나온다. saved가 있으면 그 배치를 적용한다(없으면 그동안 받은 배치를 위 효과가 적용한다).
   * '완료'로 나오면(done) 로딩 표시를 띄우고, 저장한 배치는 3D를 다시 짓지 않고 적용한다.
   */
  const finishEdit = (saved: LobbyLayout | null, done = false) => {
    editorRef.current = null;
    setSaving(false);
    const distance = cameraDistance.get();
    if (distance.editViewWidth !== null) cameraDistance.set({ ...distance, editViewWidth: null });
    refreshEdit();
    if (saved) applyLayout(saved, true);
    if (done) startReturning();
  };
  const cancelEdit = () => {
    if (!editorRef.current || savingRef.current) return;
    finishEdit(null);
  };
  const resetEdit = () => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    editor.resetToDefault();
    refreshEdit();
  };
  const storeEdit = () => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    const storable = editor.storable;
    editor.store();
    if (storable) playSfx("furnitureRemove");
    refreshEdit();
  };
  const takeOutEdit = (item: StoredItem) => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    // 보관함 줄은 열린 채로 둔다(여러 개를 이어서 꺼낼 수 있고, 줄이 열린 채로도 꺼낸 가구를 끌 수 있다)
    const before = editor.layout;
    const notice = editor.takeOut(item.type, item.id);
    if (notice === "red-first") showToast(EDIT_RED_FIRST);
    else if (notice === "no-room") showToast(EDIT_NO_ROOM);
    else if (editor.layout !== before) playSfx("furniturePlace");
    refreshEdit();
  };
  const rotateEdit = () => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    const handle = editor.handle;
    editor.rotate();
    if (handle) playSfx("furnitureRotate");
    refreshEdit();
  };
  const finishEditWithSave = async () => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    if (!editor.canFinish) {
      showToast(EDIT_RED_FINISH);
      return;
    }
    if (!editor.changed || !onSaveLayout) {
      finishEdit(null, true);
      return;
    }
    setSaving(true);
    savingRef.current = true;
    try {
      const saved = await onSaveLayout(editor.result);
      if (aliveRef.current) finishEdit(saved, true);
    } catch {
      if (!aliveRef.current) return;
      setSaving(false);
      savingRef.current = false;
      showToast(EDIT_SAVE_FAILED);
    }
  };
  // 홈쇼핑 '바로 놓기': 꾸미기를 열고 산 가구를 보관함에서 꺼낸 채로 시작한다. 배치(layout)는 홈이 같은 렌더에서 먼저 넘겨, 위 효과가 먼저 적용한다
  const placeRequestKey = placeRequest?.key ?? null;
  // 로비가 새로 만들어질 때 이미 있던 요청은 처리하지 않는다(다시 마운트되어 꾸미기가 저절로 열리지 않게)
  const handledPlaceKey = useRef(placeRequestKey);
  const placeNowRef = useRef<(request: { itemId: string; type: string }) => void>(() => undefined);
  placeNowRef.current = (request) => {
    const place = () => {
      startEdit();
      if (editorRef.current) takeOutEdit({ id: request.itemId, type: request.type });
    };
    // 마을·가구점에 있으면 방으로 돌아온 뒤(어두워졌다 밝아진 뒤) 꾸미기를 연다
    if (areaRef.current !== "room") {
      setCartOpen(false);
      travelRef.current("room", place);
    }
    else place();
  };
  useEffect(() => {
    if (placeRequestKey === null || !placeRequest || placeRequestKey === handledPlaceKey.current) return;
    handledPlaceKey.current = placeRequestKey;
    placeNowRef.current({ itemId: placeRequest.itemId, type: placeRequest.type });
    // key가 바뀔 때만 한 번 한다
  }, [placeRequestKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const editingSent = useRef(false);
  useEffect(() => {
    if (editingSent.current === editing) return;
    editingSent.current = editing;
    onEditingChangeRef.current?.(editing);
  }, [editing]);
  const handleProjection = useCallback(
    (next: LobbyProjection) => {
      fpsListener.current?.(next.fps);
      onProjection?.(next);
    },
    [onProjection]
  );
  const shownToon = devPanel ? toon : HOME_TOON;
  // 장소 안내 말풍선의 버튼과 아래 메뉴 버튼. 말풍선 묶음·메뉴가 다시 그려지지 않게 늘 같은 함수를 넘기고, 하는 일은 지금 그린 화면의 것을 부른다
  /**
   * 계산대 '구매': 홈이 서버에 주문한다. 성공하면 장바구니를 비우고 창을 닫고 안내, 실패하면 서버 안내를 보이고 장바구니·창은 둔다.
   * 산 옷 중 옷집에서 입고 있던 옷은 입은 그대로 실제 착장으로 저장한다(개발 화면은 시험 착장만). 저장만 실패하면 옷은 산 채로 두고 안내한다.
   */
  const buyClothing = (items: { type: string; price: number }[], productIds: string[] = []) => {
    if (buying || items.length === 0) return;
    if (!onClothingOrder) {
      showToast("홈 화면에서 살 수 있어요");
      return;
    }
    setBuying(true);
    onClothingOrder(items)
      .then(() => {
        clearClothingCart();
        setCartOpen(false);
        showToast(`옷 ${items.length}개를 샀어요`, items[0].type);
        const look = shopLook;
        if (!look) return;
        const real = shownLook(baseWear, baseLook);
        const saved: WearLook = { ...real };
        let changed = false;
        for (const id of productIds) {
          const product = clothingProduct(id);
          if (!product) continue;
          const itemId = fittingItemId(product);
          const slot = (Object.keys(look) as WardrobeSlot[]).find((s) => look[s] === itemId);
          if (!slot || saved[slot] === itemId) continue;
          saved[slot] = itemId;
          changed = true;
          // 옷집 안에서 '벗기'·진열 해제로 돌아갈 옷도 산 옷으로
          if (shopBaseRef.current) shopBaseRef.current = { ...shopBaseRef.current, [slot]: itemId };
        }
        if (!changed) return;
        if (devPanel || !onSaveLook) setTestLook(saved);
        else void onSaveLook(saved).catch(() => showToast("산 옷을 입혀 두지 못했어요. 옷장에서 입어 주세요"));
      })
      .catch((error: unknown) => showToast(error instanceof Error && error.message ? error.message : "사지 못했어요. 다시 시도해 주세요"))
      .finally(() => setBuying(false));
  };
  /**
   * 가구점 계산대 '구매': 홈이 서버에 주문한다. 성공하면 장바구니를 비우고 창을 닫고, 주문 뒤 진열(산 가구는 빠진다)을 적용하고,
   * 아서가 고맙다고 말한다. 실패하면 서버 안내를 보이고 장바구니·창은 둔다.
   */
  const buyFurniture = (items: { type: string; price: number }[]) => {
    if (buying || items.length === 0) return;
    if (!onFurnitureOrder) {
      showToast("홈 화면에서 살 수 있어요");
      return;
    }
    setBuying(true);
    // 응답이 오기 전에 계정이 바뀌었으면(진열·장바구니는 이미 새 계정 것) 이 주문의 결과를 아무것도 적용하지 않는다
    const orderedBy = shopOwnerGeneration();
    onFurnitureOrder(items)
      .then((shop) => {
        if (shopOwnerGeneration() !== orderedBy) return;
        // 산 가구만 뺀다(주문을 기다리는 동안 새로 담은 가구는 남긴다)
        for (const item of items) removeFromFurnitureCart(item.type);
        // 구매 전에 보낸 진열 응답은 버리고 주문 뒤 진열을 쓴다(읽지 못했으면 다시 받는다)
        if (shop) {
          invalidateShopLoads();
          setShopStock(shop.slots);
        } else loadShop();
        setCartOpen(false);
        showToast(`가구 ${items.length}개를 샀어요. 방 보관함에 넣었어요`);
        sim.greetShopkeeper(Date.now(), SHOPKEEPER_THANKS);
        syncView();
      })
      .catch((error: unknown) => {
        if (shopOwnerGeneration() !== orderedBy) return;
        showToast(error instanceof Error && error.message ? error.message : "사지 못했어요. 다시 시도해 주세요");
      })
      .finally(() => setBuying(false));
  };
  /**
   * 피팅룸에서 나온다. finished가 null이면 '취소'(들어오기 전 착장), 아니면 '끝내기': 가지지 않은 등록된 상품은 장바구니에 담고 그 부위를 들어오기 전 옷으로,
   * 가진 옷으로 바꾼 착장은 입은 채 옷장에 저장한다(개발 화면은 시험 착장만). 커튼을 열고(입구를 풂) 방 앞으로 걸어 나온다.
   */
  const leaveFitting = (finished: WearLook | null, toAdd: string[] = []) => {
    const fitting = fittingRef.current;
    if (!fitting) return;
    const base = fitting.base;
    if (finished) {
      // 실제 착장(옷장·시험 착장)과, 나온 뒤의 옷집 임시 착장(가지지 않은 옷은 들어오기 전 옷으로)
      const real = shownLook(baseWear, baseLook);
      const saved: WearLook = { ...real };
      const afterShop: WearLook = { ...base };
      let added = 0;
      for (const productId of toAdd) {
        if (addToClothingCart(productId)) added += 1;
      }
      for (const slot of Object.keys(finished) as WardrobeSlot[]) {
        const id = finished[slot];
        if (id === null || ownsWearable(id, ownedSet)) {
          saved[slot] = id;
          afterShop[slot] = id;
        }
      }
      // 가진 옷으로 바꾼 착장은 입은 채 옷장에 저장한다(실제 착장과 다를 때만)
      const changed = (Object.keys(saved) as WardrobeSlot[]).some((slot) => saved[slot] !== real[slot]);
      if (changed) {
        if (devPanel || !onSaveLook) setTestLook(saved);
        else
          void onSaveLook(saved).then(() => playSfx("outfitChange")).catch(() => {
            // 저장에 실패하면 들어오기 전 착장(피팅 시작 착장)으로 돌리고 안내한다. 그사이 옷집을 나갔으면 옷집 착장은 이미 버렸으니 되살리지 않는다
            if (shopBaseRef.current) setShopLook(base);
            showToast("옷을 저장하지 못했어요");
          });
      }
      setShopLook(afterShop);
      if (added > 0) {
        setCartAddition((count) => count + 1);
        showToast(`장바구니에 ${added}개 담았어요`);
      }
    }
    setFittingFocus(null);
    setFittingLook(null);
    playSfx("curtainOpen");
    setClothingCurtainClosed(null);
    setCurtainFloor(null);
    fitting.phase = "walk-out";
    const approach = CLOTHING_FITTING_ROOMS[fitting.floor].approach;
    if (!sim.goTo({ x: approach.x, z: approach.z }, null)) fittingRef.current = null;
    syncView();
  };
  const openCart = () => {
    sim.pointerCancel();
    setCartOpen(true);
  };
  const pressPlaceRef = useRef<(id: PlaceId) => void>(() => {});
  pressPlaceRef.current = (id: PlaceId) => {
    // 걷기 시작해 이 안내가 사라졌는데 아직 다시 그리기 전이면 누르지 않은 것으로 본다
    if (sim.snapshot(Date.now()).place !== id) return;
    // 방의 '나가기'는 마을로, 마을 집의 '들어가기'는 방으로 간다
    if (id === "door") {
      travel("village");
      return;
    }
    if (id === "home") {
      travel("room");
      return;
    }
    // 마을 가구점의 '들어가기'는 실내로, 실내 출입문의 '나가기'는 마을 가구점 문 앞으로 간다
    if (id === "furnitureShop") {
      // 전에 받지 못한 상품은 다시 받아 본다(기다리지 않고 들어간다. 받는 대로 진열대에 나타난다)
      retryShopFiles();
      travel("shop");
      return;
    }
    if (isResidentInterior(id)) {
      travel(id);
      return;
    }
    // 마을 올리버 집 앞 우체통의 '엽서 열기': 홈의 오늘의 엽서 창을 연다(로비 우체통 버튼과 같은 창)
    if (id === "oliverMailbox") {
      sim.pointerCancel();
      if (onOpenPostcard) onOpenPostcard();
      else showToast("오늘의 엽서는 홈에서 열 수 있어요");
      return;
    }
    if (id === "shopExit" || id === "oliverExit" || id === "hazelExit" || id === "leoExit" || id === "celineExit") {
      leaveShop();
      return;
    }
    // 마을 옷집의 '들어가기'는 1층으로, 1층 출입문의 '나가기'는 마을 옷집 문 앞으로, 계단은 다른 층으로
    if (id === "clothingShop") {
      travel("clothing1");
      return;
    }
    if (id === "clothingExit") {
      leaveShop();
      return;
    }
    if (id === "clothingUp") {
      travel("clothing2");
      return;
    }
    if (id === "clothingDown") {
      travel("clothing1");
      return;
    }
    // 계산대의 '계산하기': 장바구니 창을 연다
    if (id === "clothingCheckout") {
      openCart();
      return;
    }
    // 피팅룸의 '들어가기': 들어오기 전 착장을 기억하고 그 방 안까지 걸어 들어간다
    const fittingFloor = clothingFittingFloorOf(id);
    if (fittingFloor) {
      const inside = CLOTHING_FITTING_ROOMS[fittingFloor].inside;
      sim.pointerCancel();
      if (sim.goTo({ x: inside.x, z: inside.z }, null)) {
        fittingRef.current = { floor: fittingFloor, phase: "walk-in", base: shopLook ?? shownLook(baseWear, baseLook) };
        syncView();
      }
      return;
    }
    // 가구점 계산대: 로그인했으면 '계산하기'(장바구니 창), 손님이면 '인사하기'(라룹이가 손을 흔들고 아서 머리 위에 인사 말풍선이 뜬다)
    if (id === "shopCounter") {
      if (signedIn) {
        sim.pointerCancel();
        setCartOpen(true);
        return;
      }
      sim.greetShopkeeper(Date.now());
      // 아서도 손을 흔들어 답한다(동작 줄이기면 하지 않는다)
      cueNpcGreet();
      syncView();
      return;
    }
    // 진열대의 '담기': 그 진열대 상품을 장바구니에 담는다(담을 수 있을 때만 버튼이 있다)
    const slot = shopSlotIndex(id);
    if (slot >= 0) {
      if (addSlotToFurnitureCart(slot)) {
        setCartAddition((count) => count + 1);
        showToast("장바구니에 담았어요");
      }
      return;
    }
    // 장소마다 동작(생각하기·의자에 앉기·책 꺼내기)을 한 뒤 들어간다. 동작이 없거나 "동작 줄이기"면 바로 들어간다
    if (sim.startScene(id, Date.now())) {
      syncView();
      return;
    }
    enterPlace(id);
  };
  const pressPlace = useCallback((id: PlaceId) => pressPlaceRef.current(id), []);
  const pressMenuRef = useRef<(item: (typeof MENU)[number]) => void>(() => {});
  pressMenuRef.current = (item) => {
    // '들어가기' 동작 중이면 거두고 이 메뉴가 하는 일을 바로 한다
    sim.cancelScene();
    if (onMenu) onMenu(item.id);
    else showToast(`${item.label} 화면으로 가요`);
  };
  const pressMenu = useCallback((item: (typeof MENU)[number]) => pressMenuRef.current(item), []);
  // 펫 말풍선 버튼: 이어 쓰기(홈의 이어 쓰기 버튼과 같은 일, 없으면 질문 고르기) 또는 질문 고르기('질문에 답하기' 팻말과 같은 일)
  const idleButtonRef = useRef(idleButton);
  idleButtonRef.current = idleButton;
  const pressPetButton = useCallback(
    (kind: PetButtonKind) => {
      pet.hush();
      syncView();
      const resume = idleButtonRef.current;
      if (kind === "resume" && resume) resume.onPress();
      else pressMenuRef.current(MENU[0]);
    },
    [pet, syncView]
  );
  // 옷집 피팅 창이 떠 있는 동안
  const fittingShown = fittingLook !== null && clothingFloorOf(area) !== null;
  // ---------- 위·오른쪽·아래 버튼(연속 칩, 둥근 버튼 줄, 할 일 팻말) ----------
  // 움직임(불꽃·얼굴·흔들림)은 로비가 보이고 앱이 앞에 있고 동작 줄이기가 꺼져 있을 때만 돈다
  const hudPlaying = useHudIdleMotion(paused, reduceMotion);
  const hero = useMemo(() => buildStreakHero(streak), [streak]);
  const hudVisible = roomShown && !showRoomCover && !returning && !traveling && loadingText === null;
  // 둥근 버튼 줄은 꾸미기·피팅 중에는 숨는다. '꾸미기'는 방에서만(전에 위 줄 '꾸미기'·'홈쇼핑'이 보이던 조건과 같다)
  const hudColumnShown = hudVisible && !editing && !fittingShown;
  const decorateAvailable = Boolean(onSaveLayout) && area === "room";
  const hudButtons: HudMenuId[] = [
    ...(profileMenu && profileMenu.length > 0 ? (["profile"] as const) : []),
    ...(decorateAvailable ? (["decorate"] as const) : []),
    "options"
  ];
  // 열린 메뉴는 그 버튼이 보이는 동안만 둔다(꾸미기를 시작하거나 장소를 옮기거나 다른 화면으로 가면 닫힌다)
  // 맨 윗줄 오른쪽 룹 잔액 알약: 홈쇼핑을 쓸 수 있으면(onOpenShop) 꾸미기 중이 아닐 때 방·마을·가게 어디서나 보인다.
  // 누르면 홈쇼핑을 여는 것은 방에서만이다(홈쇼핑에서 산 가구를 바로 방에 놓기 때문). 밖에서는 잔액만 보인다.
  // 잔액을 모르면 알약은 숨기고, 칩은 알약이 들어갈 자리를 0룹 기준으로 남겨 잔액이 늦게 와도 칩 모양이 바뀌지 않게 한다
  const balanceSlot = Boolean(onOpenShop) && !editing;
  const menuBalance = shopBalance !== null ? formatBalance(shopBalance, screenWidth) : null;
  const topRow = lobbyTopRowLayout(screenWidth, balanceSlot ? (shopBalance ?? 0) : null);
  const openHudMenu = hudMenu && hudColumnShown && !paused && hudButtons.includes(hudMenu) ? hudMenu : null;
  useEffect(() => {
    if (hudMenu !== null && openHudMenu === null) setHudMenu(null);
  }, [hudMenu, openHudMenu]);
  useEffect(() => {
    setHudMenu(null);
    setCartAddition(0);
  }, [area]);
  const headerTop = insets.top + (editing ? 10 : 4);
  const canShowVillageGuide = area === "village" && hudVisible && !inputBlocked && !paused;
  const [villageGuide, setVillageGuide] = useState(false);
  const villageGuideSeen = useRef(false);
  useEffect(() => {
    if (!canShowVillageGuide) {
      setVillageGuide(false);
      return;
    }
    if (villageGuideSeen.current) return;
    let active = true;
    void AsyncStorage.getItem(VILLAGE_GUIDE_KEY).then((seen) => {
      if (!active) return;
      villageGuideSeen.current = true;
      if (seen !== null) return;
      setVillageGuide(true);
      void AsyncStorage.setItem(VILLAGE_GUIDE_KEY, "1").catch(() => undefined);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [canShowVillageGuide]);
  const heroBottom = headerTop + streakHeroHeight(hero.flame);
  const hudColumnTop = heroBottom + HUD_BELOW_HERO;
  const hudSlotTop = (id: HudMenuId) => hudColumnTop + hudButtons.indexOf(id) * (HUD_ROUND_SLOT_HEIGHT + HUD_COLUMN_GAP);
  const toggleHudMenu = (id: HudMenuId) => setHudMenu((current) => (current === id ? null : id));
  /** 메뉴에서 고르면 메뉴를 닫고, '들어가기' 동작 중이면 거둔 뒤 그 일을 한다(아래 팻말과 같다). */
  const chooseHudItem = (run: () => void) => {
    setHudMenu(null);
    sim.cancelScene();
    run();
  };
  // 계산 창의 '지금 입고 있는 옷': 옷집 임시 착장 중 가지지 않았고 장바구니에 없는 진열 상품(같은 옷은 한 번)
  const wornToBuy = useMemo(() => {
    const ids: string[] = [];
    if (!shopLook) return ids;
    const wornItems = new Set(Object.values(shopLook).filter((id): id is string => id !== null));
    const seen = new Set<string>();
    for (const product of CLOTHING_PRODUCTS) {
      const itemId = fittingItemId(product);
      if (!wornItems.has(itemId) || seen.has(itemId) || ownsWearable(itemId, ownedSet)) continue;
      if (!clothingDisplayedNow[product.id] || clothingCartNow.includes(product.id)) continue;
      seen.add(itemId);
      ids.push(product.id);
    }
    return ids;
  }, [shopLook, ownedSet, clothingDisplayedNow, clothingCartNow]);
  // 진열대 앞 상호작용 칸의 상품(피팅·계산대 창 중에는 없다. 뒤로 키로 닫은 상품은 다른 상품을 고르거나 멀어질 때까지 숨긴다)
  const selectedProduct = clothingSelected ? clothingProduct(clothingSelected) : undefined;
  const selectedItemId = selectedProduct ? fittingItemId(selectedProduct) : null;
  const productPanelId =
    clothingFloorOf(area) && fittingLook === null && !cartOpen && clothingSelected !== dismissedProduct ? clothingSelected : null;
  useEffect(() => {
    if (dismissedProduct !== null && clothingSelected !== dismissedProduct) setDismissedProduct(null);
  }, [clothingSelected, dismissedProduct]);

  /**
   * Android 뒤로 키(2026-12-01): 하나씩 닫는다. 이동 중(어두운 화면·가게 NPC 인사 기다림)에는 삼키기만 한다 →
   * 꾸미기(카메라 거리 창 → 꾸미기 취소) → 계산대 창 → 피팅룸 → 오른쪽 메뉴 → 상품 창 → '들어가기' 동작 → 라룹이 펫 말풍선 →
   * 가게 안이면 마을로(출입문 '나가기'와 같다) → 마을·방에서는 종료 확인(confirmExitOnBack일 때만. 아니면 가로채지 않는다).
   * 마을에서 뒤로 키로 방에 돌아가지 않는다(2026-12-04 사용자 결정: 마을에서도 방과 같이 종료를 확인한다).
   * 계산대·피팅 창은 Modal이라 기기에서는 창이 먼저 받지만, 처리기도 같은 순서로 닫게 둔다.
   */
  const handleBack = (): boolean => {
    if (travelingRef.current || farewellTimer.current || (!roomShown && areaRef.current !== "room")) return true;
    if (editorRef.current) {
      if (cameraOpen) setCameraOpen(false);
      else cancelEdit();
      return true;
    }
    if (cartOpenRef.current) {
      if (!buying) setCartOpen(false);
      return true;
    }
    const fitting = fittingRef.current;
    if (fitting) {
      // 걸어 들어가고 나오는 동안은 기다린다
      if (fitting.phase === "inside") leaveFitting(null);
      return true;
    }
    if (openHudMenu) {
      setHudMenu(null);
      return true;
    }
    if (productPanelId !== null) {
      setDismissedProduct(productPanelId);
      return true;
    }
    if (sim.scene?.phase === "in") {
      sim.cancelScene();
      syncView();
      return true;
    }
    if (pet.bubble(Date.now())) {
      pet.hush();
      syncView();
      return true;
    }
    const now = areaRef.current;
    if (now === "shop" || isResidentInterior(now) || clothingFloorOf(now)) {
      leaveShop();
      return true;
    }
    if (!confirmExitOnBack) return false;
    setExitConfirmOpen(true);
    return true;
  };
  const handleBackRef = useRef(handleBack);
  handleBackRef.current = handleBack;
  // 다른 화면 아래에 깔려 있거나(2D 스택 화면이 위에 있음) 홈의 판이 열려 있으면 가로채지 않는다(그 화면·판의 뒤로 가기 그대로)
  const backActive = !paused && !inputBlocked;
  useEffect(() => {
    if (!backActive) return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => handleBackRef.current());
    return () => subscription.remove();
  }, [backActive]);

  return (
    <View style={styles.root}
      onTouchStart={() => {
        touch.current.down = true;
        if (villageGuide) setVillageGuide(false);
      }}
      onTouchEnd={(event) => { touch.current = { down: event.nativeEvent.touches.length > 0, last: Date.now() }; }}
      onTouchCancel={() => { touch.current = { down: false, last: Date.now() }; }}
    >
      {roomReady ? (
      <LobbyCanvas
        villageData={villageData}
        villageLayoutKey={villageLayoutKey}
        villagePreparation={villagePreparation}
        roomIdle={roomShown && villageLayoutReady && !traveling && !paused && !editing && !returning &&
          !inputBlocked && !hudMenu && !cameraOpen && !panelOpen ? roomIdle : undefined}
        key={canvasKey}
        sim={sim}
        pet={pet}
        petShown={petShown}
        cameraDistance={cameraDistance}
        toon={shownToon}
        onFrame={onFrame}
        onPointer={onPointer}
        onProject={handleProjection}
        onOverlayFrame={onOverlayFrame}
        paused={paused}
        idleBehindSheet={inputBlocked || fittingShown || cartOpen}
        daylight={daylight}
        daylightSelection={daylightSelection}
        meteorRequest={meteorRequest}
        layoutKey={layoutKey}
        edit={editView}
        editLive={editLive}
        onRoomShown={showRoom}
        onRoomReady={onRoomReady}
        onSceneStart={restartScene}
        settleKey={settleKey}
        onRoomSettled={settleRoom}
        area={area}
        onVillageReady={onVillageReady}
        onVillageFailed={onVillageFailed}
        onShopReady={onInteriorReady}
        onShopFailed={onShopFailed}
        npcReaction={isMirrorRoom(area) ? mirrorReaction : npcReaction}
        onNeighborGreeted={onNeighborGreeted}
        onClothingReady={onInteriorReady}
        onClothingFailed={onClothingFailed}
        clothingSelected={clothingSelected}
        clothingCurtainClosed={curtainFloor}
        clothingFittingFocus={fittingFocus}
        wear={wear}
        look={look}
      />
      ) : null}

      {/* 꾸미기 '완료'로 나온 뒤: 방은 보이는 채로 가운데 작은 판 */}
      {returning && roomShown && !editing ? (
        <View pointerEvents="none" style={styles.returningWrap}>
          <View style={styles.returning} accessibilityLiveRegion="polite">
            <ActivityIndicator color="#FFFFFF" />
            <Text style={styles.returningText}>방을 정리하고 있어요</Text>
          </View>
        </View>
      ) : null}

      {/* 편집 모드, 방이 보이기 전, '완료' 뒤 로딩 표시가 떠 있는 동안에는 이름표·장소 안내·말풍선을 숨긴다 */}
      {editing || !roomShown || returning ? null : placesOf(area).map((id) => (
        <Animated.View
          key={id}
          pointerEvents="none"
          style={[
            styles.label,
            {
              // 네이티브 애니메이션은 자리를 transform으로만 옮길 수 있다(styles.label의 가운데 맞춤 이동도 여기서 함께 한다)
              transform: [{ translateX: labelPos[id].left }, { translateY: labelPos[id].top }, { translateX: -40 }, { translateY: -22 }]
            }
          ]}
        >
          {id === npcLabel && !reduceMotion ? (
            <Animated.Text style={[styles.labelText, { transform: [{ scale: greetingScale }] }]}>{markInfo(id).label}</Animated.Text>
          ) : (
            <Text style={styles.labelText}>{markInfo(id).label}</Text>
          )}
        </Animated.View>
      ))}

      {/* 옷집에서 선택한 상품의 이름표: 그 진열대의 이름표 자리(textAnchor)를 따라간다. 이름과 가격 글(판매 준비 중·가진 옷).
          아래 상품 창이 떠 있으면 창이 이름·가격을 보이므로 숨긴다(이름이 두 번 나오지 않게) */}
      {editing || !roomShown || returning || !clothingSelected || !clothingFloorOf(area) || productPanelId !== null ? null : (
        <Animated.View
          pointerEvents="none"
          testID="clothing-product-label"
          style={[
            styles.productLabel,
            {
              opacity: productLabelPos.shown,
              transform: [{ translateX: productLabelPos.left }, { translateY: productLabelPos.top }, { translateX: -PRODUCT_LABEL_WIDTH / 2 }, { translateY: -20 }]
            }
          ]}
        >
          <Text style={styles.productLabelText} numberOfLines={2}>
            {productLabelText(clothingSelected, ownedSet)}
          </Text>
        </Animated.View>
      )}

      {/* 장소 안내 말풍선과 인사·짧은 말 말풍선. 편집 모드, 방이 보이기 전, '완료' 뒤 로딩 표시가 떠 있는 동안에는 숨긴다 */}
      <LobbyBubbles
        reduceMotion={reduceMotion}
        viewStore={viewStore}
        settleStore={settleStore}
        area={area}
        hidden={editing || !roomShown || returning}
        sim={sim}
        bubbleLeft={bubbleLeft}
        bubbleTop={bubbleTop}
        bubbleOpacity={bubbleOpacity}
        placeOpacity={placeOpacity}
        renderedLine={renderedLine}
        applyOverlay={applyOverlay}
        idleButton={idleButton}
        onPlaceButton={pressPlace}
        npcAnchor={labelPos[npcLabel ?? "shopCounter"]}
        topInset={insets.top}
        petAnchor={petAnchor}
        onPetButton={pressPetButton}
      />

      {/* 옷집 피팅 중에는 위쪽 버튼·표시를 숨겨 라룹이 머리를 가리지 않게 한다 */}
      {!hudVisible || fittingShown ? null : (
        <View pointerEvents="box-none" style={[styles.header, { top: headerTop }]}>
        {editing ? (
          // 편집 모드의 위 여백: 왼쪽에 취소·처음 배치로, 오른쪽에 완료·카메라(안내 문구는 이 줄 바로 밑)
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving }}
              disabled={saving}
              style={[styles.editTopButton, saving && styles.editButtonBusy]}
              onPress={cancelEdit}
            >
              <Text style={styles.editButtonText}>취소</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving }}
              disabled={saving}
              style={[styles.editTopButton, saving && styles.editButtonBusy]}
              onPress={resetEdit}
            >
              <Text style={styles.editButtonText}>처음 배치로</Text>
            </Pressable>
          </View>
        ) : (
          // 맨 윗줄은 연속 칩과 룹 잔액 알약(꾸미기는 오른쪽 '꾸미기' 메뉴로, 카메라 거리는 '옵션' 메뉴로 옮겼다)
          <>
            <StreakHero hero={hero} playing={hudPlaying} onPress={onStreakPress} width={topRow.heroWidth} showWeek={topRow.showWeek} />
            {balanceSlot && onOpenShop && shopBalance !== null && topRow.balanceText ? (
              <View pointerEvents="box-none" style={styles.balanceSlot}>
                <BalancePill
                  balance={shopBalance}
                  text={topRow.balanceText}
                  fontScale={topRow.balanceFontScale}
                  onPress={decorateAvailable ? () => chooseHudItem(onOpenShop) : undefined}
                />
              </View>
            ) : null}
          </>
        )}
        {editing ? (
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving || !editView?.canFinish }}
              disabled={saving}
              style={[styles.editTopButton, styles.editDone, (saving || !editView?.canFinish) && styles.editButtonBusy]}
              onPress={() => void finishEditWithSave()}
            >
              <Text style={[styles.editButtonText, styles.editDoneText]}>{saving ? "저장 중…" : "완료"}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="카메라 거리 설정"
              accessibilityState={{ expanded: cameraOpen }}
              style={styles.iconButton}
              onPress={() => setCameraOpen((open) => !open)}
            >
              <Text style={styles.iconText}>⌕</Text>
            </Pressable>
          </View>
        ) : null}
        </View>
      )}

      {/* 옷집 안에서는 장바구니 칩이 개수와 상관없이(0 포함) 늘 같은 자리에 보인다. 가구점은 담은 개수가 0이면 숨긴다. 연속 칩 아래 왼쪽에 둔다 */}
      {hudColumnShown && (shopCartCount > 0 || inClothingShop) ? (
        <ShopBounce event={cartAddition || null} onComplete={() => setCartAddition(0)} reduceMotion={reduceMotion} style={[styles.cartPosition, { top: heroBottom + 8 }]}>
          <CartChip
            accessibilityRole={inClothingShop ? "button" : undefined}
            pointerEvents={inClothingShop ? "auto" : "none"}
            disabled={!interactive || traveling || fittingRef.current?.phase === "walk-in"}
            onPress={inClothingShop ? openCart : undefined}
            style={styles.cartChip}
            accessibilityLabel={`장바구니 ${shopCartCount}`}
          >
            <Text style={styles.chipText}>장바구니 {shopCartCount}</Text>
          </CartChip>
        </ShopBounce>
      ) : null}

      {/* 안내 문구는 같은 높이의 알림(토스트)이나 카메라 거리 판이 떠 있는 동안 숨긴다 */}
      {editing && !toast && !cameraOpen ? (
        <View pointerEvents="none" style={[styles.editGuideRow, { top: insets.top + 62 }]}>
          <View style={styles.editGuide}>
            <Text style={styles.editGuideText}>{EDIT_GUIDE}</Text>
          </View>
        </View>
      ) : null}

      {editing && cameraOpen && !fittingShown ? (
        <View accessibilityLabel="카메라 거리" style={[styles.popover, { top: insets.top + 62 }]}>
          <CameraDistanceControls store={cameraDistance} onClose={() => setCameraOpen(false)} />
        </View>
      ) : null}

      {hudVisible && __DEV__ && showFps && !fittingShown ? (
        <View pointerEvents="none" style={[styles.fps, { top: editing ? insets.top + 60 : hudColumnTop + 36 }]}>
          <FpsText fpsListener={fpsListener} actionListener={actionListener} sim={sim} />
        </View>
      ) : null}

      <ConfirmSheet
        visible={exitConfirmOpen}
        title={EXIT_CONFIRM_TITLE}
        message={EXIT_CONFIRM_MESSAGE}
        confirmLabel="앱 닫기"
        onCancel={() => setExitConfirmOpen(false)}
        onConfirm={() => {
          setExitConfirmOpen(false);
          BackHandler.exitApp();
        }}
        testID="exit-confirm"
      />

      {toast ? (
        <View accessibilityRole="alert" pointerEvents="none" style={[styles.toast, { top: editing ? insets.top + 62 : hudColumnTop }]}>
          {purchasedItem ? (
            <ShopBounce event={purchasedItem} reduceMotion={reduceMotion} style={styles.purchasedImage}>
              <ClothingItemImage itemId={purchasedItem} slot={wearableSlotOf(purchasedItem) ?? "top"} />
            </ShopBounce>
          ) : null}
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      {/* 꾸미기 중에는 보관함 줄을 화면 아래·좌우 끝까지 붙인다 */}
      <View pointerEvents="box-none" style={editing ? styles.bottomEdit : [styles.bottom, { bottom: bottomPad + 12 }]}>
        {devPanel && panelOpen ? (
          <View style={styles.panel}>
            <View style={styles.actionGrid}>
              {TEST_ACTIONS.map((type) => (
                <Pressable
                  key={type}
                  accessibilityRole="button"
                  style={styles.actionButton}
                  onPress={() => {
                    sim.playAction(type);
                    syncView();
                  }}
                >
                  <Text style={styles.actionText}>{ACTION_LABELS[type]}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>라룹이 펫</Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="라룹이 펫 보이기"
                accessibilityState={{ selected: petShown }}
                style={[styles.stepButton, petShown && styles.stepButtonOn]}
                onPress={() => setPetShown((shown) => !shown)}
              >
                <Text style={[styles.stepText, petShown && styles.stepTextOn]}>{petShown ? "보임" : "숨김"}</Text>
              </Pressable>
            </View>
            <Text style={styles.panelLabel}>구역</Text>
            <View style={styles.row}>
              {DEV_AREAS.map((next) => (
                <Pressable
                  key={next}
                  accessibilityRole="button"
                  accessibilityState={{ selected: area === next }}
                  style={[styles.stepButton, area === next && styles.stepButtonOn]}
                  onPress={() => switchArea(next)}
                >
                  <Text style={[styles.stepText, area === next && styles.stepTextOn]}>{AREA_LABELS[next]}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>옷집 진열 시험</Text>
            <View style={[styles.row, styles.rowWrap]}>
              {CLOTHING_PRODUCTS.map((product) => {
                const on = clothingDisplayedNow[product.id] === true;
                return (
                  <Pressable
                    key={product.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${product.name} 진열`}
                    accessibilityState={{ selected: on }}
                    style={[styles.stepButton, on && styles.stepButtonOn]}
                    onPress={() => setClothingDisplayed(product.id, !on)}
                  >
                    <Text style={[styles.stepText, on && styles.stepTextOn]}>
                      {product.floor}층 {product.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.panelLabel}>가구점 품절 시험</Text>
            <View style={[styles.row, styles.rowWrap]}>
              {SHOP_SLOTS.map((_, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`진열대 ${i + 1} 품절`}
                  accessibilityState={{ selected: shopVacant[i] === true }}
                  style={[styles.stepButton, shopVacant[i] && styles.stepButtonOn]}
                  onPress={() => setShopSlotVacant(i, !shopVacant[i])}
                >
                  <Text style={[styles.stepText, shopVacant[i] && styles.stepTextOn]}>{i + 1} 품절</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>착용 시험</Text>
            <View style={[styles.row, styles.rowWrap]}>
              {WEAR_SLOTS.map(({ slot, label }) => (
                <Pressable
                  key={slot}
                  accessibilityRole="button"
                  accessibilityState={{ selected: wear[slot] }}
                  style={[styles.stepButton, wear[slot] && styles.stepButtonOn]}
                  onPress={() => toggleTestSlot(slot)}
                >
                  <Text style={[styles.stepText, wear[slot] && styles.stepTextOn]}>{label}</Text>
                </Pressable>
              ))}
              {EXTRA_WEAR_SLOTS.map(({ slot, label }) => (
                <Pressable
                  key={slot}
                  accessibilityRole="button"
                  accessibilityState={{ selected: testLook[slot] !== null }}
                  style={[styles.stepButton, testLook[slot] !== null && styles.stepButtonOn]}
                  onPress={() => toggleTestSlot(slot)}
                >
                  <Text style={[styles.stepText, testLook[slot] !== null && styles.stepTextOn]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>착용 바꾸기</Text>
            <View style={[styles.row, styles.rowWrap]}>
              {[...WEAR_SLOTS, ...EXTRA_WEAR_SLOTS].map(({ slot, label }) => (
                <Pressable key={slot} accessibilityRole="button" style={styles.stepButton} onPress={() => cycleTestSlot(slot)}>
                  <Text style={styles.stepText}>{label} 바꾸기</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>걷는 속도 {speed.toFixed(1)}</Text>
            <SimpleSlider label="걷는 속도" value={speed} min={1.4} max={4} step={0.1} onChange={setSpeed} valueText={speed.toFixed(1)} />
            <Text style={styles.panelLabel}>돌아서는 빠르기 {turn.toFixed(1)}</Text>
            <SimpleSlider label="돌아서는 빠르기" value={turn} min={3} max={20} step={0.5} onChange={setTurn} valueText={turn.toFixed(1)} />
            <Text style={styles.panelLabel}>명암 단계</Text>
            <View style={styles.row}>
              {([2, 3] as const).map((steps) => (
                <Pressable
                  key={steps}
                  accessibilityRole="button"
                  accessibilityState={{ selected: toon.steps === steps }}
                  style={[styles.stepButton, toon.steps === steps && styles.stepButtonOn]}
                  onPress={() => setToon((t) => ({ ...t, steps }))}
                >
                  <Text style={[styles.stepText, toon.steps === steps && styles.stepTextOn]}>{steps}단</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>외곽선 굵기 {toon.outline.toFixed(1)}배</Text>
            <SimpleSlider
              label="외곽선 굵기"
              value={toon.outline}
              min={0.5}
              max={2.5}
              step={0.1}
              onChange={(outline) => setToon((t) => ({ ...t, outline }))}
              valueText={`${toon.outline.toFixed(1)}배`}
            />
            <Text style={styles.panelLabel}>
              시각 {clockText(shownHours)}
              {clockOverride ? "" : " (지금)"} · {DAY_PHASE_LABEL[daylight.phase]}
            </Text>
            <View style={[styles.row, styles.rowWrap]}>
              {DAY_PHASES.map((phase) => {
                const on = daylight.phase === phase;
                return (
                  <Pressable
                    key={phase}
                    testID={`lobby3d-dev-phase-${phase}`}
                    accessibilityRole="button"
                    accessibilityLabel={`시간대 ${DAY_PHASE_LABEL[phase]}`}
                    accessibilityState={{ selected: on }}
                    style={[styles.stepButton, on && styles.stepButtonOn]}
                    onPress={() => setClockOverride({ hours: phasePresetHours(phase, shownMonth, clock.getFullYear()), month: shownMonth })}
                  >
                    <Text style={[styles.stepText, on && styles.stepTextOn]}>{DAY_PHASE_LABEL[phase]}</Text>
                  </Pressable>
                );
              })}
            </View>
            <SimpleSlider
              label="시각"
              value={shownHours}
              min={0}
              max={24}
              step={0.25}
              onChange={(hours) => setClockOverride({ hours, month: shownMonth })}
              valueText={clockText(shownHours)}
            />
            <Text style={styles.panelLabel}>달 {shownMonth}월</Text>
            <SimpleSlider
              label="달"
              value={shownMonth}
              min={1}
              max={12}
              step={1}
              onChange={(month) => setClockOverride({ hours: shownHours, month })}
              valueText={`${shownMonth}월`}
            />
            <Pressable
              accessibilityRole="button"
              style={[styles.stepButton, styles.clockButton]}
              onPress={() => setClockOverride(null)}
            >
              <Text style={styles.stepText}>지금 시각으로</Text>
            </Pressable>
            <Text style={styles.panelLabel}>
              날씨 {weatherOverride ?? `서울 실시간 ${liveWeather.condition}`}
              {liveWeather.temperatureC !== null ? ` · ${liveWeather.temperatureC}°C` : ""}
              {liveWeather.source.toLowerCase() === "fallback" ? " (못 받음)" : liveWeather.stale ? " (오래됨)" : ""}
            </Text>
            <View style={[styles.row, styles.rowWrap]}>
              {([null, ...WEATHER_CONDITIONS] as const).map((condition) => {
                const on = weatherOverride === condition;
                return (
                  <Pressable
                    key={condition ?? "live"}
                    accessibilityRole="button"
                    accessibilityLabel={`날씨 ${condition ?? "실시간"}`}
                    accessibilityState={{ selected: on }}
                    style={[styles.stepButton, on && styles.stepButtonOn]}
                    onPress={() => setWeatherOverride(condition)}
                  >
                    <Text style={[styles.stepText, on && styles.stepTextOn]}>{condition ? WEATHER_LABEL[condition] : "실시간"}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.panelLabel}>특수 연출 시험</Text>
            <View style={[styles.row, styles.rowWrap]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: forceRainbow }}
                style={[styles.stepButton, forceRainbow && styles.stepButtonOn]}
                onPress={() => setForceRainbow((on) => !on)}
              >
                <Text style={[styles.stepText, forceRainbow && styles.stepTextOn]}>무지개</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: forceMeteors }}
                style={[styles.stepButton, forceMeteors && styles.stepButtonOn]}
                onPress={() => setForceMeteors((on) => !on)}
              >
                <Text style={[styles.stepText, forceMeteors && styles.stepTextOn]}>별똥별 계속</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.stepButton} onPress={() => setMeteorRequest((n) => n + 1)}>
                <Text style={styles.stepText}>별똥별 지금</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.stepButton} onPress={requestLightningFlash}>
                <Text style={styles.stepText}>번개 지금</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {devPanel ? (
          <Pressable accessibilityRole="button" style={styles.panelToggle} onPress={() => setPanelOpen((open) => !open)}>
            <Text style={styles.panelToggleText}>{panelOpen ? "시험판 접기" : "시험판 펴기"}</Text>
          </Pressable>
        ) : null}
        {editing ? (
          // 보관함 줄: 꾸미기 동안 화면 맨 아래에 늘 보인다. 가림막이 없어 줄이 보이는 채로 방의 가구를 다룬다
          <View accessibilityLabel="보관함" style={[styles.storageTray, { paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.storageTitle}>{storageTitle}</Text>
              {/* 돌리기·치우기는 줄 머리 오른쪽에 둔다. 가구를 골랐을 때만 보이고, 아니면 자리만 비워 둔다(머리의 다른 것이 움직이지 않게) */}
              <View style={styles.headerLeft}>
                {editView?.handle ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="돌리기"
                    accessibilityState={{ disabled: saving }}
                    disabled={saving}
                    style={[styles.trayAction, saving && styles.editButtonBusy]}
                    onPress={rotateEdit}
                  >
                    <Text style={styles.rotateText}>↻</Text>
                  </Pressable>
                ) : (
                  <View style={styles.trayActionSlot} />
                )}
                {editView?.storable ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="치우기"
                    accessibilityState={{ disabled: saving }}
                    disabled={saving}
                    style={[styles.trayAction, saving && styles.editButtonBusy]}
                    onPress={storeEdit}
                  >
                    <Text style={styles.storeText}>📦</Text>
                  </Pressable>
                ) : (
                  <View style={styles.trayActionSlot} />
                )}
              </View>
            </View>
            {editView && editView.stored.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storageList}>
                {editView.stored.map((item) => (
                  <FurnitureTile key={item.id} type={item.type} onPress={() => takeOutEdit(item)} />
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.storageEmpty}>{STORAGE_EMPTY}</Text>
            )}
          </View>
        ) : null}
        {!hudVisible || editing || productPanelId !== null ? null : (
          <LobbySigns viewStore={viewStore} menuLitOpacity={menuLitOpacity} width={screenWidth} swaying={hudPlaying} onPress={pressMenu} />
        )}
      </View>
      {/* 메뉴가 열리면 어두운 막(바깥을 누르면 닫힘) 위에 둥근 버튼 줄과 메뉴 판을 그린다 */}
      {openHudMenu ? <HudMenuBackdrop onClose={() => setHudMenu(null)} /> : null}
      {hudColumnShown ? (
        <View pointerEvents="box-none" style={[styles.hudColumn, { top: hudColumnTop }]}>
          {profileMenu && profileMenu.length > 0 ? (
            <HudRoundButton label="내정보" icon={HUD_ICONS.profile} active={openHudMenu === "profile"} onPress={() => toggleHudMenu("profile")} />
          ) : null}
          {decorateAvailable ? (
            <HudRoundButton label="꾸미기" icon={HUD_ICONS.decorate} active={openHudMenu === "decorate"} onPress={() => toggleHudMenu("decorate")} />
          ) : null}
          <HudRoundButton label="옵션" icon={HUD_ICONS.options} active={openHudMenu === "options"} onPress={() => toggleHudMenu("options")} />
          {onOpenPostcard ? (
            <HudRoundButton
              label={postcardUnopened ? "우체통, 새 엽서가 도착했어요" : "우체통"}
              icon={HUD_ICONS.mailbox}
              active={false}
              badge={postcardUnopened}
              onPress={() => chooseHudItem(onOpenPostcard)}
              testID="lobby-postcard-button"
            />
          ) : null}
        </View>
      ) : null}
      {hudVisible && profileMenu && profileMenu.length > 0 && (!openHudMenu || openHudMenu === "profile") ? (
        <HudMenuPanel visible={openHudMenu === "profile"} label="내정보 메뉴" top={hudSlotTop("profile")} right={HUD_MENU_RIGHT} width={HUD_MENU_WIDTH} reduceMotion={reduceMotion}>
          {profileMenu.map((item, index) => (
            <View key={item.key}>
              {/* 작문 기록·내 계정과 의견 보내기·이용 안내 사이를 나눈다(시안 v3) */}
              {index === 2 ? <HudMenuSeparator /> : null}
              <HudMenuRow
                icon={item.icon}
                label={item.label}
                onPress={() => chooseHudItem(item.onPress)}
              />
            </View>
          ))}
        </HudMenuPanel>
      ) : null}
      {hudVisible && decorateAvailable && (!openHudMenu || openHudMenu === "decorate") ? (
        <HudMenuPanel visible={openHudMenu === "decorate"} label="꾸미기 메뉴" top={hudSlotTop("decorate")} right={HUD_MENU_RIGHT} width={HUD_MENU_WIDTH} reduceMotion={reduceMotion}>
          <HudMenuRow
            icon={HUD_ICONS.brush}
            label="방 꾸미기"
            sub="가구를 옮기고 놓아요"
            onPress={() => chooseHudItem(startEdit)}
          />
          {onOpenShop ? (
            <>
              <HudMenuSeparator />
              <HudMenuRow
                icon={HUD_ICONS.bag}
                label="홈쇼핑"
                sub={menuBalance ? `${menuBalance.text} 있어요` : "룹으로 가구·옷을 사요"}
                accessibilityHint={menuBalance?.accessibilityLabel}
                onPress={() => chooseHudItem(onOpenShop)}
              />
            </>
          ) : null}
        </HudMenuPanel>
      ) : null}
      {hudVisible && (!openHudMenu || openHudMenu === "options") ? (
        <HudMenuPanel visible={openHudMenu === "options"} label="옵션 메뉴" top={hudSlotTop("options")} right={HUD_MENU_RIGHT} width={HUD_MENU_WIDTH} reduceMotion={reduceMotion}>
          <CameraDistanceControls store={cameraDistance} />
          <HudMenuSeparator />
          <HudMenuSwitchRow icon={HUD_ICONS.music} label="배경음악" value={sound.bgm} onChange={(next) => setSoundSetting("bgm", next)} />
          <HudMenuSwitchRow icon={HUD_ICONS.sfx} label="효과음" value={sound.sfx} onChange={(next) => setSoundSetting("sfx", next)} />
        </HudMenuPanel>
      ) : null}
      {canShowVillageGuide && villageGuide ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${VILLAGE_GUIDE} 닫기`}
          accessibilityLiveRegion="polite"
          onPress={() => setVillageGuide(false)}
          style={[styles.villageGuide, { bottom: bottomPad + 16 }]}
        >
          <Text style={styles.villageGuideText}>{VILLAGE_GUIDE}</Text>
          <Text style={styles.villageGuideClose}>닫기</Text>
        </Pressable>
      ) : null}

      {showRoomCover ? (
        <RoomLaunchCover ready={roomShown} reduceMotion={reduceMotion} onDismiss={dismissLaunch} onRetry={sceneStatus === "slow" ? retryScene : undefined} />
      ) : roomShown ? null : (
        <View pointerEvents={sceneStatus === "slow" ? "box-none" : "none"} style={styles.preparing}>
          <ActivityIndicator color="#FFFFFF" />
          <Text style={styles.preparingText}>{preparingTextOf(area, villageData)}</Text>
          {sceneStatus === "slow" && (
            <Pressable accessibilityRole="button" style={styles.retryScene} onPress={retryScene}>
              <Text style={styles.preparingText}>다시 시도</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* 맵 이동: 원형 조리개가 닫혔다 열린다. 로비의 맨 위에 덮여, 전환 중에는 3D·위 줄·아래 메뉴 모두 누르기가 닿지 않는다 */}
      <MapIrisTransition controller={iris} active={traveling} loadingText={loadingText} reduceMotion={reduceMotion} />
      <FurnitureCartSheet
        visible={cartOpen && area === "shop"}
        balance={shopBalance}
        buying={buying}
        onClose={() => setCartOpen(false)}
        onBuy={buyFurniture}
      />
      <ClothingCartSheet
        visible={cartOpen && clothingFloorOf(area) !== null}
        worn={wornToBuy}
        balance={shopBalance}
        buying={buying}
        onClose={() => setCartOpen(false)}
        onBuy={buyClothing}
      />
      <ClothingFittingSheet
        visible={fittingShown}
        reduceMotion={reduceMotion}
        equippedLook={shownLook(baseWear, baseLook)}
        look={fittingLook ?? NO_LOOK}
        baseLook={fittingRef.current?.base ?? NO_LOOK}
        owned={ownedSet}
        onWear={(slot, id) => setFittingLook((current) => (current ? { ...current, [slot]: id } : current))}
        onOutfit={(outfitId) => setFittingLook((current) => (current ? { ...current, ...outfitPieces(outfitId, clothingDisplayed()) } : current))}
        onCancel={() => leaveFitting(null)}
        onFinish={(ids) => leaveFitting(fittingLook, ids)}
        showRotateHint={rotateHint}
        onRotate={(delta) => {
          // 오른쪽으로 끌면 얼굴이 화면 오른쪽으로 돈다(회전판을 손으로 미는 쪽)
          if (fittingRef.current?.phase !== "inside") return;
          sim.turnBy(delta);
          setRotateHint(false);
          syncView();
        }}
      />
      <ClothingProductSheet
        reduceMotion={reduceMotion}
        productId={productPanelId}
        owned={ownedSet}
        bottom={bottomPad + 12}
        equipped={selectedItemId !== null && Object.values(shownLook(baseWear, baseLook)).includes(selectedItemId)}
        worn={!!shopLook && selectedItemId !== null && Object.values(shopLook).includes(selectedItemId)}
        onTry={(id) => {
          const product = clothingProduct(id);
          if (!product) return;
          const itemId = fittingItemId(product);
          const slot = wearableSlotOf(itemId) ?? product.slot;
          setShopLook((current) => ({ ...(current ?? shownLook(baseWear, baseLook)), [slot]: itemId }));
        }}
        onUntry={(id) => {
          const product = clothingProduct(id);
          const base = shopBaseRef.current;
          if (!product || !base) return;
          const itemId = fittingItemId(product);
          setShopLook((current) => {
            if (!current) return current;
            const slot = (Object.keys(current) as WardrobeSlot[]).find((s) => current[s] === itemId);
            return slot ? { ...current, [slot]: base[slot] } : current;
          });
        }}
        onAdded={() => {
          setCartAddition((count) => count + 1);
          showToast("장바구니에 담았어요");
        }}
        onOpenCart={openCart}
      />
    </View>
  );
}

/** 방에서 Android 뒤로 키를 누르면 뜨는 종료 확인 시트의 글. */
const EXIT_CONFIRM_TITLE = "WriteLoop을 닫을까요?";
const EXIT_CONFIRM_MESSAGE = "라룹이는 방에서 기다리고 있을게요.";

/** 말풍선 폭. 방 전체가 보이는 먼 카메라에서 장소를 덜 가리게 줄였다(2026-11-07). */
const BUBBLE_WIDTH = 196;

/**
 * 초당 프레임 수와 지금 동작(개발용 표시). 3D 화면이 1초마다 알리는 초당 프레임 수와, 화면이 sim을 읽을 때 알리는 동작을 받아
 * 이 글만 다시 그린다(로비 화면 전체를 다시 그리면 그때마다 프레임이 끊겼다).
 */
function FpsText({
  fpsListener,
  actionListener,
  sim
}: {
  fpsListener: MutableRefObject<((fps: number) => void) | null>;
  actionListener: MutableRefObject<((type: ActionType | null) => void) | null>;
  sim: LobbySim;
}) {
  const [fps, setFps] = useState<number | null>(null);
  const [action, setAction] = useState<ActionType | null>(() => sim.snapshot(Date.now()).action?.type ?? null);
  useEffect(() => {
    fpsListener.current = (next) => setFps((prev) => (prev === next ? prev : next));
    actionListener.current = (next) => setAction((prev) => (prev === next ? prev : next));
    return () => {
      fpsListener.current = null;
      actionListener.current = null;
    };
  }, [fpsListener, actionListener]);
  return (
    <>
      <Text style={styles.fpsText}>FPS {fps ?? "-"}</Text>
      <Text style={styles.fpsText}>동작: {action ? ACTION_LABELS[action] : "없음"}</Text>
    </>
  );
}

/**
 * 3D 화면. 로비 화면이 말풍선·안내 같은 화면 글 때문에 다시 그려질 때, 받는 값이 같으면 3D 장면 전체를 다시 그리지 않는다
 * (3D 장면을 다시 그리는 데 개발 빌드에서 40~55ms가 걸려, 그때마다 프레임이 끊겼다).
 */
const LobbyCanvas = memo(function LobbyCanvas({ cameraDistance, ...props }: Omit<Lobby3dCanvasProps, "viewWidth"> & {
  cameraDistance: Store<CameraDistance>;
}) {
  const { viewWidth, editViewWidth } = useStore(cameraDistance);
  return <Lobby3dCanvas {...props} viewWidth={props.edit ? editViewWidth ?? viewWidth : viewWidth} />;
});

const styles = StyleSheet.create({
  productLabel: {
    position: "absolute",
    left: 0,
    top: 0,
    width: PRODUCT_LABEL_WIDTH,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255, 252, 247, 0.95)",
    borderWidth: 1,
    borderColor: "#E6D7C7",
    alignItems: "center"
  },
  productLabelText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("700"),
    color: "#3B2A1E",
    textAlign: "center"
  },
  root: { flex: 1, backgroundColor: "#000000" },
  label: {
    position: "absolute",
    left: 0,
    top: 0,
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF"
  },
  labelText: { fontSize: 11, fontFamily: fontFamilyFor("700"), color: "#2B1810" },
  preparing: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#000000" },
  preparingText: { fontSize: 14, fontFamily: fontFamilyFor("600"), color: "#FFFFFF" },
  retryScene: { paddingHorizontal: 20, paddingVertical: 12, borderWidth: 1, borderColor: "#FFFFFF", borderRadius: 10 },
  returningWrap: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  returning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: "rgba(43, 24, 16, 0.72)"
  },
  returningText: { fontSize: 14, fontFamily: fontFamilyFor("600"), color: "#FFFFFF" },
  bubbleMotion: { alignItems: "center" },
  bubbleWrap: { position: "absolute", left: 0, top: 0, width: BUBBLE_WIDTH, alignItems: "center" },
  bubble: {
    maxWidth: BUBBLE_WIDTH,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    gap: 6
  },
  bubbleText: { fontSize: 13, lineHeight: 18, fontFamily: fontFamilyFor("500"), color: "#2B1810", textAlign: "center" },
  bubbleSub: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("500"), color: "#6B4C36", textAlign: "center" },
  npcName: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("800"), color: ACCENT, textAlign: "center" },
  // 라룹이 말풍선(MascotBubble)처럼 모서리를 조금 더 둥글게 둔다
  petBubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  petBubbleTail: { marginTop: -6 },
  bubbleButton: { minHeight: 48, minWidth: 48, paddingHorizontal: 14, borderRadius: 17, backgroundColor: ACCENT, justifyContent: "center" },
  bubbleButtonText: { color: "#FFFFFF", fontSize: 13, fontFamily: fontFamilyFor("700") },
  bubbleTail: {
    width: 10,
    height: 10,
    marginTop: -6,
    backgroundColor: "#FFFFFF",
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: LINE,
    transform: [{ rotate: "45deg" }]
  },
  header: { position: "absolute", left: 12, right: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  // 불꽃 여백 아래의 칩 몸체와 같은 높이에서 알약을 가운데 맞춘다.
  balanceSlot: { alignSelf: "flex-end", height: STREAK_HERO_HEIGHT, justifyContent: "center" },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  editGuide: {
    flexShrink: 1,
    minHeight: 40,
    marginRight: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: "rgba(43,24,16,0.82)",
    justifyContent: "center"
  },
  editGuideText: { color: "#FFFFFF", fontSize: 13, fontFamily: fontFamilyFor("600") },
  trayActionSlot: { width: TRAY_ACTION_SIZE, height: TRAY_ACTION_SIZE },
  trayAction: {
    width: TRAY_ACTION_SIZE,
    height: TRAY_ACTION_SIZE,
    borderRadius: TRAY_ACTION_SIZE / 2,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center"
  },
  rotateText: { fontSize: 26, color: LINE, fontFamily: fontFamilyFor("700") },
  storeText: { fontSize: 24, fontFamily: fontFamilyFor("500") },
  // 꾸미기 위 줄 버튼(취소·처음 배치로·완료)
  editTopButton: {
    minHeight: 40,
    paddingHorizontal: 14,
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF"
  },
  editGuideRow: { position: "absolute", left: 12, right: 12, alignItems: "flex-start" },
  // 화면 아래·좌우 끝에 붙으므로 테두리와 둥근 모서리는 위쪽에만 둔다(아래 안전 영역은 화면이 안쪽 여백으로 비운다)
  storageTray: {
    paddingTop: 12,
    paddingHorizontal: 12,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    gap: 10
  },
  tile: { width: 76, alignItems: "center", gap: 4 },
  tileBox: {
    width: 64,
    height: 64,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFF7EE",
    alignItems: "center",
    justifyContent: "center"
  },
  tileImage: { width: 56, height: 56 },
  tileInitial: { fontSize: 22, fontFamily: fontFamilyFor("800"), color: "#A64B00" },
  tileName: { fontSize: 12, fontFamily: fontFamilyFor("700"), color: "#2B1810", textAlign: "center" },
  storageTitle: { fontSize: 16, fontFamily: fontFamilyFor("700"), color: "#2B1810" },
  storageEmpty: { fontSize: 14, color: "#7A5A48", paddingVertical: 8, fontFamily: fontFamilyFor("500") },
  storageList: { gap: 10 },
  editDone: { backgroundColor: ACCENT },
  editButtonBusy: { opacity: 0.45 },
  editButtonText: { fontSize: 14, fontFamily: fontFamilyFor("700"), color: "#2B1810", textAlign: "center" },
  editDoneText: { color: "#FFFFFF" },
  villageGuide: {
    position: "absolute", left: 16, right: 16, minHeight: minTouch, padding: 12,
    flexDirection: "row", alignItems: "center", gap: 12,
    borderWidth: 2, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.panel
  },
  villageGuideText: { ...type.body, flex: 1, color: colors.ink },
  villageGuideClose: { ...type.button, color: colors.ink },
  cartPosition: { position: "absolute", left: 12 },
  cartChip: {
    minHeight: minTouch,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    justifyContent: "center"
  },
  chipText: { color: colors.ink, fontSize: 13, fontFamily: fontFamilyFor("700") },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "rgba(255,255,255,0.94)",
    alignItems: "center",
    justifyContent: "center"
  },
  iconText: { fontSize: 22, color: LINE, fontFamily: fontFamilyFor("700") },
  popover: {
    position: "absolute",
    right: 12,
    width: 250,
    padding: 14,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    gap: 6
  },
  popTitle: { fontSize: 15, fontFamily: fontFamilyFor("700"), color: "#2B1810" },
  popValue: { fontSize: 13, color: "#5B6472", fontFamily: fontFamilyFor("500") },
  smallMuted: { fontSize: 12, color: "#5B6472", fontFamily: fontFamilyFor("500") },
  row: { flexDirection: "row", gap: 8 },
  rowWrap: { flexWrap: "wrap" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  popButton: { flex: 1, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  popGhost: { borderWidth: 1.5, borderColor: "#D3DAE3", backgroundColor: "#F7F9FB" },
  popGhostText: { fontSize: 14, color: "#2B1810", fontFamily: fontFamilyFor("500") },
  popSolid: { backgroundColor: ACCENT },
  popSolidText: { fontSize: 14, color: "#FFFFFF", fontFamily: fontFamilyFor("700") },
  fps: {
    position: "absolute",
    left: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(43,24,16,0.7)"
  },
  fpsText: { color: "#FFFFFF", fontSize: 11, fontFamily: fontFamilyFor("600") },
  toast: {
    position: "absolute",
    alignSelf: "center",
    maxWidth: 320,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(43,24,16,0.88)"
  },
  purchasedImage: { alignSelf: "center" },
  toastText: { color: "#FFFFFF", fontSize: 14, textAlign: "center", fontFamily: fontFamilyFor("500") },
  bottom: { position: "absolute", left: 12, right: 12, gap: 8 },
  bottomEdit: { position: "absolute", left: 0, right: 0, bottom: 0, gap: 8 },
  panel: {
    padding: 12,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "rgba(255,255,255,0.96)",
    gap: 2
  },
  actionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 },
  actionButton: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#D3C2B1",
    backgroundColor: "#FFF6E6",
    justifyContent: "center"
  },
  actionText: { fontSize: 13, color: "#2B1810", fontFamily: fontFamilyFor("500") },
  panelLabel: { fontSize: 12.5, color: "#4A5260", marginTop: 4, fontFamily: fontFamilyFor("500") },
  stepButton: {
    minHeight: 36,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#D3DAE3",
    justifyContent: "center"
  },
  stepButtonOn: { borderColor: ACCENT, backgroundColor: "#FFF0E0" },
  stepText: { fontSize: 13, color: "#2B1810", fontFamily: fontFamilyFor("500") },
  clockButton: { alignSelf: "flex-start", marginTop: 6 },
  stepTextOn: { fontFamily: fontFamilyFor("700"), color: "#A64B00" },
  panelToggle: {
    alignSelf: "flex-start",
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: "rgba(43,24,16,0.75)",
    justifyContent: "center"
  },
  panelToggleText: { color: "#FFFFFF", fontSize: 13, fontFamily: fontFamilyFor("600") },
  signs: { marginHorizontal: -12 },
  hudColumn: { position: "absolute", right: HUD_COLUMN_RIGHT, alignItems: "center", gap: HUD_COLUMN_GAP },
  hudSlider: { paddingHorizontal: 10, paddingBottom: 6, gap: 2 },
  hudResetText: { ...type.caption, fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: "#2B1810", textDecorationLine: "underline" }
});
