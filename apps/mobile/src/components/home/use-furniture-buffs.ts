import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getFurnitureBuffsToday, interactWithFurniture } from "@/lib/api";
import {
  FURNITURE_BUFF_LOGIN_NOTICE,
  emptyFurnitureBuffs,
  furnitureInteractionErrorToast,
  furnitureInteractionToast
} from "@/lib/furniture-buffs";
import type { FurnitureInteractionEvent } from "@/lib/lobby3d/furniture-interactions";
import type { FurnitureBuff, FurnitureBuffsToday } from "@/lib/types";

// 오늘의 가구 버프(내 방 가구 상호작용): 오늘 상태 네 가지와 '오늘의 가구 버프' 시트의 열림.
// - 계정 격리: userId가 바뀌면(계정 전환·로그아웃) 같은 렌더에서 앞 계정의 상태·열린 시트·진행 중 요청을 버린다. 늦게 온 앞 계정 응답도 버린다.
// - 홈이 보일 때마다(활동을 마치고 로비로 돌아올 때 포함) 오늘 상태를 다시 읽는다. 읽지 못하면 직전 상태를 그대로 둔다(알약만 낡을 수 있다).
// - 비로그인은 서버를 부르지 않는다(상호작용 안내만 한다).

export interface FurnitureBuffsController {
  /** BED·DESK·LIGHT·PLANT 순서의 오늘 상태. 모르면(불러오기 전·실패·비로그인) 모두 발동 전이다. */
  buffs: FurnitureBuff[];
  /** 서버에서 상태를 받았는지(알약은 받은 뒤에만 보인다). */
  loaded: boolean;
  isOpen: boolean;
  open: () => void;
  close: () => void;
  /** 서버 상태를 다시 읽는다(실패해도 던지지 않는다). */
  refresh: () => void;
  /**
   * 3D 방의 가구 상호작용을 서버에 알리고 보일 토스트 글을 돌려준다. 보일 것이 없으면 null.
   * 조명을 끄는 것(toggleLight, lightOn === false)은 연출만이라 서버를 부르지 않는다. 같은 가구의 요청이 도는 동안의 연타도 무시한다.
   */
  interact: (event: FurnitureInteractionEvent) => Promise<string | null>;
}

type Loaded = { userId: number; today: FurnitureBuffsToday };

export function useFurnitureBuffs(userId: number | null): FurnitureBuffsController {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  // 계정이 바뀔 때마다 늘어난다. 늦게 온 앞 계정 응답을 버린다
  const generation = useRef(0);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  // 요청이 도는 가구(같은 가구를 연달아 눌러도 한 번에 하나만 보낸다)
  const pending = useRef(new Set<string>());
  // 카테고리마다 마지막으로 알린 '이미 켜짐·이미 사용' 안내(같은 안내를 연타로 되풀이하지 않는다)
  const lastNotice = useRef(new Map<string, string>());

  useLayoutEffect(() => {
    generation.current += 1;
    pending.current.clear();
    lastNotice.current.clear();
    setLoaded(null);
    setIsOpen(false);
  }, [userId]);

  const accept = useCallback((by: number, mine: number, today: FurnitureBuffsToday) => {
    if (mine !== generation.current || userIdRef.current !== by) return false;
    // 모양이 맞지 않는 응답은 상태로 두지 않는다(직전 상태 그대로)
    if (!today || !Array.isArray(today.todayBuffs)) return false;
    setLoaded({ userId: by, today });
    return true;
  }, []);

  const refresh = useCallback(() => {
    if (userId === null) return;
    const mine = generation.current;
    Promise.resolve()
      .then(getFurnitureBuffsToday)
      .then((today) => {
        accept(userId, mine, today);
      })
      .catch(() => undefined);
  }, [userId, accept]);

  useFocusEffect(refresh);

  const interact = useCallback(
    async (event: FurnitureInteractionEvent): Promise<string | null> => {
      // 불을 끄는 것은 연출만이다(버프는 켤 때만)
      if (event.kind === "toggleLight" && event.lightOn === false) return null;
      if (userId === null) return FURNITURE_BUFF_LOGIN_NOTICE;
      const key = `${event.itemId}:${event.type}`;
      if (pending.current.has(key)) return null;
      pending.current.add(key);
      const mine = generation.current;
      try {
        const result = await interactWithFurniture({ itemId: event.itemId, furnitureType: event.type });
        // 그사이 계정이 바뀌었으면 상태도 안내도 버린다
        if (!accept(userId, mine, result)) return null;
        if (result.outcome === "ALREADY_ACTIVE" || result.outcome === "ALREADY_CONSUMED") {
          const signature = `${result.outcome}:${result.buffDate}:${result.buff.furnitureItemId ?? ""}:${event.itemId}`;
          if (lastNotice.current.get(result.buff.category) === signature) return null;
          lastNotice.current.set(result.buff.category, signature);
        } else {
          lastNotice.current.delete(result.buff.category);
        }
        return furnitureInteractionToast(result);
      } catch (error) {
        if (mine !== generation.current) return null;
        return furnitureInteractionErrorToast(error);
      } finally {
        if (mine === generation.current) pending.current.delete(key);
      }
    },
    [userId, accept]
  );

  const open = useCallback(() => {
    setIsOpen(true);
    refresh();
  }, [refresh]);
  const close = useCallback(() => setIsOpen(false), []);

  // 계정 전환 중의 렌더도 앞 계정의 상태를 바로 감춘다
  const current = userId !== null && loaded?.userId === userId ? loaded : null;
  const buffs = useMemo(() => current?.today.todayBuffs ?? emptyFurnitureBuffs(), [current]);

  return { buffs, loaded: current !== null, isOpen: userId !== null && isOpen, open, close, refresh, interact };
}
