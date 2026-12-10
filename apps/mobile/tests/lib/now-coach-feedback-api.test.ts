import { apiFetch } from "@/lib/api/http";
import { requestNowInEnglishCoachFeedback } from "@/lib/api/now";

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
