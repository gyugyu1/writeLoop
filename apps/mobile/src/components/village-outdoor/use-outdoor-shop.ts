import { useCallback, useEffect, useRef, useState } from "react";
import { playSfx } from "@/lib/audio/sfx";
import { purchaseOutdoorProp, refreshOutdoorAccount } from "@/lib/lobby3d/village-outdoor-account";
import { activeStorageOwnerScopeNow, getActiveStorageOwnerScope, GUEST_STORAGE_OWNER_SCOPE } from "@/lib/storage-owner";
import type { VillageOutdoorProduct, VillageOutdoorServerState } from "@/lib/types/village-outdoor";
import { outdoorPurchaseFailure } from "@/lib/village-outdoor-shop";

// 야외 소품 상점 하나의 상태. 조회·구매는 마을 소지품과 같은 계정 저장소를 거쳐, 산 소품이 마을에 바로 보인다.

export type OutdoorPurchaseResult = { ok: true; balance: number } | { ok: false; message: string };

async function shopOwner(): Promise<string> {
  try {
    return activeStorageOwnerScopeNow() ?? (await getActiveStorageOwnerScope());
  } catch {
    return GUEST_STORAGE_OWNER_SCOPE;
  }
}

export function useOutdoorShop({ active, onBalance }: { active: boolean; onBalance?: (balance: number) => void }) {
  const [state, setState] = useState<VillageOutdoorServerState | null>(null);
  const [failed, setFailed] = useState(false);
  const [buying, setBuying] = useState(false);
  const busyRef = useRef(false);
  const onBalanceRef = useRef(onBalance);
  onBalanceRef.current = onBalance;

  const accept = useCallback((next: VillageOutdoorServerState) => {
    setState(next);
    setFailed(false);
    onBalanceRef.current?.(next.balance);
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      accept(await refreshOutdoorAccount(await shopOwner()));
    } catch {
      setFailed(true);
    }
  }, [accept]);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  /** 하나를 산다. 다른 구매가 도는 동안은 보내지 않고 null. */
  const buy = useCallback(
    async (product: VillageOutdoorProduct, quantity: number): Promise<OutdoorPurchaseResult | null> => {
      if (busyRef.current) return null;
      busyRef.current = true;
      setBuying(true);
      try {
        const next = await purchaseOutdoorProp(await shopOwner(), product.propId, quantity);
        accept(next);
        playSfx("purchase");
        return { ok: true, balance: next.balance };
      } catch (error) {
        // 응답만 놓쳤으면 이미 샀을 수 있어 다시 읽는다
        void load();
        return { ok: false, message: outdoorPurchaseFailure(error) };
      } finally {
        busyRef.current = false;
        setBuying(false);
      }
    },
    [accept, load]
  );

  const status: "loading" | "ready" | "error" = state ? "ready" : failed ? "error" : "loading";
  return { state, status, reload: load, buying, buy };
}

export type OutdoorShopController = ReturnType<typeof useOutdoorShop>;
