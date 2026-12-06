import { useCallback, useLayoutEffect, useRef } from "react";
import { interactWithFurniture } from "@/lib/api";
import {
  FURNITURE_BUFF_LOGIN_NOTICE,
  furnitureInteractionErrorToast,
  furnitureInteractionToast
} from "@/lib/furniture-buffs";
import type { FurnitureInteractionEvent } from "@/lib/lobby3d/furniture-interactions";

// 오늘의 가구 버프(내 방 가구 상호작용): 가구를 누를 때 서버에 알리고 토스트로 보일 한국어 글만 돌려준다.
// 오늘 상태 표시는 내정보 화면이 맡는다(use-furniture-buffs-today). 방 위에는 알약·시트를 두지 않는다.
// - 계정 격리: userId가 바뀌면(계정 전환·로그아웃) 같은 렌더에서 앞 계정의 진행 중 요청·연타 기록을 버리고, 늦게 온 앞 계정 응답은 토스트로 쓰지 않는다.
// - 비로그인은 서버를 부르지 않는다(상호작용 안내만 한다).

export interface FurnitureBuffsController {
  /**
   * 3D 방의 가구 상호작용을 서버에 알리고 보일 토스트 글을 돌려준다. 보일 것이 없으면 null.
   * 조명을 끄는 것(toggleLight, lightOn === false)은 연출만이라 서버를 부르지 않는다. 같은 가구의 요청이 도는 동안의 연타도 무시한다.
   */
  interact: (event: FurnitureInteractionEvent) => Promise<string | null>;
}

export function useFurnitureBuffs(userId: number | null): FurnitureBuffsController {
  // 계정이 바뀔 때마다 늘어난다. 늦게 온 앞 계정 응답을 버린다
  const generation = useRef(0);
  // 요청이 도는 가구(같은 가구를 연달아 눌러도 한 번에 하나만 보낸다)
  const pending = useRef(new Set<string>());
  // 카테고리마다 마지막으로 알린 '이미 켜짐·이미 사용' 안내(같은 안내를 연타로 되풀이하지 않는다)
  const lastNotice = useRef(new Map<string, string>());

  useLayoutEffect(() => {
    generation.current += 1;
    pending.current.clear();
    lastNotice.current.clear();
  }, [userId]);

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
        // 그사이 계정이 바뀌었으면 안내도 버린다
        if (mine !== generation.current) return null;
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
    [userId]
  );

  return { interact };
}
