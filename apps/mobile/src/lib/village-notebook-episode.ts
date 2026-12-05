import type { VillageNotebookEpisode } from "./types";

/** 겪기 시작한 에피소드만 수첩에 남긴다. 아직 시작하지 않은 이야기는 미리 보이지 않는다(옛 서버는 clearedDays로 판단) */
export function startedEpisodes(episodes: VillageNotebookEpisode[]) {
  return episodes.filter((episode) => episode.clearedDays > 0 || (episode.entries?.length ?? 0) > 0);
}

/** '2026-12-05' → '12월 5일'. 모양이 다르면 받은 글 그대로. */
export function episodeDateLabel(date: string) {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(date);
  return match ? `${Number(match[1])}월 ${Number(match[2])}일` : date;
}

/** 함께한 날짜: 하루면 '12월 5일', 여러 날이면 첫날~마지막 날('12월 3일 ~ 12월 5일'). 기록이 없으면 null. */
export function episodeDateRangeLabel(episode: VillageNotebookEpisode) {
  const dates = (episode.entries ?? []).map((entry) => entry.date).sort();
  if (dates.length === 0) return null;
  const first = episodeDateLabel(dates[0]);
  const last = episodeDateLabel(dates[dates.length - 1]);
  return first === last ? first : `${first} ~ ${last}`;
}

export const episodeStatusLabel = (episode: VillageNotebookEpisode) => (episode.completed ? "함께 나눈 이야기" : "이어지는 이야기");
