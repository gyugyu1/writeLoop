import { useCallback, useRef } from "react";
import { DEFAULT_APPEARANCE, usePlayerAppearance } from "@/lib/lobby3d/appearance";
import { shopChatterLine, type ShopChatterState, type ShopLine, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";
import {
  loadShopVisits, recordShopVisit, saveShopVisits, shopFamiliarityTier, shopVisitDay,
  type ShopFamiliarityTier, type ShopVisits
} from "@/lib/lobby3d/shop-familiarity";
import { type WearLook } from "@/lib/lobby3d/wear";
import { type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { activeStorageOwnerScopeNow, isGuestStorageOwnerScope } from "@/lib/storage-owner";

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
  // 이 폰에서 로그인한 계정이 가게마다 들른 날(손님이 아니면 쌓지 않는다). 아직 읽기 전이거나 읽지 못하면 1단계(첫 만남)로 말한다.
  const visits = useRef<{ scope: string; visits: ShopVisits } | null>(null);
  const loading = useRef<string | null>(null);
  const tierFor = useCallback((npc: ShopNpcId): ShopFamiliarityTier => {
    const scope = activeStorageOwnerScopeNow();
    if (!scope || isGuestStorageOwnerScope(scope)) return 1;
    const today = shopVisitDay(new Date());
    if (visits.current?.scope === scope) {
      const next = recordShopVisit(visits.current.visits, npc, today);
      if (next.visits !== visits.current.visits) {
        visits.current = { scope, visits: next.visits };
        void saveShopVisits(scope, next.visits);
      }
      return shopFamiliarityTier(next.days);
    }
    if (loading.current !== scope) {
      loading.current = scope;
      void loadShopVisits(scope).then((stored) => {
        // 읽는 사이 계정이 바뀌었거나 먼저 채워졌으면 버린다. 이번 방문은 읽은 기록에 이어서 적는다.
        if (!stored || loading.current !== scope || visits.current?.scope === scope) return;
        const next = recordShopVisit(stored, npc, today);
        visits.current = { scope, visits: next.visits };
        if (next.visits !== stored) void saveShopVisits(scope, next.visits);
      });
    }
    return 1;
  }, []);
  /** 대화창에 띄울 이 NPC의 다음 한마디. */
  const nextShopLine = useCallback((npc: ShopNpcId): ShopLine => {
    const said = shopChatterLine(npc, chatterState.current, chatterTurn.current, tierFor(npc));
    chatterTurn.current += 1;
    return said;
  }, [tierFor]);
  return { nextShopLine };
}
