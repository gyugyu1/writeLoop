import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { NotificationOwnerContext } from "./notification-owner";
import { changeNotifications, getNotificationSettings, subscribeNotificationChanges, type SettingsPatch } from "./notification-scheduler";
import { questionTimeOverlapsQuietHours, stepQuestionTime } from "./notification-plan";
import { isCurrentOwner } from "./storage-owner";
import { useSession } from "./session";

export { questionTimeOverlapsQuietHours, stepQuestionTime };
export type { SettingsPatch, PermissionResult } from "./notification-scheduler";
export type { LearningKind } from "./notification-plan";
type Snapshot = Awaited<ReturnType<typeof getNotificationSettings>>;
const unconfirmedSession = new Error("계정을 확인할 수 없어요.");

export function useNotificationSettings() {
  const owner = useContext(NotificationOwnerContext);
  const { sessionCheckFailed, refreshSession } = useSession();
  const [loaded, setLoaded] = useState<{ owner: typeof owner; value: Snapshot } | null>(null);
  const [error, setError] = useState<{ owner: NonNullable<typeof owner>; cause: Error } | null>(null);
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const call = ++revision.current;
    if (!owner) return;
    try {
      const value = await getNotificationSettings();
      if (isCurrentOwner(owner) && call === revision.current) {
        setLoaded({ owner, value });
        setError(null);
      }
    } catch (cause) {
      if (isCurrentOwner(owner) && call === revision.current) {
        setError({ owner, cause: cause instanceof Error ? cause : new Error(String(cause)) });
      }
    }
  }, [owner]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  useEffect(() => {
    const stop = subscribeNotificationChanges(refresh);
    const sub = AppState.addEventListener("change", next => { if (next === "active") void refresh(); });
    return () => { sub.remove(); stop(); };
  }, [refresh]);
  const update = useCallback(async (patch: SettingsPatch, prompt = false) => {
    if (!owner || !isCurrentOwner(owner)) throw new Error("로그인이 필요해요.");
    const value = await changeNotifications(patch, prompt);
    if (isCurrentOwner(owner)) setLoaded({ owner, value });
    return value;
  }, [owner]);
  const settings = loaded && loaded.owner === owner ? loaded.value : null;
  async function retry() {
    if (!owner) await refreshSession();
    else await refresh();
  }
  const loadError = error && error.owner === owner ? error.cause : null;
  return { settings, error: !owner && sessionCheckFailed ? unconfirmedSession : loadError, refresh, retry, update,
    isEnabled: settings?.isEnabled ?? false, blocked: settings?.blocked ?? false,
    requestPermission: () => update({ master: true }, true),
    questionTimeInQuietHours: !!settings && questionTimeOverlapsQuietHours(settings.questionTime, settings.quietHours) };
}
