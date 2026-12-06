import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { getSuggestionSummary } from "@/lib/api";
import { suggestionBoardHasActivity } from "@/lib/suggestion-board";

/**
 * 마을 시청 앞 건의 게시판: 창이 열렸는지, 마을 게시판에 새 소식 표시를 켤지.
 * 홈이 보일 때마다 요약을 가볍게 조회해 글이 있으면 표시를 켠다. 조회에 실패해도 조용히 넘어가고(표시만 없다) 마을 진입은 막지 않는다.
 * 계정이 바뀌면 앞 계정의 표시·열린 창·늦은 응답을 버린다.
 */
export function useSuggestionBoard(userId: number | null) {
  const [isOpen, setIsOpen] = useState(false);
  const [hasActivity, setHasActivity] = useState(false);
  const generation = useRef(0);

  useLayoutEffect(() => {
    generation.current += 1;
    setHasActivity(false);
    setIsOpen(false);
  }, [userId]);

  const refresh = useCallback(() => {
    if (userId === null) return;
    const mine = generation.current;
    Promise.resolve()
      .then(getSuggestionSummary)
      .then((summary) => {
        if (mine === generation.current) setHasActivity(suggestionBoardHasActivity(summary));
      })
      .catch(() => undefined);
  }, [userId]);

  useFocusEffect(refresh);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => {
    setIsOpen(false);
    // 닫을 때 한 번 더 맞춘다(숨기기·차단·삭제로 글 수가 달라졌을 수 있다)
    refresh();
  }, [refresh]);

  return { isOpen, hasActivity, open, close, refresh };
}
