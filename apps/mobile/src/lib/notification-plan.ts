import { getNextAllowedReminderDate, getQuietHoursEndDate, isDateInQuietHours, toDateKey } from "./notification-time";
import type { NowInEnglishQuietHours, NowInEnglishReminderSettings } from "./notification-time";

export const learningKinds = ["reflection", "question", "draft", "streak", "returning"] as const;
export type LearningKind = typeof learningKinds[number];
export type NotificationKind = LearningKind | "now";
export type NotificationPreferences = {
  master: boolean;
  questionTime: number; // KST 자정부터 경과한 분
  toggles: Record<LearningKind, boolean>;
};
export const defaults: NotificationPreferences = {
  master: true, questionTime: 720,
  toggles: { reflection: true, question: true, draft: true, streak: true, returning: true }
};

export function stepQuestionTime(minute: number, delta: -60 | -30 | 30 | 60) {
  return (minute + delta + 1440) % 1440;
}
export function questionTimeOverlapsQuietHours(minute: number, quiet: NowInEnglishQuietHours) {
  return isDateInQuietHours(new Date(Date.UTC(2000, 0, 1, -9, minute)), quiet);
}

export type ReminderFacts = {
  /** 통합 연속 기록 일수. 아직 모르면 없다. */
  streakDays?: number;
  lastOpen?: number;
  completedDay?: string;
  draftAt?: string | null;
  reflectionDates: string[];
};
export type Slot = { kind: NotificationKind; at: number; entryDate?: string };
const HOUR = 3600000;
/** 마지막 실행에서 이만큼 지난 뒤로는 매일 알림(질문, 연속 기록)을 두지 않고 복귀 알림만 남긴다. */
const DAILY_WINDOW_HOURS = 72;
const DAY = 24 * HOUR;
const midnight = (day: string) => Date.parse(day + "T00:00:00+09:00");

export function planNotifications(now: Date, prefs: NotificationPreferences, periodic: NowInEnglishReminderSettings,
  facts: ReminderFacts, capacity = 64): Slot[] {
  if (!prefs.master || capacity <= 0) return [];
  const budget = Math.min(64, capacity);
  const today = midnight(toDateKey(now));
  const oneOff: Slot[] = [];
  const recurring: Slot[] = [];
  const quiet = periodic.quietHours;
  function allowed(at: number) {
    const date = new Date(at);
    return isDateInQuietHours(date, quiet) ? +getQuietHoursEndDate(date, quiet) : at;
  }
  function add(target: Slot[], kind: LearningKind, at: number, entryDate?: string) {
    if (prefs.toggles[kind] && at > +now) target.push({ kind, at, entryDate });
  }

  for (const day of facts.reflectionDates) {
    const start = midnight(day) + DAY;
    const at = allowed(start + 9 * HOUR);
    if (at < start + DAY) add(oneOff, "reflection", at, day);
  }
  if (facts.draftAt) add(oneOff, "draft", allowed(Date.parse(facts.draftAt) + 3 * HOUR));
  if (facts.lastOpen !== undefined) {
    for (const days of [2, 5]) {
      const target = facts.lastOpen + days * DAY;
      const start = midnight(toDateKey(new Date(target)));
      let at = target;
      if (at < start + 10 * HOUR) at = start + 12 * HOUR;
      if (at >= start + 21 * HOUR) at = start + DAY + 12 * HOUR;
      // 낮 전체가 방해금지인 경우 그 날에는 복귀 알림을 보내지 않는다.
      const earliest = Math.max(allowed(at), start + 10 * HOUR);
      const localHour = new Date(earliest + 9 * HOUR).getUTCHours();
      if (localHour >= 10 && localHour < 21) add(oneOff, "returning", earliest);
      else {
        const nextDay = midnight(toDateKey(new Date(earliest))) + (localHour >= 21 ? DAY : 0);
        const daytime = allowed(nextDay + 10 * HOUR);
        if (daytime < nextDay + 21 * HOUR) add(oneOff, "returning", daytime);
      }
    }
  }
  for (let day = 0; day < 64 && recurring.length < budget + 2; day++) {
    const start = today + day * DAY;
    if (facts.completedDay === toDateKey(new Date(start))) continue;
    for (const [kind, minute] of [["question", prefs.questionTime], ["streak", 1200]] as const) {
      // 이어 갈 기록이 없으면 연속 기록 알림은 보내지 않는다.
      if (kind === "streak" && facts.streakDays !== undefined && facts.streakDays <= 0) continue;
      let at = allowed(start + minute * 60000);
      if (kind === "streak" && at >= start + DAY) {
        // 오늘 기록을 지킬 수 있는 마지막 저녁 시각으로 앞당긴다.
        at = start + quiet.startHour * HOUR - 30 * 60000;
        if (at < start + 17 * HOUR || isDateInQuietHours(new Date(at), quiet)) continue;
      }
      const stale = facts.lastOpen !== undefined && at > facts.lastOpen + DAILY_WINDOW_HOURS * HOUR;
      if (at < start + DAY && !stale) add(recurring, kind, at);
    }
  }
  if (periodic.enabled) {
    const next = periodic.scheduledReminderAts.map(Date.parse).find(at => at > +now);
    let cursor = periodic.scheduleMode === "FROM_NOW" && next ? new Date(next - periodic.intervalHours * HOUR) : now;
    for (let i = 0; i < budget; i++) {
      cursor = getNextAllowedReminderDate(cursor, periodic.intervalHours, quiet, periodic.scheduleMode);
      if (!isDateInQuietHours(cursor, quiet) && +cursor > +now) recurring.push({ kind: "now", at: +cursor });
    }
  }
  const byTime = (a: Slot, b: Slot) => a.at - b.at;
  return [...oneOff.sort(byTime), ...recurring.sort(byTime)].slice(0, budget).sort(byTime);
}
