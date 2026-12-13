import type { SessionStorageOwner } from "./storage-owner";
import type { TodayWritingStatus } from "./types";

type WritingEvent =
  | { kind: "draft"; updatedAt: string | null }
  | { kind: "status"; status: TodayWritingStatus }
  | { kind: "writing" | "completed" };
type Listener = (scope: string, event: WritingEvent) => void;
const listeners = new Set<Listener>();
export function onWritingNotificationEvent(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function draftChanged(scope: string, updatedAt: string | null) {
  listeners.forEach(listener => listener(scope, { kind: "draft", updatedAt }));
}
export function writingCompleted(owner: SessionStorageOwner | null, learningComplete = false) {
  if (owner) listeners.forEach(listener => listener("user:" + owner.userId, { kind: learningComplete ? "completed" : "writing" }));
}
export function writingStatusLoaded(owner: SessionStorageOwner, status: TodayWritingStatus) {
  listeners.forEach(listener => listener("user:" + owner.userId, { kind: "status", status }));
}
