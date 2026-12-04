import { memo, useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { type WeatherCondition } from "@/lib/lobby3d/weather";
import { fontFamilyFor } from "@/theme/fonts";
import { HUD_MAX_FONT_SCALE } from "./hud-text";

// 로비 왼쪽 위(연속 칩 아래)의 일자·시각·날씨 한 줄 칩. 예: '12.4 (금) · 19:18 · 눈'.
// 룹 잔액 알약과 같은 크림 판·진갈색 테두리다. 누를 수 없는 표시라 터치를 막지 않는다(pointerEvents none).
// 시각은 분이 바뀔 때만 다시 그린다: 다음 분 경계까지 setTimeout 하나만 걸고, 앱이 뒤로 가거나(background) 로비가 멈추거나(paused)
// 언마운트되면 타이머를 걷어 움직임(프레임 부하)이 0이 된다. 시험판에서 시각·달을 골랐으면(fixedDate) 그 시각을 그대로 보이고 타이머를 걸지 않는다.

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const LINE = "#3D1B0F";
const INK = "#2B1810";
const MINUTE_MS = 60_000;
/** 분 경계보다 살짝 늦게 깨워 같은 분을 다시 읽는 일을 막는다(ms) */
const BOUNDARY_SLACK_MS = 30;

export const ENV_PILL_HEIGHT = 28;

export const WEATHER_LABEL: Record<WeatherCondition, string> = {
  CLEAR: "맑음",
  PARTLY_CLOUDY: "구름 조금",
  OVERCAST: "흐림",
  FOG: "안개",
  RAIN: "비",
  THUNDERSTORM: "뇌우",
  SNOW: "눈"
};

export const WEATHER_ICON: Record<WeatherCondition, { ios: string; android: string; web: string }> = {
  CLEAR: { ios: "sun.max.fill", android: "wb_sunny", web: "wb_sunny" },
  PARTLY_CLOUDY: { ios: "cloud.sun.fill", android: "partly_cloudy_day", web: "partly_cloudy_day" },
  OVERCAST: { ios: "cloud.fill", android: "cloud", web: "cloud" },
  FOG: { ios: "cloud.fog.fill", android: "foggy", web: "foggy" },
  RAIN: { ios: "cloud.rain.fill", android: "rainy", web: "rainy" },
  THUNDERSTORM: { ios: "cloud.bolt.rain.fill", android: "thunderstorm", web: "thunderstorm" },
  SNOW: { ios: "snowflake", android: "ac_unit", web: "ac_unit" }
};

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** '12.4 (금)'. 월·일은 0을 붙이지 않는다 */
export function formatEnvDate(date: Date, withWeekday = true): string {
  const base = `${date.getMonth() + 1}.${date.getDate()}`;
  return withWeekday ? `${base} (${WEEKDAYS[date.getDay()]})` : base;
}

/** '19:18'(24시간, 두 자리) */
export function formatEnvTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** 다음 분 경계까지 남은 시간(ms). 정각이면 한 분 */
export function msUntilNextMinute(now: Date): number {
  const into = now.getSeconds() * 1000 + now.getMilliseconds();
  return MINUTE_MS - into + BOUNDARY_SLACK_MS;
}

/**
 * 분 단위 시계. active가 아니면(시각 고정·로비 멈춤) 타이머를 걸지 않는다.
 * 앱이 뒤로 가면 타이머를 걷고, 앞으로 돌아오면 시각을 다시 읽고 다음 분 경계에 맞춰 다시 건다.
 */
export function useMinuteClock(active: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const arm = () => {
      stop();
      timer = setTimeout(() => {
        setNow(new Date());
        arm();
      }, msUntilNextMinute(new Date()));
    };
    setNow(new Date());
    if (AppState.currentState !== "background") arm();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setNow(new Date());
        arm();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [active]);
  return now;
}

interface LobbyEnvPillProps {
  condition: WeatherCondition;
  /** 시험판에서 고른 시각(있으면 그대로 보이고 타이머를 걸지 않는다) */
  fixedDate?: Date | null;
  /** 로비가 멈춘 동안(시트·다른 화면 위)은 타이머를 걷는다 */
  paused?: boolean;
}

function LobbyEnvPill({ condition, fixedDate = null, paused = false }: LobbyEnvPillProps) {
  const now = useMinuteClock(!fixedDate && !paused);
  const date = fixedDate ?? now;
  const dateText = formatEnvDate(date, !fixedDate);
  const timeText = formatEnvTime(date);
  const weatherText = WEATHER_LABEL[condition];
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={`${dateText}, ${timeText}, 날씨 ${weatherText}`}
      style={styles.pill}
      testID="lobby-env-pill"
    >
      <SymbolView name={WEATHER_ICON[condition] as SymbolName} size={14} weight="bold" tintColor={INK} />
      <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.text} numberOfLines={1} testID="lobby-env-pill-text">
        {`${dateText} · ${timeText} · ${weatherText}`}
      </Text>
    </View>
  );
}

export default memo(LobbyEnvPill);

const styles = StyleSheet.create({
  pill: {
    alignSelf: "flex-start",
    flexShrink: 1,
    height: ENV_PILL_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    borderRadius: ENV_PILL_HEIGHT / 2,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "rgba(255,243,220,0.92)"
  },
  text: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: INK }
});
