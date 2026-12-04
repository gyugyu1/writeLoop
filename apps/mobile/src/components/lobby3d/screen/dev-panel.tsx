import { Pressable, Text, View } from "react-native";
import { type ToonSettings } from "@/components/lobby3d/lobby3d-canvas";
import SimpleSlider from "@/components/lobby3d/simple-slider";
import { LobbySim, type LobbyArea } from "@/lib/lobby3d/engine";
import { SHOP_SLOTS, setShopSlotVacant, shopVacancy } from "@/lib/lobby3d/shop";
import { CLOTHING_PRODUCTS, clothingDisplayed, setClothingDisplayed } from "@/lib/lobby3d/clothing-stock";
import { EXTRA_WEAR_SLOTS, WEAR_SLOTS, type WearLook, type WearState } from "@/lib/lobby3d/wear";
import type { WardrobeSlot } from "@/lib/types";
import { DAY_PHASES, daylightAt, phasePresetHours } from "@/lib/lobby3d/daylight";
import { WEATHER_CONDITIONS, type WeatherCondition } from "@/lib/lobby3d/weather";
import { useVillageWeather } from "@/lib/lobby3d/use-village-weather";
import { requestLightningFlash } from "@/lib/lobby3d/weather-events";
import { type ClockOverride } from "@/lib/lobby3d/use-lobby-clock";
import type { Dispatch, SetStateAction } from "react";
import { styles } from "./styles";
import { TEST_ACTIONS, ACTION_LABELS, DEV_AREAS, AREA_LABELS, DAY_PHASE_LABEL, WEATHER_LABEL, DEV_TEMPERATURES, SURFACE_LABEL } from "./constants";
import { clockText } from "./utils";

interface DevPanelProps {
  sim: LobbySim;
  syncView: () => void;
  petShown: boolean;
  setPetShown: Dispatch<SetStateAction<boolean>>;
  area: LobbyArea;
  switchArea: (next: LobbyArea) => void;
  clothingDisplayedNow: ReturnType<typeof clothingDisplayed>;
  shopVacant: ReturnType<typeof shopVacancy>;
  wear: WearState;
  testLook: WearLook;
  toggleTestSlot: (slot: WardrobeSlot) => void;
  cycleTestSlot: (slot: WardrobeSlot) => void;
  speed: number;
  setSpeed: Dispatch<SetStateAction<number>>;
  turn: number;
  setTurn: Dispatch<SetStateAction<number>>;
  toon: ToonSettings;
  setToon: Dispatch<SetStateAction<ToonSettings>>;
  shownHours: number;
  shownMonth: number;
  clock: Date;
  clockOverride: ClockOverride | null;
  setClockOverride: Dispatch<SetStateAction<ClockOverride | null>>;
  daylight: ReturnType<typeof daylightAt>;
  weatherOverride: WeatherCondition | null;
  setWeatherOverride: Dispatch<SetStateAction<WeatherCondition | null>>;
  /** 시험판 기온(°C). null이면 서울 실시간 기온. 없을 수 있다(옛 호출). */
  temperatureOverride?: number | null;
  setTemperatureOverride?: Dispatch<SetStateAction<number | null>>;
  liveWeather: ReturnType<typeof useVillageWeather>;
  forceRainbow: boolean;
  setForceRainbow: Dispatch<SetStateAction<boolean>>;
  forceMeteors: boolean;
  setForceMeteors: Dispatch<SetStateAction<boolean>>;
  setMeteorRequest: Dispatch<SetStateAction<number>>;
}

