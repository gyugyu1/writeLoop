import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { AppState } from "react-native";
import { getNowReflectionStatus } from "../api";
import { isCurrentOwner, type SessionStorageOwner } from "../storage-owner";
import { cancelReflectionNotice, getNowInEnglishRelativeDateKey } from "../now-in-english";
import { loadPastReflection } from "./reflection-request";
import { ArrivalContext } from "./arrival-context";

type Arrival = { owner: SessionStorageOwner; date: string; hasEntries: boolean; hasReflection: boolean; seen: boolean };
const PREWARM_COOLDOWN_MS = 5 * 60_000;
function seenKey(userId: number, date: string) {
  return `writeloop:now-in-english:reflection-seen:${userId}:${date}`;
}

export function ReflectionArrivalProvider({ owner, children }: PropsWithChildren<{ owner: SessionStorageOwner | null }>) {
  const [yesterday, setYesterday] = useState(() => getNowInEnglishRelativeDateKey(-1));
  const [arrival, setArrival] = useState<Arrival | null>(null);
  const checking = useRef<{ owner: SessionStorageOwner; date: string } | null>(null);
  const cooldown = useRef<{ owner: SessionStorageOwner; date: string; retryAt: number } | null>(null);

  const refresh = useCallback(() => {
    const date = getNowInEnglishRelativeDateKey(-1);
    setYesterday(date);
    if (!owner || !isCurrentOwner(owner) || (checking.current?.owner === owner && checking.current.date === date)) return;
    const check = { owner, date };
    checking.current = check;
    void (async () => {
      const [status, seen] = await Promise.all([
        getNowReflectionStatus(date), AsyncStorage.getItem(seenKey(owner.userId, date))
      ]);
      if (!isCurrentOwner(owner) || status.dateKey !== date || date !== getNowInEnglishRelativeDateKey(-1)) return;
      setArrival(previous => ({
        owner, date, hasEntries: status.hasEntries, hasReflection: status.hasReflection,
        seen: seen === "1" || (previous?.owner === owner && previous.date === date && previous.seen)
      }));
      if (!status.hasEntries || seen === "1") void cancelReflectionNotice(owner.userId, date);
      if (!status.hasEntries || status.hasReflection) return;
      const lastFailure = cooldown.current;
      if (lastFailure?.owner === owner && lastFailure.date === date && Date.now() < lastFailure.retryAt) return;
      try {
        await loadPastReflection(owner, date, { knownMissing: true });
        if (!isCurrentOwner(owner) || date !== getNowInEnglishRelativeDateKey(-1)) return;
        setArrival(previous => previous?.owner === owner && previous.date === date
          ? { ...previous, hasReflection: true }
          : previous);
      } catch {
        if (checking.current === check) cooldown.current = { owner, date, retryAt: Date.now() + PREWARM_COOLDOWN_MS };
      }
    })().catch(() => {}).finally(() => {
      if (checking.current === check) checking.current = null;
    });
  }, [owner]);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener("change", state => {
      if (state === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  useEffect(() => {
    const nextMidnight = new Date(`${getNowInEnglishRelativeDateKey(1)}T00:00:00+09:00`).getTime();
    const timer = setTimeout(refresh, Math.max(1, nextMidnight - Date.now()));
    return () => clearTimeout(timer);
  }, [refresh, yesterday]);

  const markSeen = useCallback((date: string) => {
    if (!owner || !isCurrentOwner(owner) || date !== getNowInEnglishRelativeDateKey(-1)) return false;
    setArrival({ owner, date, hasEntries: true, hasReflection: true, seen: true });
    void AsyncStorage.setItem(seenKey(owner.userId, date), "1").catch(() => {});
    void cancelReflectionNotice(owner.userId, date);
    return true;
  }, [owner]);
  const hasEntries = arrival !== null && arrival.owner === owner && arrival.date === yesterday && arrival.hasEntries;
  return (
    <ArrivalContext.Provider value={{
      yesterday, hasEntries, unread: hasEntries && arrival.hasReflection && !arrival.seen, refresh, markSeen
    }}>
      {children}
    </ArrivalContext.Provider>
  );
}
