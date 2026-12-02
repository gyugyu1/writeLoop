import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getNpcMissionRecords } from "@/lib/api";
import type { NpcMissionSession } from "@/lib/types";

export function useNpcMissionRecords(userId: number | null, active: boolean) {
  const [sessions, setSessions] = useState<NpcMissionSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);
  const opened = useRef(false);

  useLayoutEffect(() => {
    opened.current = false;
    setSessions([]);
    setError("");
    setLoading(true);
    return () => { request.current += 1; };
  }, [userId]);

  const refresh = useCallback(async () => {
    if (userId === null || !opened.current) return;
    const id = ++request.current;
    setLoading(true);
    setError("");
    try {
      const records = await getNpcMissionRecords();
      if (id === request.current) {
        setSessions(records.filter((record) => record.turns.some((turn) => turn.speaker === "USER")));
      }
    } catch (cause) {
      if (id === request.current) setError(cause instanceof Error ? cause.message : "이웃 대화를 불러오지 못했어요.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (active && userId !== null && !opened.current) {
      opened.current = true;
      void refresh();
    }
  }, [active, userId, refresh]);

  const groups = useMemo(() => {
    const byDate = new Map<string, NpcMissionSession[]>();
    for (const session of sessions) {
      const day = byDate.get(session.missionDate);
      if (day) day.push(session);
      else byDate.set(session.missionDate, [session]);
    }
    return [...byDate].sort(([a], [b]) => b.localeCompare(a));
  }, [sessions]);

  return { groups, loading, error, refresh };
}
