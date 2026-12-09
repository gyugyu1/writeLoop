import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { claimVillageStampReward, getLoopPoints, getVillageNotebook } from "@/lib/api";
import { rememberNpcRelationshipsFrom } from "@/lib/npc-relationship-cache";
import type { VillageNotebook } from "@/lib/types";
import { claimableStampMilestone, stampCollectionRewardOf, stampMilestones, withStampMilestoneClaimed } from "@/lib/village-postcard";

/** 보관함에 가져오는 엽서 수(서버 기본값과 같다) */
export const NOTEBOOK_POSTCARD_LIMIT = 30;

/**
 * 이웃 수첩: 열릴 때 한 번 불러오고, 우표 완성 단계 보상(6종 +50룹, 9종 +80룹)을 받을 수 있는 가장 낮은 단계부터 하나씩 수동으로 받는다.
 * 계정이 바뀌면 앞 계정의 수첩·보상 안내를 지우고, 그 뒤에 도착한 늦은 응답은 세대 번호로 버린다.
 * 잔액은 수령 응답의 balance로 한 번만 바꾼다(보상액을 잔액에 다시 더하지 않는다).
 */
export function useVillageNotebook(userId: number | null, onBalance?: (balance: number) => void) {
  const [notebook, setNotebook] = useState<VillageNotebook | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState("");
  /** 이번 수령으로 쌓인 룹과 그 단계의 우표 수(축하 배너). 이미 받은 계정이면 null */
  const [claimed, setClaimed] = useState<{ earned: number; count: number } | null>(null);
  const notebookRef = useRef<VillageNotebook | null>(null);
  notebookRef.current = notebook;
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
      // 수첩의 최신 이웃 관계 톤을 상점·시설 응대의 캐시에도 반영한다(다른 기기에서 바뀐 톤이 로비에서 바로 보인다)
      rememberNpcRelationshipsFrom(userId, next);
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
    // 서버도 달성했지만 받지 않은 가장 낮은 단계를 준다(단계를 모르는 옛 서버는 단계 하나)
    const target = notebookRef.current ? claimableStampMilestone(notebookRef.current.stamps)?.count ?? null : null;
    claimingRef.current = true;
    const mine = generation.current;
    setClaiming(true);
    setClaimError("");
    try {
      const reward = await claimVillageStampReward();
      if (mine !== generation.current) return;
      if (reward) onBalanceRef.current?.(reward.balance);
      const earned = stampCollectionRewardOf(reward);
      setClaimed(earned ? { earned: earned.earned, count: target ?? 0 } : null);
      setNotebook((current) => {
        if (!current) return current;
        const count = target ?? claimableStampMilestone(current.stamps)?.count ?? current.stamps.totalCount;
        return { ...current, stamps: withStampMilestoneClaimed(current.stamps, count) };
      });
    } catch (cause) {
      if (mine !== generation.current) return;
      setClaimError(cause instanceof Error && cause.message ? cause.message : "보상을 받지 못했어요. 잠시 후 다시 시도해 주세요.");
      // 응답을 잃었어도 서버에서는 받아졌을 수 있다. 수첩을 다시 읽어 받은 상태면 잔액도 서버에서 다시 읽는다
      void load().then(async (next) => {
        const received = next ? stampMilestones(next.stamps).find((milestone) => milestone.count === target)?.claimed ?? next.stamps.rewardClaimed : false;
        if (!received || mine !== generation.current) return;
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
