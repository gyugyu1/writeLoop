import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, BackHandler, Pressable, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RoomLaunchCover } from "@/components/launch-loading";
import MapIrisTransition, { travelLoadingTextOf, useIrisController } from "@/components/lobby3d/map-iris-transition";
import BalancePill from "@/components/lobby-hud/balance-pill";
import StreakHero from "@/components/lobby-hud/streak-hero";
import LobbyDevTimePanel from "@/components/lobby-hud/lobby-dev-time";
import LobbyDevWeather from "@/components/lobby-hud/lobby-dev-weather";
import LobbyEnvPill from "@/components/lobby-hud/lobby-env-pill";
import { formatTemperature } from "@/components/lobby-hud/lobby-env-format";
import { isBrightPhase } from "@/lib/lobby3d/daylight";
import { useReduceMotion } from "@/components/lobby-hud/use-hud-motion";
import { useSoundSettings } from "@/lib/audio/sound-settings";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";
import { type LobbyPointerPhase, type LobbyProjection, type ToonSettings } from "@/components/lobby3d/lobby3d-canvas";
import type { VillagePreparation } from "@/components/lobby3d/lobby3d-village";
import {
  LobbySim, applyArea, applyVillageData, clothingFloorOf, isClosetPlaceId, setClosetSignedIn, markInfo, NPC_FAREWELL_MS,
  type ActionType, type DialoguePerson, type FloorPoint, type LobbySnapshot, type LobbyArea, type PlaceId, type PointerHit,
  DOOR_EXIT_CLOSE_SFX_SECONDS,
  DOOR_EXIT_SECONDS,
  DOOR_KNOCK_AWAY_SECONDS,
  DOOR_KNOCK_AWAY_TAPS,
  DOOR_KNOCK_SECONDS,
  DOOR_KNOCK_TAPS,
  DOOR_WALK_IN_DEPTH,
  awayHouseMonologue,
  doorBuildingOfArea,
  doorEnterSeconds,
  doorInsidePoint,
  doorKnockTapTimes,
  monologueFacePoint,
  findPath,
  headingTo,
  isAwayNeighborHouse,
  isFree,
  nearestOpenSpot,
  nearestReachableSpot,
  TAP_MAX_MOVE_PX,
  setAwayNeighborHouses,
  activeLobbyLayout,
  type DoorBuildingId
} from "@/lib/lobby3d/engine";
import { placeInteractionItem, type FurnitureInteractionKind } from "@/lib/lobby3d/furniture-interactions";
import { ROAM, VillageRoaming } from "@/lib/lobby3d/village-roaming";
import { benchSeatPoint } from "./lobby3d-npc-pose";
import { homeNpcVisit, villageNpcVisit, type NpcVisitActivity, type NpcVisitChatter, type NpcVisitPlaceTag } from "@/lib/npc-visit-context";
import { isRainy } from "@/lib/lobby3d/weather";
import { daylightSurface, leavesFallen } from "@/lib/lobby3d/village-surface";
import { villageUtilitySession } from "@/lib/lobby3d/village-utility";
import { villageRoamingForWeather, villageTimeSlot } from "@/lib/lobby3d/village-roaming-schedule";
import { chatterFacts, chatterPairKey, previewChatter } from "@/lib/lobby3d/village-npc-chatter";
import { StoryletHistory } from "@/lib/storylet-selector";
import { DEFAULT_VILLAGE_DATA, villageSceneOf } from "@/lib/lobby3d/village";
import { SUGGESTION_BOARD_PLACE, SuggestionBoardVisit, createSuggestionBoardCue, nearSuggestionBoard } from "@/lib/lobby3d/suggestion-board";
import { CLOTHING_FITTING_ROOMS, CLOTHING_NODES, clothingFittingFloorOf, setClothingCurtainClosed } from "@/lib/lobby3d/clothing-shop";
import { SHOP_NODES, SHOP_SPAWN_HEADING, addSlotToFurnitureCart, shopSlotIndex } from "@/lib/lobby3d/shop";
import { retryShopFiles } from "@/lib/lobby3d/shop-files";
import { PetSim, type PetButtonKind, type PetLeader } from "@/lib/lobby3d/pet";
import { scanWeather } from "@/lib/lobby3d/pet-dialogue";
import { toDateKey } from "@/lib/now-in-english/time";
import { usePetScout } from "./screen/use-pet-scout";
import ShopBounce from "@/components/lobby3d/shop-bounce";
import FurnitureCartSheet from "@/components/lobby3d/furniture-cart-sheet";
import ClothingProductSheet, { ClothingItemImage } from "@/components/lobby3d/clothing-product-sheet";
import TownHallNoticeCard from "@/components/lobby3d/town-hall-notice-card";
import ClothingFittingSheet, { fittingItemId } from "@/components/lobby3d/clothing-fitting-sheet";
import ClothingCartSheet from "@/components/lobby3d/clothing-cart-sheet";
import { CLOTHING_PRODUCTS, clothingDisplayed, clothingInteractDistance, clothingProduct } from "@/lib/lobby3d/clothing-stock";
import { DEFAULT_LOOK, NO_LOOK, NO_WEAR, itemsInSlot, shownLook, wearOfLook, wearableSlotOf, type WearLook } from "@/lib/lobby3d/wear";
import type { WardrobeSlot } from "@/lib/types";
import { playSfx, preloadSfx, travelSfx, type SfxId } from "@/lib/audio/sfx";
import { isNpcVoiceId, playNpcCharBlip, type NpcSpeakerVoice } from "@/lib/audio/npc-voice";
import { NpcBumpTracker, npcBodiesFor, npcBumpFx } from "@/lib/lobby3d/npc-bump";
import { RESIDENT_INTERIORS, CLERK_ROOMS, isInteriorExitId, isResidentInterior, isClerkId, isClerkRoom, isMirrorRoom, type ClerkId, type ResidentReaction } from "@/lib/lobby3d/resident-interiors";
import { currentRoom, roomEntrySpot } from "@/lib/lobby3d/room";
import { NEIGHBOR_GREET_OPEN_S, NEIGHBOR_HOUSES, isNeighborHouse, isNeighborId, type NeighborHouseArea, type NeighborId } from "@/lib/lobby3d/neighbor-house";
import { DEV_STREAK, HOME_TOON, VILLAGE_LOADING_DELAY_MS, VILLAGE_LOADING, VILLAGE_FAILED, SHOP_FAILED, CLOTHING_FLOOR_FAILED, CLOTHING_FAILED, INTERACT_RADIUS, EMPTY_HIT, EDIT_RED_FIRST, EDIT_CANNOT_PLACE, EDIT_CANNOT_MOVE_HERE, EDIT_FIXED, MENU, PRODUCT_LABEL_WIDTH, EDIT_GUIDE, OUTDOOR_EDIT_GUIDE_IDLE, OUTDOOR_EDIT_GUIDE_SELECTED, EXIT_CONFIRM_TITLE, EXIT_CONFIRM_MESSAGE, VILLAGE_GUIDE, BALANCE_BELOW_HERO, BALANCE_STRIP } from "./screen/constants";
import { type Lobby3dScreenProps, type ViewState } from "./screen/types";
import { createStore } from "./screen/store";
import { sameView, placePromptShown, visiblePetSpeech, isRoomMark, reportVillageLoad, productLabelText, preparingTextOf, shopNpcSpot } from "./screen/utils";
import { useLobbyToast } from "./screen/use-lobby-toast";
import { useLobbyCamera } from "./screen/use-lobby-camera";
import { useLobbyEnvironment } from "./screen/use-lobby-environment";
import { useShopChatter } from "./screen/use-shop-chatter";
import { useLobbyShop } from "./screen/use-lobby-shop";
import { useLobbyScene } from "./screen/use-lobby-scene";
import { useLobbyEdit } from "./screen/use-lobby-edit";
import { useVillageOutdoorEdit } from "./screen/use-village-outdoor-edit";
import { useLobbyOverlay } from "./screen/use-lobby-overlay";
import { useLobbyMenu } from "./screen/use-lobby-menu";
import { styles } from "./screen/styles";
import { LobbyCanvas } from "./screen/lobby-canvas";
import { LobbyBubbles } from "./screen/lobby-bubbles";
import { CameraDistanceControls } from "./screen/camera-distance-controls";
import { FpsText } from "./screen/fps-text";
import { DevPanel } from "./screen/dev-panel";
import { StorageTray } from "./screen/storage-tray";
import { VillageOutdoorTray } from "./screen/village-outdoor-tray";
import { LobbySigns } from "./screen/lobby-signs";
import { HudMenus } from "./screen/hud-menus";
import { ActivityHudProvider, HideWhileWalking, HudEdge, type HudActivity } from "./screen/activity-hud";
import { VillageMapHud } from "./screen/village-map";
import { ShopNpcDialogue, type ShopTalk } from "./screen/shop-npc-dialogue";
import { VillageChatterDialogue, type ChatterTalk } from "./screen/village-chatter-dialogue";
import { PetDialogue } from "./screen/pet-dialogue";
import { AwayHouseMonologue } from "./screen/away-house-monologue";
import { shopNpcOf, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";
import { npcRelationship, npcRelationshipTone } from "@/lib/npc-relationship-cache";

export { ACTION_LABELS } from "./screen/constants";
export { preparingTextOf } from "./screen/utils";
export type { LobbyMenuId, LobbyProfileMenuItem, Lobby3dScreenProps } from "./screen/types";

/** 방 가구 상호작용 효과음(조명 딸깍, 물주기). 눕기·앉기는 소리 없이 연출만 한다. */
const FURNITURE_SFX: Partial<Record<FurnitureInteractionKind, SfxId>> = { toggleLight: "furnitureRotate", waterPlant: "expressionSave" };

// 3D 로비(라이트루프의 방). 3D 그리기(Lobby3dCanvas) 위에 말풍선·이름표·메뉴·설정을 겹친다.
// 홈은 시험판 없이 쓰고(devPanel=false), 개발 진입 화면(/dev/lobby-3d)은 시험판을 켠 기본값 그대로 쓴다.
// 상수·타입·하위 컴포넌트·영역별 훅은 screen/ 아래로 나눴다(canvas/는 3D 그리기 쪽).

/** 점원 대화창의 주 버튼(점원 가게마다). */
const CLERK_ACTION_LABELS = { hairSalon: "머리 바꾸기", makeupShop: "메이크업하기", interiorShop: "집 꾸미기" } as const;

/** 산책 이웃을 주지 않았을 때(모두 집에 있다). */
const NO_ROAMERS: readonly NeighborId[] = [];
/** 대화 카메라가 함께 담을 사람이 없을 때(매번 새 배열을 만들지 않는다). */
const NO_OTHERS: readonly DialoguePerson[] = [];
/** 외출 집 문을 다 두드린 뒤 대답을 기다리는 잠깐(밀리초). 그 뒤 플레이어가 돌아보며 혼잣말을 한다. */
export const AWAY_KNOCK_SILENCE_MS = 350;

export default function Lobby3dScreen({
  house,
  onOpenInteriorShop,
  villageData: baseVillageData = DEFAULT_VILLAGE_DATA,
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
  petDialogue,
  petQuiet = false,
  postcardDate,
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
  missionNpc = null,
  npcReaction,
  giftHandoff = null,
  roamingNeighbors = NO_ROAMERS,
  onOpenPostcard,
  postcardUnopened = false,
  weeklyLetterUnopened = false,
  onOpenSuggestionBoard,
  suggestionBoardHasActivity = false,
  signedIn = true,
  ownedItems = null,
  onSaveLook,
  onClothingOrder,
  onFurnitureShopLoad,
  onFurnitureOrder,
  onFurnitureInteract,
  confirmExitOnBack = false
}: Lobby3dScreenProps = {}) {
  // 방 가구 상호작용 알림(버프 API). 매 프레임 읽으므로 ref로 둔다(주지 않으면 연출만 한다)
  const onFurnitureInteractRef = useRef(onFurnitureInteract);
  onFurnitureInteractRef.current = onFurnitureInteract;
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
  const baseVillageScene = villageSceneOf(baseVillageData);
  const sceneActive = useRef(false);
  // 플레이어를 따라다니는 라룹이 펫(처음 프레임에 플레이어 옆에 선다)
  const petRef = useRef<PetSim | null>(null);
  if (!petRef.current) petRef.current = new PetSim();
  const pet = petRef.current;
  // 지금 누르기가 펫에서 시작했는지
  const petDownRef = useRef(false);
  // 지금 라룹이를 눌러도 2인 확대 구도로 말을 걸지 못하는지(아래 petZoomBlocked를 렌더마다 옮긴다)
  const petZoomBlockedRef = useRef(false);
  /** 펫이 따라갈 플레이어의 지금 모습. */
  const petLeader = useCallback(
    (): PetLeader => ({ x: sim.x, z: sim.z, heading: sim.heading, moving: sim.walking || sim.dragging || Math.hypot(sim.vx, sim.vz) > 0.3 }),
    [sim]
  );
  // 지금 구역(방·마을·가구점). 방의 '나가기'·마을 집의 '들어가기'·가구점의 '들어가기'·'나가기'(검게 어두워지는 전환)와
  // 개발 화면 시험판(바로 바뀜)에서 바꾼다
  const [area, setArea] = useState<LobbyArea>("room");
  const {
    clockOverride,
    setClockOverride,
    clock,
    liveWeather,
    weatherOverride,
    setWeatherOverride,
    temperatureOverride,
    setTemperatureOverride,
    forceRainbow,
    setForceRainbow,
    forceMeteors,
    setForceMeteors,
    meteorRequest,
    setMeteorRequest,
    daylight,
    daylightSelection,
    shownHours,
    shownMonth
  } = useLobbyEnvironment({ area });
  const areaRef = useRef<LobbyArea>("room");
  const [mirrorReaction, setMirrorReaction] = useState<ResidentReaction>();
  const reactClerk = useCallback((npcId: ClerkId, clip: ResidentReaction["clip"]) => {
    setMirrorReaction((prev) => ({ npcId, clip, sequence: (prev?.sequence ?? 0) + 1 }));
  }, []);
  // 점원(레오·셀린·브루노) 가게 안에서는 점원 반응 하나로 그리므로, 대화창이 보낸 점원 반응(답장·선물 뒤 Talk·Surprised)도 여기로 합친다
  useEffect(() => {
    if (npcReaction && isClerkId(npcReaction.npcId)) reactClerk(npcReaction.npcId, npcReaction.clip);
  }, [npcReaction, reactClerk]);
  const mirrorDown = useRef<PlaceId | null>(null);
  const mirrorVisit = useRef<{ mark: PlaceId; openAt?: number } | null>(null);
  const nearClerk = useRef(false);
  const neighborDown = useRef<NeighborId | null>(null);
  const visit = useRef<{ id: NeighborId; greeting: boolean } | null>(null);
  // 수다를 떠는 산책 이웃 둘을 엿듣기: 엿들으러 가는 중(walk → 두 이웃 쪽 보기 → 대화창 열기)과 열린 수다 대화창
  const overhearVisit = useRef<{ phase: "walk" | "face"; at: number } | null>(null);
  const [chatter, setChatter] = useState<ChatterTalk | null>(null);
  const chatterRef = useRef(chatter);
  chatterRef.current = chatter;
  const chatterSequence = useRef(0);
  const chatterGroups = useRef(new Map<string, StoryletHistory>());
  const recordedChatter = useRef(0);
  useLayoutEffect(() => {
    if (!chatter || area !== "village" || recordedChatter.current === chatter.key) return;
    chatterGroups.current.get(chatterPairKey(chatter.tapped, chatter.partner))?.record(chatter.episode.id);
    recordedChatter.current = chatter.key;
  }, [area, chatter]);
  const weatherRoaming = useMemo(
    () => villageRoamingForWeather(roamingNeighbors, daylight.weather.condition),
    [roamingNeighbors, daylight.weather.condition]
  );
  const playerHouse = useRef<DoorBuildingId | null>(null);
  const entryHouse = useRef<LobbyArea>("room");
  // 비가 오면 산책 이웃은 벤치에 앉거나 취미·낚시·조깅·물주기를 하지 않고, 하던 이웃은 바로 일어나 소품을 치우고 우산을 쓴다
  const rainyNow = isRainy(daylight.weather.condition);
  // 마을에 들어서면 이웃 가운데 최소 1명은 이미 벤치 책 읽기·낚시·조깅·물주기 중인 모습으로 나타난다(비가 오면 아무도)
  const roamingTime = villageTimeSlot(new Date());
  const flowersVisible = !leavesFallen(daylightSurface(daylight));
  const inVillage = area === "village";
  const roaming = useMemo(
    () => new VillageRoaming(baseVillageData, weatherRoaming.filter(id => `${id}House` !== entryHouse.current && `${id}House` !== area), {
      avoid: baseVillageData.start, rainy: rainyNow, initialActivities: inVillage, flowersVisible, relationship: npcRelationship,
      villageKey: villageLayoutKey?.split(":").slice(0, 2).join(":"), session: villageUtilitySession
    }),
    [baseVillageScene, villageLayoutKey, inVillage] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const awayHouses = roaming.awayHouses;
  useLayoutEffect(() => {
    setAwayNeighborHouses(awayHouses);
    return () => setAwayNeighborHouses(new Set());
  }, [awayHouses]);
  const mountedRoaming = useRef<VillageRoaming | null>(null);
  useLayoutEffect(() => {
    mountedRoaming.current = roaming;
    return () => {
      mountedRoaming.current = null;
      // StrictMode가 같은 장면의 effect를 즉시 다시 연결할 수 있다.
      void Promise.resolve().then(() => {
        if (mountedRoaming.current !== roaming) roaming.dispose();
      });
    };
  }, [roaming]);
  useLayoutEffect(() => {
    roaming.setTargets(weatherRoaming);
    roaming.setTimeSlot(roamingTime);
    roaming.setRainy(rainyNow, missionNpc);
    roaming.setFlowersVisible(flowersVisible);
  }, [roaming, weatherRoaming, rainyNow, flowersVisible, roamingTime, missionNpc]);
  // NPC와 닿음 → 가볍게 부딪힘·계속 밀기 반응(쿨다운 포함)
  const [bumpTracker] = useState(() => new NpcBumpTracker());
  // 산책 이웃을 누른 누르기와, 그 이웃에게 말을 걸러 가는 중(walk → 곁에 서서 마주 봄 → 인사 → 대화창 열기)
  const roamerDown = useRef<NeighborId | null>(null);
  // activity: 말을 걸려고 눌렀을 때 그 이웃이 하던 일(서버 오프닝에 알린다. 눌린 뒤에는 이웃이 대화 자세로 바뀔 수 있어 그때 잡아 둔다)
  const roamVisit = useRef<{ id: NeighborId; phase: "walk" | "face" | "greet" | "opened"; at: number; activity?: NpcVisitActivity; placeTag?: NpcVisitPlaceTag;
    /** 수다를 엿듣고 말을 걸러 간 때: 방금 들은 수다 항목과 상대 이웃(1:1 대화 오프닝 맥락으로 서버에 보낸다) */
    chatter?: NpcVisitChatter } | null>(null);
  // 시청 건의 게시판: 3D 단서가 매 프레임 읽는 상태(객체 하나에 값만 바꾼다)와, 누르기 → 게시판 앞으로 걸어가기 → 도착하면 열기 흐름
  const [boardCue] = useState(createSuggestionBoardCue);
  boardCue.hasActivity = suggestionBoardHasActivity;
  const [boardVisit] = useState(() => new SuggestionBoardVisit());
  const openSuggestionBoardRef = useRef<() => void>(() => {});
  const missionNpcRef = useRef(missionNpc);
  missionNpcRef.current = missionNpc;
  /** 산책 이웃에게 말을 걸던 것(엿들으러 가던 것 포함)을 거둔다(이웃은 잠깐 쉬었다 산책을 이어 간다). */
  const cancelRoamTalk = useCallback(() => {
    roamVisit.current = null;
    if (roaming.talkTarget && missionNpcRef.current !== roaming.talkTarget) roaming.endTalk();
    if (overhearVisit.current) {
      overhearVisit.current = null;
      if (!chatterRef.current) roaming.endOverhear();
    }
  }, [roaming]);
  // 라룹이가 입은 것: 개발 화면 시험판은 '착용 시험' 버튼으로(서버와 상관없이), 홈은 받은 값(wear)으로
  // 시험판은 부위 일곱마다 아이템을 고른다(①의 넷 버튼은 켜면 그 부위의 첫 아이템, ⑤의 '바꾸기'는 그 부위 아이템을 차례로)
  const [testLook, setTestLook] = useState<WearLook>(DEFAULT_LOOK);
  const baseWear = devPanel ? wearOfLook(testLook) : wearProp ?? NO_WEAR;
  const baseLook = devPanel ? testLook : lookProp;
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
  // 개발용 날씨 바로 조절의 열림(시각 조절 패널이 같은 열림을 따른다)
  const [devWeatherOpen, setDevWeatherOpen] = useState(false);
  const [traveling, setTraveling] = useState(false);
  const travelingRef = useRef(false);
  // 마을·가구점 모델을 기다리는 동안 어두운 화면에 보이는 글("마을로 나가는 중…" 등). 없으면 null
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const villagePreparation = useMemo<VillagePreparation>(() => ({}), [baseVillageScene]);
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
  // 마을 건물 문 드나들기의 타이머들(문을 열고 걸어 들어간 뒤 조리개 닫기, 걸어 나온 뒤 문 닫는 소리·입력 풀기). 화면이 사라지면 모두 그친다
  const doorTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const doorLater = (ms: number, run: () => void) => {
    const id = setTimeout(() => {
      doorTimers.current.delete(id);
      run();
    }, ms);
    doorTimers.current.add(id);
  };
  const stopLoadingText = () => {
    if (loadingTimer.current) clearTimeout(loadingTimer.current);
    loadingTimer.current = null;
    setLoadingText(null);
  };
  useEffect(
    () => () => {
      if (loadingTimer.current) clearTimeout(loadingTimer.current);
      if (farewellTimer.current) clearTimeout(farewellTimer.current);
      for (const id of doorTimers.current) clearTimeout(id);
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
  const activity = useMemo(() => createStore<HudActivity>("idle"), []);
  const mapFrame = useRef<(() => void) | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  // 라룹이를 직접 눌러 건 대화(2인 확대 구도)의 라룹이 자리. 펫 말풍선을 붙든(held) 동안만 있고, 말풍선을 거두면(hush) 다음 syncView에서 null이 된다
  const [petTalk, setPetTalk] = useState<FloorPoint | null>(null);
  // 외출 중인 이웃 집 문을 두드려도 대답이 없을 때의 혼잣말(플레이어 클로즈업 + 아래 대화창). faceTo는 플레이어가 돌아보는 카메라 쪽 바닥 점
  const [awayKnock, setAwayKnock] = useState<{ house: NeighborHouseArea; faceTo: FloorPoint } | null>(null);
  const awayKnockRef = useRef(awayKnock);
  awayKnockRef.current = awayKnock;
  const petTalkRef = useRef<FloorPoint | null>(null);
  const syncView = useCallback((given?: LobbySnapshot) => {
    const snap = given ?? sim.snapshot(Date.now());
    const held = pet.heldTalkSpot();
    if ((held === null) !== (petTalkRef.current === null)) {
      petTalkRef.current = held;
      setPetTalk(held);
    }
    // 문 앞·사물 앞 안내가 떠 있으면 라룹이 한마디는 숨긴다(안내 버튼을 덮지 않게)
    const petSays = visiblePetSpeech(pet.bubble(Date.now()), snap.place);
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
  const travelRef = useRef<(next: LobbyArea, after?: () => void) => void>(() => undefined);

  const { toast, purchasedItem, showToast } = useLobbyToast();
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  openSuggestionBoardRef.current = () => {
    sim.pointerCancel();
    if (onOpenSuggestionBoard) onOpenSuggestionBoard();
    else showToast("건의 게시판을 준비하고 있어요");
  };
  const { cameraDistance, cameraOpen, setCameraOpen } = useLobbyCamera();
  const {
    outdoorEditorRef,
    outdoorView,
    outdoorEditing,
    outdoorPreviewLive,
    activeVillageData: villageData,
    startOutdoorEdit,
    cancelOutdoorEdit,
    finishOutdoorEdit,
    takeOutOutdoor,
    confirmOutdoor,
    rotateOutdoor,
    removeOutdoor,
    moveOutdoor,
    selectOutdoorAt
  } = useVillageOutdoorEdit({
    baseVillageData,
    villageLayoutKey,
    signedIn,
    sim,
    syncView,
    setCameraOpen,
    showToast
  });
  const outdoorPointerRef = useRef<{ mode: "move-prop" | "picked-prop" | "walk"; downX: number; downY: number } | null>(null);
  useLayoutEffect(() => {
    sceneActive.current = true;
    applyVillageData(villageData);
    roaming.setVillageData(villageData);
    // 새 차단 소품을 놓거나 불러왔을 때 라룹이가 소품과 겹치지 않게 비켜 선다
    if (areaRef.current === "village" && !isFree(sim.x, sim.z)) {
      const spot = nearestOpenSpot({ x: sim.x, z: sim.z });
      if (spot) {
        const nowMs = Date.now();
        sim.placeAt(spot, sim.heading, nowMs);
        pet.placeBeside(petLeader(), nowMs);
        syncView();
      }
    }
    return () => {
      sceneActive.current = false;
      applyVillageData(DEFAULT_VILLAGE_DATA);
    };
  }, [villageData, roaming, sim, pet, petLeader, syncView]);
  useEffect(() => {
    if (area !== "village" && outdoorEditorRef.current) cancelOutdoorEdit();
  }, [area, outdoorEditorRef, cancelOutdoorEdit]);
  const [toon, setToon] = useState<ToonSettings>(HOME_TOON);
  const [speed, setSpeed] = useState(sim.settings.speed);
  const [turn, setTurn] = useState(sim.settings.turn);
  const sound = useSoundSettings();
  const reduceMotion = useReduceMotion();
  const [panelOpen, setPanelOpen] = useState(false);
  // 시험판: 라룹이 펫 보이기(끄고 켜며 초당 프레임을 견준다)
  const [petShown, setPetShown] = useState(true);
  // Android 뒤로 키로 방·마을에서 나가려 할 때 뜨는 종료 확인 시트
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  // 마을 시청(1단계) 준비 중 안내 카드: 시청 현관 앞 '안내 보기'로 열고, 닫기·구역 이동·시청 앞을 떠나면 닫는다
  const [townHallNotice, setTownHallNotice] = useState(false);
  // 지금 마을 날씨 4분류: 개발 화면에서 고른 날씨가 먼저, 아니면 기상청(KMA) 실황만 믿는다(받지 못해 기본값을 쓰는 중이면 모른다)
  const villageWeather = scanWeather(weatherOverride ?? (liveWeather.source?.toUpperCase() === "KMA" ? liveWeather.condition : null));
  const { prepareShopLine } = useShopChatter({ clock, devPanel, testLook, lookProp, layout, weather: villageWeather });
  const {
    shopVacant,
    fittingLook,
    setFittingLook,
    shopLook,
    setShopLook,
    shopBaseRef,
    fittingFocus,
    setFittingFocus,
    clothingSelected,
    setClothingSelected,
    setDismissedProduct,
    clothingSelectedRef,
    pinnedProductRef,
    pendingProductRef,
    productDownRef,
    fittingRef,
    curtainFloor,
    setCurtainFloor,
    rotateHint,
    setRotateHint,
    cartOpen,
    setCartOpen,
    cartOpenRef,
    buying,
    ownedSet,
    clothingDisplayedNow,
    shopCartCount,
    cartAddition,
    setCartAddition,
    inClothingShop,
    fittingShown,
    buyClothing,
    buyFurniture,
    leaveFitting,
    openCart,
    wornToBuy,
    selectedItemId,
    productPanelId
  } = useLobbyShop({
    area,
    sim,
    syncView,
    showToast,
    devPanel,
    ownedItems,
    onFurnitureShopLoad,
    onClothingOrder,
    onFurnitureOrder,
    onSaveLook,
    baseWear,
    baseLook,
    setTestLook
  });
  const CartChip = inClothingShop ? Pressable : View;
  // 피팅 중에는 피팅 착장, 옷집 안에서는 옷집 임시 착장을 그린다
  const drawnLook = fittingLook ?? shopLook;
  const wear = drawnLook ? wearOfLook(drawnLook) : baseWear;
  const look = drawnLook ?? baseLook;
  const {
    roomReady,
    sceneStatus,
    canvasKey,
    roomShown,
    dismissLaunch,
    showRoomCover,
    showRoom,
    restartScene,
    retryScene,
    returning,
    settleKey,
    settleRoom,
    startReturning
  } = useLobbyScene({ paused, layoutReady, area });
  const {
    editorRef,
    editView,
    editing,
    storageTitle,
    saving,
    savingRef,
    editLive,
    refreshEdit,
    layoutKey,
    startEdit,
    cancelEdit,
    resetEdit,
    storeEdit,
    takeOutEdit,
    rotateEdit,
    finishEditWithSave
  } = useLobbyEdit({
    sim,
    syncView,
    layout,
    onSaveLayout,
    placeRequest,
    cameraDistance,
    setCameraOpen,
    screenWidth,
    screenHeight,
    showToast,
    settleRoom,
    startReturning,
    areaRef,
    travelRef,
    setCartOpen,
    houseLevel: house?.level
  });
  const anyEditing = editing || outdoorEditing;
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const anyEditingSent = useRef(false);
  useEffect(() => {
    if (anyEditingSent.current === anyEditing) return;
    anyEditingSent.current = anyEditing;
    onEditingChangeRef.current?.(anyEditing);
  }, [anyEditing]);

  // 손을 흔드는 NPC의 인사를 시작한다.
  // 서운하거나 냉랭한 이웃(관계 톤 reserved·distant)에게는 손 흔들기 대신 가만히 대화를 연다. 이 경우 false라 호출한 쪽이 인사를 기다리지 않는다(동작 줄이기와 같은 경로)
  const cueNpcGreet = useCallback((npcId?: string | null) => {
    if (npcId && npcRelationshipTone(npcId) !== null) return false;
    return sim.cueNpcGreet();
  }, [sim]);
  // NPC 대화(동물의 숲 대화창): 가게 NPC 넷은 이 화면이 아래 대화창을 띄우고, 이웃(올리버·헤이즐)은 홈이 연 이웃 미션 창(missionNpc)이 대화창이다.
  // 대화 중에는 플레이어와 NPC가 마주 보고, 카메라가 두 사람을 3/4 구도로 가까이 비추며(lobby3d-canvas), 위 줄·오른쪽 아이콘·아래 팻말·말풍선을 숨긴다.
  const [shopTalk, setShopTalk] = useState<(ShopTalk & { recordShown: () => void }) | null>(null);
  useLayoutEffect(() => shopTalk?.recordShown(), [shopTalk]);
  const shopTalkRef = useRef(shopTalk);
  shopTalkRef.current = shopTalk;
  const talkSequence = useRef(0);
  // 주 버튼으로 장바구니·거울 창을 연 동안에도 대화 카메라를 붙들어 두고, 창이 닫히면 함께 돌아온다
  const [talkHold, setTalkHold] = useState<ShopNpcId | null>(null);
  useEffect(() => {
    if (talkHold && !cartOpen && !paused) setTalkHold(null);
  }, [talkHold, cartOpen, paused]);
  // 마을에 들어서면 이웃 집 문 두드리는 소리를 미리 만들어 둔다(첫 노크부터 지연·빠짐 없이)
  useEffect(() => {
    if (area !== "village") return;
    preloadSfx("doorKnock");
    preloadSfx("doorKnock2");
  }, [area]);
  // 구역이 바뀌면(나가기·이동) 가게 대화는 끝난다
  useEffect(() => {
    setShopTalk(null);
    setTalkHold(null);
    setTownHallNotice(false);
    setAwayKnock(null);
  }, [area]);
  // 시청 앞(장소)을 떠나 걷기 시작하면 시청 안내 카드를 거둔다
  useEffect(() => {
    if (!townHallNotice) return;
    const check = () => {
      if (viewStore.get().place !== "townHall") setTownHallNotice(false);
    };
    check();
    return viewStore.subscribe(check);
  }, [townHallNotice, viewStore]);
  // 마을 야외: 산책 이웃과의 대화도 집 안과 같은 대화 카메라·대화창을 쓴다(이웃은 대화하는 동안 제자리에 서 있다)
  const roamPartner = missionNpc && area === "village" && roaming.talkTarget === missionNpc ? roaming.roamer(missionNpc) : undefined;
  // 벤치에 앉은 이웃은 산책 자리(벤치 앞 서는 자리)가 아니라 실제 앉은 좌석과 벤치 정면으로 비춘다(벤치가 가리거나 화면 밖으로 잘리지 않게)
  const roamBench = roamPartner?.state === "sit" ? roaming.benchOf(roamPartner.bench) : undefined;
  const roamTalkPoint: DialoguePerson | null = roamPartner ? (roamBench ? benchSeatPoint(roamBench) : { x: roamPartner.x, z: roamPartner.z }) : null;
  // 수다 엿듣기: 누른 이웃을 대화 상대로, 그 상대 이웃을 함께 담아 셋을 비춘다
  const chatterTapped = chatter && area === "village" ? roaming.roamer(chatter.tapped) : undefined;
  const chatterPartner = chatter && area === "village" ? roaming.roamer(chatter.partner) : undefined;
  const chatterOthers = useMemo<DialoguePerson[]>(
    () => (chatterPartner ? [{ x: chatterPartner.x, z: chatterPartner.z }] : []),
    [chatterPartner?.x, chatterPartner?.z] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const missionPartner = missionNpc && isNeighborHouse(area) && NEIGHBOR_HOUSES[area].id === missionNpc
    ? NEIGHBOR_HOUSES[area].stand
    : roamPartner ? roamTalkPoint
    : chatterTapped && chatterPartner ? { x: chatterTapped.x, z: chatterTapped.z } : null;
  const talkOthers = !roamPartner && chatterTapped && chatterPartner && missionPartner ? chatterOthers : NO_OTHERS;
  const shopMission = missionNpc !== null && missionNpc === shopNpcOf(area);
  const shopPartner = shopTalk || talkHold || shopMission ? shopNpcSpot(area) : null;
  const npcPartner = missionPartner ?? shopPartner;
  // talking은 NPC 대화(아래 대화창)만이다. 라룹이 대화(petTalking)는 로비 누르기를 막지 않는다(라룹이를 다시 누르면 다음 대사, 다른 곳을 누르면 닫힌다)
  const talking = npcPartner !== null;
  const talkingRef = useRef(talking);
  talkingRef.current = talking;
  const petTalking = petTalk !== null && !talking;
  // 대화 카메라·HUD 숨김은 NPC 대화와 라룹이 대화가 같이 쓴다(NPC 대화가 먼저다)
  // 외출 집 혼잣말(플레이어 클로즈업)도 대화처럼 HUD를 숨기고 대화 카메라(혼잣말 클로즈업)를 쓴다
  const monologue = awayKnock && area === "village" && !talking ? awayKnock : null;
  const conversing = talking || petTalking || monologue !== null;
  const talkPartner: DialoguePerson | null = npcPartner ?? (petTalking ? { x: petTalk.x, z: petTalk.z, pet: true } : null);
  useLayoutEffect(() => {
    if (talkPartner) sim.startDialogue(talkPartner, Date.now(), talkPartner.pet ? NO_OTHERS : talkOthers);
    else if (monologue) sim.startMonologue(monologue.faceTo, Date.now());
    else sim.endDialogue(Date.now());
    syncView();
    // 상대의 자리가 바뀔 때만 다시 시작한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim, syncView, talkPartner?.x, talkPartner?.z, talkPartner?.pet, talkPartner?.facing, talkOthers, monologue?.faceTo.x, monologue?.faceTo.z]);
  useEffect(() => () => sim.endDialogue(Date.now()), [sim]);
  /** 가게 NPC와 대화를 시작한다(지금 상태에 맞는 한마디와 주 버튼). */
  const openShopTalk = useCallback((npc: ShopNpcId, actionLabel: string | null) => {
    sim.pointerCancel();
    talkSequence.current += 1;
    setShopTalk({ npc, ...prepareShopLine(npc), actionLabel, key: talkSequence.current });
  }, [sim, prepareShopLine]);
  const openShopTalkRef = useRef(openShopTalk);
  openShopTalkRef.current = openShopTalk;
  const closeShopTalk = useCallback(() => setShopTalk(null), []);
  /** 수다 대화창: 턴마다 화자를 알리고(말하는 이웃이 Talk), '그만 듣기'면 끝내 산책을 이어 가게 한다. */
  const setChatterSpeaker = useCallback((id: NeighborId) => roaming.setChatterSpeaker(id), [roaming]);
  const closeChatter = useCallback(() => {
    roaming.endOverhear();
    setChatter(null);
  }, [roaming]);
  /**
   * 산책 이웃에게 말을 걸러 간다: 이웃은 그 자리에 멈춰 기다리고(걷기 중이면 talking, 벤치·낚시·조깅·물주기는 그 자세로 시간만 멈춘다. 대화가 끝나면 하던 활동을 이어 간다), 플레이어는 대화 거리
   * (이웃에게서 약 1.45칸, 오는 쪽. 막혔으면 둘레로 돌려 본다)에서 설 수 있고 실제로 걸어갈 수 있는 자리로 간다.
   * 그런 자리가 없으면(바닷가·벤치·나무 사이) 그 쪽에서 가장 가까운 걸어갈 수 있는 곳이 대화 거리 안일 때 그리로 간다. 갈 곳이 없으면 거두고 false.
   */
  const walkToRoamTalk = useCallback((id: NeighborId, now: number, activityOverride?: NpcVisitActivity, chatter?: NpcVisitChatter): boolean => {
    const from = { x: sim.x, z: sim.z };
    const target = roaming.roamer(id);
    if (!target) return false;
    // 말을 거는 순간(이웃이 대화 자세로 바뀌기 전)에 이웃이 하던 일을 잡아 둔다
    const context = roaming.captureVisit(target, activityOverride);
    const here = (p: FloorPoint) => Math.hypot(p.x - from.x, p.z - from.z) < 0.15;
    const reachable = (x: number, z: number) => isFree(x, z) && (here({ x, z }) || findPath(from, [{ x, z }]) !== null);
    const go = (spot: FloorPoint) => sim.goTo(spot, null) || here(spot);
    const spot = roaming.beginTalk(id, from, reachable);
    if (spot && go(spot)) {
      roamVisit.current = { id, phase: "walk", at: now, ...context, ...(chatter && { chatter }) };
      return true;
    }
    const away = Math.hypot(from.x - target.x, from.z - target.z);
    const ideal = away > 1e-3
      ? { x: target.x + ((from.x - target.x) / away) * ROAM.talkDistance, z: target.z + ((from.z - target.z) / away) * ROAM.talkDistance }
      : { x: target.x, z: target.z + ROAM.talkDistance };
    const near = nearestReachableSpot(from, ideal);
    const gap = near ? Math.hypot(near.x - target.x, near.z - target.z) : Infinity;
    if (near && gap >= 0.7 && gap <= ROAM.talkDistance + 0.6 && (roaming.talkTarget === id || roaming.beginTalk(id, from, () => true)) && go(near)) {
      roamVisit.current = { id, phase: "walk", at: now, ...context, ...(chatter && { chatter }) };
      return true;
    }
    roaming.endTalk();
    return false;
  }, [roaming, sim]);
  /** '<이웃>에게 말 걸기': 수다를 끝내고 누른 이웃과 1:1 대화(곁에 서서 인사 → 이웃 대화창)로 바로 이어 간다. */
  const talkToFromChatter = useCallback(() => {
    const current = chatterRef.current;
    if (!current) return;
    roaming.endOverhear(current.tapped);
    setChatter(null);
    // 수다를 엿듣던 이웃이라 직전 활동은 이웃과의 수다다. 방금 들은 수다 항목과 상대 이웃을 1:1 대화 오프닝 맥락으로 함께 넘긴다
    walkToRoamTalk(current.tapped, Date.now(), "SOCIAL", { id: current.episode.id, partner: current.partner });
  }, [roaming, walkToRoamTalk]);

  // 말풍선은 미리 준비하고, 동작은 크림 덮개가 걷힌 뒤 한 번만 재생한다.
  const pendingGreetingAction = useRef<ActionType | "default" | null>("default");
  const greetingKey = greeting?.key;
  useEffect(() => {
    if (!greeting) return;
    sim.greet(greeting.line, null, Date.now());
    pendingGreetingAction.current = greeting.action;
    syncView();
    // 홈은 새 인사마다 key를 바꾼다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [greetingKey, sim, syncView]);
  useEffect(() => {
    const action = pendingGreetingAction.current;
    if (showRoomCover || !action) return;
    pendingGreetingAction.current = null;
    if (action === "default") sim.startAction("wave", "entry");
    else sim.playGreetingAction(action);
    syncView();
  }, [greetingKey, showRoomCover, sim, syncView]);

  useEffect(() => {
    let alive = true;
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
  }, [sim, pet]);

  useEffect(() => {
    sim.settings = { speed, turn };
  }, [sim, speed, turn]);

  const {
    bubbleLeft,
    bubbleTop,
    bubbleOpacity,
    placeOpacity,
    menuLitOpacity,
    renderedLine,
    settleStore,
    labelPos,
    productLabelPos,
    petAnchor,
    onOverlayFrame,
    applyOverlay
  } = useLobbyOverlay({ hidden: anyEditing || !roomShown || returning, screenWidth, screenHeight });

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
   * 구역을 바꾼다(개발 화면 시험판). 마을이면 광장에서 카메라 쪽을 보고, 방이면 입구 발판 안쪽에서 방 안쪽을 보고,
   * 가구점이면 들어서는 자리에서 매장 안쪽을 보고 선다. 꾸미기 중에는 바꾸지 않는다.
   */
  const switchArea = (next: LobbyArea) => {
    if (next === "village" && !villageLayoutReady) return;
    if (editorRef.current || outdoorEditorRef.current || travelingRef.current || next === areaRef.current) return;
    beginVillageLoad(next, true);
    placeInArea(next, areaRef.current, next === "village" ? villageData.plazaSpawn : undefined);
  };
  /**
   * 구역을 바꾸고 라룹이를 그 구역의 들어서는 자리에 세운다. 가구점에서 마을로 나오면 가구점 문 앞에서 카메라 쪽을 본다
   * (그 밖에 마을로 나오면 라룹이 집 문 앞).
   */
  const placeInArea = (next: LobbyArea, from: LobbyArea = areaRef.current, spawn?: FloorPoint) => {
    visit.current = null;
    neighborDown.current = null;
    mirrorDown.current = null;
    mirrorVisit.current = null;
    roamerDown.current = null;
    roamVisit.current = null;
    roaming.endTalk();
    overhearVisit.current = null;
    roaming.endOverhear();
    setChatter(null);
    nearClerk.current = false;
    setMirrorReaction(undefined);
    // 이전 구역 NPC의 머리 위 말풍선은 구역을 바꾸는 순간 거둔다(마을·다른 가게에 남지 않게)
    sim.clearNpcLine();
    // 부딪힘 반응(움찔·먼지·이모트)과 닿음은 구역을 옮기면 잊는다
    npcBumpFx.clear();
    bumpTracker.reset();
    entryHouse.current = next === "village" ? from : next;
    applyArea(next);
    areaRef.current = next;
    const nowMs = Date.now();
    if (next === "village") {
      const building = isResidentInterior(from) ? from : from === "shop" ? "furnitureShop" : clothingFloorOf(from) ? "clothingShop" : "home";
      sim.placeAt(spawn ?? villageData.places[building].approach[0], villageData.start.heading, nowMs);
    } else if (isResidentInterior(next)) {
      // 문 안쪽 입장 자리(주인과 몸이 겹쳐 보이지 않게 옆으로 비킨 자리)
      const { entry } = RESIDENT_INTERIORS[next];
      sim.placeAt(entry, entry.heading, nowMs);
    } else if (next === "shop") sim.placeAt(SHOP_NODES.playerSpawn, SHOP_SPAWN_HEADING, nowMs);
    else if (next === "clothing1") {
      // 2층에서 내려오면 계단 아래, 그 밖(마을·시험판)은 출입문 안쪽 입장 자리
      const at = from === "clothing2" ? CLOTHING_NODES.fromUpper : CLOTHING_NODES.entranceSpawn;
      sim.placeAt(at, at.heading, nowMs);
    } else if (next === "clothing2") sim.placeAt(CLOTHING_NODES.fromLower, CLOTHING_NODES.fromLower.heading, nowMs);
    // 방은 입구 발판 앞 방 안쪽에 선다(출구 통로 밖이라 들어오자마자 '나가기'가 뜨지 않는다)
    else sim.placeAt(roomEntrySpot(currentRoom()), Math.PI, nowMs);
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
  /** 문이 있는 마을 건물의 세계 좌표 틀(마을 그리기가 잰 값, 아직 없으면 마을 데이터의 문 가운데 앞면과 모델 깊이). */
  const doorFrameOf = (building: DoorBuildingId) => {
    const place = villageData.places[building];
    return { place, frame: sim.doorFrames[building] ?? { front: place.faceTo.z, depth: DOOR_WALK_IN_DEPTH[building] } };
  };
  /**
   * 마을에서 그 건물 문을 밀어 열고 문턱 안쪽으로 걸어 들어가기 시작한다(서 있던 자리에서, 문 안쪽을 보고).
   * knockTaps가 있으면(이웃 집) 먼저 그만큼 문을 두드린 뒤 연다.
   */
  const startDoorEnter = (building: DoorBuildingId, knockTaps = 0) => {
    const { place, frame } = doorFrameOf(building);
    const from = { x: sim.x, z: sim.z };
    const to = doorInsidePoint(place.approach[0], frame.front, frame.depth);
    sim.startDoorway({ kind: "enter", building, startMs: Date.now(), from, to, heading: headingTo(from, to), knockTaps });
  };
  /** 첫 노크에 손이 문에 닿는 때 노크 소리 파일 하나(똑·똑·똑 3연타, 집에 있는 이웃 앞은 똑·똑 2연타)를 낸다. 파일 안 타격 간격(0.16초)이 손의 노크 주기(KNOCK_TAP_SECONDS)와 같아 타격마다 손이 닿는다. */
  const playKnockSfx = (taps: number) => {
    const [first] = doorKnockTapTimes(taps);
    if (first !== undefined) doorLater(first * 1000, () => playSfx(taps >= 3 ? "doorKnock" : "doorKnock2"));
  };
  /** 마을로 나와 조리개가 열릴 때: 그 건물 문 안쪽에서 문 앞 자리로 걸어 나오고, 열려 있던 문이 뒤에서 닫힌다. */
  const startDoorExit = (building: DoorBuildingId) => {
    const { place, frame } = doorFrameOf(building);
    const to = place.approach[0];
    const from = doorInsidePoint(to, frame.front, frame.depth);
    sim.startDoorway({ kind: "exit", building, startMs: Date.now(), from, to, heading: villageData.start.heading });
  };
  /**
   * 얼굴 조리개가 닫히면 구역을 바꾸고, 이번 방문의 모델·카메라·렌더 준비가 끝나면 연다.
   * 기다림이 길면 목적지 문구를 보인다. 동작 줄이기 설정은 이동을 시작할 때의 페이드 방식을 끝까지 쓴다.
   * after는 밝아진 뒤 한다(마을·가구점에서 '바로 놓기': 방으로 와서 꾸미기를 연다).
   * 마을에서 가구점·옷집 1층으로 들어오면 밝아지기 시작할 때 그 가게 NPC가 손을 흔든다(옷집 층 사이는 하지 않는다).
   * 마을 건물(7채)을 드나들 때는 동물의 숲처럼: 들어갈 때 문을 밀어 열고 걸어 들어간 뒤(DOOR_ENTER_SECONDS) 조리개를 닫고,
   * 나올 때 조리개가 열리며 문 안쪽에서 걸어 나오고 문이 뒤에서 닫힌다(끝날 때까지 전환 중으로 본다). "동작 줄이기"면 둘 다 하지 않는다.
   */
  const travel = (next: LobbyArea, after?: () => void) => {
    if (next === "village" && !villageLayoutReady) {
      showToast(VILLAGE_LOADING);
      return;
    }
    if (travelingRef.current || editorRef.current || outdoorEditorRef.current || next === areaRef.current) return;
    playerHouse.current = doorBuildingOfArea(next === "village" ? areaRef.current : next);
    const timing = beginVillageLoad(next, false);
    const reduceTravelMotion = sim.reduceMotion;
    const greetOnArrive = (next === "shop" || next === "clothing1" || isClerkRoom(next)) && !clothingFloorOf(areaRef.current);
    // 마을 건물 문 드나들기(동작 줄이기면 하지 않는다)
    const enterDoor = !reduceTravelMotion && areaRef.current === "village" ? doorBuildingOfArea(next) : null;
    // 이웃 집(5채)은 남의 집이라 문을 열기 전에 똑·똑 두드린다(내 집·가게는 바로 민다)
    const knockTaps = enterDoor && isNeighborHouse(next) ? DOOR_KNOCK_TAPS : 0;
    const exitDoor = !reduceTravelMotion && next === "village" ? doorBuildingOfArea(areaRef.current) : null;
    travelingRef.current = true;
    setTraveling(true);
    sim.pointerCancel();
    // 떠나는 구역 NPC의 말풍선은 이동을 시작하는 순간 거둔다
    sim.clearNpcLine();
    // 문을 열고(어두워질 때) 밝아질 때 닫는다. 옷가게 층 사이는 계단 소리 한 번
    const sfx = travelSfx(areaRef.current, next);
    if (knockTaps > 0) {
      // 노크 소리 뒤 문을 밀어 열 때 문 열리는 소리를 낸다
      playKnockSfx(knockTaps);
      doorLater(DOOR_KNOCK_SECONDS * 1000, () => playSfx(sfx.start));
    } else playSfx(sfx.start);
    const finish = () => {
      if (!sceneActive.current) return;
      // 걸어 나오며 문이 닫히는 동안은 전환 중으로 두고, 끝나면 문 앞 자리에 선다
      const door = sim.doorway;
      if (door?.kind === "exit") {
        const wait = door.startMs + DOOR_EXIT_SECONDS * 1000 - Date.now();
        if (wait > 0) {
          doorLater(wait, finish);
          return;
        }
        sim.endDoorway();
      }
      playerHouse.current = null;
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
      const exiting = exitDoor !== null && areaRef.current === "village";
      if (exiting) startDoorExit(exitDoor);
      // 걸어 나올 때는 문이 닫힐 즈음 닫히는 소리를 낸다
      const end = sfx.end;
      if (end && exiting) doorLater(DOOR_EXIT_CLOSE_SFX_SECONDS * 1000, () => playSfx(end));
      else if (end) playSfx(end);
      // 가게에 들어왔으면(못 읽어 되돌아간 때는 빼고) NPC가 인사한다
      if (greetOnArrive && areaRef.current === next) {
        cueNpcGreet(shopNpcOf(next));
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
    if (enterDoor) {
      // (이웃 집이면 노크하고) 문을 밀어 열고 문턱 안쪽으로 걸어 들어간 뒤 조리개를 닫는다
      startDoorEnter(enterDoor, knockTaps);
      doorLater(doorEnterSeconds({ knockTaps }) * 1000, () => {
        if (sceneActive.current) iris.close(reduceTravelMotion, swap);
      });
      return;
    }
    iris.close(reduceTravelMotion, swap);
  };
  travelRef.current = travel;
  /**
   * 외출 중인 이웃 집 문 앞 '들어가기': 문은 열리지 않는다. 입력을 막고 말풍선·HUD를 숨긴 채 똑·똑·똑 두드리고(DOOR_KNOCK_AWAY_SECONDS),
   * 대답이 없으면(AWAY_KNOCK_SILENCE_MS) 플레이어가 카메라 쪽을 돌아보고 클로즈업 카메라와 혼잣말 대화창("지금은 ○○가 집에 없나 봐...")이 뜬다.
   * 동작 줄이기면 노크와 기다림 없이 바로 혼잣말로 간다. 혼잣말을 닫으면 카메라가 마을 시점으로 돌아오고 HUD가 다시 보인다.
   */
  const knockAwayHouse = (house: NeighborHouseArea) => {
    if (travelingRef.current || editorRef.current || outdoorEditorRef.current || awayKnockRef.current || areaRef.current !== "village") return;
    travelingRef.current = true;
    setTraveling(true);
    sim.pointerCancel();
    sim.clearNpcLine();
    const { place, frame } = doorFrameOf(house);
    const from = { x: sim.x, z: sim.z };
    const door = doorInsidePoint(place.approach[0], frame.front, frame.depth);
    const showMonologue = () => {
      if (!sceneActive.current) return;
      sim.endDoorway();
      travelingRef.current = false;
      setTraveling(false);
      if (areaRef.current === "village") {
        awayKnockRef.current = { house, faceTo: monologueFacePoint(from, door) };
        setAwayKnock(awayKnockRef.current);
      }
    };
    if (sim.reduceMotion) {
      showMonologue();
      return;
    }
    sim.startDoorway({ kind: "knock", building: house, startMs: Date.now(), from, to: from, heading: headingTo(from, door), knockTaps: DOOR_KNOCK_AWAY_TAPS });
    // 문 앞 말풍선을 바로 거둔다(노크하는 동안 말풍선·HUD를 숨긴다)
    syncView();
    playKnockSfx(DOOR_KNOCK_AWAY_TAPS);
    doorLater(DOOR_KNOCK_AWAY_SECONDS * 1000 + AWAY_KNOCK_SILENCE_MS, showMonologue);
  };
  const closeAwayKnock = useCallback(() => setAwayKnock(null), []);
  /**
   * 가게(가구점, 옷집 1층) 출입문 '나가기': 그 가게 NPC가 손을 흔들기 시작하고 NPC_FAREWELL_MS 뒤 마을로 어두워지기 시작한다.
   * 기다리는 동안도 전환 중으로 보아 다시 누르거나 다른 전환·꾸미기가 끼지 않는다. "동작 줄이기"면 기다리지 않고 바로 나간다.
   */
  const leaveShop = () => {
    if (travelingRef.current || editorRef.current || outdoorEditorRef.current || farewellTimer.current) return;
    // 이웃 집·점원 가게에서는 그 주민이, 가구점·옷집에서는 가게 NPC가 배웅한다(서운한 NPC는 손 흔들기 없이 바로 나간다)
    const here = areaRef.current;
    if (!cueNpcGreet(isResidentInterior(here) ? RESIDENT_INTERIORS[here].id : shopNpcOf(here))) {
      travel("village");
      return;
    }
    travelingRef.current = true;
    setTraveling(true);
    sim.pointerCancel();
    const from = here;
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
    showToast(isClerkRoom(area) ? "가게 실내를 불러오지 못했어요" : isNeighborHouse(area) ? "이웃집을 불러오지 못했어요" : SHOP_FAILED);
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

  /** 산책 이웃과 인사를 마쳤다: 집 안과 같은 이웃 대화창(홈의 NpcMissionSheet)을 연다. 열 수 없는 때면 거둔다. */
  const openRoamTalkRef = useRef<(id: NeighborId, nowMs: number) => void>(() => {});
  openRoamTalkRef.current = (id, nowMs) => {
    if (travelingRef.current || inputBlockedRef.current || paused) {
      cancelRoamTalk();
      return;
    }
    if (onOpenNpcMission) {
      const context = roamVisit.current?.id === id ? roamVisit.current : null;
      roamVisit.current = { id, phase: "opened", at: nowMs };
      onOpenNpcMission(id, villageNpcVisit({ weather: daylight.weather.condition, phase: daylight.phase, activity: context?.activity, placeTag: context?.placeTag,
        chatter: context?.chatter }));
    } else {
      cancelRoamTalk();
      showToast("이웃과의 대화는 준비 중이에요");
    }
  };
  /** 수다를 엿들으러 온 플레이어가 곁에 서서 두 이웃 쪽을 봤다: 아래 수다 대화창을 연다. 열 수 없는 때면 거둔다. */
  const openChatterRef = useRef<() => void>(() => {});
  openChatterRef.current = () => {
    const pair = roaming.overhear;
    if (!pair || travelingRef.current || sim.walking || inputBlockedRef.current || paused ||
        !roaming.roamer(pair.tapped) || !roaming.roamer(pair.partner)) {
      cancelRoamTalk();
      return;
    }
    if (chatterRef.current) return;
    const group = chatterPairKey(pair.tapped, pair.partner);
    const history = chatterGroups.current.get(group) ?? new StoryletHistory();
    const facts = chatterFacts(daylight.phase, clock.getHours(), weatherOverride ??
      (liveWeather.source?.toUpperCase() === "KMA" ? liveWeather.condition : null));
    const episode = previewChatter(pair.tapped, pair.partner, facts, history);
    if (!episode) {
      cancelRoamTalk();
      return;
    }
    chatterGroups.current.set(group, history);
    chatterSequence.current += 1;
    setChatter({ tapped: pair.tapped, partner: pair.partner, episode, key: chatterSequence.current });
  };
  /** 엿들으러 가는 중: 도착 → 두 이웃 가운데 쪽 보기 → 수다 대화창 열기. 수다가 깨지면(이웃이 사라지면) 거둔다. */
  const stepOverhear = (nowMs: number, snap: LobbySnapshot) => {
    const pair = roaming.overhear;
    const a = pair ? roaming.roamer(pair.tapped) : undefined;
    const b = pair ? roaming.roamer(pair.partner) : undefined;
    if (!a || !b) {
      if (overhearVisit.current) overhearVisit.current = null;
      if (chatterRef.current) setChatter(null);
      return;
    }
    const ov = overhearVisit.current;
    if (!ov) return;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    if (ov.phase === "walk" && !sim.walking && !snap.moving) {
      if (Math.hypot(sim.x - mid.x, sim.z - mid.z) > ROAM.overhearDistance + 0.8) cancelRoamTalk();
      else {
        sim.face(mid);
        ov.phase = "face";
        ov.at = nowMs;
      }
    } else if (ov.phase === "face") {
      const facing = Math.cos(snap.heading - headingTo({ x: sim.x, z: sim.z }, mid)) > 0.995;
      if (facing || nowMs - ov.at > 800) {
        openChatterRef.current();
        overhearVisit.current = null;
      }
    }
  };
  /** 마을 산책 이웃: 행동 규칙을 진행하고, 말을 걸러 가는 중이면 도착 → 마주 보기 → 인사 → 대화창 열기를 이어 간다. */
  const stepRoaming = (nowMs: number, snap: LobbySnapshot) => {
    stepOverhear(nowMs, snap);
    const rv = roamVisit.current;
    const target = rv ? roaming.roamer(rv.id) : undefined;
    if (rv && (!target || roaming.talkTarget !== rv.id)) roamVisit.current = null;
    else if (rv && target) {
      const quietGreet = sim.reduceMotion || npcRelationshipTone(rv.id) !== null;
      if (rv.phase === "walk" && !sim.walking && !snap.moving) {
        // 막혀 곁에 가지 못했으면 거둔다
        if (Math.hypot(sim.x - target.x, sim.z - target.z) > ROAM.talkDistance + 0.6) cancelRoamTalk();
        else {
          sim.face(target);
          rv.phase = "face";
          rv.at = nowMs;
        }
      } else if (rv.phase === "face") {
        const facing = Math.cos(snap.heading - headingTo({ x: sim.x, z: sim.z }, target)) > 0.995;
        if (facing || nowMs - rv.at > 1000) {
          // 서로 마주 보면 이웃이 손을 흔들고(동작 줄이기·서운한 이웃이면 하지 않는다), 손 흔들기가 보일 만큼 지나면 대화창을 연다(집 안과 같다)
          if (!quietGreet) roaming.cueTalkGreet();
          rv.phase = "greet";
          rv.at = nowMs;
        }
      } else if (rv.phase === "greet") {
        if (nowMs - rv.at >= (quietGreet ? 0 : NEIGHBOR_GREET_OPEN_S * 1000)) openRoamTalkRef.current(rv.id, nowMs);
      } else if (rv.phase === "opened") {
        // 홈이 대화창을 열어 missionNpc가 오면 대화는 그쪽이 맡는다. 오지 않으면(열지 못함) 거둔다
        if (missionNpcRef.current === rv.id) roamVisit.current = null;
        else if (nowMs - rv.at > 1500) cancelRoamTalk();
      }
    }
    // 말을 걸러 가는 중도, 대화창이 열린 중도 아니면 이웃은 산책으로 돌아간다(대화창을 닫으면 여기서 끝난다)
    if (roaming.talkTarget && !roamVisit.current && missionNpcRef.current !== roaming.talkTarget) roaming.endTalk();
  };
  const stepRoamingRef = useRef(stepRoaming);
  stepRoamingRef.current = stepRoaming;

  /**
   * NPC와 부딪힘(동물의 숲처럼): 가볍게 부딪히면 둘 다 움찔·발밑 먼지·'퉁', 계속 밀면 NPC가 놀라(Surprised·머리 위 땀방울·스파크·'뿅'과 놀란 말소리)
   * 산책 이웃이면 걸을 수 있는 곳 안에서 살짝 밀려난다. 대화 중·말을 걸러(엿들으러) 걸어가는 중·전환 중에는 하지 않는다.
   */
  const stepBump = (dt: number, nowMs: number) => {
    const suppressed = paused || inputBlockedRef.current || travelingRef.current || talkingRef.current || Boolean(sim.dialogue) ||
      Boolean(sim.doorway || sim.scene) || Boolean(roamVisit.current || overhearVisit.current || visit.current || mirrorVisit.current) ||
      Boolean(missionNpcRef.current || chatterRef.current);
    const event = bumpTracker.update(nowMs, dt, sim.bodyContact, suppressed);
    if (!event) return;
    const player = { x: sim.x, z: sim.z };
    npcBumpFx.trigger(event, player, nowMs);
    if (event.kind === "bump") {
      playSfx("npcBump");
      return;
    }
    playSfx("npcFlustered");
    if (isNpcSpeakerVoice(event.id)) playNpcCharBlip(event.id, "!", true);
    if (areaRef.current === "village" && isNeighborId(event.id)) roaming.shove(event.id, player);
  };
  const stepBumpRef = useRef(stepBump);
  stepBumpRef.current = stepBump;

  const onNeighborGreeted = useCallback((id: NeighborId) => {
    if (visit.current?.id !== id || !visit.current.greeting) return;
    visit.current = null;
    if (travelingRef.current || inputBlockedRef.current || paused) return;
    if (onOpenNpcMission) onOpenNpcMission(id, homeNpcVisit({ weather: daylight.weather.condition, phase: daylight.phase }));
    else showToast("이웃과의 대화는 준비 중이에요");
  }, [onOpenNpcMission, paused, showToast, daylight.weather.condition, daylight.phase]);

  const today = useMemo(() => toDateKey(new Date()), [clock]);
  const menuQuiet = useRef(false);
  const scout = usePetScout({
    today, area, status: petStatus, data: petDialogue, balance: shopBalance,
    postcard: onOpenPostcard && postcardDate === today ? (postcardUnopened ? "unopened" : "opened") : null,
    furniture: layoutReady && layout ? layout.items.length : null,
    weather: villageWeather,
    hour: clock.getHours()
  }, sim, pet, villageData, roaming, baseLook, paused || !roomShown || showRoomCover || returning || !petShown ||
    petQuiet || inputBlocked || anyEditing || talking || Boolean(missionNpc) || cartOpen || fittingShown ||
    productPanelId !== null || cameraOpen || panelOpen || exitConfirmOpen || mapOpen || traveling, syncView);

  const onFrame = useCallback(
    (dt: number, nowMs: number) => {
      // NPC 몸(산책 이웃·이웃 집·가게 점원): 플레이어가 뚫고 지나가지 않고 둘레로 미끄러진다
      if (areaRef.current === "village") {
        roaming.update(dt, sim, {
          blockedHouse: sim.doorway?.building ?? awayKnockRef.current?.house ?? playerHouse.current,
          talking: missionNpcRef.current, reduceMotion: sim.reduceMotion, doorFrames: sim.doorFrames
        });
      }
      sim.bodies = npcBodiesFor(areaRef.current, roaming.roamers, roaming.awayHouses);
      sim.update(dt, nowMs);
      stepBumpRef.current(dt, nowMs);
      // 방 가구 상호작용 알림: 효과음을 내고 화면 밖(버프 API)으로 알린다
      for (const event of sim.consumeFurnitureEvents()) {
        const sfx = FURNITURE_SFX[event.kind];
        if (sfx && (event.kind !== "toggleLight" || event.lightOn !== undefined)) playSfx(sfx);
        // 알림 결과(버프 안내 글)가 오면 알림 자리(토스트)에 띄운다. 이 안은 매 프레임이라 안내가 올 때까지 기다리지 않는다
        const notice = onFurnitureInteractRef.current?.(event);
        if (notice && typeof (notice as Promise<unknown>).then === "function") {
          void (notice as Promise<string | null | undefined | void>).then((message) => {
            if (typeof message === "string" && message) showToastRef.current(message);
          }, () => undefined);
        }
      }
      // 침대에 누워 있으면 라룹이 펫이 침대 옆으로 와서 함께 쉰다
      pet.setRest(areaRef.current === "room" ? sim.furnitureRestSpot() : null);
      pet.update(dt, nowMs, petLeader());
      // '들어가기' 동작이 끝나면 들어간다. 맡을 판이 없으면(개발 화면) 안내만 띄우고 바로 제자리로 돌아온다
      const entered = sim.consumeSceneEntered();
      if (entered && !enterPlaceRef.current(entered)) sim.endScene();
      const snap = sim.snapshot(Date.now());
      const pendingVisit = visit.current;
      const here = areaRef.current;
      // 건의 게시판을 눌러 걸어가던 중 게시판 앞에 도착해 멈추면 연다(입력이 막혔거나 마을을 떠났으면 거둔다)
      if (boardVisit.walking) {
        if (here !== "village" || inputBlockedRef.current || travelingRef.current || talkingRef.current) boardVisit.cancel();
        else if (boardVisit.frame(snap.arrived, sim.walking) === "open") openSuggestionBoardRef.current();
      }
      if (isClerkRoom(here) && !paused && !inputBlockedRef.current && !travelingRef.current && !talkingRef.current) {
        const room = CLERK_ROOMS[here];
        const distance = Math.hypot(sim.x - room.stand.x, sim.z - room.stand.z);
        if (!nearClerk.current && distance <= 1.8) {
          nearClerk.current = true;
          cueNpcGreet(room.id);
        } else if (distance > 2.2) nearClerk.current = false;
        const visit = mirrorVisit.current;
        if (visit && !sim.walking && snap.arrived === visit.mark) {
          if (visit.mark === room.exit.id) {
            mirrorVisit.current = null;
            travelRef.current("village");
          } else {
            // 점원·거울·상담대 앞에 서면 바로 창을 열지 않고 점원과 대화한다(주 버튼 '머리 바꾸기'·'메이크업하기'가 거울 창을, '집 꾸미기'가 인테리어 공방 창을 연다)
            mirrorVisit.current = null;
            reactClerk(room.id, "Talk");
            openShopTalkRef.current(room.id, CLERK_ACTION_LABELS[here]);
          }
        }
      }
      if (pendingVisit && !pendingVisit.greeting && isNeighborHouse(here) && snap.arrived === pendingVisit.id && !sim.walking) {
        const { heading } = NEIGHBOR_HOUSES[here].talk;
        if (Math.cos(snap.heading - heading) > 0.995) {
          pendingVisit.greeting = true;
          if (!cueNpcGreet(pendingVisit.id)) onNeighborGreeted(pendingVisit.id);
        }
      }
      if (here === "village") stepRoamingRef.current(nowMs, snap);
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
      // 문 앞·사물 앞 안내가 떠 있는 동안은 라룹이 자동 한마디를 미룬다(안내를 덮지 않게, 벗어나면 그때 말한다)
      scout.current.tick(nowMs, menuQuiet.current || Boolean(fittingRef.current || editorRef.current || outdoorEditorRef.current || visit.current?.greeting ||
        travelingRef.current || cartOpenRef.current || inputBlockedRef.current), sim.npcSpeaking(nowMs), placePromptShown(snap.place));
      applyOverlay(snap);
      syncView(snap);
      let mode: HudActivity = "idle";
      if (sim.hasPlayerActivity(nowMs) || fittingRef.current || pet.tappedBubbleActive) mode = "busy";
      if (here === "village" && !sim.dialogue && !sim.scene && !sim.doorway && !pet.tappedBubbleActive &&
          (sim.walking || sim.dragging || (snap.moving && !sim.action))) mode = "walking";
      activity.set(mode);
      mapFrame.current?.();
    },
    [sim, pet, petLeader, syncView, applyOverlay, cueNpcGreet, onNeighborGreeted, paused, reactClerk, activity, viewStore, scout, boardVisit, roaming]
  );

  // 판을 닫았거나 기록 화면에서 돌아와 로비를 다시 누를 수 있게 되면, '들어가기' 동작을 마치고 제자리로 돌아온다
  const interactive = !inputBlocked && !paused;
  useEffect(() => {
    if (!interactive) {
      mirrorVisit.current = null;
      mirrorDown.current = null;
      visit.current = null;
      neighborDown.current = null;
      roamerDown.current = null;
      boardVisit.cancel();
      // 대화창을 연 뒤(opened)라면 그대로 둔다(창이 열려 입력이 막힌 것이다)
      if (roamVisit.current?.phase !== "opened") cancelRoamTalk();
    }
    if (interactive && sim.scene?.phase === "hold") sim.endScene();
  }, [interactive, sim, cancelRoamTalk, boardVisit]);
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
      // 마을 야외 꾸미기 모드: 소품 선택 시 땅 탭/드래그로 0.5칸 스냅 이동, 미선택 시 놓인 소품 탭으로 선택 또는 빈 땅 탭으로 라룹이 이동
      const outdoorEditor = outdoorEditorRef.current;
      if (outdoorEditor) {
        if (inputBlockedRef.current || travelingRef.current) {
          if (phase !== "move") sim.pointerCancel();
          outdoorPointerRef.current = null;
          return;
        }
        const now = Date.now();
        if (phase === "down") {
          setCameraOpen(false);
          if (outdoorEditor.selectedId !== null) {
            outdoorPointerRef.current = { mode: "move-prop", downX: x, downY: y };
            if (hit?.point) moveOutdoor(hit.point.x, hit.point.z);
          } else if (hit?.point && selectOutdoorAt(hit.point.x, hit.point.z)) {
            outdoorPointerRef.current = { mode: "picked-prop", downX: x, downY: y };
          } else {
            outdoorPointerRef.current = { mode: "walk", downX: x, downY: y };
            sim.pointerDown(hit?.point ? { point: hit.point, mark: null, onCharacter: false } : EMPTY_HIT, x, y, now);
          }
        } else if (phase === "move") {
          const state = outdoorPointerRef.current;
          if (state?.mode === "move-prop") {
            if (hit?.point) moveOutdoor(hit.point.x, hit.point.z);
          } else if (state?.mode === "picked-prop") {
            if (Math.hypot(x - state.downX, y - state.downY) > TAP_MAX_MOVE_PX && hit?.point) {
              state.mode = "move-prop";
              moveOutdoor(hit.point.x, hit.point.z);
            }
          } else if (state?.mode === "walk") {
            sim.pointerMove(hit?.point ? { point: hit.point, mark: null, onCharacter: false } : EMPTY_HIT, x, y);
          }
        } else if (phase === "up") {
          if (outdoorPointerRef.current?.mode === "walk") sim.pointerUp(now);
          outdoorPointerRef.current = null;
        } else {
          if (outdoorPointerRef.current?.mode === "walk") sim.pointerCancel();
          outdoorPointerRef.current = null;
        }
        syncView();
        return;
      }
      // 시트를 연 동안에는 로비를 누르지 못한다. 막는 중에 누른 것이 남지 않게 지금 누르기도 거둔다.
      // 시트를 연 동안과 '들어가기' 동작을 하는 동안에는 로비를 누르지 못한다
      if (inputBlockedRef.current || talkingRef.current || sim.scene || travelingRef.current || fittingRef.current || cartOpenRef.current) {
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
        mirrorDown.current = isClerkRoom(here) && hit?.mark && CLERK_ROOMS[here].placeIds.some((id) => id === hit.mark) ? hit.mark : null;
        neighborDown.current = isNeighborId(hit?.mark) ? hit.mark : null;
        // 새로 누르면 산책 이웃에게 가던 것은 거둔다. 산책 이웃을 눌렀으면 톡으로 끝날 때 그 이웃 곁으로 간다
        cancelRoamTalk();
        roamerDown.current = here === "village" && hit?.roamer && roaming.roamer(hit.roamer) ? hit.roamer : null;
        // 건의 게시판(누르기 상자·떠 있는 표시)을 눌렀는지 기억한다. 다른 곳을 누르면 게시판으로 가던 것은 거둔다
        boardVisit.down(here === "village" ? hit : null);
        productDownRef.current = hit?.product ?? null;
        // 펫이 아닌 곳을 누르면 펫 말풍선을 거둔다. 라룹이 대화(확대 구도) 중이면 대화도 바로 끝내 이 누르기로 걸어갈 수 있게 한다
        petDownRef.current = hit?.onPet === true;
        scout.current.dismiss();
        if (!petDownRef.current) {
          pet.hush();
          if (petTalkRef.current) sim.endDialogue(now);
        }
        sim.pointerDown(hit ?? EMPTY_HIT, x, y, now);
      } else if (phase === "move") sim.pointerMove(hit ?? EMPTY_HIT, x, y);
      else if (phase === "up") {
        const result = sim.pointerUp(now);
        if (result === "walk" && mirrorDown.current) mirrorVisit.current = { mark: mirrorDown.current };
        mirrorDown.current = null;
        if (result === "walk" && neighborDown.current) visit.current = { id: neighborDown.current, greeting: false };
        neighborDown.current = null;
        // 산책 이웃을 톡: 이웃은 제자리에 멈춰 기다리고, 플레이어는 대화 거리(이웃에게서 약 1.45칸, 오는 쪽)로 걸어간다
        const tapped = roamerDown.current;
        roamerDown.current = null;
        // 이웃 둘이 수다를 떠는 중이면 엿들으러 간다(둘 옆, 플레이어가 오는 쪽에 선다)
        const partner = tapped && result !== "drag-end" && result !== "poke" && result !== "pet" ? roaming.beginOverhear(tapped) : null;
        if (tapped && partner) {
          const spot = roaming.overhearSpot({ x: sim.x, z: sim.z }, (x, z) => isFree(x, z));
          if (spot && (sim.goTo(spot, null) || Math.hypot(spot.x - sim.x, spot.z - sim.z) < 0.15)) overhearVisit.current = { phase: "walk", at: now };
          else roaming.endOverhear();
        } else if (tapped && result !== "drag-end" && result !== "poke" && result !== "pet") {
          walkToRoamTalk(tapped, now);
        }
        // 건의 게시판을 톡: 짧게 튀어 오르며 빛나고, 가까우면 바로 열고 아니면 게시판 앞으로 걸어가 도착하면 연다
        const boardTap = boardVisit.up(result, () => nearSuggestionBoard({ x: sim.x, z: sim.z }, markInfo(SUGGESTION_BOARD_PLACE)?.approach[0]));
        if (boardTap) {
          boardCue.tappedAt = now;
          playSfx("postcardOpen");
        }
        if (boardTap === "open") openSuggestionBoardRef.current();
        pendingProductRef.current = result === "walk" ? productDownRef.current : null;
        productDownRef.current = null;
        petDownRef.current = false;
        if (result === "pet") {
          playSfx("petTap");
          // 다른 창·활동이 열려 있지 않으면 플레이어와 라룹이가 마주 보는 2인 확대 구도로 말을 건다(이미 대화 중이면 다음 대사)
          scout.current.tap(now, !petZoomBlockedRef.current);
        }
      } else {
        productDownRef.current = null;
        petDownRef.current = false;
        boardVisit.cancel();
        sim.pointerCancel();
      }
      syncView();
    },
    [sim, pet, syncView, showToast, refreshEdit, scout, walkToRoamTalk, boardVisit, boardCue, outdoorEditorRef, moveOutdoor, selectOutdoorAt, setCameraOpen]
  );

  const handleProjection = useCallback(
    (next: LobbyProjection) => {
      fpsListener.current?.(next.fps);
      onProjection?.(next);
    },
    [onProjection]
  );
  const shownToon = devPanel ? toon : HOME_TOON;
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
      // 산책으로 비어 있는 이웃 집: 문을 두드려도 대답이 없어 들어가지 못하고 혼잣말로 이어진다
      if (isAwayNeighborHouse(id)) {
        knockAwayHouse(id);
        return;
      }
      travel(id);
      return;
    }
    // 마을 시청(1단계)의 '안내 보기': 아직 들어가지 않고 준비 중 안내 카드를 연다(양개문은 닫힌 채 둔다)
    if (id === "townHall") {
      sim.pointerCancel();
      setTownHallNotice(true);
      return;
    }
    // 시청 건의 게시판 앞 말풍선의 '게시판 보기': 건의 게시판 시트를 연다(없으면 준비 중 안내)
    if (id === SUGGESTION_BOARD_PLACE) {
      openSuggestionBoardRef.current();
      return;
    }
    // 마을 올리버 집 앞 우체통의 '엽서 열기': 홈의 오늘의 엽서 창을 연다(로비 우체통 버튼과 같은 창)
    if (id === "oliverMailbox") {
      sim.pointerCancel();
      if (onOpenPostcard) onOpenPostcard();
      else showToast("오늘의 엽서는 홈에서 열 수 있어요");
      return;
    }
    // 실내 출구 통로의 '나가기'는 마을의 그 건물 문 앞으로 간다(가구점·옷집 1층·이웃 집·점원 가게 모두. 새 실내도 INTERIOR_EXIT_IDS에 저절로 들어간다)
    if (isInteriorExitId(id)) {
      leaveShop();
      return;
    }
    // 마을 옷집의 '들어가기'는 1층으로, 1층 출입문의 '나가기'는 마을 옷집 문 앞으로, 계단은 다른 층으로
    if (id === "clothingShop") {
      travel("clothing1");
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
      cueNpcGreet("chloe");
      openShopTalk("chloe", "계산하기");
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
    // 가구점 계산대: 아서와 대화한다. 로그인했으면 주 버튼 '계산하기'(장바구니 창), 손님이면 라룹이가 손을 흔들어 인사하고 닫기만 둔다
    if (id === "shopCounter") {
      // 아서도 손을 흔들어 답한다(동작 줄이기면 하지 않는다)
      cueNpcGreet("arthur");
      if (!signedIn) sim.startAction("wave");
      openShopTalk("arthur", signedIn ? "계산하기" : null);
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
    // 책상(고양이 편지 책상·구름 책상)에 앉아 있을 때의 '일기 쓰기': 앉은 채로 바로 일기 판을 연다
    if (id === "desk" && sim.furnitureUse?.kind === "desk" && sim.furnitureUse.phase === "hold") {
      enterPlace(id);
      return;
    }
    // 일기 책상의 '들어가기'는 책상 상호작용(집중 버프)도 알린다(일기 진입 동작은 그대로)
    if (id === "desk") {
      const deskItem = placeInteractionItem(activeLobbyLayout(), "desk");
      if (deskItem) sim.queueFurnitureEvent(deskItem.id, deskItem.type);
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
      if (kind === "postcard") onOpenPostcard?.();
      else if (kind === "resume" && resume) resume.onPress();
      else pressMenuRef.current(MENU[0]);
    },
    [pet, syncView, onOpenPostcard]
  );
  /** 라룹이 대화(2인 확대 구도)를 닫는다(말풍선을 거두면 카메라·HUD가 제자리로 돌아온다). */
  const closePetTalk = useCallback(() => {
    pet.hush();
    syncView();
  }, [pet, syncView]);
  const {
    hudMenu,
    setHudMenu,
    hudPlaying,
    hero,
    hudVisible,
    hudColumnShown,
    roomDecorateAvailable,
    decorateAvailable,
    balanceSlot,
    menuBalance,
    topRow,
    balanceText,
    openHudMenu,
    headerTop,
    canShowVillageGuide,
    villageGuide,
    setVillageGuide,
    heroHeight,
    heroBottom,
    envPillTop,
    envPillLeft,
    hudColumnTop,
    hudSlotTop,
    toggleHudMenu,
    chooseHudItem
  } = useLobbyMenu({
    sim,
    paused,
    reduceMotion,
    streak,
    profileMenu,
    onOpenShop,
    onSaveLayout,
    shopBalance,
    inputBlocked,
    screenWidth,
    topInset: insets.top,
    area,
    roomShown,
    showRoomCover,
    returning,
    traveling,
    loadingText,
    editing: anyEditing,
    fittingShown,
    setCartAddition
  });
  // 대화 중(동물의 숲 대화창)에는 다른 HUD와 함께 숨긴다
  const envPillShown = hudColumnShown && !toast && !conversing;
  const mapAvailable = area === "village" && hudVisible && interactive && villageLayoutReady && !anyEditing &&
    !conversing && !missionNpc && !hudMenu && !cartOpen && !fittingShown && productPanelId === null &&
    !exitConfirmOpen && !cameraOpen && !panelOpen && !devWeatherOpen;
  useLayoutEffect(() => {
    if (!mapAvailable) setMapOpen(false);
  }, [mapAvailable]);
  menuQuiet.current = Boolean(hudMenu || villageGuide);
  // 라룹이 대화(2인 확대 구도)를 걸지 못하는 때: 꾸미기·피팅·가구 활동(들어가기)·NPC 대화·창(계산대·상품·카메라·판·종료 확인·메뉴)·전환 중.
  // 이때 라룹이를 누르면 예전처럼 확대 없이 잠깐 말한다. 대화 중에 이런 때가 되면(쓰기·엽서·다른 화면으로 감, 구역 전환 등) 대화를 닫는다
  const petZoomBlocked = paused || !roomShown || showRoomCover || returning || inputBlocked || anyEditing || talking || monologue !== null ||
    Boolean(missionNpc) || cartOpen || fittingShown || productPanelId !== null || cameraOpen || panelOpen || exitConfirmOpen ||
    traveling || Boolean(hudMenu || villageGuide);
  petZoomBlockedRef.current = petZoomBlocked;
  useEffect(() => {
    if (!petZoomBlocked || !pet.heldTalkSpot()) return;
    pet.hush();
    syncView();
  }, [petZoomBlocked, pet, syncView]);
  // 연속 칩 밑 작은 룹 알약이 보이는 때(위 머리 줄이 보이는 조건과 같다). 보이면 장바구니 칩·알림이 그 밑으로 내려선다
  const balanceShown = hudVisible && !fittingShown && !conversing && Boolean(onOpenShop) && shopBalance !== null && balanceText !== null;

  /**
   * Android 뒤로 키(2026-12-01): 하나씩 닫는다. 이동 중(어두운 화면·가게 NPC 인사 기다림)에는 삼키기만 한다 →
   * 꾸미기(카메라 거리 창 → 꾸미기 취소) → 계산대 창 → 피팅룸 → 오른쪽 메뉴 → 상품 창 → '들어가기' 동작 → 라룹이 펫 말풍선 →
   * 가게 안이면 마을로(출입문 '나가기'와 같다) → 마을·방에서는 종료 확인(confirmExitOnBack일 때만. 아니면 가로채지 않는다).
   * 마을에서 뒤로 키로 방에 돌아가지 않는다(2026-12-04 사용자 결정: 마을에서도 방과 같이 종료를 확인한다).
   * 계산대·피팅 창은 Modal이라 기기에서는 창이 먼저 받지만, 처리기도 같은 순서로 닫게 둔다.
   */
  const handleBack = (): boolean => {
    if (mapOpen) {
      setMapOpen(false);
      return true;
    }
    if (travelingRef.current || farewellTimer.current || (!roomShown && areaRef.current !== "room")) return true;
    if (awayKnockRef.current) {
      closeAwayKnock();
      return true;
    }
    if (shopTalkRef.current) {
      closeShopTalk();
      return true;
    }
    if (editorRef.current) {
      if (cameraOpen) setCameraOpen(false);
      else cancelEdit();
      return true;
    }
    if (outdoorEditorRef.current) {
      if (cameraOpen) setCameraOpen(false);
      else cancelOutdoorEdit();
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
  /** 가게 NPC 대화창의 주 버튼: 대화창을 닫고(카메라는 열린 창이 닫힐 때까지 붙든다) 장바구니·거울 창을 연다. */
  const pressShopTalkAction = useCallback(() => {
    const talk = shopTalkRef.current;
    if (!talk) return;
    setShopTalk(null);
    const here = areaRef.current;
    if (talk.npc === "arthur" || talk.npc === "chloe") {
      if (talk.npc === "arthur" && !signedIn) return;
      setTalkHold(talk.npc);
      if (talk.npc === "arthur") setCartOpen(true);
      else openCart();
      return;
    }
    if (here === "interiorShop") {
      // 인테리어 공방 창(집 증축·외관·벽지·바닥재)은 홈이 연다. 창이 닫힐 때까지 대화 카메라를 붙들고, 무언가 바꿨으면 브루노가 놀라며 반긴다
      if (!onOpenInteriorShop) {
        showToast("인테리어 공방 상담은 곧 열려요");
        return;
      }
      setTalkHold(talk.npc);
      onOpenInteriorShop((changed) => {
        if (changed && sceneActive.current && areaRef.current === here) reactClerk("bruno", npcRelationshipTone("bruno") === null ? "Surprised" : "Talk");
      });
      return;
    }
    if (!isMirrorRoom(here)) return;
    const room = CLERK_ROOMS[here];
    if (!onOpenMirror) {
      showToast("홈에서 외모를 바꿀 수 있어요");
      return;
    }
    setTalkHold(talk.npc);
    onOpenMirror(here === "hairSalon" ? "salon" : "makeup", () => {
      scout.current.mirrorApplied(here);
      if (sceneActive.current && areaRef.current === here) reactClerk(room.id, npcRelationshipTone(room.id) === null ? "Surprised" : "Talk");
    });
  }, [signedIn, setCartOpen, openCart, onOpenMirror, onOpenInteriorShop, showToast, reactClerk, scout]);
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
        house={house}
        villageData={villageData}
        villageLayoutKey={villageLayoutKey}
        villagePreparation={villagePreparation}
        roomIdle={roomShown && villageLayoutReady && !traveling && !paused && !anyEditing && !returning &&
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
        // 이웃 대화창은 위쪽 3D가 보이므로(대화 카메라) 평소처럼 그린다
        idleBehindSheet={(inputBlocked && !talking) || fittingShown || cartOpen || mapOpen}
        daylight={daylight}
        daylightSelection={daylightSelection}
        meteorRequest={meteorRequest}
        layoutKey={layoutKey}
        edit={editView}
        editLive={editLive}
        outdoorEditing={outdoorEditing}
        outdoorPreview={outdoorView?.preview ?? null}
        outdoorPreviewLive={outdoorPreviewLive}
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
        npcReaction={isClerkRoom(area) ? mirrorReaction : npcReaction}
        giftHandoff={giftHandoff}
        onNeighborGreeted={onNeighborGreeted}
        roaming={roaming}
        awayHouses={awayHouses}
        suggestionBoard={boardCue}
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

      {/* 옷집에서 선택한 상품의 이름표: 그 진열대의 이름표 자리(textAnchor)를 따라간다. 이름과 가격 글(판매 준비 중·가진 옷).
          아래 상품 창이 떠 있으면 창이 이름·가격을 보이므로 숨긴다(이름이 두 번 나오지 않게) */}
      {editing || !roomShown || returning || conversing || !clothingSelected || !clothingFloorOf(area) || productPanelId !== null ? null : (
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
      <ActivityHudProvider activity={activity} enabled={hudVisible && !anyEditing} reduceMotion={reduceMotion}>
      <LobbyBubbles
        reduceMotion={reduceMotion}
        viewStore={viewStore}
        settleStore={settleStore}
        area={area}
        hidden={anyEditing || !roomShown || returning || talking || monologue !== null}
        petTalking={petTalking}
        sim={sim}
        bubbleLeft={bubbleLeft}
        bubbleTop={bubbleTop}
        bubbleOpacity={bubbleOpacity}
        placeOpacity={placeOpacity}
        renderedLine={renderedLine}
        applyOverlay={applyOverlay}
        idleButton={idleButton}
        onPlaceButton={pressPlace}
        petAnchor={petAnchor}
        onPetButton={pressPetButton}
      />

      {/* 옷집 피팅 중에는 위쪽 버튼·표시를 숨겨 라룹이 머리를 가리지 않게 한다 */}
      {!hudVisible || fittingShown || conversing ? null : (
        <HudEdge edge="top" style={[styles.header, { top: headerTop }]}>
        {anyEditing ? (
          // 편집 모드의 위 여백: 방 꾸미기는 취소·처음 배치로, 마을 꾸미기는 취소
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: editing && saving }}
              disabled={editing && saving}
              style={[styles.editTopButton, editing && saving && styles.editButtonBusy]}
              onPress={editing ? cancelEdit : cancelOutdoorEdit}
            >
              <Text style={styles.editButtonText}>취소</Text>
            </Pressable>
            {editing ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
                disabled={saving}
                style={[styles.editTopButton, saving && styles.editButtonBusy]}
                onPress={resetEdit}
              >
                <Text style={styles.editButtonText}>처음 배치로</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          // 맨 윗줄은 연속 칩. 칩 바로 밑 왼쪽에 작은 룹 잔액 알약, 칩 오른쪽 옆에 시각·날짜·날씨 HUD가 선다(꾸미기는 오른쪽 '꾸미기' 메뉴로, 카메라 거리는 '옵션' 메뉴로 옮겼다)
          <>
            <StreakHero hero={hero} playing={hudPlaying} onPress={onStreakPress} width={topRow.heroWidth} showWeek={topRow.showWeek} />
            {balanceSlot && onOpenShop && shopBalance !== null && balanceText ? (
              <View pointerEvents="box-none" style={[styles.balanceSlot, { top: heroHeight + BALANCE_BELOW_HERO }]}>
                <BalancePill
                  balance={shopBalance}
                  text={balanceText}
                  onPress={roomDecorateAvailable ? () => chooseHudItem(onOpenShop) : undefined}
                />
              </View>
            ) : null}
          </>
        )}
        {anyEditing ? (
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: editing ? saving || !editView?.canFinish : !outdoorView?.canFinish }}
              disabled={editing && saving}
              style={[
                styles.editTopButton,
                styles.editDone,
                (editing ? saving || !editView?.canFinish : !outdoorView?.canFinish) && styles.editButtonBusy
              ]}
              onPress={editing ? () => void finishEditWithSave() : finishOutdoorEdit}
            >
              <Text style={[styles.editButtonText, styles.editDoneText]}>{editing && saving ? "저장 중…" : "완료"}</Text>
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
        </HudEdge>
      )}

      {/* 연속 칩 오른쪽 옆의 시각·날짜·날씨 표시(장면 위에 떠 있는 글자). 둥근 버튼 줄과 같이 꾸미기·피팅·이동 중에는 숨고, 알림(토스트)이 뜨는 동안도 숨긴다. 터치는 막지 않는다 */}
      {envPillShown ? (
        <HudEdge edge="top" pointerEvents={__DEV__ ? "box-none" : "none"} style={[styles.envPillPosition, { top: envPillTop, left: envPillLeft, width: topRow.envWidth }]}>
          {/* 개발 기간에만 HUD 바로 밑에 날씨 바로 조절 버튼이 붙는다(릴리스 빌드에서는 HUD만) */}
          <LobbyDevWeather
            weatherOverride={weatherOverride}
            onSelect={setWeatherOverride}
            paused={paused}
            open={devWeatherOpen}
            onOpenChange={setDevWeatherOpen}
          >
            <View pointerEvents="none" style={styles.envPillWrap}>
              <LobbyEnvPill
                condition={weatherOverride ?? liveWeather.condition}
                temperature={formatTemperature(liveWeather, weatherOverride !== null)}
                isBright={isBrightPhase(daylight.phase)}
                fixedDate={clockOverride ? clock : null}
                paused={paused}
              />
            </View>
          </LobbyDevWeather>
        </HudEdge>
      ) : null}

      {/* 개발 기간에만: 날씨 목록이 열려 있으면 연속 칩 밑 왼쪽에 시각 조절 패널이 함께 펼쳐진다(상단 시각 표시·하늘·조명·BGM이 바로 따라간다). 릴리스 빌드에서는 그리지 않는다 */}
      {__DEV__ && envPillShown && devWeatherOpen ? (
        <HudEdge edge="top" pointerEvents="box-none" style={[styles.devTimePosition, { top: heroBottom + 8 }]}>
          <LobbyDevTimePanel
            clockOverride={clockOverride}
            shownHours={shownHours}
            shownMonth={shownMonth}
            phase={daylight.phase}
            year={clock.getFullYear()}
            onChange={setClockOverride}
            width={topRow.heroWidth}
          />
        </HudEdge>
      ) : null}

      {/* 옷집 안에서는 장바구니 칩이 개수와 상관없이(0 포함) 늘 같은 자리에 보인다. 가구점은 담은 개수가 0이면 숨긴다. 연속 칩 아래 왼쪽에 둔다(작은 룹 알약이 보이면 그 아래) */}
      {hudColumnShown && !conversing && (shopCartCount > 0 || inClothingShop) ? (
        <HudEdge edge="top" style={[styles.cartPosition, { top: balanceShown ? heroBottom + BALANCE_STRIP : heroBottom + 8 }]}>
          <ShopBounce event={cartAddition || null} onComplete={() => setCartAddition(0)} reduceMotion={reduceMotion}>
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
        </HudEdge>
      ) : null}

      {/* 안내 문구는 같은 높이의 알림(토스트)이나 카메라 거리 판이 떠 있는 동안 숨긴다 */}
      {anyEditing && !toast && !cameraOpen ? (
        <View pointerEvents="none" style={[styles.editGuideRow, { top: insets.top + 62 }]}>
          <View style={styles.editGuide}>
            <Text style={styles.editGuideText}>
              {editing ? EDIT_GUIDE : outdoorView?.selectedId ? OUTDOOR_EDIT_GUIDE_SELECTED : OUTDOOR_EDIT_GUIDE_IDLE}
            </Text>
          </View>
        </View>
      ) : null}

      {anyEditing && cameraOpen && !fittingShown ? (
        <View accessibilityLabel="카메라 거리" style={[styles.popover, { top: insets.top + 62 }]}>
          <CameraDistanceControls store={cameraDistance} onClose={() => setCameraOpen(false)} />
        </View>
      ) : null}

      {hudVisible && __DEV__ && showFps && !fittingShown ? (
        <HudEdge edge="right" pointerEvents="none" style={[styles.fps, { top: anyEditing ? insets.top + 60 : hudColumnTop + 36 }]}>
          <FpsText fpsListener={fpsListener} actionListener={actionListener} sim={sim} />
        </HudEdge>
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
        <View accessibilityRole="alert" pointerEvents="none" style={[styles.toast, { top: anyEditing ? insets.top + 62 : balanceShown ? Math.max(hudColumnTop, heroBottom + BALANCE_STRIP) : hudColumnTop }]}>
          {purchasedItem ? (
            <ShopBounce event={purchasedItem} reduceMotion={reduceMotion} style={styles.purchasedImage}>
              <ClothingItemImage itemId={purchasedItem} slot={wearableSlotOf(purchasedItem) ?? "top"} />
            </ShopBounce>
          ) : null}
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      {/* 꾸미기 중에는 보관함 줄을 화면 아래·좌우 끝까지 붙인다 */}
      <View pointerEvents="box-none" style={anyEditing ? styles.bottomEdit : [styles.bottom, { bottom: bottomPad + 12 }]}>
        {devPanel && panelOpen ? (
          <DevPanel
            sim={sim}
            syncView={syncView}
            petShown={petShown}
            setPetShown={setPetShown}
            area={area}
            switchArea={switchArea}
            clothingDisplayedNow={clothingDisplayedNow}
            shopVacant={shopVacant}
            wear={wear}
            testLook={testLook}
            toggleTestSlot={toggleTestSlot}
            cycleTestSlot={cycleTestSlot}
            speed={speed}
            setSpeed={setSpeed}
            turn={turn}
            setTurn={setTurn}
            toon={toon}
            setToon={setToon}
            shownHours={shownHours}
            shownMonth={shownMonth}
            clock={clock}
            clockOverride={clockOverride}
            setClockOverride={setClockOverride}
            daylight={daylight}
            weatherOverride={weatherOverride}
            setWeatherOverride={setWeatherOverride}
            temperatureOverride={temperatureOverride}
            setTemperatureOverride={setTemperatureOverride}
            liveWeather={liveWeather}
            forceRainbow={forceRainbow}
            setForceRainbow={setForceRainbow}
            forceMeteors={forceMeteors}
            setForceMeteors={setForceMeteors}
            setMeteorRequest={setMeteorRequest}
          />
        ) : null}
        {devPanel ? (
          <HideWhileWalking>
            <Pressable accessibilityRole="button" style={styles.panelToggle} onPress={() => setPanelOpen((open) => !open)}>
              <Text style={styles.panelToggleText}>{panelOpen ? "시험판 접기" : "시험판 펴기"}</Text>
            </Pressable>
          </HideWhileWalking>
        ) : null}
        {editing ? (
          // 보관함 줄: 꾸미기 동안 화면 맨 아래에 늘 보인다. 가림막이 없어 줄이 보이는 채로 방의 가구를 다룬다
          <StorageTray
            storageTitle={storageTitle}
            editView={editView}
            saving={saving}
            bottomInset={insets.bottom}
            rotateEdit={rotateEdit}
            storeEdit={storeEdit}
            takeOutEdit={takeOutEdit}
          />
        ) : null}
        {outdoorEditing && outdoorView ? (
          <VillageOutdoorTray
            view={outdoorView}
            bottomInset={insets.bottom}
            onTakeOut={takeOutOutdoor}
            onConfirm={confirmOutdoor}
            onRotate={rotateOutdoor}
            onRemove={removeOutdoor}
          />
        ) : null}
        {!hudVisible || anyEditing || conversing || productPanelId !== null ? null : (
          <HudEdge edge="bottom">
            <LobbySigns viewStore={viewStore} menuLitOpacity={menuLitOpacity} width={screenWidth} swaying={hudPlaying} onPress={pressMenu} />
          </HudEdge>
        )}
      </View>
      <HudMenus
        area={area}
        openHudMenu={openHudMenu}
        setHudMenu={setHudMenu}
        hudColumnShown={hudColumnShown && !conversing}
        hudColumnTop={hudColumnTop}
        hudVisible={hudVisible && !conversing}
        decorateAvailable={decorateAvailable}
        profileMenu={profileMenu}
        onOpenPostcard={onOpenPostcard}
        postcardUnopened={postcardUnopened}
        weeklyLetterUnopened={weeklyLetterUnopened}
        onOpenShop={onOpenShop}
        menuBalance={menuBalance}
        hudSlotTop={hudSlotTop}
        toggleHudMenu={toggleHudMenu}
        chooseHudItem={chooseHudItem}
        startEdit={startEdit}
        startOutdoorEdit={startOutdoorEdit}
        reduceMotion={reduceMotion}
        cameraDistance={cameraDistance}
        sound={sound}
      />
      {canShowVillageGuide && villageGuide && !conversing ? (
        <HudEdge edge="bottom" style={[styles.villageGuidePosition, { bottom: bottomPad + 16 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${VILLAGE_GUIDE} 닫기`}
            accessibilityLiveRegion="polite"
            onPress={() => setVillageGuide(false)}
            style={styles.villageGuide}
          >
            <Text style={styles.villageGuideText}>{VILLAGE_GUIDE}</Text>
            <Text style={styles.villageGuideClose}>닫기</Text>
          </Pressable>
        </HudEdge>
      ) : null}
      {mapAvailable && <VillageMapHud data={villageData} sim={sim} frame={mapFrame}
        iconTop={heroBottom + (balanceShown ? BALANCE_STRIP : 8) + (shopCartCount > 0 ? 56 : 0)}
        open={mapOpen} reduceMotion={reduceMotion} onOpen={() => setMapOpen(true)} onClose={() => setMapOpen(false)}
        onWalk={(id) => {
          setMapOpen(false);
          if (sim.goTo(null, id)) {
            if (sim.walking) activity.set("walking");
          } else showToast("그곳까지 갈 수 없어요");
        }} />}
      </ActivityHudProvider>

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

      {/* 라룹이를 직접 눌러 건 대화: 다른 NPC와 같은 아래 대화창과 오른쪽 위 선택지 말풍선 */}
      <PetDialogue
        viewStore={viewStore}
        active={petTalking && !anyEditing && roomShown && !returning}
        bottomInset={bottomPad}
        reduceMotion={reduceMotion}
        onButton={pressPetButton}
        onClose={closePetTalk}
      />

      {/* 외출 중인 이웃 집 문을 두드려도 대답이 없을 때: 플레이어 클로즈업 아래 혼잣말 대화창과 '알았어' */}
      <AwayHouseMonologue
        line={monologue && !anyEditing && roomShown && !returning ? awayHouseMonologue(monologue.house) : null}
        bottomInset={bottomPad}
        reduceMotion={reduceMotion}
        onClose={closeAwayKnock}
      />

      <VillageChatterDialogue
        talk={area === "village" ? chatter : null}
        bottomInset={bottomPad}
        reduceMotion={reduceMotion}
        onSpeaker={setChatterSpeaker}
        onTalkTo={talkToFromChatter}
        onClose={closeChatter}
      />

      <ShopNpcDialogue
        talk={shopTalk}
        bottomInset={bottomPad}
        reduceMotion={reduceMotion}
        onAction={pressShopTalkAction}
        onConversation={onOpenNpcMission && ((id) => {
          closeShopTalk();
          onOpenNpcMission(id, homeNpcVisit({ weather: daylight.weather.condition, phase: daylight.phase }));
        })}
        onClose={closeShopTalk}
      />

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
      <TownHallNoticeCard
        open={townHallNotice && area === "village"}
        bottom={bottomPad + 12}
        reduceMotion={reduceMotion}
        onClose={() => setTownHallNotice(false)}
      />
      <ClothingProductSheet
        reduceMotion={reduceMotion}
        productId={talking ? null : productPanelId}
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

/** 부딪힌 NPC 차례가 말소리(블립)가 있는 NPC인지(산책 이웃·이웃 집 주민·가게 점원). */
function isNpcSpeakerVoice(id: string): id is NpcSpeakerVoice {
  return isNpcVoiceId(id);
}
