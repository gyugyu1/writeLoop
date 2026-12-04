import { useCallback, useRef, type MutableRefObject } from "react";
import { LobbySim, type LobbyArea } from "@/lib/lobby3d/engine";
import { DEFAULT_APPEARANCE, usePlayerAppearance } from "@/lib/lobby3d/appearance";
import { formatShopLine, shopChatterLine, shopNpcOf, type ShopChatterProgress, type ShopChatterState, type ShopLine, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";
import { type WearLook } from "@/lib/lobby3d/wear";
import { type LobbyLayout } from "@/lib/lobby3d/lobby-layout";

export function useShopChatter({ sim, areaRef, clock, devPanel, testLook, lookProp, layout, chatterProgress }: {
  sim: LobbySim;
  /** 지금 구역(바뀐 구역의 NPC가 늦게 말하지 않게 거른다) */
  areaRef: MutableRefObject<LobbyArea>;
  clock: Date;
  devPanel: boolean;
  testLook: WearLook;
  lookProp: WearLook | null;
  layout: LobbyLayout | undefined;
  chatterProgress: ShopChatterProgress | undefined;
}) {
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
    // 말하려는 가게가 지금 있는 구역이 아니면(나가는 중에 늦게 불린 말) 하지 않는다
    if (!npc || where !== areaRef.current) return;
    if (!force && nowMs - chatterAt.current < 8000) return;
    chatterAt.current = nowMs;
    sim.sayNpc(formatShopLine(shopChatterLine(npc, chatterState.current, chatterTurn.current)), nowMs);
    chatterTurn.current += 1;
  }, [sim, areaRef]);
  /** 대화창에 띄울 이 NPC의 다음 한마디(머리 위 한마디와 같은 차례를 이어 쓴다). */
  const nextShopLine = useCallback((npc: ShopNpcId): ShopLine => {
    const said = shopChatterLine(npc, chatterState.current, chatterTurn.current);
    chatterTurn.current += 1;
    return said;
  }, []);
  return { sayShopNpc, nextShopLine };
}
