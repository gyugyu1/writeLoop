import { useEffect, useRef, useState } from "react";
import type { View } from "react-native";
import { afterKeyboardHides } from "@/components/loop-card/card-motion";
import { useLoopRewardMotion } from "@/components/loop-card/loop-coin-flight";
import { getLoopPoints } from "@/lib/api";
import { loopPointsTotalEarned } from "@/lib/loop-points";
import type { LoopPointsReward } from "@/lib/types";

type DiaryBalance = { userId: number; balance: number; earned: number };

export function useDiaryLoopBalance(userId: number | undefined) {
  const [loopBalance, setLoopBalance] = useState<DiaryBalance | null>(null);
  const rootRef = useRef<View>(null);
  const balanceRef = useRef<View>(null);
  const cancelRewardRef = useRef<(() => void) | null>(null);
  const activeUserIdRef = useRef(userId);
  const activeBalance = loopBalance?.userId === userId ? loopBalance : null;
  const earned = activeBalance?.earned ?? 0;
  const { shownBalance, flight, clearFlight, chipStyle } = useLoopRewardMotion({
    balance: activeBalance?.balance ?? null,
    earned,
    toRef: balanceRef,
    rootRef
  });

  useEffect(() => {
    activeUserIdRef.current = userId;
    setLoopBalance((current) => current?.userId === userId ? current : null);
    if (userId == null) {
      return;
    }

    let alive = true;
    void Promise.resolve()
      .then(() => getLoopPoints())
      .then((summary) => {
        const balance = summary?.balance;
        if (!alive || typeof balance !== "number" || !Number.isFinite(balance)) {
          return;
        }
        // 먼저 도착한 피드백 응답의 잔액이 진입할 때 요청한 조회보다 최신이다.
        setLoopBalance((current) => current?.userId === userId ? current : { userId, balance, earned: 0 });
      })
      .catch(() => undefined);

    return () => {
      alive = false;
      activeUserIdRef.current = undefined;
      cancelRewardRef.current?.();
      cancelRewardRef.current = null;
    };
  }, [userId]);

  function applyReward(reward: LoopPointsReward | null | undefined, practiceBalance?: number) {
    const balance = practiceBalance ?? reward?.balance;
    if (userId == null || activeUserIdRef.current !== userId || typeof balance !== "number" || !Number.isFinite(balance)) {
      return;
    }
    cancelRewardRef.current?.();
    clearFlight();

    const apply = () => setLoopBalance({ userId, balance, earned: loopPointsTotalEarned(reward) });
    if (loopPointsTotalEarned(reward) > 0) {
      cancelRewardRef.current = afterKeyboardHides(apply);
    } else {
      cancelRewardRef.current = null;
      apply();
    }
  }

  return {
    applyReward,
    rootRef,
    balanceRef,
    shownBalance: activeBalance ? shownBalance : null,
    chipStyle,
    flight,
    clearFlight,
    earned
  };
}
