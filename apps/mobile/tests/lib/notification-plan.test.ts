import { defaults, planNotifications, questionTimeOverlapsQuietHours, stepQuestionTime } from "@/lib/notification-plan";
import { DEFAULT_SETTINGS, isDateInQuietHours } from "@/lib/notification-time";

const start = new Date("2026-12-11T08:10:00+09:00");
const day = "2026-12-11";
const kst = (date: string) => Date.parse(date + "+09:00");
const facts = { reflectionDates: [day], lastOpen: +start, draftAt: start.toISOString() };
it("기본값과 KST 날짜·마지막 저장·마지막 실행을 기준으로 학습 예약을 계산한다", () => {
  const slots = planNotifications(start, defaults, DEFAULT_SETTINGS, facts);
  const times = (kind: string) => slots.filter(s => s.kind === kind).map(s => s.at);
  expect(times("now")).toEqual([]);
  expect(times("reflection")).toEqual([kst("2026-12-12T09:00")]);
  expect(times("question")[0]).toBe(kst(day + "T12:00"));
  expect(times("draft")).toEqual([kst(day + "T11:10")]);
  expect(times("streak")[0]).toBe(kst(day + "T20:00"));
  expect(times("returning")).toEqual([kst("2026-12-13T12:00"), kst("2026-12-16T12:00")]);
  const completed = planNotifications(start, defaults, DEFAULT_SETTINGS, { ...facts, completedDay: day });
  expect(completed.filter(s => s.at < kst("2026-12-12T00:00")).map(s => s.kind)).toEqual(["draft"]);
});
it("방해금지 시간 안에는 여섯 종류 모두 발송하지 않고 비어 있는 OS 슬롯만 사용한다", () => {
  const periodic = { ...DEFAULT_SETTINGS, enabled: true, quietHours: { enabled: true, startHour: 19, endHour: 13 } };
  const plan = planNotifications(start, defaults, periodic, facts, 18);
  expect(new Set(plan.map(s => s.kind))).toEqual(new Set(["reflection", "draft", "question", "streak", "returning", "now"]));
  expect(plan).toHaveLength(18);
  expect(plan.some(s => isDateInQuietHours(new Date(s.at), periodic.quietHours))).toBe(false);
  expect(planNotifications(start, { ...defaults, master: false }, periodic, facts)).toEqual([]);
  expect(planNotifications(start, defaults, periodic, facts, 0)).toEqual([]);
  expect(planNotifications(start, defaults, periodic, facts, 200)).toHaveLength(64);
});
it("지금부터 예약은 앱을 다시 열어도 다음 시각을 유지하고 정각 모드는 KST 기준이다", () => {
  const next = "2026-12-11T10:10:00+09:00";
  const periodic = { ...DEFAULT_SETTINGS, enabled: true, scheduleMode: "FROM_NOW" as const, scheduledReminderAts: [next] };
  const now = new Date("2026-12-11T09:52:00+09:00");
  expect(planNotifications(now, defaults, periodic, facts).find(s => s.kind === "now")?.at).toBe(Date.parse(next));
  expect(planNotifications(now, defaults, { ...periodic, scheduleMode: "HOURLY_ANCHOR" }, facts)
    .find(s => s.kind === "now")?.at).toBe(kst(day + "T10:00"));
});
it("시각 스테퍼는 자정을 순환하고 방해금지 시작·종료 경계를 구분한다", () => {
  expect(stepQuestionTime(1410, 30)).toBe(0);
  expect(stepQuestionTime(0, -60)).toBe(1380);
  expect(questionTimeOverlapsQuietHours(1380, DEFAULT_SETTINGS.quietHours)).toBe(true);
  expect(questionTimeOverlapsQuietHours(480, DEFAULT_SETTINGS.quietHours)).toBe(false);
});

it("이어 갈 연속 기록이 없으면(0일) 연속 기록 알림을 예약하지 않는다", () => {
  const none = planNotifications(start, defaults, DEFAULT_SETTINGS, { ...facts, streakDays: 0 });
  expect(none.filter(s => s.kind === "streak")).toEqual([]);
  expect(none.filter(s => s.kind === "question").length).toBeGreaterThan(0);
  const running = planNotifications(start, defaults, DEFAULT_SETTINGS, { ...facts, streakDays: 1 });
  expect(running.find(s => s.kind === "streak")?.at).toBe(kst(day + "T20:00"));
});
it("마지막 실행에서 72시간이 지난 뒤로는 매일 알림 없이 2일·5일 복귀 알림만 남긴다", () => {
  const slots = planNotifications(start, defaults, DEFAULT_SETTINGS, { reflectionDates: [], lastOpen: +start, streakDays: 3 });
  const times = (kind: string) => slots.filter(s => s.kind === kind).map(s => s.at);
  expect(times("question")).toEqual(["11", "12", "13"].map(date => kst("2026-12-" + date + "T12:00")));
  expect(times("streak")).toEqual(["11", "12", "13"].map(date => kst("2026-12-" + date + "T20:00")));
  expect(times("returning")).toEqual([kst("2026-12-13T12:00"), kst("2026-12-16T12:00")]);
});
