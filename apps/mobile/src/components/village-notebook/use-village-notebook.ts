import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { claimVillageStampReward, getLoopPoints, getVillageNotebook } from "@/lib/api";
import type { VillageNotebook } from "@/lib/types";
import { stampCollectionRewardOf } from "@/lib/village-postcard";

/** 보관함에 가져오는 엽서 수(서버 기본값과 같다) */
export const NOTEBOOK_POSTCARD_LIMIT = 30;

/**
 * 이웃 수첩: 열릴 때 한 번 불러오고, 6종 우표 완성 보상(+50룹)을 수동으로 받는다.
 * 계정이 바뀌면 앞 계정의 수첩·보상 안내를 지우고, 그 뒤에 도착한 늦은 응답은 세대 번호로 버린다.
 * 잔액은 수령 응답의 balance로 한 번만 바꾼다(보상액을 잔액에 다시 더하지 않는다).
 */
export function useVillageNotebook(userId: number | null, onBalance?: (balance: number) => void) {
  const [notebook, setNotebook] = useState<VillageNotebook | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState("");
  /** 이번 수령으로 쌓인 룹(축하 배너). 이미 받은 계정이면 null */
  const [claimed, setClaimed] = useState<{ earned: number } | null>(null);
  const generation = useRef(0);
  const request = useRef(0);
  const claimingRef = useRef(false);
  const onBalanceRef = useRef(onBalance);
  onBalanceRef.current = onBalance;

  useLayoutEffect(() => {
    setNotebook(null);
    setLoading(true);
    setError("");
    setClaiming(false);
    setClaimError("");
    setClaimed(null);
    claimingRef.current = false;
    return () => {
      generation.current += 1;
      request.current += 1;
    };
  }, [userId]);

  const load = useCallback(async (): Promise<VillageNotebook | null> => {
    if (userId === null) return null;
    const id = ++request.current;
    const mine = generation.current;
    setLoading(true);
    setError("");
    try {
      const next = await getVillageNotebook(NOTEBOOK_POSTCARD_LIMIT);
      if (id !== request.current || mine !== generation.current) return null;
      setNotebook(next);
      return next;
    } catch (cause) {
      if (id === request.current && mine === generation.current) {
        setError(cause instanceof Error && cause.message ? cause.message : "이웃 수첩을 불러오지 못했어요.");
      }
      return null;
    } finally {
      if (id === request.current && mine === generation.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const claim = useCallback(async () => {
    if (userId === null || claimingRef.current) return;
    claimingRef.current = true;
    const mine = generation.current;
    setClaiming(true);
    setClaimError("");
    try {
      const reward = await claimVillageStampReward();
      if (mine !== generation.current) return;
      if (reward) onBalanceRef.current?.(reward.balance);
      const earned = stampCollectionRewardOf(reward);
      setClaimed(earned ? { earned: earned.earned } : null);
      setNotebook((current) => (current ? { ...current, stamps: { ...current.stamps, rewardClaimed: true } } : current));
    } catch (cause) {
      if (mine !== generation.current) return;
      setClaimError(cause instanceof Error && cause.message ? cause.message : "보상을 받지 못했어요. 잠시 후 다시 시도해 주세요.");
      // 응답을 잃었어도 서버에서는 받아졌을 수 있다. 수첩을 다시 읽어 받은 상태면 잔액도 서버에서 다시 읽는다
      void load().then(async (next) => {
        if (!next?.stamps.rewardClaimed || mine !== generation.current) return;
        setClaimError("");
        const summary = await getLoopPoints().catch(() => null);
        if (summary && mine === generation.current) onBalanceRef.current?.(summary.balance);
      });
    } finally {
      if (mine === generation.current) {
        claimingRef.current = false;
        setClaiming(false);
      }
    }
  }, [load, userId]);

  return { notebook, loading, error, reload: load, claiming, claimError, claimed, claim };
}
