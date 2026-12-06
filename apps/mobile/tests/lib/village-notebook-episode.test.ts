import { episodeDateLabel, episodeDateRangeLabel, episodeStatusLabel, startedEpisodes } from "@/lib/village-notebook-episode";
import type { VillageNotebookEpisode } from "@/lib/types";

const episode = (overrides: Partial<VillageNotebookEpisode> = {}): VillageNotebookEpisode => ({
  key: "e", titleKo: "에피소드", clearedDays: 1, completed: false, ...overrides
});
const entry = (date: string) => ({ date, sceneTitleKo: "장면", note: "메모" });

test("날짜는 '12월 5일'처럼 월·일만 적고, 모양이 다르면 받은 글 그대로 둔다", () => {
  expect(episodeDateLabel("2026-12-05")).toBe("12월 5일");
  expect(episodeDateLabel("2026-01-15")).toBe("1월 15일");
  expect(episodeDateLabel("어느 날")).toBe("어느 날");
});

test("함께한 날짜는 하루면 한 날짜, 여러 날이면 첫날~마지막 날이고 기록이 없으면 null이다", () => {
  expect(episodeDateRangeLabel(episode({ entries: [entry("2026-12-05")] }))).toBe("12월 5일");
  expect(episodeDateRangeLabel(episode({ entries: [entry("2026-12-05"), entry("2026-12-05")] }))).toBe("12월 5일");
  expect(episodeDateRangeLabel(episode({ entries: [entry("2026-12-05"), entry("2026-11-30"), entry("2026-12-01")] }))).toBe("11월 30일 ~ 12월 5일");
  expect(episodeDateRangeLabel(episode({ entries: [] }))).toBeNull();
  expect(episodeDateRangeLabel(episode())).toBeNull();
});

test("겪기 시작한 에피소드(진행 일수가 있거나 기록이 있음)만 남긴다", () => {
  const started = episode({ key: "started", clearedDays: 2 });
  const withEntries = episode({ key: "entries", clearedDays: 0, entries: [entry("2026-12-05")] });
  const idle = episode({ key: "idle", clearedDays: 0 });
  const idleEmpty = episode({ key: "idle-empty", clearedDays: 0, entries: [] });
  expect(startedEpisodes([idle, started, idleEmpty, withEntries]).map((item) => item.key)).toEqual(["started", "entries"]);
});

test("상태는 완료 여부에 따라 두 문구뿐이다", () => {
  expect(episodeStatusLabel(episode({ completed: true }))).toBe("함께 나눈 이야기");
  expect(episodeStatusLabel(episode({ completed: false }))).toBe("이어지는 이야기");
});
