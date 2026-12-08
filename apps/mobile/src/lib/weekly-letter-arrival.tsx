import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { AppState } from "react-native";
import { generateWeeklyLetter, getWeeklyLetterStatus, openWeeklyLetter, type WeeklyLetter, type WeeklyLetterStatus } from "./api";
import { currentHomeReadOwner, publishHomeBalance } from "./api/home-read-cache";
import { isCurrentOwner } from "./now-in-english/storage";
import type { SessionStorageOwner } from "./storage-owner";
import { onWeeklyWritingChanged } from "./weekly-letter-activity";
import { cancelWeeklyNotices, syncWeeklyNotices } from "./weekly-letter-notifications";
import { WeeklyMailboxContext } from "./weekly-mailbox-context";

const changedAccount = () => new Error("로그인한 계정이 바뀌었어요.");

export function WeeklyLetterProvider({ owner, children }: PropsWithChildren<{ owner: SessionStorageOwner | null }>) {
  const [arrival, setArrival] = useState<{ owner: SessionStorageOwner; status: WeeklyLetterStatus } | null>(null);
  const scope = useMemo(() => ({
    checking: false, revision: 0, warmed: "", opened: "", opening: new Map<string, Promise<WeeklyLetter>>()
  }), [owner]);
  const refresh = useCallback(async (changed = false) => {
    if (!owner || !isCurrentOwner(owner) || (scope.checking && !changed)) return;
    const revision = ++scope.revision;
    scope.checking = true;
    try {
      const next = await getWeeklyLetterStatus();
      if (!isCurrentOwner(owner) || scope.revision !== revision) return;
      const status = next.weekStartDate === scope.opened ? { ...next, generated: true, opened: true } : next;
      setArrival({ owner, status });
      void syncWeeklyNotices(owner, status);
      if (status.eligible && !status.generated && scope.warmed !== status.weekStartDate) {
        scope.warmed = status.weekStartDate;
        void generateWeeklyLetter(status.weekStartDate).catch(() => {});
      }
    } catch {
      if (isCurrentOwner(owner) && scope.revision === revision) setArrival(null);
    } finally {
      if (scope.revision === revision) scope.checking = false;
    }
  }, [owner, scope]);

  useEffect(() => {
    setArrival(null);
    void refresh();
    const sub = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    const unsubscribe = onWeeklyWritingChanged(() => void refresh(true));
    return () => { scope.revision++; scope.checking = false; sub.remove(); unsubscribe(); };
  }, [refresh, scope]);

  const openOnce = useCallback(async (week: string) => {
    if (!owner || !isCurrentOwner(owner)) throw changedAccount();
    const wallet = currentHomeReadOwner();
    const letter = await openWeeklyLetter(week);
    if (!isCurrentOwner(owner)) throw changedAccount();
    scope.opened = week;
    setArrival(previous => previous?.owner === owner && previous.status.weekStartDate === week
      ? { owner, status: { ...previous.status, generated: true, opened: true } } : previous);
    if (letter.loopReward && letter.loopReward.earned > 0) publishHomeBalance(wallet, letter.loopReward.balance);
    void cancelWeeklyNotices(owner.userId, week);
    void refresh(true);
    return letter;
  }, [owner, scope, refresh]);
  const open = useCallback((week: string) => {
    const pending = scope.opening.get(week);
    if (pending) return pending;
    const result = openOnce(week).finally(() => scope.opening.delete(week));
    scope.opening.set(week, result);
    return result;
  }, [scope, openOnce]);
  return <WeeklyMailboxContext.Provider value={{ owner, status: owner && arrival?.owner === owner ? arrival.status : null, refresh, open }}>
    {children}
  </WeeklyMailboxContext.Provider>;
}
