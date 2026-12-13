import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DiaryPageClient } from "../../components/diary-page-client";
import {
  createDiaryEntry,
  getCurrentUser,
  getDiaryEntries,
  requestDiaryFeedback,
  updateDiaryEntry
} from "../../lib/api";
import type { DiaryEntry, DiaryEntryRequest, DiaryFeedback } from "../../lib/types";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>
}));

vi.mock("../../lib/api", () => ({
  createDiaryEntry: vi.fn(),
  deleteDiaryEntry: vi.fn(),
  getCurrentUser: vi.fn(),
  getDiaryEntries: vi.fn(),
  requestDiaryFeedback: vi.fn(),
  updateDiaryEntry: vi.fn()
}));

// 백엔드 웹 다이어트 뒤의 응답: 교정·모범 일기와 시작 문구가 빈 문자열이다.
const emptyTextFeedback = {
  entryId: "a",
  attemptNo: 1,
  score: 80,
  summaryKo: "요약",
  strengths: [],
  correctedDiary: "",
  modelDiary: "",
  nextDiaryMission: { focus: "", titleKo: "미션", instructionKo: "", starterEn: "" }
} as unknown as DiaryFeedback;

function entry(entryId: string, content: string, feedback?: DiaryFeedback): DiaryEntry {
  return {
    entryId,
    title: `title ${entryId}`,
    content,
    language: "en",
    entryDate: "2026-12-01",
    mood: null,
    tags: [],
    draft: true,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    attempts: feedback
      ? [{ id: 1, attemptNo: 1, diaryText: content, score: 80, feedbackSummary: null, feedback, createdAt: "2026-12-01T00:00:00Z" }]
      : []
  };
}

// 저장한 값을 다시 읽어 오는 가짜 서버
let stored: DiaryEntry[] = [];

function seed(...entries: DiaryEntry[]) {
  stored = entries;
}

async function renderPage() {
  render(<DiaryPageClient />);
  await screen.findByRole("button", { name: "AI 피드백 받기" });
}

function editor() {
  return document.querySelector("textarea") as HTMLTextAreaElement;
}

function pendingFeedback() {
  let resolve!: (value: DiaryFeedback) => void;
  let reject!: (reason: Error) => void;
  vi.mocked(requestDiaryFeedback).mockImplementationOnce(
    () =>
      new Promise<DiaryFeedback>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
      })
  );
  return { resolve: (value: DiaryFeedback) => resolve(value), reject: (reason: Error) => reject(reason) };
}

describe("영어일기 피드백과 다시 쓰기", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seed();
    vi.mocked(getCurrentUser).mockResolvedValue({ id: 1 } as never);
    vi.mocked(getDiaryEntries).mockImplementation(async () => stored);
    vi.mocked(createDiaryEntry).mockImplementation(async (request: DiaryEntryRequest) => {
      const created = entry("new", request.content ?? "");
      stored = [created, ...stored];
      return created;
    });
    vi.mocked(updateDiaryEntry).mockImplementation(async (entryId: string, request: DiaryEntryRequest) => {
      const updated = { ...stored.find((item) => item.entryId === entryId)!, content: request.content ?? "" };
      stored = stored.map((item) => (item.entryId === entryId ? updated : item));
      return updated;
    });
  });

  it("교정 일기와 시작 문구가 빈 문자열이어도 다시 쓰기 칸에 내가 쓴 글을 둔다", async () => {
    const user = userEvent.setup();
    vi.mocked(requestDiaryFeedback).mockResolvedValue(emptyTextFeedback);
    await renderPage();

    await user.type(editor(), "I walked home.");
    await user.click(screen.getByRole("button", { name: "AI 피드백 받기" }));
    await user.click(await screen.findByRole("button", { name: "다시 써보기" }));

    expect(editor()).toHaveValue("I walked home.");
  });

  it("저장된 피드백을 다시 열 때도 빈 교정 일기 대신 저장한 본문으로 시작한다", async () => {
    const user = userEvent.setup();
    seed(entry("a", "Saved diary.", emptyTextFeedback));
    render(<DiaryPageClient />);

    await user.click(await screen.findByRole("button", { name: "다시 써보기" }));

    expect(editor()).toHaveValue("Saved diary.");
  });

  it("피드백에 실패하면 제출로 기록하지 않고, 같은 일기에 다시 요청한다", async () => {
    const user = userEvent.setup();
    vi.mocked(requestDiaryFeedback).mockRejectedValueOnce(new Error("생성 실패"));
    vi.mocked(requestDiaryFeedback).mockResolvedValueOnce(emptyTextFeedback);
    await renderPage();

    await user.type(editor(), "I walked home.");
    await user.click(screen.getByRole("button", { name: "AI 피드백 받기" }));
    await screen.findByText("생성 실패");

    expect(vi.mocked(createDiaryEntry).mock.calls[0][0].draft).toBe(true);
    expect(updateDiaryEntry).not.toHaveBeenCalled();
    expect(editor()).toHaveValue("I walked home.");
    expect(editor()).not.toHaveAttribute("readonly");

    await user.click(screen.getByRole("button", { name: "AI 피드백 받기" }));
    await screen.findByRole("button", { name: "다시 써보기" });

    expect(createDiaryEntry).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateDiaryEntry).mock.calls[0][1].draft).toBe(true);
  });

  it("다시 쓰기 피드백에 실패한 글은 다른 일기를 열었다 돌아와도 남는다", async () => {
    const user = userEvent.setup();
    seed(entry("a", "First try.", emptyTextFeedback), entry("b", "Other diary."));
    vi.mocked(requestDiaryFeedback).mockRejectedValueOnce(new Error("생성 실패"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<DiaryPageClient />);

    await user.click(await screen.findByRole("button", { name: "다시 써보기" }));
    await user.clear(editor());
    await user.type(editor(), "Second try.");
    await user.click(screen.getByRole("button", { name: "다시 쓴 일기 피드백 받기" }));
    await screen.findByText("생성 실패");

    await user.click(screen.getByRole("button", { name: /title b/ }));
    await user.click(screen.getByRole("button", { name: /title a/ }));
    await user.click(screen.getByRole("button", { name: "다시 써보기" }));

    expect(editor()).toHaveValue("Second try.");
  });

  it("피드백을 기다리는 동안에는 편집하거나 다른 일기로 옮길 수 없다", async () => {
    const user = userEvent.setup();
    seed(entry("a", "My diary."), entry("b", "Other diary."));
    const request = pendingFeedback();
    render(<DiaryPageClient />);

    await user.click(await screen.findByRole("button", { name: "AI 피드백 받기" }));
    await waitFor(() => expect(requestDiaryFeedback).toHaveBeenCalled());

    await user.type(editor(), " more");
    expect(editor()).toHaveValue("My diary.");
    for (const name of [/title a/, /title b/, "새 일기 쓰기", "임시저장", "삭제", "calm"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByLabelText("제목")).toBeDisabled();
    expect(screen.getByLabelText("날짜")).toBeDisabled();

    request.resolve(emptyTextFeedback);
    await screen.findByRole("button", { name: "다시 써보기" });

    expect(editor()).toHaveValue("My diary.");
    expect(editor()).not.toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: /title b/ })).toBeEnabled();
  });
});
