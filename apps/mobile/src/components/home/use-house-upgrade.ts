import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useRef, useState } from "react";
import { equipHouseStyle, getHouseUpgrade, purchaseHouseStyle, repayHouseDebt, requestHouseUpgrade } from "@/lib/api";
import { DEFAULT_HOUSE_STATE, houseLookKey, houseLookOf, type HouseLook } from "@/lib/house-upgrade";
import { loadRememberedHouse, rememberHouse } from "@/lib/house-upgrade-storage";
import { getSessionStorageOwner, type SessionStorageOwner } from "@/lib/storage-owner";
import type { HouseRepayment, HouseUpgradeOrder, HouseUpgradeState } from "@/lib/types/house-upgrade";

// 계정의 집 상태(인테리어 공방: 완공 단계·공사·잔금·보유/장착 스타일). 홈이 한 번 들고, 3D 로비(방 크기·벽지·바닥·마을 집 외관)와
// 인테리어 공방 창(Part 4B)이 함께 쓴다.
// - 계정 격리(storage-owner): 주인(SessionStorageOwner)이 바뀌면(계정 전환·로그아웃·로그인 만료) 앞 계정의 상태를 같은 렌더에서 감추고
//   Lv.1 기본으로 둔다. 늦게 온 앞 계정 응답과 기억은 버린다.
// - 홈에 초점이 올 때마다 기기에 기억한 상태(있으면 바로)와 서버 상태를 읽는다. 서버를 못 읽으면(오프라인) 기억한 상태, 없으면 Lv.1이다.
// - 비로그인은 서버를 부르지 않고 늘 Lv.1 기본이다.
// - 이번 응답에서 완공된 단계(justCompletedLevel)는 축하 연출용으로 한 번만 들고 있다가 acknowledgeCompletion으로 내린다.

type Loaded = { owner: SessionStorageOwner; state: HouseUpgradeState; fromServer: boolean };

export interface HouseUpgradeController {
  /** 지금 계정의 집 상태(모르면 Lv.1 기본). */
  state: HouseUpgradeState;
  /** 3D가 그리는 집 모습(완공 단계·장착 스타일). 같은 모습이면 같은 객체다. */
  look: HouseLook;
  /** 처음 지을 상태가 정해졌는지(기억한 상태나 서버 상태를 받았거나, 비로그인). */
  ready: boolean;
  /** 서버에서 받은 상태인지(아니면 기억한 상태나 기본값). */
  fromServer: boolean;
  /** 축하할 완공 단계(없으면 null). 화면이 보여 준 뒤 acknowledgeCompletion을 부른다. */
  justCompletedLevel: number | null;
  acknowledgeCompletion: () => void;
  /** 서버 상태를 다시 읽는다(실패하면 null, 상태는 그대로). */
  refresh: () => Promise<HouseUpgradeState | null>;
  /** 다음 단계 증축(선불·나눠 갚기). 실패하면 던진다(서버 안내를 그대로 보인다). */
  upgrade: (order: HouseUpgradeOrder) => Promise<HouseUpgradeState>;
  /** 잔금 납부(금액·일시 완납). */
  repay: (payment: HouseRepayment) => Promise<HouseUpgradeState>;
  /** 스타일 구매. */
  buyStyle: (styleId: string) => Promise<HouseUpgradeState>;
  /** 스타일 장착(바로 방·마을에 칠해진다). */
  equipStyle: (styleId: string) => Promise<HouseUpgradeState>;
}

export interface HouseUpgradeOptions {
  /** 집 응답의 룹 잔액(증축·납부·구매 뒤). 홈 위 줄의 잔액을 맞춘다. */
  onBalance?: (balance: number) => void;
}

