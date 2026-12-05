import { memo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import SimpleSlider from "@/components/lobby3d/simple-slider";
import { DAY_PHASE_LABEL } from "@/components/lobby3d/screen/constants";
import { DAY_PHASES, phasePresetHours, type DayPhase } from "@/lib/lobby3d/daylight";
import { formatClockHM, stepClockHours } from "@/lib/lobby3d/dev-clock";
import { type ClockOverride } from "@/lib/lobby3d/use-lobby-clock";
import { fontFamilyFor } from "@/theme/fonts";
import { HUD_MAX_FONT_SCALE } from "./hud-text";

// 개발 기간 전용 시각 바로 조절 패널. 날씨 바로 조절(LobbyDevWeather)의 칩 목록이 열려 있는 동안 연속 칩 밑 왼쪽에 함께 펼쳐진다.
// 지금 적용된 시각·시간대·달을 보이고, '실시간' 복원 / -1시간·-15분·+15분·+1시간 / 0~24시 막대 / 8단계 시간대 칩으로 시각을 고른다.
// 고른 값은 시각 오버라이드(ClockOverride)로 올라가 상단 HUD 시각·낮/밤 아이콘, 마을 조명·하늘, 방 창밖 하늘, 낮/밤 BGM이 한꺼번에 따라간다.
// 달은 지금 보이는 달을 그대로 쓴다. 단추를 눌러도 패널은 닫지 않는다(눈으로 바로 비교). 릴리스 빌드(__DEV__=false)에서는 아무것도 그리지 않는다.

const LINE = "#3D1B0F";
const INK = "#2B1810";
const DEV_BG = "rgba(255,243,220,0.92)";
const DEV_ON = "#FFD27A";
/** 패널이 화면 높이에서 차지하는 가장 큰 몫(넘으면 안에서 스크롤) */
const PANEL_MAX_HEIGHT_RATIO = 0.55;
const TIME_STEPS = [
  { key: "minus-hour", label: "-1시간", minutes: -60 },
  { key: "minus-quarter", label: "-15분", minutes: -15 },
  { key: "plus-quarter", label: "+15분", minutes: 15 },
  { key: "plus-hour", label: "+1시간", minutes: 60 }
] as const;

interface LobbyDevTimePanelProps {
  /** 지금 고른 시각 오버라이드. null이면 폰의 지금 시각 */
  clockOverride: ClockOverride | null;
  /** 지금 보이는 시각(0~24시, 15분 단위)·달(1~12)·시간대·해 */
  shownHours: number;
  shownMonth: number;
  phase: DayPhase;
  year: number;
  /** 고른 시각. null이면 실시간으로 돌아간다 */
  onChange: (override: ClockOverride | null) => void;
  /** 패널 폭(연속 칩 폭에 맞춘다) */
  width: number;
}

function LobbyDevTimePanel({ clockOverride, shownHours, shownMonth, phase, year, onChange, width }: LobbyDevTimePanelProps) {
  const { height: screenHeight } = useWindowDimensions();
  if (!__DEV__) return null;
  const setHours = (hours: number) => onChange({ hours, month: shownMonth });
  const live = clockOverride === null;
  return (
    <View
      style={[styles.panel, { width, maxHeight: Math.round(screenHeight * PANEL_MAX_HEIGHT_RATIO) }]}
      testID="lobby-dev-time"
    >
      <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.label} numberOfLines={1} testID="lobby-dev-time-label">
            {`${formatClockHM(shownHours)} · ${DAY_PHASE_LABEL[phase]} · ${shownMonth}월${live ? " (지금)" : ""}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="시각 시험 실시간"
            accessibilityState={{ selected: live }}
            hitSlop={3}
            style={[styles.choice, live && styles.choiceOn]}
            onPress={() => onChange(null)}
            testID="lobby-dev-time-LIVE"
          >
            <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.choiceText} numberOfLines={1}>
              실시간
            </Text>
          </Pressable>
        </View>
        <View style={styles.steps}>
          {TIME_STEPS.map((step) => (
            <Pressable
              key={step.key}
              accessibilityRole="button"
              accessibilityLabel={`시각 시험 ${step.label}`}
              hitSlop={3}
              style={[styles.choice, styles.stepChoice]}
              onPress={() => setHours(stepClockHours(shownHours, step.minutes))}
              testID={`lobby-dev-time-${step.key}`}
            >
              <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.choiceText} numberOfLines={1}>
                {step.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <SimpleSlider
          label="시각 시험 시각"
          value={shownHours}
          min={0}
          max={24}
          step={0.25}
          onChange={setHours}
          valueText={formatClockHM(shownHours)}
          testID="lobby-dev-time-slider"
        />
        <View style={styles.phases}>
          {DAY_PHASES.map((item) => {
            const on = phase === item;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityLabel={`시각 시험 시간대 ${DAY_PHASE_LABEL[item]}`}
                accessibilityState={{ selected: on }}
                hitSlop={3}
                style={[styles.choice, on && styles.choiceOn]}
                onPress={() => setHours(phasePresetHours(item, shownMonth, year))}
                testID={`lobby-dev-time-phase-${item}`}
              >
                <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.choiceText} numberOfLines={1}>
                  {DAY_PHASE_LABEL[item]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

export default memo(LobbyDevTimePanel);

const styles = StyleSheet.create({
  panel: {
    borderRadius: 14,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: LINE,
    backgroundColor: DEV_BG,
    padding: 8
  },
  content: { gap: 6 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  label: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: INK },
  steps: { flexDirection: "row", gap: 4 },
  phases: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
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
  stepChoice: { flex: 1, alignItems: "center", paddingHorizontal: 2 },
  choiceText: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: INK }
});
