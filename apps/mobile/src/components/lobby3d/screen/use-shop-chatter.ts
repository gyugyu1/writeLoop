import { useCallback, useRef } from "react";
import { DEFAULT_APPEARANCE, usePlayerAppearance } from "@/lib/lobby3d/appearance";
import { shopChatterLine, type ShopChatterState, type ShopLine, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";
import { type WearLook } from "@/lib/lobby3d/wear";
import { type LobbyLayout } from "@/lib/lobby3d/lobby-layout";

export function useShopChatter({ clock, devPanel, testLook, lookProp, layout }: {
  clock: Date;
  devPanel: boolean;
  testLook: WearLook;
  lookProp: WearLook | null;
  layout: LobbyLayout | undefined;
}) {
  // 상점 NPC 한마디: 눈에 보이는 것(입은 옷·외모·방 가구 수)과 시각만 읽는다. 렌더마다 ref에 담아 두고 대화창을 열 때만 읽는다(다시 그리지 않는다)
  const playerAppearance = usePlayerAppearance();
  const chatterState = useRef<ShopChatterState | null>(null);
  const wornLook = devPanel ? testLook : lookProp;
  chatterState.current = {
    hour: clock.getHours(),
    wornCount: wornLook ? Object.values(wornLook).filter((id) => id !== null).length : null,
    appearance: playerAppearance ?? DEFAULT_APPEARANCE, // 외모를 정하지 않았으면(null) 기본 외모로 본다
    furnitureCount: layout ? layout.items.length : null
  };
  const chatterTurn = useRef(0);
  /** 대화창에 띄울 이 NPC의 다음 한마디. */
  const nextShopLine = useCallback((npc: ShopNpcId): ShopLine => {
    const said = shopChatterLine(npc, chatterState.current, chatterTurn.current);
    chatterTurn.current += 1;
    return said;
  }, []);
  return { nextShopLine };
}
