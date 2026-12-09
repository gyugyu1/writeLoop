import type { DiaryEntry } from "@/lib/types";

// 오늘 일기 상태: 영어일기 목록과 기록 탭이 같은 문구·같은 동작을 쓰도록 모아 둔다.

// 제목이 비어 있을 때 쓰는 한국어 기본 제목(diary/complete.tsx와 같다)
export const DEFAULT_DIARY_TITLE = "오늘의 영어일기";

const SEOUL_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

// 서울 기준 YYYY-MM-DD
export function formatSeoulDateKey(date: Date) {
  const parts = SEOUL_DATE_FORMATTER.formatToParts(date);
  const lookup = Object.fromEntries(
    parts
      .filter((part) => part.type === "year" || part.type === "month" || part.type === "day")
      .map((part) => [part.type, part.value])
  ) as Record<"year" | "month" | "day", string>;

  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

export function getDiaryEntryDateKey(entry: DiaryEntry) {
  return entry.entryDate || formatSeoulDateKey(new Date(entry.createdAt));
}

function updatedAtTime(entry: DiaryEntry) {
  const time = new Date(entry.updatedAt).getTime();
  return Number.isNaN(time) ? 0 : time;
}

// 최근에 고친 순서
export function sortDiaryEntriesByRecent(entries: DiaryEntry[]) {
  return [...entries].sort((left, right) => updatedAtTime(right) - updatedAtTime(left));
}

// 오늘 날짜의 일기 중 가장 최근에 고친 것. 없으면 null
export function findTodayDiaryEntry(entries: DiaryEntry[], todayKey: string) {
  return sortDiaryEntriesByRecent(entries).find((entry) => getDiaryEntryDateKey(entry) === todayKey) ?? null;
}

// 하단·바로가기 버튼 문구: 작성 완료면 보기, 임시저장이면 이어 쓰기, 없으면 쓰기
export function getTodayDiaryButtonLabel(todayEntry: DiaryEntry | null) {
  if (!todayEntry) {
    return "오늘 일기 쓰기";
  }
  return todayEntry.draft ? "오늘 일기 이어 쓰기" : "오늘 일기 보기";
}

// 목록 카드의 본문 미리보기: 마지막 시도의 글(없으면 저장한 글)을 한 줄로 줄여 120자까지
export function getDiaryEntryPreview(entry: DiaryEntry) {
  const latestAttempt = entry.attempts?.[entry.attempts.length - 1];
  const text = latestAttempt?.diaryText || entry.content || "";
  return text.trim().replace(/\s+/g, " ").slice(0, 120);
}

// 목록 카드의 피드백 횟수 배지
export function getDiaryEntryAttemptLabel(entry: DiaryEntry) {
  const count = entry.attempts?.length ?? 0;
  if (count <= 0) {
    return "초안";
  }
  return `${count}번 피드백`;
}
