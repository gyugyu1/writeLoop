import { useCallback, useEffect, useRef, useState } from "react";
import { getFurnitureBuffsToday } from "@/lib/api";
import type { FurnitureBuff, FurnitureBuffsToday } from "@/lib/types";

// 내정보의 '가구 버프 적용 중' 표시용 오늘 상태 읽기.
// - 화면이 열릴 때(내정보는 로비 위에 쌓이는 화면이라 열 때마다 새로 붙는다)와 당겨서 새로고침할 때 읽는다.
// - 계정 격리: userId가 바뀌면(계정 전환·로그아웃) 같은 렌더에서 앞 계정의 상태를 감추고, 늦게 온 앞 계정 응답을 버린다.
// - 읽지 못하면 조용히 넘어간다(상태가 없으면 아무것도 보이지 않는다). 화면을 막지 않는다.

type Loaded = { userId: number; today: FurnitureBuffsToday };

export interface FurnitureBuffsTodayState {
  /** 서버에서 받은 오늘 상태. 모르면(불러오기 전·실패·비로그인) null. */
  buffs: readonly FurnitureBuff[] | null;
  refresh: () => void;
}

export function useFurnitureBuffsToday(userId: number | null): FurnitureBuffsTodayState {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // 계정이 바뀔 때마다 늘어난다. 늦게 온 앞 계정 응답을 버린다
  const generation = useRef(0);

  const refresh = useCallback(() => {
    if (userId === null) return;
    const mine = generation.current;
    Promise.resolve()
      .then(() => getFurnitureBuffsToday())
      .then((today) => {
        // 모양이 맞지 않는 응답은 상태로 두지 않는다(직전 상태 그대로)
        if (mine !== generation.current || !today || !Array.isArray(today.todayBuffs)) return;
        setLoaded({ userId, today });
      })
      .catch(() => undefined);
  }, [userId]);

  useEffect(() => {
    generation.current += 1;
    setLoaded(null);
    refresh();
  }, [refresh]);

  // 계정 전환 중의 렌더도 앞 계정의 상태를 바로 감춘다
  const current = userId !== null && loaded?.userId === userId ? loaded : null;
  return { buffs: current?.today.todayBuffs ?? null, refresh };
}
