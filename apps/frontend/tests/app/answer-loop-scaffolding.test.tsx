// 점진적 힌트 단계 안내, 참고하고 완료하기, 정답 열람(revealContext) 전송을 확인한다.
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerLoop } from "../../app/answer-loop";
import type {
  Feedback,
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
  id: "prompt-scaffold-1",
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

async function submitAndReceive(feedback: Feedback) {
  const user = userEvent.setup();
  render(<AnswerLoop />);
  await waitFor(() => expect(api.getCurrentUser).toHaveBeenCalled());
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

  api.getCurrentUser.mockResolvedValue({ id: 1, email: "scaffold@example.com", displayName: "집중", admin: false });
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

const SOFT_NOTE = "어렵다면 이 부분을 참고하고 완료해도 괜찮아요";
const SOFT_BUTTON = "이 부분 참고하고 완료하기";
const BADGE = "조금 더 쉬운 힌트를 준비했어요";

function feedback(overrides: Partial<Feedback> = {}): Feedback {
  return {
    promptId: PROMPT.id,
    sessionId: "sess-scaffold",
    attemptNo: 1,
    loopComplete: false,
    completionMessage: null,
    summary: "",
    strengths: [],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    visibleFeedback: {
      schemaVersion: 1,
      state: "NEEDS_REWRITE",
      coachMove: {
        focusType: "LANGUAGE_FIX",
        before: ORIGINAL,
        after: "I went to school yesterday.",
        languageCorrections: [
          { kind: "GRAMMAR_LOCAL", label: "시제", before: "go", after: "went", reason: "어제 일이에요." },
          { kind: "GRAMMAR_LOCAL", label: "관사", before: "school", after: "the school", reason: "특정 학교예요." }
        ]
      }
    },
    ...overrides
  };
}

const softFeedback = () => feedback({ scaffoldTier: 3, softCompletable: true });

async function rewriteAndSubmit(user: ReturnType<typeof userEvent.setup>, next: Feedback) {
  api.submitFeedback.mockResolvedValueOnce(next);
  await user.click(screen.getByRole("button", { name: "다시 써보기" }));
  await user.click(screen.getByRole("button", { name: "다시 쓴 답변 제출하기" }));
  await screen.findByText(`${next.attemptNo}번째 시도`);
}

describe("점진적 힌트 단계 안내", () => {
  it("2단계에만 쉬운 힌트 배지를 보여 준다", async () => {
    const user = await submitAndReceive(feedback({ scaffoldTier: 1 }));
    expect(screen.queryByText(BADGE)).not.toBeInTheDocument();

    await rewriteAndSubmit(user, feedback({ attemptNo: 2, scaffoldTier: 2 }));
    expect(screen.getByText(BADGE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: SOFT_BUTTON })).not.toBeInTheDocument();
  });
});

describe("참고하고 완료하기", () => {
  it("완료 응답의 참고 답안을 완료 화면에 보여 주고, 피드백에서 다시 돌아올 수 있다", async () => {
    api.completeFeedbackSession.mockResolvedValue({
      sessionId: "sess-scaffold",
      status: "COMPLETED",
      completionType: "SOFT_COMPLETED",
      modelAnswer: "I went to the school yesterday.",
      modelAnswerKo: "어제 학교에 갔어요."
    });
    const user = await submitAndReceive(softFeedback());
    expect(screen.getByText(SOFT_NOTE)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: SOFT_BUTTON }));

    expect(await screen.findByText("루프를 완주했어요!")).toBeInTheDocument();
    expect(api.completeFeedbackSession).toHaveBeenCalledTimes(1);
    expect(api.completeFeedbackSession.mock.calls[0][0]).toBe("sess-scaffold");
    expect(api.completeFeedbackSession.mock.calls[0][2]).toEqual({ softComplete: true });
    expect(screen.getByText("I went to the school yesterday.")).toBeInTheDocument();
    expect(screen.getByText("어제 학교에 갔어요.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "마지막 피드백 다시 보기" }));
    expect(screen.queryByRole("button", { name: SOFT_BUTTON })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "다시 써보기" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "완료 화면으로 돌아가기" }));
    expect(screen.getByText("I went to the school yesterday.")).toBeInTheDocument();
    expect(api.completeFeedbackSession).toHaveBeenCalledTimes(1);
  });

  it("처리 중에는 다시 누를 수 없고, 실패하면 안내를 보이고 피드백에 남는다", async () => {
    let fail: (error: Error) => void = () => undefined;
    api.completeFeedbackSession.mockImplementationOnce(
      () => new Promise((_, reject) => { fail = reject; })
    );
    const user = await submitAndReceive(softFeedback());

    await user.click(screen.getByRole("button", { name: SOFT_BUTTON }));
    expect(screen.getByRole("button", { name: "완료하는 중..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "다시 써보기" })).toBeDisabled();
    await act(async () => fail(new Error("아직 완료할 수 없는 답변 세션이에요.")));

    expect(screen.getByText("아직 완료할 수 없는 답변 세션이에요.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: SOFT_BUTTON })).toBeEnabled();
    expect(api.completeFeedbackSession).toHaveBeenCalledTimes(1);
  });

  it("게스트에게는 보이지 않는다", async () => {
    api.getCurrentUser.mockResolvedValue(null);
    await submitAndReceive(softFeedback());

    expect(screen.queryByText(SOFT_NOTE)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: SOFT_BUTTON })).not.toBeInTheDocument();
  });
});

describe("정답 열람 전달", () => {
  const lastRequest = () => api.submitFeedback.mock.calls.at(-1)?.[0];

  it("열어 본 교정만 다시 쓰기에 실어 보내고, 새 피드백에서는 비운다", async () => {
    const user = await submitAndReceive(feedback());
    expect(lastRequest()).not.toHaveProperty("revealContext");

    await user.click(screen.getByRole("button", { name: /2번째 교정.*고친 표현 보기/ }));
    await rewriteAndSubmit(user, feedback({ attemptNo: 2 }));
    expect(lastRequest().revealContext).toEqual({ fullSentenceRevealed: false, revealedCorrectionIndexes: [1] });

    await rewriteAndSubmit(user, feedback({ attemptNo: 3 }));
    expect(lastRequest()).not.toHaveProperty("revealContext");
  });

  it("고친 문장 전체를 열면 fullSentenceRevealed를 보낸다", async () => {
    const user = await submitAndReceive(feedback());

    await user.click(screen.getByRole("button", { name: "고친 문장 전체 보기" }));
    await rewriteAndSubmit(user, feedback({ attemptNo: 2 }));

    expect(lastRequest().revealContext).toEqual({ fullSentenceRevealed: true, revealedCorrectionIndexes: [] });
  });
});

describe("완료 요청 본문", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("참고하고 완료할 때만 softComplete를 보낸다", async () => {
    const actual = await vi.importActual<typeof import("../../lib/api")>("../../lib/api");
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      new Response(JSON.stringify({ sessionId: "s", status: "COMPLETED" }))
    );
    vi.stubGlobal("fetch", fetchMock);

    await actual.completeFeedbackSession("s", "g");
    await actual.completeFeedbackSession("s", "g", { softComplete: true });

    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)))).toEqual([
      { guestId: "g" },
      { guestId: "g", softComplete: true }
    ]);
  });
});
