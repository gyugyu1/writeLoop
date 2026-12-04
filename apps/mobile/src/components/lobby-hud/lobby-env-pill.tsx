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

// 로비 맨 윗줄 연속 칩 바로 오른쪽에 3D 장면 위로 떠 있는 시각·날짜·날씨 표시. 판이나 테두리 없이 크림색 글자와 부드러운 그림자만 쓴다.
// 칩 옆 좁은 자리(폭 ENV_PILL_WIDTH)에 맞춰 세 줄로 쌓는다.
//   윗줄: 작은 AM/PM + 굵은 12시간제 시각   (가는 가로선)   가운데: M월 D일 + 요일 알약   아랫줄: 날씨 아이콘 + 기온 + 날씨 이름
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

const TIME_ROW_HEIGHT = 28;
const RULE_GAP = 2;
const DATE_ROW_HEIGHT = 17;
const WEATHER_ROW_HEIGHT = 17;
/** HUD 전체 높이(시각 줄 + 가는 선과 위아래 간격 + 날짜 줄 + 날씨 줄). 연속 칩 몸체(70)와 거의 같아 칩 옆에 나란히 선다 */
export const ENV_PILL_HEIGHT = TIME_ROW_HEIGHT + RULE_GAP * 2 + 2 + DATE_ROW_HEIGHT + WEATHER_ROW_HEIGHT;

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
        <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.meridiem} numberOfLines={1} testID="lobby-env-pill-meridiem">
          {meridiem}
        </Text>
        <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.time} numberOfLines={1} testID="lobby-env-pill-time">
          {time}
        </Text>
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
      </View>
      <View style={styles.weatherRow}>
        <View style={styles.iconShadow}>
          <SymbolView name={weatherIconFor(condition, isBright) as SymbolName} size={14} weight="bold" tintColor={CREAM} />
        </View>
        {temperature ? (
          <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.temperature} numberOfLines={1} testID="lobby-env-pill-temperature">
            {temperature}
          </Text>
        ) : null}
        <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.weather} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} testID="lobby-env-pill-weather">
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
  // 폭은 바깥 자리(칩 옆 ENV_PILL_WIDTH)가 정한다. 줄마다 왼쪽에 맞춘다
  root: { alignSelf: "stretch" },
  timeRow: { height: TIME_ROW_HEIGHT, flexDirection: "row", alignItems: "baseline", gap: 3 },
  meridiem: { fontSize: 10, lineHeight: 14, fontFamily: fontFamilyFor("700"), color: CREAM, ...textShadow },
  time: { fontSize: 22, lineHeight: 28, fontFamily: fontFamilyFor("800"), color: CREAM, fontVariant: ["tabular-nums"], ...textShadow },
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
  dateRow: { height: DATE_ROW_HEIGHT, flexDirection: "row", alignItems: "center", gap: 4 },
  date: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: CREAM, ...textShadow },
  weekdayPill: {
    minWidth: 20,
    height: 17,
    paddingHorizontal: 5,
    borderRadius: 8.5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CREAM,
    shadowColor: INK,
    shadowOpacity: 0.35,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 }
  },
  weekday: { fontSize: 11, lineHeight: 14, fontFamily: fontFamilyFor("800"), color: INK },
  weatherRow: { height: WEATHER_ROW_HEIGHT, flexDirection: "row", alignItems: "center", gap: 3 },
  // 아이콘은 글자 그림자를 못 받아 같은 결의 그림자를 감싼 판에 준다(Android는 elevation이 판 모양을 그려 쓰지 않는다)
  iconShadow: { shadowColor: INK, shadowOpacity: 0.55, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  temperature: { fontSize: 13, lineHeight: 16, fontFamily: fontFamilyFor("800"), color: CREAM, fontVariant: ["tabular-nums"], ...textShadow },
  // 이름이 길고 기온이 두 자리 음수여도 줄바꿈 없이 자리 안에서 조금 줄여 맞춘다
  weather: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: CREAM, ...textShadow }
});
