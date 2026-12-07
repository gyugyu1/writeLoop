import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { getTodayVillagePostcard } from "@/lib/api";
import { readForHome } from "@/lib/api/home-read-cache";
import type { VillagePostcard } from "@/lib/types";

/**
 * 오늘의 엽서: 홈이 보일 때마다 조회해 미개봉 배지를 맞추고, 엽서 창 열림 여부를 둔다(로비 우체통 버튼과 마을 우체통이 같은 창을 연다).
 * 앱이 배경에서 앞으로 돌아올 때도 다시 조회한다(전날 열어 둔 앱으로 다음 날 아침에 돌아와도 새 엽서 배지가 뜬다).
 * 계정이 바뀌면 앞 계정의 엽서·열린 창·늦은 응답을 바로 버린다.
 */
export function useVillagePostcard(userId: number | null) {
  const [postcard, setPostcard] = useState<VillagePostcard | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const generation = useRef(0);
  const owner = useRef(userId);

  useLayoutEffect(() => {
    generation.current += 1;
    owner.current = userId;
    setPostcard(null);
    setIsOpen(false);
  }, [userId]);

  // 배경 → 앞 복귀 횟수. 포커스 효과가 이 값으로 다시 돌아 오늘 엽서를 재조회한다(use-home-data의 appActiveCount와 같은 방식).
  const [appActiveCount, setAppActiveCount] = useState(0);
  useEffect(() => {
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (previous !== "active" && next === "active") setAppActiveCount((count) => count + 1);
      previous = next;
    });
    return () => subscription.remove();
  }, []);

  useFocusEffect(
    useCallback(() => {
      // appActiveCount는 본문에서 쓰지 않지만, 앱으로 돌아올 때 이 효과를 다시 돌리려고 넣는다.
      void appActiveCount;
      if (userId === null) return;
      const mine = generation.current;
      // 조회에 실패해도 홈은 그대로 쓴다(배지만 없다)
      Promise.resolve()
        .then(() => readForHome("postcard", getTodayVillagePostcard))
        .then((next) => {
          if (mine === generation.current) setPostcard(next);
        })
        .catch(() => undefined);
    }, [userId, appActiveCount])
  );

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  /** 엽서 창이 연 엽서(자정을 넘겨 새 엽서가 왔어도 그 엽서)로 맞춘다 */
  const onOpened = useCallback((next: VillagePostcard) => setPostcard(next), []);

  return { postcard: owner.current === userId ? postcard : null, isOpen: owner.current === userId && isOpen, open, close, onOpened };
}
