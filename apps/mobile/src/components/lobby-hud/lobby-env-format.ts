import type { WeatherCondition, WeatherSnapshot } from "@/lib/lobby3d/weather";

// 로비 왼쪽 위 시각·날짜·날씨 HUD(lobby-env-pill)의 글 만들기. 그리지 않는 계산이라 따로 두고 단위 시험한다.

export const WEATHER_LABEL: Record<WeatherCondition, string> = {
  CLEAR: "맑음",
  PARTLY_CLOUDY: "구름 많음",
  OVERCAST: "흐림",
  FOG: "안개",
  RAIN: "비",
  THUNDERSTORM: "뇌우",
  SNOW: "눈"
};

export interface WeatherIconName {
  ios: string;
  android: string;
  web: string;
}

/** 낮(해가 떠 있는 때)의 날씨 아이콘 */
export const WEATHER_ICON: Record<WeatherCondition, WeatherIconName> = {
  CLEAR: { ios: "sun.max.fill", android: "wb_sunny", web: "wb_sunny" },
  PARTLY_CLOUDY: { ios: "cloud.sun.fill", android: "partly_cloudy_day", web: "partly_cloudy_day" },
  OVERCAST: { ios: "cloud.fill", android: "cloud", web: "cloud" },
  FOG: { ios: "cloud.fog.fill", android: "foggy", web: "foggy" },
  RAIN: { ios: "cloud.rain.fill", android: "rainy", web: "rainy" },
  THUNDERSTORM: { ios: "cloud.bolt.rain.fill", android: "thunderstorm", web: "thunderstorm" },
  SNOW: { ios: "snowflake", android: "ac_unit", web: "ac_unit" }
};

/** 해가 없는 때(밤·여명·어스름·깊은 새벽)에 해·구름 낀 해 대신 쓰는 달 아이콘. 나머지 날씨는 낮과 같다 */
const NIGHT_ICON: Partial<Record<WeatherCondition, WeatherIconName>> = {
  CLEAR: { ios: "moon.stars.fill", android: "bedtime", web: "bedtime" },
  PARTLY_CLOUDY: { ios: "cloud.moon.fill", android: "partly_cloudy_night", web: "partly_cloudy_night" }
};

/** 날씨 아이콘. 해가 없는 때(isBright가 거짓)의 맑음·구름 많음은 달 아이콘이다 */
export function weatherIconFor(condition: WeatherCondition, isBright: boolean): WeatherIconName {
  return (!isBright && NIGHT_ICON[condition]) || WEATHER_ICON[condition];
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** '월' ~ '일' 한 글자 */
export function formatWeekday(date: Date): string {
  return WEEKDAYS[date.getDay()];
}

/** '12월 4일'. 월·일은 0을 붙이지 않는다 */
export function formatMonthDay(date: Date): string {
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/** 12시간제 시각. 자정은 'AM 12:00', 정오는 'PM 12:00'이고 시는 두 자리다('PM 02:10') */
export function formatClock(date: Date): { meridiem: "AM" | "PM"; time: string } {
  const hours = date.getHours();
  const hour12 = hours % 12 || 12;
  return {
    meridiem: hours < 12 ? "AM" : "PM",
    time: `${String(hour12).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
  };
}

/**
 * 표시할 기온('6°') 또는 null.
 * 서버가 기상청 값을 준 경우(source가 KMA)에만 보인다. 못 받았을 때 서버가 채워 보내는 더미 0.0(FALLBACK)과
 * 모르는 값(null·NaN)으로는 가짜 '0°'를 만들지 않는다. 시험판에서 날씨를 골랐으면(overridden) 실제 기온과 맞지 않아 숨긴다.
 */
export function formatTemperature(weather: Pick<WeatherSnapshot, "source" | "temperatureC"> | null, overridden = false): string | null {
  if (overridden || !weather) return null;
  if (weather.source.trim().toUpperCase() !== "KMA") return null;
  const value = weather.temperatureC;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  // -0.4 같은 값이 '-0°'로 보이지 않게 한다
  return `${rounded === 0 ? 0 : rounded}°`;
}

/** 화면 읽기 이름. 예: '12월 4일 목요일, PM 02:10, 구름 많음, 6도' */
export function envAccessibilityLabel(date: Date, weatherLabel: string, temperature: string | null): string {
  const { meridiem, time } = formatClock(date);
  const spoken = temperature ? `, ${temperature.replace("°", "도")}` : "";
  return `${formatMonthDay(date)} ${formatWeekday(date)}요일, ${meridiem} ${time}, ${weatherLabel}${spoken}`;
}
