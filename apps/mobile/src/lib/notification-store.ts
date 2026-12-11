import AsyncStorage from "@react-native-async-storage/async-storage";
import { defaults, learningKinds, type NotificationPreferences, type ReminderFacts } from "./notification-plan";
import { normalizeSettings, type NowInEnglishReminderSettings } from "./notification-time";

export const legacySettingsKey = "writeloop:now-in-english:settings:v1";
export const accountKey = (userId: number) => "writeloop:notifications:v1:user:" + userId;
export type NotificationState = {
  prefs: NotificationPreferences;
  periodic: NowInEnglishReminderSettings;
  facts: ReminderFacts;
  importedReflections: boolean;
};

function parse(raw: string | null) {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

// 네이티브 예약과 기존 기기 설정 인수도 같은 순서로 처리한다.
let queue: Promise<unknown> = Promise.resolve();
export function inNotificationOrder<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

export async function readState(userId: number): Promise<NotificationState> {
  const saved = parse(await AsyncStorage.getItem(accountKey(userId)));
  const legacy = saved ? null : parse(await AsyncStorage.getItem(legacySettingsKey));
  const periodic = normalizeSettings(saved?.periodic ?? legacy);
  const toggles = { ...defaults.toggles };
  // 이전 설정에서 주기 알림을 명시적으로 끄면 회고도 꺼졌다.
  if (legacy && !periodic.enabled && periodic.permissionStatus !== undefined) toggles.reflection = false;
  for (const kind of learningKinds) {
    if (typeof saved?.prefs?.toggles?.[kind] === "boolean") toggles[kind] = saved.prefs.toggles[kind];
  }
  const minute = saved?.prefs?.questionTime;
  const state: NotificationState = {
    prefs: { master: saved?.prefs?.master !== false, toggles,
      questionTime: Number.isInteger(minute) && minute >= 0 && minute < 1440 ? minute : defaults.questionTime },
    periodic,
    facts: { ...saved?.facts, reflectionDates: Array.isArray(saved?.facts?.reflectionDates) ? saved.facts.reflectionDates : [] },
    importedReflections: saved?.importedReflections === true
  };
  if (legacy) {
    // 인수 도중 종료되어도 다음 계정이 공통 설정을 다시 인수하지 않게 한다.
    const claimKey = legacySettingsKey + ":claimedBy";
    const claim = await AsyncStorage.getItem(claimKey);
    if (claim && claim !== String(userId)) {
      return { ...state, periodic: normalizeSettings(null), prefs: { ...defaults, toggles: { ...defaults.toggles } } };
    }
    await AsyncStorage.setItem(claimKey, String(userId));
    await writeState(userId, state);
    await AsyncStorage.removeItem(legacySettingsKey);
  }
  return state;
}
export function writeState(userId: number, state: NotificationState) {
  return AsyncStorage.setItem(accountKey(userId), JSON.stringify(state));
}

export function forgetNotificationSettings(userId: number) {
  return inNotificationOrder(() => AsyncStorage.removeItem(accountKey(userId)));
}