/** 개발 화면의 시험판(동작·구역·진열·착용·속도·명암·시각·날씨 시험 단추). */
export function DevPanel({
  sim,
  syncView,
  petShown,
  setPetShown,
  area,
  switchArea,
  clothingDisplayedNow,
  shopVacant,
  wear,
  testLook,
  toggleTestSlot,
  cycleTestSlot,
  speed,
  setSpeed,
  turn,
  setTurn,
  toon,
  setToon,
  shownHours,
  shownMonth,
  clock,
  clockOverride,
  setClockOverride,
  daylight,
  weatherOverride,
  setWeatherOverride,
  temperatureOverride = null,
  setTemperatureOverride,
  liveWeather,
  forceRainbow,
  setForceRainbow,
  forceMeteors,
  setForceMeteors,
  setMeteorRequest
}: DevPanelProps) {
  return (
          <View style={styles.panel}>
            <View style={styles.actionGrid}>
              {TEST_ACTIONS.map((type) => (
                <Pressable
                  key={type}
                  accessibilityRole="button"
                  style={styles.actionButton}
                  onPress={() => {
                    sim.playAction(type);
                    syncView();
                  }}
                >
                  <Text style={styles.actionText}>{ACTION_LABELS[type]}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>라룹이 펫</Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="라룹이 펫 보이기"
                accessibilityState={{ selected: petShown }}
                style={[styles.stepButton, petShown && styles.stepButtonOn]}
                onPress={() => setPetShown((shown) => !shown)}
              >
                <Text style={[styles.stepText, petShown && styles.stepTextOn]}>{petShown ? "보임" : "숨김"}</Text>
              </Pressable>
            </View>
            <Text style={styles.panelLabel}>구역</Text>
            <View style={styles.row}>
              {DEV_AREAS.map((next) => (
                <Pressable
                  key={next}
                  accessibilityRole="button"
                  accessibilityState={{ selected: area === next }}
                  style={[styles.stepButton, area === next && styles.stepButtonOn]}
                  onPress={() => switchArea(next)}
                >
                  <Text style={[styles.stepText, area === next && styles.stepTextOn]}>{AREA_LABELS[next]}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>옷집 진열 시험</Text>
            <View style={[styles.row, styles.rowWrap]}>
              {CLOTHING_PRODUCTS.map((product) => {
                const on = clothingDisplayedNow[product.id] === true;
                return (
                  <Pressable
                    key={product.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${product.name} 진열`}
                    accessibilityState={{ selected: on }}
                    style={[styles.stepButton, on && styles.stepButtonOn]}
                    onPress={() => setClothingDisplayed(product.id, !on)}
                  >
                    <Text style={[styles.stepText, on && styles.stepTextOn]}>
                      {product.floor}층 {product.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.panelLabel}>가구점 품절 시험</Text>
            <View style={[styles.row, styles.rowWrap]}>
              {SHOP_SLOTS.map((_, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`진열대 ${i + 1} 품절`}
                  accessibilityState={{ selected: shopVacant[i] === true }}
                  style={[styles.stepButton, shopVacant[i] && styles.stepButtonOn]}
                  onPress={() => setShopSlotVacant(i, !shopVacant[i])}
                >
                  <Text style={[styles.stepText, shopVacant[i] && styles.stepTextOn]}>{i + 1} 품절</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>착용 시험</Text>
            <View style={[styles.row, styles.rowWrap]}>
              {WEAR_SLOTS.map(({ slot, label }) => (
                <Pressable
                  key={slot}
                  accessibilityRole="button"
                  accessibilityState={{ selected: wear[slot] }}
                  style={[styles.stepButton, wear[slot] && styles.stepButtonOn]}
                  onPress={() => toggleTestSlot(slot)}
                >
                  <Text style={[styles.stepText, wear[slot] && styles.stepTextOn]}>{label}</Text>
                </Pressable>
              ))}
              {EXTRA_WEAR_SLOTS.map(({ slot, label }) => (
                <Pressable
                  key={slot}
                  accessibilityRole="button"
                  accessibilityState={{ selected: testLook[slot] !== null }}
                  style={[styles.stepButton, testLook[slot] !== null && styles.stepButtonOn]}
                  onPress={() => toggleTestSlot(slot)}
                >
                  <Text style={[styles.stepText, testLook[slot] !== null && styles.stepTextOn]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>착용 바꾸기</Text>
            <View style={[styles.row, styles.rowWrap]}>
              {[...WEAR_SLOTS, ...EXTRA_WEAR_SLOTS].map(({ slot, label }) => (
                <Pressable key={slot} accessibilityRole="button" style={styles.stepButton} onPress={() => cycleTestSlot(slot)}>
                  <Text style={styles.stepText}>{label} 바꾸기</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>걷는 속도 {speed.toFixed(1)}</Text>
            <SimpleSlider label="걷는 속도" value={speed} min={1.4} max={4} step={0.1} onChange={setSpeed} valueText={speed.toFixed(1)} />
            <Text style={styles.panelLabel}>돌아서는 빠르기 {turn.toFixed(1)}</Text>
            <SimpleSlider label="돌아서는 빠르기" value={turn} min={3} max={20} step={0.5} onChange={setTurn} valueText={turn.toFixed(1)} />
            <Text style={styles.panelLabel}>명암 단계</Text>
            <View style={styles.row}>
              {([2, 3] as const).map((steps) => (
                <Pressable
                  key={steps}
                  accessibilityRole="button"
                  accessibilityState={{ selected: toon.steps === steps }}
                  style={[styles.stepButton, toon.steps === steps && styles.stepButtonOn]}
                  onPress={() => setToon((t) => ({ ...t, steps }))}
                >
                  <Text style={[styles.stepText, toon.steps === steps && styles.stepTextOn]}>{steps}단</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.panelLabel}>외곽선 굵기 {toon.outline.toFixed(1)}배</Text>
            <SimpleSlider
              label="외곽선 굵기"
              value={toon.outline}
              min={0.5}
              max={2.5}
              step={0.1}
              onChange={(outline) => setToon((t) => ({ ...t, outline }))}
              valueText={`${toon.outline.toFixed(1)}배`}
            />
            <Text style={styles.panelLabel}>
              시각 {clockText(shownHours)}
              {clockOverride ? "" : " (지금)"} · {DAY_PHASE_LABEL[daylight.phase]}
            </Text>
            <View style={[styles.row, styles.rowWrap]}>
              {DAY_PHASES.map((phase) => {
                const on = daylight.phase === phase;
                return (
                  <Pressable
                    key={phase}
                    testID={`lobby3d-dev-phase-${phase}`}
                    accessibilityRole="button"
                    accessibilityLabel={`시간대 ${DAY_PHASE_LABEL[phase]}`}
                    accessibilityState={{ selected: on }}
                    style={[styles.stepButton, on && styles.stepButtonOn]}
                    onPress={() => setClockOverride({ hours: phasePresetHours(phase, shownMonth, clock.getFullYear()), month: shownMonth })}
                  >
                    <Text style={[styles.stepText, on && styles.stepTextOn]}>{DAY_PHASE_LABEL[phase]}</Text>
                  </Pressable>
                );
              })}
            </View>
            <SimpleSlider
              label="시각"
              value={shownHours}
              min={0}
              max={24}
              step={0.25}
              onChange={(hours) => setClockOverride({ hours, month: shownMonth })}
              valueText={clockText(shownHours)}
            />
            <Text style={styles.panelLabel}>달 {shownMonth}월</Text>
            <SimpleSlider
              label="달"
              value={shownMonth}
              min={1}
              max={12}
              step={1}
              onChange={(month) => setClockOverride({ hours: shownHours, month })}
              valueText={`${shownMonth}월`}
            />
            <Pressable
              accessibilityRole="button"
              style={[styles.stepButton, styles.clockButton]}
              onPress={() => setClockOverride(null)}
            >
              <Text style={styles.stepText}>지금 시각으로</Text>
            </Pressable>
            <Text style={styles.panelLabel}>
              날씨 {weatherOverride ?? `서울 실시간 ${liveWeather.condition}`}
              {liveWeather.temperatureC !== null ? ` · ${liveWeather.temperatureC}°C` : ""}
              {liveWeather.source.toLowerCase() === "fallback" ? " (못 받음)" : liveWeather.stale ? " (오래됨)" : ""}
            </Text>
            <View style={[styles.row, styles.rowWrap]}>
              {([null, ...WEATHER_CONDITIONS] as const).map((condition) => {
                const on = weatherOverride === condition;
                return (
                  <Pressable
                    key={condition ?? "live"}
                    accessibilityRole="button"
                    accessibilityLabel={`날씨 ${condition ?? "실시간"}`}
                    accessibilityState={{ selected: on }}
                    style={[styles.stepButton, on && styles.stepButtonOn]}
                    onPress={() => setWeatherOverride(condition)}
                  >
                    <Text style={[styles.stepText, on && styles.stepTextOn]}>{condition ? WEATHER_LABEL[condition] : "실시간"}</Text>
                  </Pressable>
                );
              })}
            </View>
            {setTemperatureOverride ? (
              <>
                <Text style={styles.panelLabel}>
                  기온 {temperatureOverride !== null ? `${temperatureOverride}°C (시험)` : "실시간"} · 바닥 {SURFACE_LABEL[daylight.surface.groundMood]}
                  {daylight.surface.isWet ? " · 젖음" : ""}
                </Text>
                <View style={[styles.row, styles.rowWrap]}>
                  {([null, ...DEV_TEMPERATURES] as const).map((temperature) => {
                    const on = temperatureOverride === temperature;
                    return (
                      <Pressable
                        key={temperature ?? "live"}
                        accessibilityRole="button"
                        accessibilityLabel={`기온 ${temperature === null ? "실시간" : `${temperature}도`}`}
                        accessibilityState={{ selected: on }}
                        style={[styles.stepButton, on && styles.stepButtonOn]}
                        onPress={() => setTemperatureOverride(temperature)}
                      >
                        <Text style={[styles.stepText, on && styles.stepTextOn]}>{temperature === null ? "실시간" : `${temperature}°`}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
            <Text style={styles.panelLabel}>특수 연출 시험</Text>
            <View style={[styles.row, styles.rowWrap]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: forceRainbow }}
                style={[styles.stepButton, forceRainbow && styles.stepButtonOn]}
                onPress={() => setForceRainbow((on) => !on)}
              >
                <Text style={[styles.stepText, forceRainbow && styles.stepTextOn]}>무지개</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: forceMeteors }}
                style={[styles.stepButton, forceMeteors && styles.stepButtonOn]}
                onPress={() => setForceMeteors((on) => !on)}
              >
                <Text style={[styles.stepText, forceMeteors && styles.stepTextOn]}>별똥별 계속</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.stepButton} onPress={() => setMeteorRequest((n) => n + 1)}>
                <Text style={styles.stepText}>별똥별 지금</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.stepButton} onPress={requestLightningFlash}>
                <Text style={styles.stepText}>번개 지금</Text>
              </Pressable>
            </View>
          </View>
  );
}
