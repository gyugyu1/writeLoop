import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { getTodayVillagePostcard } from "@/lib/api";
import type { VillagePostcard } from "@/lib/types";

/**
 * 오늘의 엽서: 홈이 보일 때마다 조회해 미개봉 배지를 맞추고, 엽서 창 열림 여부를 둔다(로비 우체통 버튼과 마을 우체통이 같은 창을 연다).
 * 계정이 바뀌면 앞 계정의 엽서·열린 창·늦은 응답을 바로 버린다.
 */
export function useVillagePostcard(userId: number | null) {
  const [postcard, setPostcard] = useState<VillagePostcard | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const generation = useRef(0);

  useLayoutEffect(() => {
    generation.current += 1;
    setPostcard(null);
    setIsOpen(false);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      if (userId === null) return;
      const mine = generation.current;
      // 조회에 실패해도 홈은 그대로 쓴다(배지만 없다)
      Promise.resolve()
        .then(() => getTodayVillagePostcard())
        .then((next) => {
          if (mine === generation.current) setPostcard(next);
        })
        .catch(() => undefined);
    }, [userId])
  );

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  /** 엽서 창이 연 엽서(자정을 넘겨 새 엽서가 왔어도 그 엽서)로 맞춘다 */
  const onOpened = useCallback((next: VillagePostcard) => setPostcard(next), []);

  return { postcard, isOpen, open, close, onOpened };
}
