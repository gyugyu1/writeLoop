import { apiFetch } from "@/lib/api/http";
import { getNowReflection, requestCoachHelp, requestNowInEnglishCoachFeedback } from "@/lib/api";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

const request = { text: "My train just arrived." };
const chunk = {
  expression: "pull into the station",
  expressionMeaningKo: "역으로 들어오다",
  expressionExampleEn: "The train pulled into the station."
};

function review(payload: object) {
  jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => payload } as Response);
  return requestNowInEnglishCoachFeedback(request);
}

test.each([undefined, "now-123"])("코치 요청에 저장 ID(%s)가 있으면 JSON에 포함한다", async (entryId) => {
  jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => ({ praiseKo: "좋아요" }) } as Response);
  await requestNowInEnglishCoachFeedback({ ...request, entryId });
  const [, options] = jest.mocked(apiFetch).mock.lastCall!;
  expect(JSON.parse(options!.body as string)).toStrictEqual(entryId ? { ...request, entryId } : request);
});

test("다듬기 전 문장을 코치 요청 JSON에 담는다", async () => {
  const polishedFromText = "My train just arrive.";
  jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => ({ praiseKo: "좋아요" }) } as Response);
  await requestNowInEnglishCoachFeedback({ ...request, polishedFromText });
  const [, options] = jest.mocked(apiFetch).mock.lastCall!;
  expect(JSON.parse(options!.body as string)).toStrictEqual({ ...request, polishedFromText });
});

test.each([
  ["FIX", "FIX"],
  ["NATURAL_ALTERNATIVE", "NATURAL_ALTERNATIVE"],
  [undefined, ""],
  [null, ""],
  ["UNKNOWN", ""]
])("코치 제안 종류(%s)를 호환 가능한 값(%s)으로 정규화한다", async (suggestionKind, expected) => {
  const payload = { praiseKo: "좋아요", suggestionEn: "My train pulled in.", suggestionKind };
  await expect(review(payload)).resolves.toMatchObject({ suggestionKind: expected });
});

test.each(Object.keys(chunk))("표현 카드에서 %s가 비면 세 칸을 함께 숨긴다", async (key) => {
  await expect(review({ praiseKo: "도착한 순간이 잘 드러나요.", ...chunk, [key]: " " }))
    .resolves.toMatchObject({
      originalText: request.text, headlineKo: "", nextQuestionKo: "",
      expression: "", expressionMeaningKo: "", expressionExampleEn: ""
    });
});

test("원문이 자연스러우면 제안을 비워 두고 완전한 표현은 유지한다", async () => {
  await expect(review({ headlineKo: "기차가 도착했어요", suggestionEn: "", ...chunk }))
    .resolves.toMatchObject({ ...chunk, praiseKo: "", suggestionEn: "", suggestionTranslationKo: "", suggestionKo: "" });
});

test("제목과 칭찬이 모두 비면 불완전한 피드백으로 처리한다", async () => {
  await expect(review({ headlineKo: " ", ...chunk })).rejects.toMatchObject({ code: "NOW_COACH_FEEDBACK_UNAVAILABLE" });
});

test.each(["", "산책 장소를 덧붙여 보세요."])("회고의 다음 행동 문구(%s)를 그대로 유지한다", async (nextActionKo) => {
  jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => ({ nextActionKo }) } as Response);
  await expect(getNowReflection("2026-12-09")).resolves.toMatchObject({ nextActionKo });
});

test.each(["LOCAL_FALLBACK", undefined])("AI 코치 응답의 출처(%s)를 그대로 전달한다", async (responseSource) => {
  jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => ({ coachReply: "답", responseSource }) } as Response);
  const help = await requestCoachHelp({ promptId: "prompt-1", question: "질문" });
  expect(help.responseSource).toBe(responseSource);
});
