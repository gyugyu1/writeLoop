// 서버가 문법 교정을 골라 보냈을 때의 보류 안내, 내용 미션의 대기 문법 예고, 빈 칸에서 다시 쓰기를 확인한다.
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerLoop } from "../../app/answer-loop";
import type {
  Feedback,
  FeedbackCoachMove,
  FeedbackLanguageCorrection,
  FeedbackRewriteWorkspace,
  Prompt
} from "../../lib/types";

const api = vi.hoisted(() => ({
  checkCoachExpressionUsage: vi.fn(),
  completeFeedbackSession: vi.fn(),
  deleteSavedExpression: vi.fn(),
  deleteWritingDraft: vi.fn(),
  getFeaturedDailyPrompt: vi.fn(),
  getCurrentUser: vi.fn(),
  getDailyPrompts: vi.fn(),
  getMonthStatus: vi.fn(),
  getPrompts: vi.fn(),
  getPromptHints: vi.fn(),
  getSavedExpressions: vi.fn(),
  getTodayWritingStatus: vi.fn(),
  getWritingDraft: vi.fn(),
  saveExpression: vi.fn(),
  saveWritingDraft: vi.fn(),
  requestCoachHelp: vi.fn(),
  submitFeedback: vi.fn(),
  trackDailyPromptClick: vi.fn()
}));

vi.mock("../../lib/api", () => ({
  ...api,
  ApiError: class ApiError extends Error {}
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() })
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) => <a href={href}>{children}</a>
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />
}));

vi.mock("canvas-confetti", () => ({
  default: { create: () => () => undefined }
}));

const PROMPT: Prompt = {
  id: "prompt-focus-1",
  topic: "School",
  topicCategory: "Daily life",
  topicDetail: "Yesterday",
  difficulty: "I",
  questionEn: "What did you do yesterday?",
  questionKo: "어제 무엇을 했나요?",
  tip: ""
};

const ANSWER_PLACEHOLDER = "여기에 영어로 첫 답변을 작성해 주세요.";
const REWRITE_PLACEHOLDER = "피드백을 반영한 영어 답변을 다시 작성해 주세요.";
const ORIGINAL = "I go to school yesterday.";

const LANGUAGE_NOTE = /먼저 핵심 .*곳부터 고쳐 봐요/;
const GRAMMAR_NOTE = /먼저 내용을 채워 볼까요\?/;

function corrections(kind: FeedbackLanguageCorrection["kind"], count: number): FeedbackLanguageCorrection[] {
  return Array.from({ length: count }, (_, index) => ({
    kind,
    label: "교정",
    before: `before${index}`,
    after: `after${index}`,
    reason: `${kind} 이유 ${index}`
  }));
}

function feedbackWith(coachMove: FeedbackCoachMove, rewriteWorkspace?: FeedbackRewriteWorkspace): Feedback {
  return {
    promptId: PROMPT.id,
    sessionId: "sess-focus",
    attemptNo: 1,
    loopComplete: false,
    completionMessage: null,
    summary: "",
    strengths: [],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    rewriteWorkspace,
    visibleFeedback: { schemaVersion: 1, state: "NEEDS_REWRITE", coachMove }
  };
}

async function submitAndReceive(feedback: Feedback) {
  const user = userEvent.setup();
  render(<AnswerLoop />);
  await waitFor(() => expect(api.getSavedExpressions).toHaveBeenCalled());
  await act(async () => {});
  await user.click(screen.getByRole("button", { name: /입문/ }));
  await user.click(await screen.findByText(PROMPT.questionEn));
  api.submitFeedback.mockResolvedValueOnce(feedback);
  await user.type(await screen.findByPlaceholderText(ANSWER_PLACEHOLDER), ORIGINAL);
  await user.click(screen.getByRole("button", { name: "답변 제출하기" }));
  await screen.findByText("1번째 시도");
  return user;
}

beforeEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  Element.prototype.scrollIntoView = vi.fn();
  Object.values(api).forEach((mock) => mock.mockReset());

  api.getCurrentUser.mockResolvedValue({ id: 1, email: "focus@example.com", displayName: "집중", admin: false });
  api.getTodayWritingStatus.mockResolvedValue(null);
  api.getMonthStatus.mockResolvedValue({ year: 2026, month: 12, streakDays: 0, days: [] });
  api.getSavedExpressions.mockResolvedValue([]);
  api.getPrompts.mockResolvedValue([PROMPT]);
  api.getFeaturedDailyPrompt.mockRejectedValue(new Error("unused"));
  api.getDailyPrompts.mockResolvedValue({ recommendedDate: "2026-12-11", difficulty: "I", prompts: [PROMPT] });
  api.getPromptHints.mockResolvedValue([]);
  api.getWritingDraft.mockResolvedValue(null);
  api.saveWritingDraft.mockResolvedValue({ updatedAt: "2026-12-11T09:00:00Z" });
  api.deleteWritingDraft.mockResolvedValue(undefined);
  api.trackDailyPromptClick.mockResolvedValue(undefined);
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("문법 교정 보류 안내", () => {
  it("보류 수가 있으면 노출 개수와 함께 안내하고, 서버가 보낸 교정은 4개를 넘어도 접지 않는다", async () => {
    const sent = corrections("STRUCTURE", 5);
    await submitAndReceive(
      feedbackWith({
        focusType: "LANGUAGE_FIX",
        languageCorrections: sent,
        deferredLanguageFixCount: 2,
        deferredGrammarCount: 3
      })
    );

    expect(
      screen.getByText("먼저 핵심 5곳부터 고쳐 봐요 · 나머지 2곳은 다음 단계에서 이어서 봐요")
    ).toBeInTheDocument();
    expect(screen.queryByText(GRAMMAR_NOTE)).not.toBeInTheDocument();
    sent.forEach((correction) => expect(screen.getByText(correction.reason)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /더 보기/ })).not.toBeInTheDocument();
  });

  it("보류 수가 없는 구조 교정 5개도 모두 보이고 안내는 없다", async () => {
    const sent = corrections("STRUCTURE", 5);
    await submitAndReceive(feedbackWith({ focusType: "LANGUAGE_FIX", languageCorrections: sent }));

    sent.forEach((correction) => expect(screen.getByText(correction.reason)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /더 보기/ })).not.toBeInTheDocument();
    expect(screen.queryByText(LANGUAGE_NOTE)).not.toBeInTheDocument();
  });

  it("보류 수 없이 문법 교정이 5개 이상인 이전 형식의 응답은 4개만 먼저 보인다", async () => {
    const sent = corrections("GRAMMAR_LOCAL", 6);
    await submitAndReceive(feedbackWith({ focusType: "LANGUAGE_FIX", languageCorrections: sent }));

    expect(screen.queryByText(sent[4].reason)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "교정 2개 더 보기" })).toBeInTheDocument();
  });
});

describe("내용 미션의 대기 문법 예고", () => {
  const slotMove: FeedbackCoachMove = { focusType: "SLOT", focus: "이유 붙여보기", why: "이유가 있으면 좋아요." };

  it("대기 문법 수가 있으면 코치 카드 맨 아래에 예고한다", async () => {
    await submitAndReceive(feedbackWith({ ...slotMove, deferredGrammarCount: 3 }));

    const note = screen.getByText("먼저 내용을 채워 볼까요? 문법 3곳은 다음 단계에서 함께 다듬어 드릴게요.");
    expect(note.closest("section")?.lastElementChild).toBe(note);
  });

  it("대기 문법 수가 없으면 예고하지 않는다", async () => {
    await submitAndReceive(feedbackWith(slotMove));

    expect(screen.queryByText(GRAMMAR_NOTE)).not.toBeInTheDocument();
  });

  it("내용 미션에 문법 교정 보류 수가 포함되어도 보류 안내는 표시하지 않는다", async () => {
    await submitAndReceive(
      feedbackWith({
        ...slotMove,
        languageCorrections: corrections("GRAMMAR_LOCAL", 1),
        deferredLanguageFixCount: 2
      })
    );

    expect(screen.queryByText(LANGUAGE_NOTE)).not.toBeInTheDocument();
  });
});

describe("다시 쓰기 입력칸 시작값", () => {
  const move: FeedbackCoachMove = { focusType: "SLOT", focus: "이유 붙여보기" };

  it("clearInput이면 빈 칸에서 시작하고 이전 답변은 그대로 참고한다", async () => {
    const user = await submitAndReceive(feedbackWith(move, { clearInput: true }));
    await user.click(screen.getByRole("button", { name: "다시 써보기" }));

    expect(screen.getByPlaceholderText(REWRITE_PLACEHOLDER)).toHaveValue("");
    expect(screen.getByText(ORIGINAL)).toBeInTheDocument();
  });

  it.each([
    ["생략", { seedText: ORIGINAL }],
    ["false", { seedText: ORIGINAL, clearInput: false }]
  ])("clearInput이 %s이면 직전 답을 채운다", async (_, workspace) => {
    const user = await submitAndReceive(feedbackWith(move, workspace));
    await user.click(screen.getByRole("button", { name: "다시 써보기" }));

    expect(screen.getByPlaceholderText(REWRITE_PLACEHOLDER)).toHaveValue(ORIGINAL);
  });
});
