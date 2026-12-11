import { completeFeedbackSession, getAnswerHistory, submitFeedback } from "@/lib/api";
import { apiFetch } from "@/lib/api/http";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

beforeEach(() => {
  jest.mocked(apiFetch).mockReset();
  jest.mocked(apiFetch).mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ sessionId: "s", status: "COMPLETED" })
  } as Response);
});

const sentBody = () => JSON.parse(String(jest.mocked(apiFetch).mock.calls[0][1]?.body));

it("참고하고 완료할 때만 softComplete를 보낸다", async () => {
  await completeFeedbackSession("s", "guest", { softComplete: true });
  expect(sentBody()).toEqual({ guestId: "guest", softComplete: true });

  jest.mocked(apiFetch).mockClear();
  await completeFeedbackSession("s", "guest");
  expect(sentBody()).toEqual({ guestId: "guest" });
});

it("submitFeedback은 completion.minorTips와 refinementExpressions의 안내·예문을 안전하게 정규화한다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({
      promptId: "p1",
      sessionId: "s1",
      attemptNo: 2,
      loopComplete: true,
      completionMessage: null,
      summary: "",
      strengths: [],
      inlineFeedback: null,
      revisedAnswer: null,
      modelAnswer: "I usually wind down with tea.",
      rewriteChallenge: "",
      completion: {
        headline: "완료할 수 있어요.",
        minorTips: [
          { kind: "GRAMMAR_LOCAL", label: " 관사 ", before: " a apple ", after: " an apple ", reason: " 모음 앞에는 an을 써요. " },
          { kind: "GRAMMAR_LOCAL", label: "", before: "  ", after: "", reason: "  " }
        ]
      },
      refinementExpressions: [
        { expression: " wind down ", meaningKo: " 긴장을 풀다 ", guidance: " relax 대신 써요. ", example: " I wind down at night. " }
      ],
      visibleFeedback: {
        schemaVersion: 1,
        state: "READY_TO_FINISH",
        completion: {
          headline: "완료할 수 있어요.",
          minorTips: [{ kind: "GRAMMAR_LOCAL", label: "관사", before: "a apple", after: "an apple", reason: "모음 앞에는 an을 써요." }]
        },
        refinementExpressions: [
          { expression: "wind down", meaningKo: "긴장을 풀다", guidanceKo: "relax 대신 써요.", exampleEn: "I wind down at night." }
        ]
      }
    })
  } as Response);

  const feedback = await submitFeedback({ promptId: "p1", answer: "I eat a apple." });

  expect(feedback.completion?.minorTips).toEqual([
    { kind: "GRAMMAR_LOCAL", label: "관사", before: "a apple", after: "an apple", reason: "모음 앞에는 an을 써요." }
  ]);
  expect(feedback.visibleFeedback?.completion?.minorTips).toEqual([
    { kind: "GRAMMAR_LOCAL", label: "관사", before: "a apple", after: "an apple", reason: "모음 앞에는 an을 써요." }
  ]);
  expect(feedback.refinementExpressions).toEqual([
    expect.objectContaining({
      expression: "wind down",
      meaningKo: "긴장을 풀다",
      guidanceKo: "relax 대신 써요.",
      exampleEn: "I wind down at night."
    })
  ]);
});

it("minorTips가 없거나 null인 구버전 응답과 기록 응답도 안전하게 호환된다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({
      promptId: "p1",
      sessionId: "s-legacy",
      attemptNo: 1,
      loopComplete: true,
      completionMessage: null,
      summary: "",
      strengths: [],
      inlineFeedback: null,
      revisedAnswer: null,
      modelAnswer: "Model.",
      rewriteChallenge: "",
      completion: { headline: "좋아요." },
      visibleFeedback: {
        schemaVersion: 1,
        state: "READY_TO_FINISH",
        completion: { headline: "좋아요.", minorTips: null }
      }
    })
  } as Response);

  const legacyFeedback = await submitFeedback({ promptId: "p1", answer: "I like tea." });
  expect(legacyFeedback.completion?.minorTips).toBeUndefined();
  expect(legacyFeedback.visibleFeedback?.completion?.minorTips).toEqual([]);

  jest.mocked(apiFetch).mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ([
      {
        sessionId: "s-hist",
        promptId: "p1",
        topic: "Routine",
        difficulty: "B",
        questionEn: "What do you do?",
        questionKo: "무엇을 하나요?",
        createdAt: "2026-12-12T00:00:00Z",
        updatedAt: "2026-12-12T00:00:00Z",
        attempts: [
          {
            id: 1,
            attemptNo: 2,
            attemptType: "REWRITE",
            answerText: "I eat a apple.",
            feedbackSummary: "",
            createdAt: "2026-12-12T00:00:00Z",
            usedExpressions: [],
            visibleFeedback: {
              schemaVersion: 1,
              state: "READY_TO_FINISH",
              completion: {
                minorTips: [{ kind: "GRAMMAR_LOCAL", label: "관사", before: "a apple", after: "an apple", reason: "모음 앞 an" }]
              },
              refinementExpressions: [
                { expression: " grab a bite ", meaningKo: " 간단히 먹다 ", guidanceKo: " eat 대신 써요. ", exampleEn: " Let's grab a bite. " }
              ]
            }
          }
        ]
      }
    ])
  } as Response);

  const history = await getAnswerHistory();
  expect(history[0].attempts[0].visibleFeedback?.completion?.minorTips).toEqual([
    { kind: "GRAMMAR_LOCAL", label: "관사", before: "a apple", after: "an apple", reason: "모음 앞 an" }
  ]);
  expect(history[0].attempts[0].visibleFeedback?.refinementExpressions?.[0]).toEqual(
    expect.objectContaining({
      expression: "grab a bite",
      meaningKo: "간단히 먹다",
      guidanceKo: "eat 대신 써요.",
      exampleEn: "Let's grab a bite."
    })
  );
});
