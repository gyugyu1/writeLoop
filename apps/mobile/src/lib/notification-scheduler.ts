import AsyncStorage from "@react-native-async-storage/async-storage";
import * as OS from "expo-notifications";
import { Platform } from "react-native";
import { planNotifications, type NotificationPreferences, type Slot } from "./notification-plan";
import { inNotificationOrder, readState, writeState, type NotificationState } from "./notification-store";
import { buildNowInEnglishNotificationTitle, normalizeSettings, NOTIFICATION_CHANNEL_ID, NOW_IN_ENGLISH_NOTIFICATION_BODY,
  REFLECTION_NOTIFICATION_FEATURE, toDateKey, type NowInEnglishReminderSettings } from "./notification-time";
import { markWritingDone } from "./notification-facts";
import { currentConfirmedOwner, currentOwner, isCurrentOwner, type SessionStorageOwner } from "./storage-owner";

const prefix = "wl-reminder:";
const reflectionPrefix = (id: number) => REFLECTION_NOTIFICATION_FEATURE + ":" + id + ":";
const firstWriteKey = "writeloop:notifications:permission-requested:v1";
const listeners = new Set<() => void>();
export function subscribeNotificationChanges(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
type Scheduled = Awaited<ReturnType<typeof OS.getAllScheduledNotificationsAsync>>[number];
function owned(n: Scheduled) {
  const data = n.content.data;
  return n.identifier.startsWith(prefix) || n.identifier.startsWith(REFLECTION_NOTIFICATION_FEATURE + ":") ||
    data?.feature === REFLECTION_NOTIFICATION_FEATURE || data?.feature === "now-in-english" || data?.route === "/now";
}

export type PermissionResult = { granted: boolean; canAskAgain: boolean; blocked: boolean };
async function permission(prompt: "first" | "manual" | undefined, owner: SessionStorageOwner): Promise<PermissionResult> {
  if (Platform.OS === "web") return { granted: false, canAskAgain: false, blocked: true };
  type Access = OS.NotificationPermissionsStatus & { granted?: boolean; status?: string; canAskAgain?: boolean };
  let result: Access = await OS.getPermissionsAsync();
  const granted = () => result.granted || result.status === "granted";
  if (prompt && isCurrentOwner(owner)) {
    const attempted = await AsyncStorage.getItem(firstWriteKey);
    if (isCurrentOwner(owner) && (prompt === "manual" || !attempted)) {
      await AsyncStorage.setItem(firstWriteKey, "1");
      if (isCurrentOwner(owner) && !granted() && result.canAskAgain !== false &&
        (prompt === "manual" || result.status !== "denied")) result = await OS.requestPermissionsAsync();
    }
  }
  return { granted: granted(), canAskAgain: result.canAskAgain !== false, blocked: !granted() && result.canAskAgain === false };
}
const copy = {
  question: ["오늘의 질문이 도착했어요", "오늘의 질문에 영어로 답해 보세요."],
  streak: ["오늘의 기록을 이어 가세요", "질문에 답하고 연속 기록을 이어 보세요."],
  draft: ["쓰던 글이 기다리고 있어요", "마지막으로 저장한 질문 답변을 이어 써 보세요."],
  returning: ["오늘의 질문을 만나 보세요", "짧은 영어 한 줄로 다시 시작해 보세요."],
  reflection: ["어제의 하루 회고가 도착했어요", "어제 남긴 한 줄을 다시 만나 보세요."]
};
function request(slot: Slot, userId: number) {
  const { kind, at, entryDate } = slot;
  const date = new Date(at);
  const [title, body] = kind === "now" ? [buildNowInEnglishNotificationTitle(date), NOW_IN_ENGLISH_NOTIFICATION_BODY] : copy[kind];
  const route = kind === "now" ? "/now" : (kind === "draft" || kind === "question") ? "/practice/write" : "/practice/I";
  return {
    identifier: kind === "reflection" ? reflectionPrefix(userId) + entryDate : prefix + userId + ":" + kind + ":" + at,
    content: { title, body, data: kind === "reflection"
      ? { feature: REFLECTION_NOTIFICATION_FEATURE, route: "/now?date=" + entryDate }
      : { route, kind, ownerId: userId } },
    trigger: { type: OS.SchedulableTriggerInputTypes.DATE as const, date, channelId: NOTIFICATION_CHANNEL_ID }
  };
}
type Edit = (state: NotificationState) => void;
type Options = { prompt?: "first" | "manual" };
function importReflectionDates(state: NotificationState, managed: Scheduled[], userId: number, now: Date) {
  const yesterday = toDateKey(new Date(+now - 86400000));
  const dates = new Set(state.facts.reflectionDates.filter(day => day >= yesterday));
  if (!state.importedReflections) {
    for (const n of managed) {
      if (n.identifier.startsWith(reflectionPrefix(userId))) {
        const day = n.identifier.slice(reflectionPrefix(userId).length);
        if (day >= yesterday && day <= toDateKey(now) && /^\d{4}-\d{2}-\d{2}$/.test(day)) dates.add(day);
      }
    }
    state.importedReflections = true;
  }
  state.facts.reflectionDates = [...dates];
}

async function applySchedule(owner: SessionStorageOwner, state: NotificationState, managed: Scheduled[], slots: Slot[]) {
  const requests = slots.map(slot => request(slot, owner.userId));
  const desired = new Set(requests.map(r => r.identifier));
  const retained = new Set(managed.filter(n => desired.has(n.identifier)).map(n => n.identifier));
  await cancelRequests(managed.filter(n => !desired.has(n.identifier)));
  const periodicIds: string[] = [];
  const periodicTimes: string[] = [];
  for (const r of requests) {
    if (!isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
    if (r.trigger.date.getTime() <= Date.now()) continue;
    // 이전 회고 ID에는 시각이 없으므로 같은 ID로 방해금지 변경도 반영한다.
    if (!retained.has(r.identifier) || r.identifier.startsWith(reflectionPrefix(owner.userId))) {
      await OS.scheduleNotificationAsync(r);
    }
    if (r.content.data.kind === "now") {
      periodicIds.push(r.identifier);
      periodicTimes.push(r.trigger.date.toISOString());
    }
  }
  state.periodic.scheduleTimeZone = "Asia/Seoul";
  state.periodic.notificationIds = periodicIds;
  state.periodic.scheduledReminderAts = periodicTimes;
}

async function cancelRequests(requests: Scheduled[]) {
  const results = await Promise.allSettled(requests.map(n => OS.cancelScheduledNotificationAsync(n.identifier)));
  for (const result of results) if (result.status === "rejected") throw result.reason;
}

async function synchronize(owner: SessionStorageOwner, edit: Edit, options: Options) {
  if (currentConfirmedOwner() !== owner) throw new Error("계정이 변경되었어요.");
  const state = await readState(owner.userId);
  if (!isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
  edit(state);
  await writeState(owner.userId, state);
  let access: PermissionResult;
  if (Platform.OS === "web") {
    access = { granted: false, canAskAgain: false, blocked: true };
  } else {
    const existing = await OS.getAllScheduledNotificationsAsync();
    if (!isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
    const managed = existing.filter(owned);
    importReflectionDates(state, managed, owner.userId, new Date());
    await writeState(owner.userId, state);
    if (!isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
    if (!state.prefs.master) {
      await applySchedule(owner, state, managed, []);
      access = await permission(undefined, owner);
    } else {
      if (Platform.OS === "android") {
        await OS.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
          name: "글쓰기 알림", importance: OS.AndroidImportance.HIGH, enableVibrate: true
        });
      }
      access = await permission(options.prompt, owner);
      if (!isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
      const capacity = 64 - existing.length + managed.length;
      const slots = access.granted ? planNotifications(new Date(), state.prefs, state.periodic, state.facts, capacity) : [];
      await applySchedule(owner, state, managed, slots);
    }
    if (!isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
    state.periodic.permissionStatus = access.granted ? "granted" : "denied";
    await writeState(owner.userId, state);
  }
  if (!isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
  listeners.forEach(listener => listener());
  return snapshot(state, access);
}

function snapshot(state: NotificationState, access: PermissionResult) {
  return { ...state.prefs, now: state.periodic, quietHours: state.periodic.quietHours, ...access, isEnabled: state.prefs.master && access.granted };
}
export async function getNotificationSettings() {
  const owner = currentConfirmedOwner();
  if (!owner) throw new Error("로그인이 필요해요.");
  return inNotificationOrder(async () => {
    if (!isCurrentOwner(owner)) throw new Error("계정이 변경되었어요.");
    return snapshot(await readState(owner.userId), await permission(undefined, owner));
  });
}
export function reconcile(owner: SessionStorageOwner, edit: Edit = () => {}, options: Options = {}) {
  return inNotificationOrder(() => synchronize(owner, edit, options));
}
export type SettingsPatch = Partial<Omit<NotificationPreferences, "toggles">> & {
  toggles?: Partial<NotificationPreferences["toggles"]>;
  now?: Partial<Pick<NowInEnglishReminderSettings, "enabled" | "intervalHours" | "scheduleMode">>;
  quietHours?: NowInEnglishReminderSettings["quietHours"];
};
export async function changeNotifications(patch: SettingsPatch, requestPermission = false) {
  const owner = currentConfirmedOwner();
  if (!owner) throw new Error("로그인이 필요해요.");
  return reconcile(owner, state => {
    const { master, questionTime, toggles, now, quietHours } = patch;
    if (master !== undefined) state.prefs.master = master;
    if (questionTime !== undefined && Number.isInteger(questionTime) && questionTime >= 0 && questionTime < 1440) {
      state.prefs.questionTime = questionTime;
    }
    Object.assign(state.prefs.toggles, toggles);
    if (now || quietHours) state.periodic = normalizeSettings({ ...state.periodic, ...now, quietHours: quietHours ?? state.periodic.quietHours,
      updatedAt: new Date().toISOString(), scheduledReminderAts: [] });
  }, { prompt: requestPermission ? "manual" : undefined });
}
export function recordNowEntry(owner: SessionStorageOwner, date: string, firstWrite: boolean) {
  return reconcile(owner, state => {
    if (date !== toDateKey(new Date())) return;
    markWritingDone(state.facts, date);
    if (!state.facts.reflectionDates.includes(date)) state.facts.reflectionDates.push(date);
  }, { prompt: firstWrite ? "first" : undefined });
}
export function clearReflectionDate(userId: number, date: string) {
  const owner = currentOwner();
  if (owner?.userId !== userId) return Promise.resolve();
  return inNotificationOrder(async () => {
    if (!isCurrentOwner(owner)) return;
    const state = await readState(userId);
    if (!isCurrentOwner(owner)) return;
    if (state.facts.reflectionDates.includes(date)) {
      state.facts.reflectionDates = state.facts.reflectionDates.filter(day => day !== date);
      await writeState(userId, state);
    }
    if (Platform.OS !== "web" && isCurrentOwner(owner)) await OS.cancelScheduledNotificationAsync(reflectionPrefix(userId) + date);
  });
}
export function clearAccountReflections(userId: number) {
  return inNotificationOrder(async () => {
    const state = await readState(userId);
    state.facts.reflectionDates = [];
    state.importedReflections = true;
    await writeState(userId, state);
    if (Platform.OS !== "web") for (const n of await OS.getAllScheduledNotificationsAsync()) {
      if (n.identifier.startsWith(reflectionPrefix(userId))) await OS.cancelScheduledNotificationAsync(n.identifier);
    }
  });
}
export function cancelSessionNotifications() {
  return inNotificationOrder(async () => {
    if (Platform.OS !== "web") await cancelRequests((await OS.getAllScheduledNotificationsAsync()).filter(owned));
    listeners.forEach(listener => listener());
  });
}
