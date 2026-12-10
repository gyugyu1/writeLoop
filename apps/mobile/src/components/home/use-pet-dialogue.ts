import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useRef } from "react";
import { AppState } from "react-native";
import { getNpcMissionRecords, getTodayLaroopDialogue } from "@/lib/api";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { currentHomeReadOwner } from "@/lib/api/home-read-cache";
import { canSpeakPetExpression, loadPetExpressionDay, rememberPetExpressionDay } from "@/lib/pet-expression-day";
import { petSuggestion } from "@/lib/saved-expression-practice";
import { cachedExpressions } from "@/lib/saved-expression-cache";
import type { PetDialogueData } from "@/lib/laroop-dialogue";
import { NEIGHBOR_IDS, isNeighborId } from "@/lib/lobby3d/neighbor-house";
import { toDateKey } from "@/lib/now-in-english/time";
import type { NpcMissionSession } from "@/lib/types";

export function usePetDialogue(userId: number | null, ready: boolean) {
  const generation = currentAuthGeneration();
  // 화면이나 다음 계정에서 앞 계정 객체를 재사용하지 않는다. 응답은 3D 재렌더 없이 다음 말부터 적용한다.
  const data = useMemo<PetDialogueData>(() => {
    const result: PetDialogueData = { pack: null, recordsDate: null, missions: {} };
    if (userId !== null) {
      result.unusedExpression = () => {
        const owner = currentHomeReadOwner();
        if (!owner || owner.userId !== userId || owner.generation !== generation) return undefined;
        const today = toDateKey(new Date());
        if (!canSpeakPetExpression(userId, today)) return undefined;
        return petSuggestion(cachedExpressions(owner), today)?.expression;
      };
      result.expressionSpoken = () => {
        const owner = currentHomeReadOwner();
        if (owner?.userId === userId && owner.generation === generation) rememberPetExpressionDay(userId, toDateKey(new Date()));
      };
    }
    return result;
  }, [userId, generation]);
  const request = useRef(0);
  const remember = useCallback((session: NpcMissionSession) => {
    const { npcId, missionDate, status, targetExpressions } = session;
    if (isNeighborId(npcId) && missionDate === toDateKey(new Date()) &&
        (status === "ACTIVE" || status === "CLEARED")) {
      data.missions[npcId] = { missionDate, status, targetExpressions: Array.isArray(targetExpressions)
        ? targetExpressions.filter(x => typeof x === "string" && x.trim()) : [] };
    }
  }, [data]);

  useFocusEffect(useCallback(() => {
    if (!ready || userId === null) return;
    void loadPetExpressionDay(userId).catch(() => undefined);
    function load() {
      const mine = ++request.current;
      const today = toDateKey(new Date());
      const current = () => mine === request.current && generation === currentAuthGeneration();
      const before = { ...data.missions };
      void Promise.resolve().then(() => getTodayLaroopDialogue()).then(pack => {
        if (current()) data.pack = pack?.date === toDateKey(new Date()) ? pack : null;
      }).catch(() => { if (current()) data.pack = null; });
      // 오늘의 세션은 이웃별 최대 하나. records는 세션 생성 없이 최근 갱신 순으로 조회한다(주민 수의 두 배).
      void Promise.resolve().then(() => getNpcMissionRecords(NEIGHBOR_IDS.length * 2)).then(records => {
        if (!current() || !Array.isArray(records) || today !== toDateKey(new Date())) return;
        for (const session of records) {
          if (session && isNeighborId(session.npcId) && before[session.npcId] === data.missions[session.npcId]) remember(session);
        }
        data.recordsDate = today;
      }).catch(() => undefined);
    }
    load();
    let previous = AppState.currentState;
    const listener = AppState.addEventListener("change", next => {
      if (next === "active" && previous !== "active") load();
      previous = next;
    });
    return () => {
      request.current += 1;
      listener.remove();
    };
  }, [userId, generation, ready, data, remember]));

  return { data, remember };
}
