import { memo, useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { type WeatherCondition } from "@/lib/lobby3d/weather";
import { fontFamilyFor } from "@/theme/fonts";
import { HUD_MAX_FONT_SCALE } from "./hud-text";
import {
  WEATHER_LABEL,
  envAccessibilityLabel,
  formatClock,
  formatMonthDay,
  formatWeekday,
  weatherIconFor
} from "./lobby-env-format";

export { WEATHER_ICON, WEATHER_LABEL } from "./lobby-env-format";

// 로비 왼쪽 위(연속 칩 아래)에 3D 장면 위로 떠 있는 시각·날짜·날씨 표시. 판이나 테두리 없이 크림색 글자와 부드러운 그림자만 쓴다.
//   윗줄: 작은 AM/PM + 굵은 12시간제 시각 + 날씨 아이콘·기온   (가는 가로선)   아랫줄: M월 D일 + 요일 알약 + 날씨 이름
// 누를 수 없는 표시라 터치를 막지 않는다(pointerEvents none).
// 시각은 분이 바뀔 때만 다시 그린다: 다음 분 경계까지 setTimeout 하나만 걸고, 앱이 뒤로 가거나(background) 로비가 멈추거나(paused)
// 언마운트되면 타이머를 걷어 움직임(프레임 부하)이 0이 된다. 시험판에서 시각·달을 골랐으면(fixedDate) 그 시각을 그대로 보이고 타이머를 걸지 않는다.
// 글 만들기(표기·기온 규칙·아이콘 고르기)는 lobby-env-format.ts에 있다.

type SymbolName = ComponentProps<typeof SymbolView>["name"];

/** 장면 위에서 또렷하도록 크림 글자 + 갈색 그림자(밝은 아침·눈부터 깊은 밤까지) */
const CREAM = "#FFF6E6";
const INK = "#2B1810";
const SHADOW = "rgba(43,24,16,0.62)";
const MINUTE_MS = 60_000;
/** 분 경계보다 살짝 늦게 깨워 같은 분을 다시 읽는 일을 막는다(ms) */
const BOUNDARY_SLACK_MS = 30;

const TIME_ROW_HEIGHT = 36;
const RULE_GAP = 3;
const DATE_ROW_HEIGHT = 24;
/** HUD 전체 높이(윗줄 + 가는 선과 위아래 간격 + 아랫줄). 아래 장바구니 칩 자리를 잡는 데 쓴다 */
export const ENV_PILL_HEIGHT = TIME_ROW_HEIGHT + RULE_GAP * 2 + 2 + DATE_ROW_HEIGHT;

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
  /** 표시할 기온('6°'). 모르거나 시험 날씨면 null이라 아이콘만 보인다(formatTemperature) */
  temperature?: string | null;
  /** 해가 떠 있는 때인지(아침·한낮·골든아워·석양). 거짓이면 맑음·구름 많음이 달 아이콘이다 */
  isBright?: boolean;
  /** 시험판에서 고른 시각(있으면 그대로 보이고 타이머를 걸지 않는다) */
  fixedDate?: Date | null;
  /** 로비가 멈춘 동안(시트·다른 화면 위)은 타이머를 걷는다 */
  paused?: boolean;
}

function LobbyEnvPill({ condition, temperature = null, isBright = true, fixedDate = null, paused = false }: LobbyEnvPillProps) {
  const now = useMinuteClock(!fixedDate && !paused);
  const date = fixedDate ?? now;
  const { meridiem, time } = formatClock(date);
  const weatherText = WEATHER_LABEL[condition];
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={envAccessibilityLabel(date, weatherText, temperature)}
      style={styles.root}
      testID="lobby-env-pill"
    >
      <View style={styles.timeRow}>
        <View style={styles.clock}>
          <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.meridiem} numberOfLines={1} testID="lobby-env-pill-meridiem">
            {meridiem}
          </Text>
          <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.time} numberOfLines={1} testID="lobby-env-pill-time">
            {time}
          </Text>
        </View>
        <View style={styles.weatherNow}>
          <View style={styles.iconShadow}>
            <SymbolView name={weatherIconFor(condition, isBright) as SymbolName} size={20} weight="bold" tintColor={CREAM} />
          </View>
          {temperature ? (
            <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.temperature} numberOfLines={1} testID="lobby-env-pill-temperature">
              {temperature}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.rule} testID="lobby-env-pill-rule" />
      <View style={styles.dateRow}>
        <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.date} numberOfLines={1} testID="lobby-env-pill-date">
          {formatMonthDay(date)}
        </Text>
        <View style={styles.weekdayPill}>
          <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.weekday} numberOfLines={1} testID="lobby-env-pill-weekday">
            {formatWeekday(date)}
          </Text>
        </View>
        <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.weather} numberOfLines={1} testID="lobby-env-pill-weather">
          {weatherText}
        </Text>
      </View>
    </View>
  );
}

export default memo(LobbyEnvPill);

const textShadow = {
  textShadowColor: SHADOW,
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 5
} as const;

const styles = StyleSheet.create({
  root: { alignSelf: "flex-start", flexShrink: 1, minWidth: 132 },
  timeRow: { height: TIME_ROW_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  clock: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  meridiem: { fontSize: 15, lineHeight: 20, fontFamily: fontFamilyFor("700"), color: CREAM, ...textShadow },
  time: { fontSize: 30, lineHeight: 36, fontFamily: fontFamilyFor("800"), color: CREAM, fontVariant: ["tabular-nums"], ...textShadow },
  weatherNow: { flexDirection: "row", alignItems: "center", gap: 4 },
  // 아이콘은 글자 그림자를 못 받아 같은 결의 그림자를 감싼 판에 준다(Android는 elevation이 판 모양을 그려 쓰지 않는다)
  iconShadow: { shadowColor: INK, shadowOpacity: 0.55, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  temperature: { fontSize: 18, lineHeight: 24, fontFamily: fontFamilyFor("800"), color: CREAM, fontVariant: ["tabular-nums"], ...textShadow },
  rule: {
    height: 2,
    borderRadius: 1,
    marginVertical: RULE_GAP,
    alignSelf: "stretch",
    backgroundColor: CREAM,
    shadowColor: INK,
    shadowOpacity: 0.5,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 }
  },
  dateRow: { height: DATE_ROW_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  date: { fontSize: 15, lineHeight: 20, fontFamily: fontFamilyFor("700"), color: CREAM, ...textShadow },
  weekdayPill: {
    minWidth: 26,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CREAM,
    shadowColor: INK,
    shadowOpacity: 0.35,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 }
  },
  weekday: { fontSize: 13, lineHeight: 17, fontFamily: fontFamilyFor("800"), color: INK },
  weather: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: fontFamilyFor("700"), color: CREAM, ...textShadow }
});