export function useHouseUpgrade(userId: number | null, { onBalance }: HouseUpgradeOptions = {}): HouseUpgradeController {
  const owner = getSessionStorageOwner(userId);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [celebrate, setCelebrate] = useState<{ owner: SessionStorageOwner; level: number } | null>(null);
  const onBalanceRef = useRef(onBalance);
  onBalanceRef.current = onBalance;
  // 계정이 바뀌거나 새로 부를 때마다 늘어난다. 늦게 온 앞 요청을 버린다
  const requestRef = useRef(0);

  /** 이 주인의 상태로 둔다(주인이 바뀌었으면 버린다). 서버 상태면 기기에 기억하고 완공 소식을 든다. */
  const accept = useCallback((by: SessionStorageOwner, state: HouseUpgradeState, fromServer: boolean) => {
    if (getSessionStorageOwner(by.userId) !== by) return false;
    setLoaded({ owner: by, state, fromServer });
    if (fromServer) {
      void rememberHouse(by, state);
      if (state.justCompletedLevel !== null) setCelebrate({ owner: by, level: state.justCompletedLevel });
    }
    return true;
  }, []);

  const fetchState = useCallback(async (by: SessionStorageOwner, request: number): Promise<HouseUpgradeState | null> => {
    try {
      const state = await getHouseUpgrade();
      if (request !== requestRef.current) return null;
      return accept(by, state, true) ? state : null;
    } catch {
      return null;
    }
  }, [accept]);

  useFocusEffect(useCallback(() => {
    requestRef.current += 1;
    if (!owner) {
      setLoaded(null);
      return;
    }
    const request = requestRef.current;
    // 기억은 서버 상태를 받기 전에만 쓴다(서버 상태를 받았으면 그 위에 덮지 않는다). 서버 요청이 저장소 읽기보다 먼저 실패해도
    // 늦게 온 기억을 버리지 않도록, 서버 요청이 끝났다는 것만으로는 기억을 막지 않는다
    const remembered = loadRememberedHouse(owner).then((cached) => {
      if (cached && request === requestRef.current && getSessionStorageOwner(owner.userId) === owner) {
        setLoaded((prev) => (prev?.owner === owner && prev.fromServer ? prev : { owner, state: cached, fromServer: false }));
      }
    });
    // 서버와 저장소 읽기가 모두 끝난 뒤에도 아무것도 없으면 Lv.1 기본으로 정한다(ready)
    void Promise.all([fetchState(owner, request), remembered]).then(() => {
      if (request === requestRef.current && getSessionStorageOwner(owner.userId) === owner) {
        setLoaded((prev) => (prev?.owner === owner ? prev : { owner, state: DEFAULT_HOUSE_STATE, fromServer: false }));
      }
    });
  }, [owner, accept, fetchState]));

  // 계정 전환 중의 렌더도 앞 계정의 집을 바로 감춘다
  const current = owner && loaded?.owner === owner ? loaded : null;
  const state = current?.state ?? DEFAULT_HOUSE_STATE;
  const lookKey = houseLookKey(houseLookOf(state));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const look = useMemo(() => houseLookOf(state), [lookKey]);

  /** 바꾸는 요청: 응답(바뀐 상태)을 이 계정의 상태로 두고 잔액을 알린다. 주인이 바뀌었으면 상태는 두지 않고 응답만 돌려준다. */
  const mutate = useCallback(async (send: () => Promise<HouseUpgradeState>) => {
    const by = getSessionStorageOwner(userId);
    if (!by) throw new Error("로그인이 필요해요.");
    const state = await send();
    requestRef.current += 1;
    if (accept(by, state, true)) onBalanceRef.current?.(state.balance);
    return state;
  }, [userId, accept]);

  const refresh = useCallback(() => {
    const by = getSessionStorageOwner(userId);
    if (!by) return Promise.resolve(null);
    requestRef.current += 1;
    return fetchState(by, requestRef.current);
  }, [userId, fetchState]);

  return {
    state,
    look,
    ready: userId === null || current !== null,
    fromServer: current?.fromServer ?? false,
    justCompletedLevel: owner && celebrate?.owner === owner ? celebrate.level : null,
    acknowledgeCompletion: useCallback(() => setCelebrate(null), []),
    refresh,
    upgrade: useCallback((order: HouseUpgradeOrder) => mutate(() => requestHouseUpgrade(order)), [mutate]),
    repay: useCallback((payment: HouseRepayment) => mutate(() => repayHouseDebt(payment)), [mutate]),
    buyStyle: useCallback((styleId: string) => mutate(() => purchaseHouseStyle(styleId)), [mutate]),
    equipStyle: useCallback((styleId: string) => mutate(() => equipHouseStyle(styleId)), [mutate])
  };
}
