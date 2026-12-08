import type { NowInEnglishReminderSettings } from "./types";

export const NOW_IN_ENGLISH_NOTIFICATION_BODY =
  "지금 뭐하고 있나요?, 무슨 생각하고 있나요?";

export const ENTRIES_KEY = "writeloop:now-in-english:entries:v1";
export const ENTRIES_OWNER_KEY = "writeloop:now-in-english:entries-owner:v1";
export const PENDING_SYNC_ENTRY_IDS_KEY = "writeloop:now-in-english:pending-sync-entry-ids:v1";
export const SETTINGS_KEY = "writeloop:now-in-english:settings:v1";
export const AI_REFLECTIONS_KEY = "writeloop:now-in-english:ai-reflections:v1";
export const REFLECTION_NOTIFICATION_FEATURE = "now-next-day-reflection";
export const NOTIFICATION_CHANNEL_ID = "now-in-english-exact-v2";
export const NOTIFICATION_FEATURE_KEY = "now-in-english";
export const REMINDER_TIME_ZONE = "Asia/Seoul";
export const REMINDER_SCHEDULE_VERSION = 2;
export const MAX_STORED_ENTRIES = 120;
export const MAX_STORED_AI_REFLECTIONS = 30;
export const MAX_ENTRY_LENGTH = 500;
export const SCHEDULED_REMINDER_COUNT = 48;

export const DEFAULT_SETTINGS: NowInEnglishReminderSettings = {
  enabled: false,
  intervalHours: 2,
  scheduleMode: "HOURLY_ANCHOR",
  scheduleVersion: REMINDER_SCHEDULE_VERSION,
  scheduleTimeZone: REMINDER_TIME_ZONE,
  notificationIds: [],
  scheduledReminderAts: [],
  quietHours: {
    enabled: true,
    startHour: 23,
    endHour: 8
  },
  updatedAt: new Date(0).toISOString()
};
