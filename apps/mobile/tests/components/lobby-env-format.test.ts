// 로비 시각·날짜·날씨 HUD의 글 만들기: 12시간제 경계, 월일·요일, 날씨 이름·아이콘(낮·밤), 기온 표시 규칙.
import {
  WEATHER_ICON,
  WEATHER_LABEL,
  envAccessibilityLabel,
  formatClock,
  formatMonthDay,
  formatTemperature,
  formatWeekday,
  weatherIconFor
} from "@/components/lobby-hud/lobby-env-format";
import { WEATHER_CONDITIONS, type WeatherSnapshot } from "@/lib/lobby3d/weather";

const at = (h: number, m: number) => new Date(2026, 11, 4, h, m, 0, 0);

describe("12시간제 시각", () => {
  it("자정은 AM 12:00, 정오는 PM 12:00이다", () => {
    expect(formatClock(at(0, 0))).toEqual({ meridiem: "AM", time: "12:00" });
    expect(formatClock(at(12, 0))).toEqual({ meridiem: "PM", time: "12:00" });
  });

  it("오전·오후 경계와 두 자리 채움", () => {
    expect(formatClock(at(0, 5))).toEqual({ meridiem: "AM", time: "12:05" });
    expect(formatClock(at(1, 9))).toEqual({ meridiem: "AM", time: "01:09" });
    expect(formatClock(at(11, 59))).toEqual({ meridiem: "AM", time: "11:59" });
    expect(formatClock(at(12, 30))).toEqual({ meridiem: "PM", time: "12:30" });
    expect(formatClock(at(14, 10))).toEqual({ meridiem: "PM", time: "02:10" });
    expect(formatClock(at(23, 59))).toEqual({ meridiem: "PM", time: "11:59" });
  });
});

describe("날짜와 요일", () => {
  it("'M월 D일'은 0을 붙이지 않는다", () => {
    expect(formatMonthDay(new Date(2026, 11, 4))).toBe("12월 4일");
    expect(formatMonthDay(new Date(2027, 0, 9))).toBe("1월 9일");
    expect(formatMonthDay(new Date(2027, 2, 21))).toBe("3월 21일");
  });

  it("요일은 한 글자다(일~토)", () => {
    // 2026-12-06은 일요일
    const names = [0, 1, 2, 3, 4, 5, 6].map((d) => formatWeekday(new Date(2026, 11, 6 + d)));
    expect(names).toEqual(["일", "월", "화", "수", "목", "금", "토"]);
  });
});

describe("날씨 이름과 아이콘", () => {
  it("날씨 일곱 가지 모두 한글 이름과 아이콘이 있고, 이름과 아이콘은 서로 다르다", () => {
    for (const condition of WEATHER_CONDITIONS) {
      expect(WEATHER_LABEL[condition]).toBeTruthy();
      expect(WEATHER_ICON[condition].ios).toBeTruthy();
      expect(WEATHER_ICON[condition].android).toBeTruthy();
      expect(WEATHER_ICON[condition].web).toBeTruthy();
    }
    expect(new Set(WEATHER_CONDITIONS.map((c) => WEATHER_LABEL[c])).size).toBe(WEATHER_CONDITIONS.length);
    expect(new Set(WEATHER_CONDITIONS.map((c) => WEATHER_ICON[c].ios)).size).toBe(WEATHER_CONDITIONS.length);
    expect(WEATHER_LABEL).toMatchObject({
      CLEAR: "맑음",
      PARTLY_CLOUDY: "구름 많음",
      OVERCAST: "흐림",
      FOG: "안개",
      RAIN: "비",
      THUNDERSTORM: "뇌우",
      SNOW: "눈"
    });
  });

  it("낮에는 날씨 아이콘 그대로이고, 해가 없는 때의 맑음·구름 많음만 달 아이콘이다", () => {
    for (const condition of WEATHER_CONDITIONS) {
      expect(weatherIconFor(condition, true)).toBe(WEATHER_ICON[condition]);
    }
    expect(weatherIconFor("CLEAR", false).ios).toBe("moon.stars.fill");
    expect(weatherIconFor("PARTLY_CLOUDY", false).ios).toBe("cloud.moon.fill");
    for (const condition of ["OVERCAST", "FOG", "RAIN", "THUNDERSTORM", "SNOW"] as const) {
      expect(weatherIconFor(condition, false)).toBe(WEATHER_ICON[condition]);
    }
  });
});

describe("기온 표시", () => {
  const snap = (patch: Partial<WeatherSnapshot>): Pick<WeatherSnapshot, "source" | "temperatureC"> => ({
    source: "KMA",
    temperatureC: 5.6,
    ...patch
  });

  it("기상청(KMA) 값이면 반올림해 '6°'로 보인다", () => {
    expect(formatTemperature(snap({ temperatureC: 5.6 }))).toBe("6°");
    expect(formatTemperature(snap({ temperatureC: 5.4 }))).toBe("5°");
    expect(formatTemperature(snap({ temperatureC: 12 }))).toBe("12°");
    expect(formatTemperature(snap({ temperatureC: -3.2 }))).toBe("-3°");
  });

  it("KMA가 보낸 0도는 진짜 0°로 보이고, -0.4는 '-0°'가 아니라 '0°'다", () => {
    expect(formatTemperature(snap({ temperatureC: 0 }))).toBe("0°");
    expect(formatTemperature(snap({ temperatureC: -0.4 }))).toBe("0°");
  });

  it("FALLBACK(서버가 못 받아 채운 더미 0.0)에서는 가짜 0°를 보이지 않는다", () => {
    expect(formatTemperature(snap({ source: "FALLBACK", temperatureC: 0 }))).toBeNull();
    expect(formatTemperature(snap({ source: "fallback", temperatureC: 0 }))).toBeNull();
    expect(formatTemperature(snap({ source: "FALLBACK", temperatureC: 7 }))).toBeNull();
    expect(formatTemperature(snap({ source: "unknown", temperatureC: 7 }))).toBeNull();
  });

  it("source 대소문자·앞뒤 빈칸은 봐준다", () => {
    expect(formatTemperature(snap({ source: " kma " }))).toBe("6°");
  });

  it("기온을 모르거나(null·NaN·무한대) 날씨 값이 없으면 보이지 않는다", () => {
    expect(formatTemperature(snap({ temperatureC: null }))).toBeNull();
    expect(formatTemperature(snap({ temperatureC: Number.NaN }))).toBeNull();
    expect(formatTemperature(snap({ temperatureC: Number.POSITIVE_INFINITY }))).toBeNull();
    expect(formatTemperature(null)).toBeNull();
  });

  it("시험판에서 날씨를 골랐으면(overridden) KMA 값이어도 보이지 않는다", () => {
    expect(formatTemperature(snap({ temperatureC: 5.6 }), true)).toBeNull();
    expect(formatTemperature(snap({ temperatureC: 5.6 }), false)).toBe("6°");
  });
});

describe("화면 읽기 이름", () => {
  it("날짜·요일·시각·날씨와 기온(있을 때만)을 읽는다", () => {
    expect(envAccessibilityLabel(at(14, 10), "구름 많음", "6°")).toBe("12월 4일 금요일, PM 02:10, 구름 많음, 6도");
    expect(envAccessibilityLabel(at(0, 0), "맑음", null)).toBe("12월 4일 금요일, AM 12:00, 맑음");
    expect(envAccessibilityLabel(at(9, 0), "눈", "-3°")).toBe("12월 4일 금요일, AM 09:00, 눈, -3도");
  });
});
