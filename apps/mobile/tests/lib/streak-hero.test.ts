// 로비 연속 칩의 상태별 표시(연속 일수, 얼굴 단계, 불꽃, 금빛, 안내 말풍선, 이번 주 도장 줄).
import { buildStreakHero, buildThisWeekStamps, flameLevelOf, streakStageOf } from "@/lib/streak-hero";

// 2026-12-03은 목요일이다
const THU = "2026-12-03";

function stamped(week: ReturnType<typeof buildThisWeekStamps>) {
  return week.filter((day) => day.isStamped).map((day) => day.label);
}

describe("연속 칩 상태", () => {
  it("오늘 이미 썼으면(4일째) 숫자 도장 4, 'N일 연속 이어가는 중', 작은 불꽃, 넘기는 얼굴(03), 말풍선 없음", () => {
    const hero = buildStreakHero({ date: THU, completed: true, streakDays: 4 });
    expect(hero.days).toBe(4);
    expect(hero.title).toBe("일 연속 이어가는 중");
    expect(hero.flame).toBe("small");
    expect(hero.stage).toBe("03");
    expect(hero.sleepy).toBe(false);
    expect(hero.gold).toBe(false);
    expect(hero.shine).toBe(true);
    expect(hero.nudge).toBeNull();
    expect(stamped(hero.week)).toEqual(["월", "화", "수", "목"]);
    expect(hero.week.some((day) => day.isPendingToday)).toBe(false);
  });

  it("오늘 아직 안 썼고 어제까지 4일이면 '오늘 쓰면 5일!' 말풍선, 졸린 얼굴, 오늘 칸이 깜빡인다", () => {
    const hero = buildStreakHero({ date: THU, completed: false, streakDays: 4 });
    expect(hero.days).toBe(4);
    expect(hero.nudge).toBe("오늘 쓰면 5일!");
    expect(hero.sleepy).toBe(true);
    expect(hero.flame).toBe("small");
    // 어제(수)부터 거꾸로 넷: 일(지난주)·월·화·수. 이번 주 줄에는 월·화·수
    expect(stamped(hero.week)).toEqual(["월", "화", "수"]);
    const today = hero.week.find((day) => day.isToday);
    expect(today?.label).toBe("목");
    expect(today?.isPendingToday).toBe(true);
    expect(today?.isStamped).toBe(false);
  });

  it("연속 0일이면 '첫 도장을 찍어 볼까요?', 빈 숫자 도장(0), 불꽃·칩 빛·말풍선이 없다", () => {
    const hero = buildStreakHero({ date: THU, completed: false, streakDays: 0 });
    expect(hero.days).toBe(0);
    expect(hero.title).toBe("첫 도장을 찍어 볼까요?");
    expect(hero.flame).toBeNull();
    expect(hero.shine).toBe(false);
    expect(hero.nudge).toBeNull();
    expect(hero.sleepy).toBe(true);
    expect(hero.gold).toBe(false);
    expect(stamped(hero.week)).toEqual([]);
  });

  it("오늘 썼는데 서버 연속이 아직 0이면 1일로 보인다", () => {
    const hero = buildStreakHero({ date: THU, completed: true, streakDays: 0 });
    expect(hero.days).toBe(1);
    expect(stamped(hero.week)).toEqual(["목"]);
  });

  it("14일 이상은 금빛 칩이다(13일은 아니다)", () => {
    expect(buildStreakHero({ date: THU, completed: true, streakDays: 13 }).gold).toBe(false);
    expect(buildStreakHero({ date: THU, completed: true, streakDays: 14 }).gold).toBe(true);
  });

  it("불러오기 전(상태 없음)이면 0일 칩이다", () => {
    const hero = buildStreakHero(null, new Date("2026-12-03T03:00:00Z"));
    expect(hero.days).toBe(0);
    expect(hero.title).toBe("첫 도장을 찍어 볼까요?");
    expect(hero.week.map((day) => day.label)).toEqual(["월", "화", "수", "목", "금", "토", "일"]);
  });
});

describe("단계 나누기", () => {
  it("얼굴: 0~2일 default, 3~6일 03, 7~13일 07, 14~20일 14, 21~29일 21, 30일 이상 30", () => {
    expect([0, 2, 3, 6, 7, 13, 14, 20, 21, 29, 30, 100].map(streakStageOf)).toEqual([
      "default",
      "default",
      "03",
      "03",
      "07",
      "07",
      "14",
      "14",
      "21",
      "21",
      "30",
      "30"
    ]);
  });

  it("불꽃: 0일 없음, 1~6일 small, 7~29일 medium, 30일 이상 large", () => {
    expect([0, 1, 6, 7, 29, 30].map(flameLevelOf)).toEqual([null, "small", "small", "medium", "medium", "large"]);
  });
});

describe("이번 주 도장 줄", () => {
  it("월요일부터 일요일까지 일곱 칸이고, 서버 날짜가 일요일이어도 그 주 월요일부터 센다", () => {
    const week = buildThisWeekStamps({ date: "2026-12-06", completed: true, streakDays: 10 });
    expect(week.map((day) => day.key)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06"
    ]);
    expect(stamped(week)).toEqual(["월", "화", "수", "목", "금", "토", "일"]);
    expect(week[6].isToday).toBe(true);
  });

  it("오늘 뒤의 날은 도장이 없다", () => {
    const week = buildThisWeekStamps({ date: "2026-11-30", completed: true, streakDays: 3 });
    expect(stamped(week)).toEqual(["월"]);
  });
});
