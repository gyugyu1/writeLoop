import { completeFeedbackSession, createDiaryEntry, getMobileHomeSnapshot, requestDiaryFeedback, submitFeedback,
  updateDiaryEntry } from "@/lib/api";
import { apiFetch } from "@/lib/api/http";
import { onWritingNotificationEvent } from "@/lib/notification-events";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));
it("질문 제출·학습 완료·일기 완료 시 로그인한 계정에서만 이벤트를 발행한다", async () => {
  setActiveStorageOwnerScope(7);
  const event = jest.fn();
  const stop = onWritingNotificationEvent(event);
  jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => ({ status: "COMPLETED" }) } as Response);
  try {
    await createDiaryEntry({ content: "Draft", draft: true });
    await updateDiaryEntry("diary", { content: "Draft", draft: true });
    expect(event).not.toHaveBeenCalled();
    await submitFeedback({ promptId: "abc", answer: "My answer", guestId: "test" });
    await completeFeedbackSession("session", "test");
    await updateDiaryEntry("diary", { content: "Final", draft: false });
    expect(event.mock.calls).toEqual([
      ["user:7", { kind: "writing" }], ["user:7", { kind: "completed" }], ["user:7", { kind: "writing" }]
    ]);
    setActiveStorageOwnerScope(null);
    await submitFeedback({ promptId: "abc", answer: "Guest answer", guestId: "test" });
    expect(event).toHaveBeenCalledTimes(3);
  } finally { stop(); setActiveStorageOwnerScope(null); }
});

it("일기 피드백을 받으면 완료 이벤트를, 홈 정보를 불러오면 오늘 상태 이벤트를 발행한다", async () => {
  setActiveStorageOwnerScope(7);
  const event = jest.fn();
  const stop = onWritingNotificationEvent(event);
  const todayStatus = { date: "2026-12-11", unifiedCompletedToday: true, unifiedStreakDays: 2 };
  try {
    jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => ({ entryId: "diary" }) } as Response);
    await requestDiaryFeedback("diary", { bodyText: "Final", attemptType: "INITIAL" });
    jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => ({ todayStatus }) } as Response);
    await getMobileHomeSnapshot("I");
    expect(event.mock.calls).toEqual([
      ["user:7", { kind: "completed" }], ["user:7", { kind: "status", status: todayStatus }]
    ]);
  } finally { stop(); setActiveStorageOwnerScope(null); }
});
