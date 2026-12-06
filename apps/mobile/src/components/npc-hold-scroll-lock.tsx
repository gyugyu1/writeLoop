import { createContext, useContext, useEffect } from "react";

/**
 * 표현 칩·추천 표현 카드를 꾹 누르는 동안 바깥 스크롤 칸이 손가락 떨림을 '스크롤'로 가로채 꾹 누름을 취소하지 못하게 하는 연결선.
 * 스크롤 칸을 가진 쪽(대화창 본문, 답장 쓰기·대화 내역 스크롤)이 Provider로 잠금 setter를 내려 주고, 꾹 누르는 쪽이 useHoldScrollLock으로 켠다.
 * Provider가 없으면(기록 화면 등) 아무 일도 하지 않는다.
 */
export const HoldScrollLockContext = createContext<(locked: boolean) => void>(() => {});

/** active인 동안 바깥 스크롤을 잠근다(손을 떼면 active가 꺼지며 풀린다). */
export function useHoldScrollLock(active: boolean) {
  const setLocked = useContext(HoldScrollLockContext);
  useEffect(() => {
    if (!active) return;
    setLocked(true);
    return () => setLocked(false);
  }, [active, setLocked]);
}
