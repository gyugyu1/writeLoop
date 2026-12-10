import { useCallback, useEffect, useRef } from "react";
import { DEFAULT_APPEARANCE, usePlayerAppearance } from "@/lib/lobby3d/appearance";
import { findFurnitureType } from "@/lib/lobby3d/furniture-catalog";
import { currentHomeReadOwner } from "@/lib/api/home-read-cache";
import { refreshNpcRelationships } from "@/lib/refresh-npc-relationships";
import { npcRelationshipTone } from "@/lib/npc-relationship-cache";
import {
  ShopChatterRotation, shopItemName,
  type ShopChatterState, type ShopItemName, type ShopLine, type ShopNpcId, type ShopWeather
} from "@/lib/lobby3d/shop-chatter";
import {
  loadShopVisits, recordShopVisit, saveShopVisits, shopFamiliarityTier, shopVisitDay,
  type ShopFamiliarityTier, type ShopVisits
} from "@/lib/lobby3d/shop-familiarity";
import { WEAR_SLOTS, EXTRA_WEAR_SLOTS, wearableLabel, type WearLook } from "@/lib/lobby3d/wear";
import { type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { activeStorageOwnerScopeNow, isGuestStorageOwnerScope } from "@/lib/storage-owner";

/** 입은 옷의 이름들(부위 순서). 영어 이름을 모르는 옷은 건너뛰고, 하나도 없으면 null. */
export function wornItemNamesOf(look: WearLook | null): ShopItemName[] | null {
  if (!look) return null;
  const names: ShopItemName[] = [];
  for (const { slot } of [...WEAR_SLOTS, ...EXTRA_WEAR_SLOTS]) {
    const id = look[slot];
    const name = id ? shopItemName(id, wearableLabel(id)) : null;
    if (name) names.push(name);
  }
  return names.length > 0 ? names : null;
}

/** 방에 둔 가구의 이름들(종류마다 한 번). 붙박이·장소가 딸린 가구(치울 수 없는 것)와 영어 이름을 모르는 가구는 건너뛰고, 하나도 없으면 null. */
export function furnitureNamesOf(layout: LobbyLayout | undefined): ShopItemName[] | null {
  if (!layout) return null;
  const names: ShopItemName[] = [];
  const seen = new Set<string>();
  for (const item of layout.items) {
    if (seen.has(item.type)) continue;
    seen.add(item.type);
    const type = findFurnitureType(item.type);
    const name = type && type.removable ? shopItemName(item.type, type.name) : null;
    if (name) names.push(name);
  }
  return names.length > 0 ? names : null;
}

export function useShopChatter({ clock, devPanel, testLook, lookProp, layout, weather = null }: {
  clock: Date;
  devPanel: boolean;
  testLook: WearLook;
  lookProp: WearLook | null;
  layout: LobbyLayout | undefined;
  /** 지금 마을 날씨(맑음·흐림·비·눈). 모르면 null */
  weather?: ShopWeather | null;
}) {
  // 상점 NPC 한마디: 눈에 보이는 것(마을 날씨·입은 옷과 방 가구의 이름·외모·방 가구 수)과 시각만 읽는다. 렌더마다 ref에 담아 두고 대화창을 열 때만 읽는다(다시 그리지 않는다)
  const playerAppearance = usePlayerAppearance();
  const chatterState = useRef<ShopChatterState | null>(null);
  const wornLook = devPanel ? testLook : lookProp;
  chatterState.current = {
    hour: clock.getHours(),
    weather,
    wornCount: wornLook ? Object.values(wornLook).filter((id) => id !== null).length : null,
    wornItemNames: wornItemNamesOf(wornLook),
    appearance: playerAppearance ?? DEFAULT_APPEARANCE, // 외모를 정하지 않았으면(null) 기본 외모로 본다
    furnitureCount: layout ? layout.items.length : null,
    furnitureNames: furnitureNamesOf(layout)
  };
  const rotation = useRef(new ShopChatterRotation());
  // 이 폰에서 로그인한 계정이 가게마다 들른 날(손님이 아니면 쌓지 않는다). 화면이 뜰 때 미리 읽어 두고, 아직 읽기 전이거나 읽지 못하면 1단계(첫 만남)로 말한다.
  const visits = useRef<{ scope: string; visits: ShopVisits } | null>(null);
  const loading = useRef<string | null>(null);
  // 읽기가 끝나기 전에 들른 가게(날짜 집계가 빠지지 않게 읽은 기록에 이어서 적는다)
  const pending = useRef<{ scope: string; stops: { npc: ShopNpcId; day: string }[] }>({ scope: "", stops: [] });
  const preload = useCallback((scope: string) => {
    if (loading.current === scope) return;
    loading.current = scope;
    void loadShopVisits(scope).then((stored) => {
      // 읽는 사이 계정이 바뀌었거나 먼저 채워졌으면 버린다. 읽지 못했으면(null) 덮어쓰지 않고 이번 방문은 쌓지 않는다.
      if (!stored || loading.current !== scope || visits.current?.scope === scope) return;
      const queued = pending.current.scope === scope ? pending.current.stops : [];
      pending.current = { scope: "", stops: [] };
      let merged = stored;
      for (const stop of queued) merged = recordShopVisit(merged, stop.npc, stop.day).visits;
      visits.current = { scope, visits: merged };
      if (merged !== stored) void saveShopVisits(scope, merged);
    });
  }, []);
  // 계정(저장소 주인)이 정해지거나 바뀌면 방문 기록을 미리 읽어 둔다. 렌더마다 현재 값을 보므로 로그인 뒤에도 이어진다.
  const scopeNow = activeStorageOwnerScopeNow();
  useEffect(() => {
    if (scopeNow && !isGuestStorageOwnerScope(scopeNow)) preload(scopeNow);
  }, [scopeNow, preload]);
  // 이웃 관계(서운함·냉랭함)는 로비에 들어올 때 한 번 미리 읽어 둔다. 늦거나 실패해도 거래 버튼은 기다리지 않고 평소 응대로 시작한다.
  useEffect(() => {
    if (!scopeNow || isGuestStorageOwnerScope(scopeNow)) return;
    void refreshNpcRelationships(currentHomeReadOwner()?.userId ?? null);
  }, [scopeNow]);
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
    // 아직 읽는 중이면 이번 방문을 대기 목록에 적어 두었다가 읽은 뒤 반영한다.
    if (pending.current.scope !== scope) pending.current = { scope, stops: [] };
    if (!pending.current.stops.some((stop) => stop.npc === npc && stop.day === today)) {
      pending.current.stops.push({ npc, day: today });
    }
    preload(scope);
    return 1;
  }, [preload]);
  /** 대화창에 띄울 이 NPC의 다음 한마디. */
  const prepareShopLine = useCallback((npc: ShopNpcId) => {
    const tier = tierFor(npc);
    // 서운하거나 냉랭한 이웃이면 단골·시간대·날씨 인사 대신 정중하고 차가운 한마디. 거래·서비스 버튼은 그대로다.
    const tone = npcRelationshipTone(npc);
    return rotation.current.prepare(activeStorageOwnerScopeNow(), npc, tone, tier, chatterState.current);
  }, [tierFor]);
  const nextShopLine = useCallback((npc: ShopNpcId): ShopLine => {
    const prepared = prepareShopLine(npc);
    prepared.recordShown();
    return prepared.line;
  }, [prepareShopLine]);
  return { prepareShopLine, nextShopLine };
}
