import { requestCoachHelp, requestNowInEnglishCoachFeedback, requestNowInEnglishReflection } from "@/lib/api";
import { apiFetch } from "@/lib/api/http";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

function respondWith(body: unknown) {
  jest.mocked(apiFetch).mockResolvedValueOnce({ ok: true, json: async () => body } as Response);
}

it.each([{}, null])("빈 한 줄 코치 응답(%p)은 이용 불가 오류로 알린다", async (body) => {
  respondWith(body);
  await expect(requestNowInEnglishCoachFeedback({ text: "I went home.", createdAt: "2026-12-08T00:00:00Z" }))
    .rejects.toMatchObject({ code: "NOW_COACH_FEEDBACK_UNAVAILABLE", status: 503 });
});

it("코치가 표현만 돌려주면 답변과 예문은 빈 값으로 유지한다", async () => {
  respondWith({ expressions: [{ expression: "head home" }, { expression: " " }] });
  const help = await requestCoachHelp({ promptId: "diary-free-writing", question: "어떻게 말해?", attemptType: "INITIAL" });
  expect(help.coachReply).toBe("");
  expect(help.expressions).toHaveLength(1);
  expect(help.expressions[0]).toMatchObject({ expression: "head home", meaningKo: "", usageTip: "", example: "" });
});

it("회고에서 빠진 요약과 다음 제안을 빈 값으로 유지한다", async () => {
  respondWith({ headlineKo: "하루를 마무리한 문장" });
  await expect(requestNowInEnglishReflection({ dateKey: "2026-12-07" })).resolves.toMatchObject({
    dateKey: "2026-12-07",
    headlineKo: "하루를 마무리한 문장",
    summaryKo: "",
    nextActionKo: "",
    expressions: []
  });
});
