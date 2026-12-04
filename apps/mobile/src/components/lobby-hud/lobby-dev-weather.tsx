import { memo, useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WEATHER_CONDITIONS, type WeatherCondition } from "@/lib/lobby3d/weather";
import { fontFamilyFor } from "@/theme/fonts";
import { HUD_MAX_FONT_SCALE } from "./hud-text";
import { WEATHER_LABEL } from "./lobby-env-format";

// 개발 기간 전용 날씨 바로 조절. 시각·날짜·날씨 표시(LobbyEnvPill) 오른쪽 위의 '날씨 ▾' 버튼을 누르면 아래로 칩 목록이 펼쳐진다
// ('실시간' + 지원하는 모든 날씨). 하나를 고르면 날씨 오버라이드(weatherOverride)가 바뀌고 바로 닫힌다.
// 릴리스 빌드(__DEV__=false)에서는 아무것도 더하지 않고 칩(children)만 그대로 그린다.
// 상태는 열림 여부 하나뿐이고 타이머·애니메이션은 없다. 칩 자리가 사라지면(HUD 숨김) 이 컴포넌트도 사라져 열림이 풀린다.

const LINE = "#3D1B0F";
const INK = "#2B1810";
const DEV_BG = "rgba(255,243,220,0.92)";
const DEV_ON = "#FFD27A";
const DEV_BUTTON_HEIGHT = 28;

interface LobbyDevWeatherProps {
  /** 지금 고른 날씨. null이면 서울 실시간 */
  weatherOverride: WeatherCondition | null;
  onSelect: (condition: WeatherCondition | null) => void;
  /** 로비가 멈춘 동안(시트·다른 화면 위)은 열려 있던 목록을 닫는다 */
  paused?: boolean;
  /** 시각·날짜·날씨 표시. 늘 그대로 그린다 */
  children: ReactNode;
}

const CHOICES = [null, ...WEATHER_CONDITIONS] as const;

function LobbyDevWeather({ weatherOverride, onSelect, paused = false, children }: LobbyDevWeatherProps) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (paused) setOpen(false);
  }, [paused]);

  if (!__DEV__) return <>{children}</>;

  return (
    <View pointerEvents="box-none" testID="lobby-dev-weather">
      <View pointerEvents="box-none" style={styles.row}>
        {children}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="날씨 시험 열기"
          accessibilityState={{ expanded: open }}
          hitSlop={6}
          style={[styles.toggle, open && styles.toggleOpen]}
          onPress={() => setOpen((value) => !value)}
          testID="lobby-dev-weather-toggle"
        >
          <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.toggleText} numberOfLines={1}>
            {open ? "날씨 ▴" : "날씨 ▾"}
          </Text>
        </Pressable>
      </View>
      {open ? (
        <View style={styles.list} testID="lobby-dev-weather-list">
          {CHOICES.map((condition) => {
            const on = weatherOverride === condition;
            const label = condition ? WEATHER_LABEL[condition] : "실시간";
            return (
              <Pressable
                key={condition ?? "live"}
                accessibilityRole="button"
                accessibilityLabel={`날씨 시험 ${label}`}
                accessibilityState={{ selected: on }}
                hitSlop={3}
                style={[styles.choice, on && styles.choiceOn]}
                onPress={() => {
                  onSelect(condition);
                  setOpen(false);
                }}
                testID={`lobby-dev-weather-${condition ?? "LIVE"}`}
              >
                <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.choiceText} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export default memo(LobbyDevWeather);

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  toggle: {
    height: DEV_BUTTON_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: 9,
    borderRadius: DEV_BUTTON_HEIGHT / 2,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: LINE,
    backgroundColor: DEV_BG
  },
  toggleOpen: { backgroundColor: DEV_ON },
  toggleText: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: INK },
  list: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 6 },
  choice: {
    height: 26,
    justifyContent: "center",
    paddingHorizontal: 9,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: DEV_BG
  },
  choiceOn: { backgroundColor: DEV_ON },
  choiceText: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: INK }
});
