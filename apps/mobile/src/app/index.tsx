import { useFocusEffect } from "@react-navigation/native";
import { Redirect, router, useLocalSearchParams, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { darkenStatusBarBeforeSheet, lobbyStatusBarStyle } from "@/lib/lobby-status-bar";
import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import HomeFeatureTutorial from "@/components/home-feature-tutorial";
import QuestionCardContent from "@/components/home/question-card-content";
import LobbySheet from "@/components/home/lobby-sheet";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import type { NpcVisitContext } from "@/lib/npc-visit-context";
import PostcardModal from "@/components/home/postcard-modal";
import SuggestionBoardSheet from "@/components/suggestion-board/suggestion-board-sheet";
import { useSuggestionBoard } from "@/components/suggestion-board/use-suggestion-board";
import { useVillagePostcard } from "@/components/home/use-village-postcard";
import { useWeeklyMailbox } from "@/lib/weekly-mailbox-context";
import { isLetterWeek } from "@/lib/weekly-letter-week";
import { usePetDialogue } from "@/components/home/use-pet-dialogue";
import { postcardUnopened } from "@/lib/village-postcard";
import type { DialogueNpcId } from "@/lib/npc-dialogue";
import type { GiftHandoffRequest } from "@/lib/lobby3d/gift-handoff";
import { isNeighborId, type NeighborReaction } from "@/lib/lobby3d/neighbor-house";
import HomeShoppingSheet from "@/components/home/home-shopping-sheet";
import ClosetSheet from "@/components/home/closet-sheet";
import {
  HomeDiarySectionContent,
  HomeStatusPanel,
  MonthCalendarModal,
  NowInEnglishSectionContent
} from "@/components/home/home-sections";
import type { LobbyProjection } from "@/components/lobby3d/lobby3d-canvas";
import type { LobbyMenuId, LobbyProfileMenuItem } from "@/components/lobby3d/lobby3d-screen";
import LaunchLoading, { afterNextPaint, LobbyStartupReady } from "@/components/launch-loading";
import type { MarkId } from "@/lib/lobby3d/engine";
import type { LearningStatus } from "@/lib/lobby3d/lobby-greeting";
import { invalidateShopLoads, setShopOwner } from "@/lib/lobby3d/shop";
import { activeStorageOwnerScopeNow } from "@/lib/storage-owner";
import { styles } from "@/components/home/home-styles";
import {
  type HomeDiaryCalendarCell,
  toDateKey,
  parseDateKey,
  getMonthStart,
  isSameMonth,
  formatDiaryMonthLabel,
  calculateDiaryStreakDays,
  buildHomeDiaryMonthCalendar,
  buildWeekChips
} from "@/components/home/home-helpers";
import { useHomeData } from "@/components/home/use-home-data";
import { useHomeMonthCalendar } from "@/components/home/use-home-month-calendar";
import { useLobbyGreeting } from "@/components/home/use-lobby-greeting";
import { useVillageLayout } from "@/components/home/use-village-layout";
import { useHouseUpgrade } from "@/components/home/use-house-upgrade";
import { useFurnitureBuffs } from "@/components/home/use-furniture-buffs";
import { useInteriorShop } from "@/components/home/use-interior-shop";
import HouseCompletionModal from "@/components/interior-shop/house-completion-modal";
import InteriorShopSheet from "@/components/interior-shop/interior-shop-sheet";
import { useLobbyLayout } from "@/components/home/use-lobby-layout";
import { useAppearanceSync } from "@/components/home/use-appearance-sync";
import MirrorSheet, { type MirrorShop } from "@/components/appearance/mirror-sheet";
import { useLobbyTutorial } from "@/components/home/use-lobby-tutorial";
import { getFurnitureShop, getLoopPoints, getWardrobe, getWeeklyLetterStatus, orderClothingShop, orderFurnitureShop, saveWardrobeEquipped, trackDailyPromptClick } from "@/lib/api";
import { onHomeBalance, readForHome } from "@/lib/api/home-read-cache";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { playSfx } from "@/lib/audio/sfx";
import { refreshItemCatalog } from "@/lib/item-catalog";
import { preloadVillageDialoguePack } from "@/lib/village-dialogue-pack";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { retryFailedItemFiles } from "@/lib/item-files";
import { useVillageRoamingNeighbors } from "@/lib/lobby3d/village-roaming-schedule";
import { NO_WEAR, lookFromEquipped, wearFromEquipped, type WearLook, type WearState } from "@/lib/lobby3d/wear";
import { buildLoginHref } from "@/lib/login-redirect";
import { useAppOverlayStatus } from "@/lib/app-overlay-status";
import { useReflectionArrival } from "@/lib/now-in-english/arrival-context";
import { useSession } from "@/lib/session";
import { getStreakMascotStage } from "@/lib/streak-mascot";
import type { DailyDifficulty, DiaryCalendarSummary, HomeShoppingAnyOrderResult, HomeShoppingOrderResult, Wardrobe } from "@/lib/types";
import { setVillageBgmHomeFocused } from "@/lib/audio/village-bgm";
import { hydrateSoundSettings } from "@/lib/audio/sound-settings";

const Lobby3dScreen = lazy(async () => {
  await new Promise<void>((resolve) => afterNextPaint(resolve));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("@/components/lobby3d/lobby3d-screen") as typeof import("@/components/lobby3d/lobby3d-screen");
});

export default function HomeScreen() {
  const session = useSession();
  return <SessionHome key={`${currentAuthGeneration()}:${session.currentUser?.id ?? "guest"}`} session={session} />;
}

function WeeklyMailboxLink({ userId, onOpen }: { userId: number; onOpen: (week: string) => void }) {
  const { weeklyMailbox, week } = useLocalSearchParams<{ weeklyMailbox?: string; week?: string }>();
  useEffect(() => {
    if (!weeklyMailbox) return;
    let active = true;
    const consume = (target?: string) => {
      if (!active) return;
      if (target) onOpen(target);
      router.setParams({ weeklyMailbox: undefined, week: undefined });
    };
    if (weeklyMailbox !== String(userId) || !isLetterWeek(week)) {
      consume();
    } else if (Date.now() < Date.parse(week + "T00:00:00+09:00") + 14 * 86400000) {
      consume(week);
    } else {
      // 알림을 한 주 이상 지나 눌렀으면 새로 도착한 편지를 우선한다.
      void getWeeklyLetterStatus().then(status => consume(status.eligible ? status.weekStartDate : week))
        .catch(() => consume(week));
    }
    return () => { active = false; };
  }, [weeklyMailbox, week, userId, onOpen]);
  return null;
}

function SessionHome({ session }: { session: ReturnType<typeof useSession> }) {
  const { refresh: refreshReflectionArrival } = useReflectionArrival();
  useFocusEffect(refreshReflectionArrival);
  const lobbyReady = useContext(LobbyStartupReady);
  const { currentUser, isHydrating, refreshSession } = session;
  const { appUpdateNoticePhase } = useAppOverlayStatus();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const {
    diaryCalendarError,
    diaryCalendarSummary,
    featuredRecommendation,
    featuredRecommendationDifficulty,
    featuredRecommendationError,
    featuredRecommendationItem,
    featuredRecommendationPrompt,
    homeLoadCount,
    incompleteLoop,
    isDiaryCalendarLoading,
    isFeaturedRecommendationLoading,
    isFeaturedRecommendationTranslationVisible,
    isInitialHomeLoadComplete,
    isResolvingIncompleteLoop,
    loadFeaturedRecommendation,
    nowInEnglishSummary,
    setIsFeaturedRecommendationTranslationVisible,
    statusError,
    todayStatus
  } = useHomeData({
    currentUser,
    refreshSession
  });
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  // 계정에 저장한 가구 배치(홈에 들어올 때마다 불러온다)
  const {
    layout: lobbyLayout,
    ready: lobbyLayoutReady,
    save: saveLobbyLayoutForHome,
    apply: applyLobbyLayoutForHome
  } = useLobbyLayout(currentUser?.id ?? null);
  // 라룹 홈쇼핑: 열렸는지, 룹 잔액(머리 줄 칩. 불러오는 중·실패면 null), '바로 놓기' 요청
  const [isShopOpen, setIsShopOpen] = useState(false);
  const [loopBalance, setLoopBalance] = useState<number | null>(null);
  const [placeRequest, setPlaceRequest] = useState<{ key: number; itemId: string; type: string } | null>(null);
  const loopBalanceRequest = useRef(0);
  // 라룹이가 입은 것(서버에 저장된 입은 아이템의 응답 값). 입은 것을 모르면(불러오기 전·실패·손님) null이다
  const [lobbyEquipped, setLobbyEquipped] = useState<{ value: Wardrobe["equipped"] | null | undefined } | null>(null);
  // 가진 옷(옷장의 아이템 종류). 로비의 옷집이 가진 옷을 가린다. 모르면 null(가진 옷 없음으로 본다)
  const [lobbyOwned, setLobbyOwned] = useState<readonly string[] | null>(null);
  // 입힐 것은 받은 아이템 목록으로 고르므로(서버가 더한 옷의 부위 등) 목록이 바뀌면 다시 만든다.
  // lobbyWear: 불러오지 못했거나 손님이면 아무것도 입지 않는다. lobbyLook: 부위 일곱마다 입은 아이템(모델·색을 고른다).
  // 입은 것을 모르면 null이라 라룹이는 기본 모습(고글)으로 보인다
  const itemCatalog = useItemCatalog();
  const lobbyWear = useMemo<WearState>(() => (lobbyEquipped ? wearFromEquipped(lobbyEquipped.value) : NO_WEAR), [lobbyEquipped, itemCatalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const lobbyLook = useMemo<WearLook | null>(() => (lobbyEquipped ? lookFromEquipped(lobbyEquipped.value) : null), [lobbyEquipped, itemCatalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const wardrobeRequest = useRef(0);
  const wardrobeUserId = useRef<string | number | null>(null);
  // 옷장(캐릭터 꾸미기 화면): 방의 옷장 '들어가기'로 연다. 열린 동안 뒤의 방은 그리기를 멈춘다
  const [isClosetOpen, setIsClosetOpen] = useState(false);
  // 마을 미용실·메이크업 숍의 거울 창(외모 바꾸기·특별 모양 사기). 열린 가게, 닫혔으면 null
  const [mirror, setMirror] = useState<{ shop: MirrorShop; onApplied: () => void } | null>(null);
  const openMirror = useCallback((shop: MirrorShop, onApplied: () => void) => {
    darkenStatusBarBeforeSheet();
    setMirror({ shop, onApplied });
  }, []);
  const [missionNpc, setMissionNpc] = useState<DialogueNpcId | null>(null);
  const [npcReaction, setNpcReaction] = useState<NeighborReaction>();
  const [giftHandoff, setGiftHandoff] = useState<GiftHandoffRequest | null>(null);
  const handoffSequence = useRef(0);
  const reactionSequence = useRef(0);
  // 말을 건 때의 상황(날씨·시간대·집 안/마을·야외 활동). 대화창이 오늘 대화를 처음 불러올 때 서버에 알린다
  const [missionVisit, setMissionVisit] = useState<NpcVisitContext | null>(null);
  const openNpcMission = useCallback((npcId: DialogueNpcId, visit?: NpcVisitContext) => {
    setNpcReaction(undefined);
    setMissionVisit(visit ?? null);
    setGiftHandoff(null);
    setMissionNpc(npcId);
  }, []);
  const homeUserId = currentUser?.id ?? null;
  const petDialogue = usePetDialogue(homeUserId, Boolean(lobbyReady) && !isHydrating);
  const handleHouseBalance = useCallback((balance: number) => {
    loopBalanceRequest.current += 1;
    setLoopBalance(balance);
  }, []);
  // 내 집(인테리어 공방): 완공 단계·장착 스타일이 방 크기·가구 상한·벽지·바닥재와 마을 집 외관을 정한다. 집 응답의 잔액으로 위 줄 잔액을 맞춘다
  const house = useHouseUpgrade(homeUserId, { onBalance: handleHouseBalance });
  useEffect(() => onHomeBalance((userId, balance) => {
    if (userId === homeUserId) handleHouseBalance(balance);
  }), [homeUserId, handleHouseBalance]);
  // 인테리어 공방 창(Part 4B UI가 이 상태로 창을 그린다). 열린 동안 로비를 멈춰 브루노 대화 카메라를 붙든다
  const interiorShop = useInteriorShop(darkenStatusBarBeforeSheet);
  const village = useVillageLayout(homeUserId, house.look.level);
  // 마을 산책 이웃(서울 날짜·시간대 스케줄, 늘 2~3명). 그 이웃들은 마을을 돌아다니고 집은 비어 있다
  const roamingNeighbors = useVillageRoamingNeighbors();
  // 오늘의 엽서: 로비 우체통 버튼과 마을 올리버 집 앞 우체통이 같은 창을 연다
  const postcard = useVillagePostcard(homeUserId);
  const weekly = useWeeklyMailbox();
  const [weeklyWeek, selectWeek] = useState<string | null>(null);
  const weeklyUnread = Boolean(weekly.status?.eligible && !weekly.status.opened);
  useFocusEffect(useCallback(() => { weekly.refresh(); }, [weekly.refresh]));
  const openWeekly = useCallback((week: string) => {
    selectWeek(week);
    postcard.open();
  }, [postcard.open]);
  const openPostcard = useCallback(() => {
    selectWeek(null);
    postcard.open();
  }, [postcard.open]);
  // 시청 앞 건의 게시판: 마을 게시판을 누르면 같은 로비 위에 창이 열리고, 글이 있으면 마을 게시판에 새 소식 표시가 켜진다
  const suggestionBoard = useSuggestionBoard(homeUserId);
  // 오늘의 가구 버프: 내 방 가구를 누르면 서버에 알리고(버프 켜기) 안내 토스트 글만 받는다. 적용 중 표시는 내정보 화면이 맡는다
  const furnitureBuffs = useFurnitureBuffs(homeUserId);
  useEffect(() => setNpcReaction(undefined), [homeUserId]);
  // 상점 한마디·이웃 재방문 인사 대사 팩을 한 번 받아 둔다(로그인 여부와 무관, 기다리지 않는다). 실패하면 앱에 내장한 대사를 쓴다
  useEffect(() => {
    void preloadVillageDialoguePack();
  }, []);
  // 홈이 보일 때 아이템 목록(이름·설명·분류)을 서울 날짜로 하루 한 번 받는다. 로그인했으면 기기에 저장한다(손님은 기기에 적지 않는다)
  useFocusEffect(
    useCallback(() => {
      void refreshItemCatalog({ store: homeUserId !== null });
      // 지난번에 받지 못한 모델·아이콘은 홈이 다시 보일 때 다시 받는다(필요한 화면이 다시 부탁한다)
      retryFailedItemFiles();
    }, [homeUserId])
  );
  // 홈이 보일 때마다 외모를 불러와 입히고, 처음 고르기가 필요하면 고르기 화면을 연다
  useAppearanceSync(homeUserId);
  // 홈이 보일 때마다 잔액을 불러온다. 계정이 바뀌면 앞 계정의 늦은 응답은 버린다
  useFocusEffect(
    useCallback(() => {
      loopBalanceRequest.current += 1;
      const request = loopBalanceRequest.current;
      if (homeUserId === null) {
        setLoopBalance(null);
        return;
      }
      // 부르기 자체가 던져도(함수가 없는 시험 환경 등) 칩만 숨기고 홈은 그대로 쓴다
      Promise.resolve()
        .then(() => readForHome("loopPoints", getLoopPoints))
        .then((summary) => {
          if (request === loopBalanceRequest.current) setLoopBalance(summary ? summary.balance : null);
        })
        .catch(() => {
          if (request === loopBalanceRequest.current) setLoopBalance(null);
        });
    }, [homeUserId])
  );
  // 홈이 보일 때마다 입은 것을 불러온다. 계정이 바뀌면 앞 계정의 늦은 응답은 버린다
  useFocusEffect(
    useCallback(() => {
      wardrobeRequest.current += 1;
      const request = wardrobeRequest.current;
      // 홈이 보이지 않는 동안 계정이 바뀌었으면 앞 계정이 입힌 것을 응답 전에 먼저 벗긴다
      if (wardrobeUserId.current !== homeUserId) {
        wardrobeUserId.current = homeUserId;
        setLobbyEquipped(null);
        setLobbyOwned(null);
      }
      if (homeUserId === null) {
        setLobbyEquipped(null);
        setLobbyOwned(null);
        return;
      }
      Promise.resolve()
        .then(() => readForHome("wardrobe", getWardrobe))
        .then((wardrobe) => {
          if (request === wardrobeRequest.current) {
            // 옷장을 받지 못했으면(로그인이 풀림 등 null) 입은 것을 모르는 것으로 둔다(라룹이 기본 모습대로 고글을 쓴다)
            setLobbyEquipped(wardrobe ? { value: wardrobe.equipped } : null);
            setLobbyOwned(wardrobe ? wardrobe.items.map((item) => item.type) : null);
          }
        })
        .catch(() => {
          if (request === wardrobeRequest.current) {
            setLobbyEquipped(null);
            setLobbyOwned(null);
          }
        });
    }, [homeUserId])
  );
  // 옷장에서 저장하면 닫고, 다시 불러오기를 기다리지 않고 저장한 옷을 바로 입힌다(불러오는 중이던 앞 응답은 버린다)
  const handleClosetClose = useCallback(() => setIsClosetOpen(false), []);
  const handleClosetSaved = useCallback((wardrobe: Wardrobe) => {
    wardrobeRequest.current += 1;
    setLobbyEquipped({ value: wardrobe.equipped });
    setLobbyOwned(wardrobe.items.map((item) => item.type));
    setIsClosetOpen(false);
    playSfx("outfitChange");
  }, []);
  // 옷집 피팅룸 '끝내기': 가진 옷으로 바꾼 착장을 옷장에 저장하고 바로 입힌다(실패하면 로비가 안내한다)
  const handleSaveLook = useCallback(async (look: Wardrobe["equipped"]) => {
    const wardrobe = await saveWardrobeEquipped(look);
    wardrobeRequest.current += 1;
    setLobbyEquipped({ value: wardrobe.equipped });
    setLobbyOwned(wardrobe.items.map((item) => item.type));
  }, []);
  // 옷집 계산대 구매: 서버에 주문하고 잔액·옷장(가진 옷·착장)을 응답으로 맞춘다(실패하면 로비가 서버 안내를 보인다)
  const handleClothingOrder = useCallback(async (items: { type: string; price: number }[]) => {
    const result = await orderClothingShop(items);
    playSfx("purchase");
    loopBalanceRequest.current += 1;
    setLoopBalance(result.balance);
    if (result.wardrobe) {
      wardrobeRequest.current += 1;
      setLobbyEquipped({ value: result.wardrobe.equipped });
      setLobbyOwned(result.wardrobe.items.map((item) => item.type));
    }
  }, []);
  // 가구점 진열·장바구니는 계정마다 다르다: 주인 계정이 바뀌면 처음 진열로 되돌린다(다음에 마을·가구점에 가면 새 계정의 진열을 받는다).
  // 주인은 화면 밖(shop.ts)에 있어, 같은 계정으로 탭을 오가 홈이 다시 그려져도 장바구니가 남는다
  const furnitureUserRef = useRef(homeUserId);
  furnitureUserRef.current = homeUserId;
  useEffect(() => {
    setShopOwner(homeUserId);
  }, [homeUserId]);
  // 가구점 계산대 구매: 서버에 주문하고 잔액·배치(보관함에 더한 가구)를 응답으로 맞춘다. 주문 뒤 진열을 로비에 돌려준다(실패하면 로비가 서버 안내를 보인다).
  // 응답이 오기 전에 계정이 바뀌었으면(이 홈이 빠진 뒤 로그아웃한 것까지: 세션이 정한 저장소 주인으로 본다) 그 잔액·배치를 적용하지 않는다
  const handleFurnitureOrder = useCallback(
    async (items: { type: string; price: number }[]) => {
      const orderedBy = furnitureUserRef.current;
      const orderedScope = activeStorageOwnerScopeNow();
      const result = await orderFurnitureShop(items);
      if (furnitureUserRef.current !== orderedBy || activeStorageOwnerScopeNow() !== orderedScope) return null;
      loopBalanceRequest.current += 1;
      setLoopBalance(result.balance);
      if (result.layout) applyLobbyLayoutForHome(result.layout);
      return result.shop;
    },
    [applyLobbyLayoutForHome]
  );
  // 이웃에게 옷을 선물하면 서버가 보관함의 옷을 소모한다: 응답의 옷장으로 가진 옷·입은 옷을 바로 맞춘다(불러오는 중이던 앞 응답은 버린다)
  const handleNpcGiftWardrobe = useCallback((wardrobe: Wardrobe) => {
    wardrobeRequest.current += 1;
    setLobbyEquipped({ value: wardrobe.equipped });
    setLobbyOwned(wardrobe.items.map((item) => item.type));
  }, []);
  // 가구를 선물하면 보관함의 가구가 소모된다: 응답의 배치를 바로 적용하고, 구매 전에 받은 가구점 진열 응답은 버려 다음에 다시 받게 한다
  const handleNpcGiftLayout = useCallback(
    (layout: Parameters<typeof applyLobbyLayoutForHome>[0]) => {
      invalidateShopLoads();
      applyLobbyLayoutForHome(layout);
    },
    [applyLobbyLayoutForHome]
  );
  const handleShopBalance = useCallback((balance: number) => {
    loopBalanceRequest.current += 1;
    setLoopBalance(balance);
  }, []);
  // 거울 창의 잔액: null이면(구매를 복구했지만 잔액을 읽지 못함) 모르는 것으로 두고 다시 읽는다
  const handleMirrorBalance = useCallback((balance: number | null) => {
    loopBalanceRequest.current += 1;
    const request = loopBalanceRequest.current;
    setLoopBalance(balance);
    if (balance !== null) return;
    Promise.resolve()
      .then(() => getLoopPoints())
      .then((summary) => {
        if (request === loopBalanceRequest.current) setLoopBalance(summary ? summary.balance : null);
      })
      .catch(() => undefined);
  }, []);
  const handleShopOrdered = useCallback(
    (result: HomeShoppingAnyOrderResult) => {
      playSfx("purchase");
      // 옷 주문은 방 배치를 바꾸지 않는다(배치가 null). 옷 주문 뒤 옷장을 받았으면 가진 옷을 맞춘다
      if (result.layout) applyLobbyLayoutForHome(result.layout);
      else if (result.wardrobe) setLobbyOwned(result.wardrobe.items.map((item) => item.type));
    },
    [applyLobbyLayoutForHome]
  );
  const handlePlaceNow = useCallback((result: HomeShoppingOrderResult) => {
    setIsShopOpen(false);
    setPlaceRequest((current) => ({ key: (current?.key ?? 0) + 1, itemId: result.itemId, type: result.type }));
  }, []);
  // 홈쇼핑 옷 '바로 입기': 홈쇼핑을 닫고, 다시 불러오기를 기다리지 않고 저장한 옷을 바로 입힌다(불러오는 중이던 앞 응답은 버린다)
  const handleShopWore = useCallback((wardrobe: Wardrobe) => {
    wardrobeRequest.current += 1;
    setLobbyEquipped({ value: wardrobe.equipped });
    setLobbyOwned(wardrobe.items.map((item) => item.type));
    setIsShopOpen(false);
    playSfx("outfitChange");
  }, []);
  // 로비 위로 올라오는 판(질문·일기·생각). 한 번에 하나만 연다.
  const [openSheet, setOpenSheet] = useState<LobbyMenuId | null>(null);
  // 다른 화면이 홈 위에 있는 동안은 3D를 멈추고 판도 숨긴다(iOS에서 판이 새 화면을 덮지 않게).
  // 판은 닫지 않아서, 돌아오면 보던 판이 그대로 있다.
  const [isFocused, setIsFocused] = useState(true);
  // 마을 배경음악: 홈이 초점을 잃으면(다른 화면으로 넘어가면) 알린다. 홈 안의 시트는 초점을 바꾸지 않아 음악이 이어진다
  useEffect(() => {
    setVillageBgmHomeFocused(isFocused);
  }, [isFocused]);
  useEffect(() => () => setVillageBgmHomeFocused(false), []);
  // 옵션 메뉴의 소리 설정(배경음악·효과음)을 기기에서 한 번 불러온다
  useEffect(() => {
    void hydrateSoundSettings();
  }, []);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
      };
    }, [])
  );
  const [diaryMonthCursor, setDiaryMonthCursor] = useState(() => getMonthStart(new Date()));
  const historyRoute: Href = currentUser ? "/records" : buildLoginHref("/records");
  const diaryOverviewRoute: Href = currentUser ? "/diary" : buildLoginHref("/diary");
  // 질문 판의 난이도 탭. 처음에는 추천 질문의 난이도이고, 탭을 바꾸면 그 난이도의 오늘의 질문을 다시 불러온다.
  const [pickedDifficulty, setPickedDifficulty] = useState<DailyDifficulty | null>(null);
  const questionCardDifficulty = pickedDifficulty ?? featuredRecommendation?.difficulty ?? featuredRecommendationDifficulty;
  const handleSelectQuestionDifficulty = useCallback(
    (difficulty: DailyDifficulty) => {
      setPickedDifficulty(difficulty);
      void loadFeaturedRecommendation(difficulty);
    },
    [loadFeaturedRecommendation]
  );

  const displayedStreakDays = Math.max(todayStatus?.streakDays ?? 0, todayStatus?.completed ? 1 : 0);
  const homeStatusMascot = useMemo(
    () => getStreakMascotStage(displayedStreakDays),
    [displayedStreakDays]
  );

  const weekChips = useMemo(() => buildWeekChips(todayStatus), [todayStatus]);
  const diaryTodayKey = useMemo(() => toDateKey(new Date()), []);
  const diaryDaysByDate = useMemo(() => {
    const grouped = new Map<string, DiaryCalendarSummary["days"][number]>();
    (diaryCalendarSummary?.days ?? []).forEach((day) => {
      grouped.set(day.date, day);
    });

    return grouped;
  }, [diaryCalendarSummary?.days]);
  const diaryEntryDateKeys = useMemo(() => new Set(diaryDaysByDate.keys()), [diaryDaysByDate]);
  const nowInEnglishDateKeys = useMemo(
    () => new Set((nowInEnglishSummary?.entries ?? []).map((entry) => entry.dateKey)),
    [nowInEnglishSummary?.entries]
  );
  const diaryStreakDays = useMemo(
    () => calculateDiaryStreakDays(diaryEntryDateKeys, diaryTodayKey),
    [diaryEntryDateKeys, diaryTodayKey]
  );
  const answerHistoryCount = todayStatus?.totalAnswerSessions ?? 0;
  const writingStreakBadgeLabel =
    displayedStreakDays > 0 ? `작문 ${displayedStreakDays}일 연속` : "작문 대기 중";
  const diaryStreakBadgeLabel =
    diaryStreakDays > 0 ? `일기 ${diaryStreakDays}일 연속` : "일기 대기 중";
  const statusMetaLines = [
    `총 ${answerHistoryCount.toLocaleString("ko-KR")}문항 작성 · 총 ${(diaryCalendarSummary?.totalEntries ?? 0).toLocaleString("ko-KR")}개의 일기 작성`,
    `지금 생각나는 대로 ${(nowInEnglishSummary?.entries.length ?? 0).toLocaleString("ko-KR")}줄`
  ];
  const todayDiaryEntry = diaryDaysByDate.get(diaryTodayKey) ?? null;
  const nowInEnglishTodayCount = nowInEnglishSummary?.todayCount ?? 0;
  const nowInEnglishReminderEnabled = nowInEnglishSummary?.settings.enabled ?? false;
  const homeDiaryCalendar = useMemo(
    () => buildHomeDiaryMonthCalendar(diaryMonthCursor, diaryEntryDateKeys, diaryTodayKey),
    [diaryEntryDateKeys, diaryMonthCursor, diaryTodayKey]
  );
  const diaryMonthLabel = useMemo(() => formatDiaryMonthLabel(diaryMonthCursor), [diaryMonthCursor]);
  const canGoToNextDiaryMonth = useMemo(
    () => !isSameMonth(diaryMonthCursor, getMonthStart(parseDateKey(diaryTodayKey))),
    [diaryMonthCursor, diaryTodayKey]
  );
  const incompleteLoopRoute = useMemo<Href | null>(() => {
    if (!incompleteLoop) {
      return null;
    }

    if (incompleteLoop.step === "feedback") {
      return {
        pathname: "/practice/feedback",
        params: {
          difficulty: incompleteLoop.difficulty,
          promptId: incompleteLoop.promptId
        }
      };
    }

    if (incompleteLoop.step === "rewrite") {
      return {
        pathname: "/practice/write",
        params: {
          difficulty: incompleteLoop.difficulty,
          promptId: incompleteLoop.promptId,
          mode: "rewrite",
          resume: "1"
        }
      };
    }

    return {
      pathname: "/practice/write",
      params: {
        difficulty: incompleteLoop.difficulty,
        promptId: incompleteLoop.promptId
      }
    };
  }, [incompleteLoop]);

  // 로비 안내가 장소를 짚으려면 3D가 보낸 장소 좌표가 있어야 한다. 좌표는 초당 15번쯤 오므로, 안내를 띄울 때만 화면 상태로 둔다.
  const latestProjectionRef = useRef<LobbyProjection | null>(null);
  const tutorialVisibleRef = useRef(false);
  const [tutorialProjection, setTutorialProjection] = useState<LobbyProjection | null>(null);
  const handleProjection = useCallback((projection: LobbyProjection) => {
    latestProjectionRef.current = projection;
    if (tutorialVisibleRef.current) setTutorialProjection(projection);
  }, []);

  const {
    handleAdvanceHomeTutorial,
    handleCloseHomeTutorial,
    homeTutorialSpotlight,
    homeTutorialStepIndex,
    isHomeTutorialPending,
    isHomeTutorialPositioning,
    isHomeTutorialVisible
  } = useLobbyTutorial({
    appUpdateNoticePhase,
    currentUser,
    isFeaturedRecommendationLoading,
    isInitialHomeLoadComplete,
    isOverlayOpen: isCalendarOpen || openSheet !== null || missionNpc !== null || postcard.isOpen || suggestionBoard.isOpen,
    projection: tutorialProjection,
    windowHeight,
    windowWidth
  });

  useEffect(() => {
    tutorialVisibleRef.current = isHomeTutorialVisible;
    if (isHomeTutorialVisible) setTutorialProjection(latestProjectionRef.current);
  }, [isHomeTutorialVisible]);

  // 로비에 들어올 때마다 학습 상태에 맞는 인사(lobby-greeting)
  const lobbyGreeting = useLobbyGreeting({
    loggedIn: Boolean(currentUser),
    homeLoadCount,
    resolvingIncomplete: isResolvingIncompleteLoop,
    answerSessions: todayStatus ? todayStatus.totalAnswerSessions : null,
    diaryEntries: diaryCalendarSummary ? diaryCalendarSummary.totalEntries : null,
    hasIncomplete: Boolean(incompleteLoopRoute),
    completedToday: Boolean(todayStatus?.completed),
    streakDays: displayedStreakDays,
    tutorialPending: isHomeTutorialPending
  });

  // 라룹이 펫을 눌렀을 때 고를 말의 학습 상태(로비 인사와 같은 값. 작문 달력은 읽지 않아 "오랜만"은 고르지 않는다)
  const petStatus = useMemo<LearningStatus | null>(
    () =>
      currentUser
        ? {
            ready: Boolean(todayStatus) && !isResolvingIncompleteLoop,
            answerSessions: todayStatus ? todayStatus.totalAnswerSessions : null,
            diaryEntries: diaryCalendarSummary ? diaryCalendarSummary.totalEntries : null,
            hasIncomplete: Boolean(incompleteLoopRoute),
            completedToday: Boolean(todayStatus?.completed),
            streakDays: displayedStreakDays,
            lastWritingDate: null,
            historyKnown: false,
            today: todayStatus?.date ?? toDateKey(new Date())
          }
        : null,
    [currentUser, todayStatus, diaryCalendarSummary, incompleteLoopRoute, displayedStreakDays, isResolvingIncompleteLoop]
  );

  const {
    calendarError,
    calendarFooterLabel,
    calendarSummaryText,
    canGoToNextCalendarMonth,
    handleChangeCalendarMonth,
    handleCloseCalendar,
    handleOpenCalendar,
    handleOpenCalendarDate,
    isCalendarLoading,
    monthCalendar
  } = useHomeMonthCalendar({
    currentUser,
    diaryDaysByDate,
    isCalendarOpen,
    setIsCalendarOpen,
    todayStatus
  });

  const handleStart = useCallback((difficulty: DailyDifficulty) => {
    router.push({
      pathname: "/practice/[difficulty]",
      params: {
        difficulty
      }
    });
  }, []);

  const handleOpenNowInEnglish = useCallback(() => {
    router.push("/now" as Href);
  }, []);

  const handleOpenNowInEnglishReminder = useCallback(() => {
    router.push({
      pathname: "/now",
      params: { reminder: "open" }
    } as Href);
  }, []);

  const handleOpenNowInEnglishRecords = useCallback(() => {
    router.push({
      pathname: "/records",
      params: { tab: "now" }
    } as Href);
  }, []);

  const handleChangeDiaryMonth = useCallback((direction: -1 | 1) => {
    setDiaryMonthCursor((current) =>
      getMonthStart(new Date(current.getFullYear(), current.getMonth() + direction, 1, 12))
    );
  }, []);

  const handleOpenDiaryDate = useCallback(
    (cell: HomeDiaryCalendarCell) => {
      if (cell.isFuture) {
        return;
      }

      if (!currentUser) {
        router.push(buildLoginHref("/diary"));
        return;
      }

      const diaryDay = diaryDaysByDate.get(cell.key);
      if (diaryDay) {
        router.push({
          pathname: "/diary/[entryId]",
          params: { entryId: diaryDay.entryId }
        } as Href);
        return;
      }

      if (cell.isToday) {
        router.push("/diary/write" as never);
      } else {
        router.push("/diary" as never);
      }
    },
    [currentUser, diaryDaysByDate]
  );

  const handleWriteTodayDiary = useCallback(() => {
    if (!currentUser) {
      router.push(buildLoginHref("/diary"));
      return;
    }

    if (todayDiaryEntry) {
      router.push({
        pathname: "/diary/[entryId]",
        params: { entryId: todayDiaryEntry.entryId }
      } as Href);
      return;
    }

    router.push("/diary/write" as never);
  }, [currentUser, todayDiaryEntry]);

  const handleResumeLoop = useCallback(() => {
    if (!incompleteLoopRoute) {
      return;
    }

    router.push(incompleteLoopRoute);
  }, [incompleteLoopRoute]);

  const handleStartFeaturedPrompt = useCallback(() => {
    if (!featuredRecommendationPrompt) {
      return;
    }

    void trackDailyPromptClick(featuredRecommendationPrompt.id).catch(() => undefined);
    router.push({
      pathname: "/practice/write",
      params: {
        difficulty: featuredRecommendation?.difficulty ?? featuredRecommendationDifficulty,
        promptId: featuredRecommendationPrompt.id,
        // '이 질문으로 시작'은 바로 쓰려는 것이라 쓰기 칸에 초점을 줘 키보드를 올린다
        autoFocus: "1"
      }
    });
  }, [
    featuredRecommendation?.difficulty,
    featuredRecommendationDifficulty,
    featuredRecommendationPrompt
  ]);

  if (isHydrating || (currentUser && !lobbyReady)) {
    return <LaunchLoading />;
  }

  const missionSheet = (
    <NpcMissionSheet
      npcId={isFocused ? missionNpc : null}
      visit={missionVisit}
      userId={homeUserId}
      onClose={() => setMissionNpc(null)}
      onBalance={handleShopBalance}
      onWardrobeChange={handleNpcGiftWardrobe}
      onLayoutChange={handleNpcGiftLayout}
      onSession={petDialogue.remember}
      onGiftHandoff={(direction) => setGiftHandoff({ id: ++handoffSequence.current, direction })}
      onReaction={(clip) => {
        if (isNeighborId(missionNpc)) setNpcReaction({ npcId: missionNpc, clip, sequence: ++reactionSequence.current });
      }}
    />
  );
  if (!currentUser) return missionNpc ? missionSheet : <Redirect href="/login" />;

  const closeSheet = () => setOpenSheet(null);
  // 할 일(아래 팻말·장소 말풍선): 학습 기록(책장)은 기록 화면으로 가고, 나머지는 그 판을 연다.
  const handleMenu = (id: LobbyMenuId) => {
    if (id === "records") router.push(historyRoute);
    else setOpenSheet(id);
  };
  // 오른쪽 '내정보' 메뉴: 작문 기록, 내 계정(손님이면 로그인), 의견 보내기, 이용 안내(내정보 화면의 '도움말과 의견'으로 가서 그 칸을 보인다)
  const profileMenu: LobbyProfileMenuItem[] = [
    { key: "records", label: "작문 기록", icon: { ios: "doc.text", android: "article", web: "article" }, onPress: () => router.push(historyRoute) },
    currentUser
      ? { key: "account", label: "내 계정", icon: { ios: "person.crop.circle", android: "account_circle", web: "account_circle" }, onPress: () => router.push("/me") }
      : { key: "login", label: "로그인", icon: { ios: "person.crop.circle", android: "login", web: "login" }, onPress: () => router.push("/login") },
    {
      key: "feedback",
      label: "의견 보내기",
      icon: { ios: "envelope", android: "mail", web: "mail" },
      onPress: () => router.push({ pathname: "/support-feedback", params: { source: "lobby" } } as Href)
    },
    {
      key: "help",
      label: "이용 안내",
      icon: { ios: "info.circle", android: "info", web: "info" },
      onPress: () => router.push({ pathname: "/me", params: { section: "help" } } as Href)
    }
  ];
  // 장소에 도착해 말풍선 버튼을 누르면 그 장소의 메뉴와 같은 일을 한다. 문(밖으로)은 처리하지 않아 로비의 안내가 뜬다.
  const menuForMark: Partial<Record<MarkId, LobbyMenuId>> = { board: "question", desk: "diary", window: "thought", bookcase: "records" };
  const handleEnterMark = (mark: MarkId) => {
    const menu = menuForMark[mark];
    if (!menu) return false;
    handleMenu(menu);
    return true;
  };

  // 집 완공 축하 창이 기다리는 동안: 다른 창·안내가 떠 있다
  const homeCelebrationBlocked =
    interiorShop.isOpen || isShopOpen || isClosetOpen || mirror !== null || isCalendarOpen || openSheet !== null || missionNpc !== null || postcard.isOpen || suggestionBoard.isOpen || isHomeTutorialVisible || appUpdateNoticePhase === "visible";

  const home = (
    <View style={styles.lobbyScreen}>
      {/* 어두운 3D 로비가 보이는 동안만 상태 막대(시계·배터리)를 밝게 한다. 다른 화면이 위에 있거나 상태 막대까지 크림색인 전체 화면 창(홈쇼핑·옷장·거울·달력)이 열리면 앱 기본(어두운 글자)으로 돌아간다. 위가 어두운 스크림인 바텀 시트(질문·일기·생각·이웃 대화·엽서)는 밝은 글자를 유지한다 */}
      {lobbyStatusBarStyle({
        focused: isFocused,
        shop: isShopOpen,
        closet: isClosetOpen,
        mirror: mirror !== null,
        calendar: isCalendarOpen
      }) ? <StatusBar style="light" /> : null}
      <View style={styles.lobbyArea}>
        <Lobby3dScreen
          key={village.roomKey}
          villageLayoutKey={village.layoutKey}
          villageData={village.data}
          villageLayoutReady={village.ready}
          devPanel={false}
          // 개발하는 동안 홈에서도 초당 프레임을 본다(2026-11-07 사용자 결정). 출시 빌드에서는 보이지 않는다.
          showFps={__DEV__}
          streak={todayStatus}
          onStreakPress={() => router.push(historyRoute)}
          profileMenu={profileMenu}
          onMenu={handleMenu}
          onEnterMark={handleEnterMark}
          idleButton={incompleteLoopRoute ? { label: "이어 쓰기", onPress: handleResumeLoop } : null}
          greeting={lobbyGreeting}
          petStatus={petStatus}
          petDialogue={petDialogue.data}
          petQuiet={isHomeTutorialVisible || appUpdateNoticePhase === "visible"}
          postcardDate={postcard.postcard?.postcardDate}
          inputBlocked={openSheet !== null || isCalendarOpen || isShopOpen || isClosetOpen || mirror !== null || missionNpc !== null || postcard.isOpen || suggestionBoard.isOpen || interiorShop.isOpen}
          onProjection={handleProjection}
          paused={!isFocused || isShopOpen || isClosetOpen || mirror !== null || interiorShop.isOpen}
          house={house.look}
          onOpenInteriorShop={interiorShop.open}
          layout={lobbyLayout}
          layoutReady={lobbyLayoutReady}
          onSaveLayout={saveLobbyLayoutForHome}
          onOpenShop={() => {
            darkenStatusBarBeforeSheet();
            setIsShopOpen(true);
          }}
          shopBalance={loopBalance}
          placeRequest={placeRequest}
          wear={lobbyWear}
          look={lobbyLook}
          onEnterCloset={() => {
            darkenStatusBarBeforeSheet();
            setIsClosetOpen(true);
          }}
          onOpenMirror={openMirror}
          onOpenNpcMission={openNpcMission}
          missionNpc={isFocused ? missionNpc : null}
          onOpenPostcard={openPostcard}
          postcardUnopened={postcardUnopened(postcard.postcard)}
          weeklyLetterUnopened={weeklyUnread}
          onOpenSuggestionBoard={suggestionBoard.open}
          suggestionBoardHasActivity={suggestionBoard.hasActivity}
          onFurnitureInteract={furnitureBuffs.interact}
          giftHandoff={isFocused && missionNpc ? giftHandoff : null}
          npcReaction={missionNpc === npcReaction?.npcId ? npcReaction : undefined}
          roamingNeighbors={roamingNeighbors}
          signedIn={currentUser !== null}
          ownedItems={lobbyOwned}
          onSaveLook={handleSaveLook}
          onClothingOrder={handleClothingOrder}
          onFurnitureShopLoad={getFurnitureShop}
          onFurnitureOrder={handleFurnitureOrder}
          // 홈은 앱 스택의 첫 화면이라 방에서 뒤로 키를 누르면 앱이 닫힌다. 바로 닫지 않고 확인한다
          confirmExitOnBack
        />
      </View>

      {missionSheet}
      {isFocused && weekly.owner?.userId === homeUserId && homeUserId !== null ?
        <WeeklyMailboxLink userId={homeUserId} onOpen={openWeekly} /> : null}
      <PostcardModal knownPostcard={postcard.postcard} visible={isFocused && postcard.isOpen} userId={homeUserId} onClose={postcard.close}
        weeklyWeek={weeklyWeek} selectWeek={selectWeek} onBalance={handleShopBalance} onOpened={postcard.onOpened} />
      <SuggestionBoardSheet visible={isFocused && suggestionBoard.isOpen} userId={homeUserId} onClose={suggestionBoard.close} onChanged={suggestionBoard.refresh} />
      <ClosetSheet visible={isFocused && isClosetOpen} onClose={handleClosetClose} onSaved={handleClosetSaved} />

      <InteriorShopSheet visible={isFocused && interiorShop.isOpen} signedIn={currentUser !== null} house={house} onClose={interiorShop.close} />
      {/* 증축이 끝난 소식은 한 번만 축하한다. 다른 창이 떠 있는 동안에는 기다렸다가 그 창이 닫히면 보인다 */}
      <HouseCompletionModal
        visible={isFocused && house.justCompletedLevel !== null && !homeCelebrationBlocked}
        level={house.justCompletedLevel}
        onClose={house.acknowledgeCompletion}
      />

      <MirrorSheet visible={isFocused && mirror !== null} shop={mirror?.shop ?? "salon"} balance={loopBalance} onClose={() => setMirror(null)} onApplied={mirror?.onApplied} onBalance={handleMirrorBalance} />

      <HomeShoppingSheet
        visible={isFocused && isShopOpen}
        onClose={() => setIsShopOpen(false)}
        onBalance={handleShopBalance}
        onOrdered={handleShopOrdered}
        onPlaceNow={handlePlaceNow}
        onWore={handleShopWore}
      />

      <LobbySheet visible={isFocused && openSheet === "question"} title="질문에 답하기" onClose={closeSheet}>
        <QuestionCardContent
          selectedDifficulty={questionCardDifficulty}
          onSelectDifficulty={handleSelectQuestionDifficulty}
          prompt={featuredRecommendationPrompt}
          reasonText={featuredRecommendationItem?.reasonText ?? null}
          isLoading={isFeaturedRecommendationLoading}
          error={featuredRecommendationError}
          onStart={handleStartFeaturedPrompt}
          onBrowse={handleStart}
          isTranslationVisible={isFeaturedRecommendationTranslationVisible}
          onToggleTranslation={() => setIsFeaturedRecommendationTranslationVisible((current) => !current)}
        />
        <HomeStatusPanel
          diaryStreakBadgeLabel={diaryStreakBadgeLabel}
          handleOpenCalendar={handleOpenCalendar}
          handleResumeLoop={handleResumeLoop}
          historyRoute={historyRoute}
          homeStatusMascot={homeStatusMascot}
          incompleteLoop={null}
          incompleteLoopCopy={null}
          incompleteLoopInlineNote=""
          statusError={statusError}
          statusMetaLines={statusMetaLines}
          weekChips={weekChips}
          writingStreakBadgeLabel={writingStreakBadgeLabel}
        />
        {/* 판 안에서 여는 창이라 판 안에 둔다(판과 나란히 두면 iOS에서 겹쳐 열리지 않는다). */}
        <MonthCalendarModal
          calendarError={calendarError}
          calendarFooterLabel={calendarFooterLabel}
          calendarSummaryText={calendarSummaryText}
          canGoToNextCalendarMonth={canGoToNextCalendarMonth}
          diaryEntryDateKeys={diaryEntryDateKeys}
          handleChangeCalendarMonth={handleChangeCalendarMonth}
          handleCloseCalendar={handleCloseCalendar}
          handleOpenCalendarDate={handleOpenCalendarDate}
          isCalendarLoading={isCalendarLoading}
          isCalendarOpen={isCalendarOpen}
          monthCalendar={monthCalendar}
          nowInEnglishDateKeys={nowInEnglishDateKeys}
        />
      </LobbySheet>

      <LobbySheet visible={isFocused && openSheet === "diary"} title="영어일기" onClose={closeSheet}>
        <View style={styles.homeDiarySection}>
          <HomeDiarySectionContent
            canGoToNextDiaryMonth={canGoToNextDiaryMonth}
            diaryCalendarError={diaryCalendarError}
            diaryMonthLabel={diaryMonthLabel}
            diaryOverviewRoute={diaryOverviewRoute}
            diaryStreakBadgeLabel={diaryStreakBadgeLabel}
            handleChangeDiaryMonth={handleChangeDiaryMonth}
            handleOpenDiaryDate={handleOpenDiaryDate}
            handleWriteTodayDiary={handleWriteTodayDiary}
            homeDiaryCalendar={homeDiaryCalendar}
            isDiaryCalendarLoading={isDiaryCalendarLoading}
            todayDiaryEntry={todayDiaryEntry}
          />
        </View>
      </LobbySheet>

      <LobbySheet visible={isFocused && openSheet === "thought"} title="지금 생각나는 대로" onClose={closeSheet}>
        <View style={styles.nowEnglishSection}>
          <NowInEnglishSectionContent
            handleOpenNowInEnglish={handleOpenNowInEnglish}
            handleOpenNowInEnglishRecords={handleOpenNowInEnglishRecords}
            handleOpenNowInEnglishReminder={handleOpenNowInEnglishReminder}
            nowInEnglishReminderEnabled={nowInEnglishReminderEnabled}
            nowInEnglishTodayCount={nowInEnglishTodayCount}
          />
        </View>
      </LobbySheet>

      <HomeFeatureTutorial
        visible={isHomeTutorialVisible}
        stepIndex={homeTutorialStepIndex}
        spotlight={homeTutorialSpotlight}
        isPositioning={isHomeTutorialPositioning}
        onNext={handleAdvanceHomeTutorial}
        onSkip={handleCloseHomeTutorial}
      />
    </View>
  );
  return <Suspense fallback={<LaunchLoading continueMessage />}>{home}</Suspense>;
}

