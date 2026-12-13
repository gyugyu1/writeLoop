import { AppState, Platform } from "react-native";
import { getTodayWritingStatus } from "./api";
import { getIncompleteLoop } from "./incomplete-loop";
import { onWritingNotificationEvent } from "./notification-events";
import { applyWritingStatus, markWritingDone } from "./notification-facts";
import { reconcile } from "./notification-scheduler";
import { toDateKey } from "./notification-time";
import { isCurrentOwner, type SessionStorageOwner } from "./storage-owner";

export function startSessionNotifications(owner: SessionStorageOwner) {
  if (Platform.OS === "web") return;
  let active = true;
  let draftRevision = 0;
  let activation = 0;
  const valid = () => active && isCurrentOwner(owner);
  const stop = onWritingNotificationEvent((scope, event) => {
    if (scope !== "user:" + owner.userId || !valid()) return;
    const day = toDateKey(new Date());
    if (event.kind === "draft") draftRevision++;
    void reconcile(owner, state => {
      if (event.kind === "completed") markWritingDone(state.facts, day);
      if (event.kind === "status") applyWritingStatus(state.facts, event.status, day);
      if (event.kind === "draft") state.facts.draftAt = event.updatedAt;
    }, { prompt: event.kind === "writing" || event.kind === "completed" ? "first" : undefined }).catch(() => {});
  });

  function sync() {
    const run = ++activation;
    const revision = draftRevision;
    const openedAt = Date.now();
    void reconcile(owner, state => { state.facts.lastOpen = openedAt; }).catch(() => {});
    void (async () => {
      const draft = await getIncompleteLoop();
      if (valid() && run === activation && revision === draftRevision) {
        await reconcile(owner, state => { state.facts.draftAt = draft?.updatedAt ?? null; });
      }
    })().catch(() => {});
    void (async () => {
      const status = await getTodayWritingStatus();
      const today = toDateKey(new Date());
      if (valid() && run === activation && status && status.date === today) {
        await reconcile(owner, state => { applyWritingStatus(state.facts, status, today); });
      }
    })().catch(() => {});
  }
  sync();
  let previous = AppState.currentState;
  const subscription = AppState.addEventListener("change", next => {
    if (next === "active" && previous !== "active" && valid()) sync();
    previous = next;
  });
  return () => { active = false; stop(); subscription.remove(); };
}
