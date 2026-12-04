import { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { HUD_ROUND_SLOT_HEIGHT } from "@/components/lobby-hud/hud-round-button";
import { streakHeroHeight } from "@/components/lobby-hud/streak-hero";
import { formatBalance, lobbyTopRowLayout } from "@/lib/lobby-top-row";
import { useHudIdleMotion } from "@/components/lobby-hud/use-hud-motion";
import { buildStreakHero } from "@/lib/streak-hero";
import { LobbySim, type LobbyArea } from "@/lib/lobby3d/engine";
import { type Lobby3dScreenProps, type HudMenuId } from "./types";
import { VILLAGE_GUIDE_KEY, HUD_BELOW_HERO, HUD_COLUMN_GAP } from "./constants";

export function useLobbyMenu({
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
  topInset,
  area,
  roomShown,
  showRoomCover,
  returning,
  traveling,
  loadingText,
  editing,
  fittingShown,
  setCartAddition
}: Pick<Lobby3dScreenProps, "streak" | "profileMenu" | "onOpenShop" | "onSaveLayout"> & {
  sim: LobbySim;
  paused: boolean;
  reduceMotion: boolean;
  shopBalance: number | null;
  inputBlocked: boolean;
  screenWidth: number;
  topInset: number;
  area: LobbyArea;
  roomShown: boolean;
  showRoomCover: boolean;
  returning: boolean;
  traveling: boolean;
  loadingText: string | null;
  editing: boolean;
  fittingShown: boolean;
  setCartAddition: (count: number) => void;
}) {
  // 오른쪽 세로줄 둥근 버튼이 연 메뉴(내정보·꾸미기·옵션). 한 번에 하나만 연다
  const [hudMenu, setHudMenu] = useState<HudMenuId | null>(null);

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
  const headerTop = topInset + (editing ? 10 : 4);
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
  return {
    hudMenu,
    setHudMenu,
    hudPlaying,
    hero,
    hudVisible,
    hudColumnShown,
    decorateAvailable,
    balanceSlot,
    menuBalance,
    topRow,
    openHudMenu,
    headerTop,
    canShowVillageGuide,
    villageGuide,
    setVillageGuide,
    heroBottom,
    hudColumnTop,
    hudSlotTop,
    toggleHudMenu,
    chooseHudItem
  };
}
