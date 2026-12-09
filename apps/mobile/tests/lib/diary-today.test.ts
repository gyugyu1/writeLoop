import {
  findTodayDiaryEntry,
  formatSeoulDateKey,
  getDiaryEntryAttemptLabel,
  getDiaryEntryDateKey,
  getDiaryEntryPreview,
  getTodayDiaryButtonLabel
} from "@/lib/diary-today";
import type { DiaryEntry } from "@/lib/types";

function entry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    entryId: "e1",
    title: "t",
    content: "content",
    language: "en",
    entryDate: "2026-11-12",
    mood: null,
    tags: [],
    draft: false,
    createdAt: "2026-11-12T01:00:00.000Z",
    updatedAt: "2026-11-12T01:00:00.000Z",
    attempts: [],
    ...overrides
  };
}

describe("diary-today", () => {
  it("서울 기준 날짜 키를 만든다(UTC 15시는 서울 다음 날)", () => {
    expect(formatSeoulDateKey(new Date("2026-11-11T15:30:00.000Z"))).toBe("2026-11-12");
    expect(formatSeoulDateKey(new Date("2026-11-12T14:59:00.000Z"))).toBe("2026-11-12");
  });

  it("entryDate가 없으면 작성 시각의 서울 날짜를 쓴다", () => {
    expect(getDiaryEntryDateKey(entry({ entryDate: null, createdAt: "2026-11-11T16:00:00.000Z" }))).toBe("2026-11-12");
  });

  it("오늘 일기는 오늘 날짜 중 가장 최근에 고친 것이고, 없으면 null이다", () => {
    const older = entry({ entryId: "older", updatedAt: "2026-11-12T01:00:00.000Z" });
    const newer = entry({ entryId: "newer", draft: true, updatedAt: "2026-11-12T02:00:00.000Z" });
    const yesterday = entry({ entryId: "yesterday", entryDate: "2026-11-11", updatedAt: "2026-11-12T09:00:00.000Z" });

    expect(findTodayDiaryEntry([older, newer, yesterday], "2026-11-12")?.entryId).toBe("newer");
    expect(findTodayDiaryEntry([yesterday], "2026-11-12")).toBeNull();
    expect(findTodayDiaryEntry([], "2026-11-12")).toBeNull();
  });

  it("버튼 문구: 없으면 쓰기, 임시저장이면 이어 쓰기, 완료면 보기", () => {
    expect(getTodayDiaryButtonLabel(null)).toBe("오늘 일기 쓰기");
    expect(getTodayDiaryButtonLabel(entry({ draft: true }))).toBe("오늘 일기 이어 쓰기");
    expect(getTodayDiaryButtonLabel(entry({ draft: false }))).toBe("오늘 일기 보기");
  });

  it("카드 미리보기는 마지막 시도 글을 한 줄로 줄이고, 배지는 시도 수를 센다", () => {
    const attempt = (attemptNo: number, diaryText: string) => ({
      id: attemptNo,
      attemptNo,
      diaryText,
      score: 1,
      feedback: null,
      createdAt: "2026-11-12T01:00:00.000Z"
    });
    expect(getDiaryEntryPreview(entry({ content: "  a\n\n b  " }))).toBe("a b");
    expect(getDiaryEntryPreview(entry({ attempts: [attempt(1, "first"), attempt(2, "last one")] }))).toBe("last one");
    expect(getDiaryEntryAttemptLabel(entry())).toBe("초안");
    expect(getDiaryEntryAttemptLabel(entry({ attempts: [attempt(1, "x"), attempt(2, "y")] }))).toBe("2번 피드백");
  });
});
