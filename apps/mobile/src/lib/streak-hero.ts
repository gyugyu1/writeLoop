// 로비 맨 윗줄 연속 칩(연속 일수, 라룹이 얼굴 단계, 불꽃 크기, 이번 주 도장 줄, 안내 말풍선)을 오늘의 작문 상태로 정한다.
// 화면은 이 값만 그린다. 날짜는 서버가 준 서울 날짜(todayStatus.date, "YYYY-MM-DD")로 세고, 기기 시간대와 상관없게 UTC 달력으로 계산한다.

/** 라룹이 얼굴 단계(그림 폴더 이름과 같다). default는 0~2일. */
export type StreakStage = "default" | "03" | "07" | "14" | "21" | "30";
/** 칩 뒤 불꽃 크기. 0일이면 불꽃이 없다(null). */
export type FlameLevel = "small" | "medium" | "large";

export interface StreakStatusInput {
  /** 서울 날짜 "YYYY-MM-DD". 모르면 기기의 서울 오늘. */
  date?: string | null;
  completed: boolean;
  /** 서버가 센 연속 일수. 오늘 아직 안 썼으면 어제까지의 연속이다. */
  streakDays: number;
}

export interface WeekStamp {
  key: string;
  /** "월"~"일" */
  label: string;
  isToday: boolean;
  /** 쓴 날(빨간 도장) */
  isStamped: boolean;
  /** 오늘 아직 안 썼으면 오늘 칸이 주황 점선으로 깜빡인다 */
  isPendingToday: boolean;
}

export interface StreakHero {
  /** 칩에 보일 연속 일수(오늘 썼으면 오늘까지) */
  days: number;
  completedToday: boolean;
  stage: StreakStage;
  /** 졸린 얼굴 한 장만 보인다(오늘 아직 안 썼거나 0일) */
  sleepy: boolean;
  flame: FlameLevel | null;
  /** 14일 이상: 금빛 칩 */
  gold: boolean;
  /** 칩 빛(쓸고 지나가는 반짝임). 0일이면 없다 */
  shine: boolean;
  /** 숫자 도장 옆 글 */
  title: string;
  /** 칩 아래 주황 말풍선(없으면 null) */
  nudge: string | null;
  week: WeekStamp[];
  /** 화면 읽기용 칩 이름 */
  accessibilityLabel: string;
}

const WEEK_LABELS = ["월", "화", "수", "목", "금", "토", "일"] as const;

const SEOUL_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });

function seoulTodayKey(now: Date): string {
  return SEOUL_DATE.format(now);
}

function parseKey(key: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function keyOf(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 칩에 보일 연속 일수: 오늘 썼는데 서버 연속이 아직 0이면 1로 본다(로비가 써 오던 값과 같다). */
export function displayedStreakDays(status: StreakStatusInput | null | undefined): number {
  if (!status) return 0;
  return Math.max(status.streakDays, status.completed ? 1 : 0);
}

export function streakStageOf(days: number): StreakStage {
  if (days >= 30) return "30";
  if (days >= 21) return "21";
  if (days >= 14) return "14";
  if (days >= 7) return "07";
  if (days >= 3) return "03";
  return "default";
}

export function flameLevelOf(days: number): FlameLevel | null {
  if (days <= 0) return null;
  if (days >= 30) return "large";
  if (days >= 7) return "medium";
  return "small";
}

/** 이번 주(월~일) 도장 줄. 쓴 날은 연속 일수로 거꾸로 센다(오늘 썼으면 오늘부터, 아니면 어제부터). */
export function buildThisWeekStamps(status: StreakStatusInput | null | undefined, now: Date = new Date()): WeekStamp[] {
  const todayKey = status?.date && parseKey(status.date) !== null ? status.date : seoulTodayKey(now);
  const today = parseKey(todayKey) ?? parseKey(seoulTodayKey(now))!;
  const completed = Boolean(status?.completed);
  const days = displayedStreakDays(status);
  const last = completed ? today : today - DAY_MS;
  const stamped = new Set<string>();
  for (let i = 0; i < Math.min(days, 7); i += 1) stamped.add(keyOf(last - i * DAY_MS));
  // getUTCDay: 0=일요일. 월요일부터 센다
  const mondayOffset = (new Date(today).getUTCDay() + 6) % 7;
  const monday = today - mondayOffset * DAY_MS;
  return WEEK_LABELS.map((label, index) => {
    const key = keyOf(monday + index * DAY_MS);
    const isToday = key === keyOf(today);
    return {
      key,
      label,
      isToday,
      isStamped: stamped.has(key),
      isPendingToday: isToday && !completed
    };
  });
}

export function buildStreakHero(status: StreakStatusInput | null | undefined, now: Date = new Date()): StreakHero {
  const days = displayedStreakDays(status);
  const completedToday = Boolean(status?.completed);
  const title = days > 0 ? "일 연속 이어가는 중" : "첫 도장을 찍어 볼까요?";
  const nudge = !completedToday && days > 0 ? `오늘 쓰면 ${days + 1}일!` : null;
  return {
    days,
    completedToday,
    stage: streakStageOf(days),
    sleepy: !completedToday || days === 0,
    flame: flameLevelOf(days),
    gold: days >= 14,
    shine: days > 0,
    title,
    nudge,
    week: buildThisWeekStamps(status, now),
    accessibilityLabel: days > 0 ? `작문 ${days}일 연속 이어가는 중${nudge ? `, ${nudge}` : ""}` : `작문 ${title}`
  };
}
