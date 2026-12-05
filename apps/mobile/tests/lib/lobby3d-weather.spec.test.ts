// 마을 날씨 계산(weather.ts·daylight.ts의 날씨 합성·발소리 표면) 단위 테스트.
// 서울 실시간 날씨 응답 정규화, 7종 × 하루의 때 조명·안개·가로등, 특수 연출 켜짐 조건, 번개 섬광, 눈 발소리를 본다.
import { DAY_PHASES, ambienceAt, daylightAt, sunPosition, type Ambience, type DayPhase } from "@/lib/lobby3d/daylight";
import { footstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { villagePathIndex } from "@/lib/lobby3d/village-decor";
import { resolveVillageSurfaceState } from "@/lib/lobby3d/village-surface";
import {
  FALLBACK_WEATHER,
  LIGHTNING_SECONDS,
  WEATHER_CONDITIONS,
  applyWeatherToAmbience,
  blendWeatherLook,
  combinedFog,
  lampLevel,
  lampLevelAt,
  lightningEnvelope,
  nextLightningDelay,
  normalizeWeatherCondition,
  readWeatherSnapshot,
  weatherEffectsFor,
  weatherLookOf,
  type WeatherCondition
} from "@/lib/lobby3d/weather";

const at = (month: number, day: number, hours: number, minutes = 0) => new Date(2026, month - 1, day, hours, minutes);
const luminance = (hex: number) => 0.299 * ((hex >> 16) & 0xff) + 0.587 * ((hex >> 8) & 0xff) + 0.114 * (hex & 0xff);
const saturation = (hex: number) => {
  const c = [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
  return Math.max(...c) - Math.min(...c);
};

/** 하루의 때 8단계마다 대표 시각(3월 20일). */
const PHASE_TIMES: Record<DayPhase, Date> = {
  predawn: at(3, 20, 5, 40),
  dawn: at(3, 20, 6, 20),
  morning: at(3, 20, 7, 40),
  day: at(3, 20, 12, 30),
  golden_hour: at(3, 20, 17, 0),
  sunset: at(3, 20, 18, 10),
  dusk: at(3, 20, 18, 50),
  night: at(3, 20, 23, 0)
};
/** 겨울(12월 21일) 대표 시각. 남중이 낮아도 8단계가 모두 나온다. */
const WINTER_TIMES: Record<DayPhase, Date> = {
  predawn: at(12, 21, 6, 50),
  dawn: at(12, 21, 7, 40),
  morning: at(12, 21, 8, 45),
  day: at(12, 21, 12, 30),
  golden_hour: at(12, 21, 16, 10),
  sunset: at(12, 21, 17, 0),
  dusk: at(12, 21, 17, 45),
  night: at(12, 21, 21, 0)
};
const red = (hex: number) => (hex >> 16) & 0xff;
const green = (hex: number) => (hex >> 8) & 0xff;
const blue = (hex: number) => hex & 0xff;

describe("날씨 응답 정규화", () => {
  test("7종은 그대로, 대소문자·빈칸은 봐주고, 모르는 값·빈 값은 맑음", () => {
    for (const c of WEATHER_CONDITIONS) expect(normalizeWeatherCondition(c)).toBe(c);
    expect(normalizeWeatherCondition(" rain ")).toBe("RAIN");
    expect(normalizeWeatherCondition("HAIL")).toBe("CLEAR");
    expect(normalizeWeatherCondition(undefined)).toBe("CLEAR");
    expect(normalizeWeatherCondition(3)).toBe("CLEAR");
  });

  test("완전한 응답을 그대로 읽는다", () => {
    const snapshot = readWeatherSnapshot({
      condition: "THUNDERSTORM",
      city: "Seoul",
      temperatureC: 21.5,
      humidityPercent: 90,
      precipitationMm: 12,
      windSpeedMs: 6.1,
      recentRainEnded: false,
      observedAt: "2026-07-01T14:00:00+09:00",
      fetchedAt: "2026-07-01T14:05:00+09:00",
      stale: false,
      source: "kma",
      futureField: "무시"
    });
    expect(snapshot).toEqual({
      condition: "THUNDERSTORM",
      city: "Seoul",
      temperatureC: 21.5,
      humidityPercent: 90,
      precipitationMm: 12,
      windSpeedMs: 6.1,
      recentRainEnded: false,
      observedAt: "2026-07-01T14:00:00+09:00",
      fetchedAt: "2026-07-01T14:05:00+09:00",
      stale: false,
      source: "kma"
    });
  });

  test("옛 응답(필드 빠짐·모양 다름)은 기본값으로 채우고, 객체가 아니면 null", () => {
    expect(readWeatherSnapshot({ condition: "SLEET", temperatureC: "20", recentRainEnded: "yes" })).toEqual({
      ...FALLBACK_WEATHER,
      stale: false,
      source: "unknown"
    });
    expect(readWeatherSnapshot(null)).toBeNull();
    expect(readWeatherSnapshot("RAIN")).toBeNull();
    expect(readWeatherSnapshot([{ condition: "RAIN" }])).toBeNull();
  });
});

describe("7종 × 하루의 때 조명·하늘·안개", () => {
  test("맑음은 색감을 바꾸지 않고, 날씨를 주지 않은 daylightAt은 예전과 같다", () => {
    for (const date of Object.values(PHASE_TIMES)) {
      const base = ambienceAt(sunPosition(date));
      expect(applyWeatherToAmbience(base, "CLEAR")).toBe(base);
      expect(daylightAt(date).ambience).toEqual(base);
      expect(daylightAt(date).weather.condition).toBe("CLEAR");
    }
  });

  test.each(Object.entries(PHASE_TIMES) as [DayPhase, Date][])("%s: 모든 날씨의 값이 올바른 범위다", (phase, date) => {
    expect(daylightAt(date).phase).toBe(phase);
    for (const condition of WEATHER_CONDITIONS) {
      const d = daylightAt(date, { condition });
      const a: Ambience = d.ambience;
      for (const [key, value] of Object.entries(a)) {
        expect(Number.isFinite(value)).toBe(true);
        if (key.endsWith("Color") || key === "roomTint" || key.startsWith("sky")) expect(value).toBeGreaterThanOrEqual(0);
        if (key.endsWith("Color") || key === "roomTint" || key.startsWith("sky")) expect(value).toBeLessThanOrEqual(0xffffff);
        else expect(value).toBeGreaterThanOrEqual(0);
      }
      expect(d.ceilingLevel).toBeGreaterThanOrEqual(0);
      expect(d.ceilingLevel).toBeLessThanOrEqual(1);
      const look = d.weather.look;
      for (const value of Object.values(look)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  test.each(Object.entries(WINTER_TIMES) as [DayPhase, Date][])("겨울 %s: 그 때로 판정되고 모든 날씨의 값이 올바른 범위다", (phase, date) => {
    expect(daylightAt(date).phase).toBe(phase);
    for (const condition of WEATHER_CONDITIONS) {
      const d = daylightAt(date, { condition });
      for (const value of Object.values(d.ambience)) expect(Number.isFinite(value) && value >= 0).toBe(true);
      expect(d.ceilingLevel).toBeGreaterThanOrEqual(0);
      expect(d.ceilingLevel).toBeLessThanOrEqual(1);
    }
  });

  test("7종 × 8단계: 비·폭우·흐림은 맑음보다 해가 약하고, 별·하늘 띠·물안개 값이 0~1이다", () => {
    for (const phase of DAY_PHASES) {
      const clear = daylightAt(PHASE_TIMES[phase]).ambience;
      for (const condition of WEATHER_CONDITIONS) {
        const a = daylightAt(PHASE_TIMES[phase], { condition }).ambience;
        for (const value of [a.stars, a.mist, a.bandGlow]) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
        expect(a.bandGlow).toBeLessThanOrEqual(clear.bandGlow);
        if (condition === "CLEAR") continue;
        expect(a.outdoorSunIntensity).toBeLessThan(clear.outdoorSunIntensity);
        expect(a.windowStrength).toBeLessThanOrEqual(clear.windowStrength);
      }
    }
  });

  test("8단계 팔레트: 아침은 청량한 하늘, 골든아워는 황금, 석양은 주황·코랄, 어스름은 보라, 밤은 남색", () => {
    const a = (phase: DayPhase) => ambienceAt(sunPosition(PHASE_TIMES[phase]));
    // 아침·한낮: 위 하늘이 파랗다
    for (const phase of ["morning", "day"] as const) expect(blue(a(phase).skyTop)).toBeGreaterThan(red(a(phase).skyTop) + 60);
    // 골든아워: 지평선이 노랗고(빨강·초록 > 파랑), 햇빛이 한낮보다 따뜻하다
    expect(red(a("golden_hour").skyHorizon)).toBeGreaterThan(blue(a("golden_hour").skyHorizon) + 60);
    expect(green(a("golden_hour").skyHorizon)).toBeGreaterThan(blue(a("golden_hour").skyHorizon));
    expect(blue(a("golden_hour").outdoorSunColor)).toBeLessThan(blue(a("day").outdoorSunColor));
    // 석양: 지평선이 주황·코랄로 골든아워보다 붉다
    expect(red(a("sunset").skyHorizon) - green(a("sunset").skyHorizon)).toBeGreaterThan(red(a("golden_hour").skyHorizon) - green(a("golden_hour").skyHorizon));
    expect(red(a("sunset").cloudColor)).toBeGreaterThan(blue(a("sunset").cloudColor));
    // 어스름: 하늘 가운데가 보라(파랑·빨강 > 초록)
    expect(blue(a("dusk").skyMid)).toBeGreaterThan(green(a("dusk").skyMid));
    expect(red(a("dusk").skyMid)).toBeGreaterThan(green(a("dusk").skyMid));
    // 여명: 지평선이 분홍·살구
    expect(red(a("dawn").skyHorizon)).toBeGreaterThan(200);
    // 깊은 새벽·밤: 남색 하늘에 별
    for (const phase of ["predawn", "night"] as const) {
      expect(luminance(a(phase).skyTop)).toBeLessThan(50);
      expect(a(phase).stars).toBeGreaterThan(0.5);
    }
    // 밝기 차례: 한낮 > 골든아워 > 석양 > 어스름 > 밤(창밖 햇빛)
    const sun = (phase: DayPhase) => a(phase).outdoorSunIntensity;
    expect(sun("day")).toBeGreaterThan(sun("golden_hour"));
    expect(sun("golden_hour")).toBeGreaterThan(sun("sunset"));
    expect(sun("sunset")).toBeGreaterThan(sun("dusk"));
    expect(sun("dusk")).toBeGreaterThan(sun("night"));
  });

  test("아침 물안개는 여명~이른 아침에 있다가 한낮에 걷히고, 하늘 띠는 해가 낮을 때만 은은하다", () => {
    const a = (phase: DayPhase) => ambienceAt(sunPosition(PHASE_TIMES[phase]));
    expect(a("dawn").mist).toBeGreaterThan(0.2);
    expect(a("morning").mist).toBeGreaterThan(0);
    expect(a("morning").mist).toBeLessThan(a("dawn").mist);
    for (const phase of ["day", "golden_hour", "sunset", "dusk", "night"] as const) expect(a(phase).mist).toBe(0);
    for (const phase of ["dawn", "morning", "golden_hour", "sunset", "dusk"] as const) expect(a(phase).bandGlow).toBeGreaterThan(0.2);
    expect(a("day").bandGlow).toBe(0);
    expect(a("night").bandGlow).toBe(0);
    // 맑은 여명은 물안개만큼, 안개 날씨는 그보다 짙다
    expect(combinedFog(0, a("dawn").mist)).toBeCloseTo(a("dawn").mist);
    expect(combinedFog(1, a("dawn").mist)).toBe(1);
    expect(combinedFog(0.35, 0.3)).toBeGreaterThan(0.35);
    // 같은 아침 시각은 겨울에도 물안개가 있다
    expect(ambienceAt(sunPosition(WINTER_TIMES.dawn)).mist).toBeGreaterThan(0.2);
  });

  test("방 실내 빛: 아침·한낮·골든아워·석양·어스름·밤의 방 색·햇빛이 또렷이 다르다", () => {
    const a = (phase: DayPhase) => ambienceAt(sunPosition(PHASE_TIMES[phase]));
    const phases = ["morning", "day", "golden_hour", "sunset", "dusk", "night"] as const;
    for (let i = 0; i < phases.length; i += 1) {
      for (let j = i + 1; j < phases.length; j += 1) {
        const x = a(phases[i]);
        const y = a(phases[j]);
        const diff = Math.abs(red(x.roomTint) - red(y.roomTint)) + Math.abs(green(x.roomTint) - green(y.roomTint)) + Math.abs(blue(x.roomTint) - blue(y.roomTint)) + Math.abs(red(x.sunColor) - red(y.sunColor)) + Math.abs(blue(x.sunColor) - blue(y.sunColor));
        expect({ pair: `${phases[i]}-${phases[j]}`, distinct: diff > 12 }).toEqual({ pair: `${phases[i]}-${phases[j]}`, distinct: true });
      }
    }
    // 골든아워·석양 창가 빛은 한낮보다 노랗고 붉다
    expect(blue(a("golden_hour").windowColor)).toBeLessThan(blue(a("day").windowColor));
    expect(green(a("sunset").windowColor)).toBeLessThan(green(a("golden_hour").windowColor));
  });

  test("낮: 흐림·비·폭우일수록 해가 약하고 하늘이 어둡고 회색이다", () => {
    const sky = (c: WeatherCondition) => daylightAt(PHASE_TIMES.day, { condition: c }).ambience;
    expect(sky("PARTLY_CLOUDY").outdoorSunIntensity).toBeLessThan(sky("CLEAR").outdoorSunIntensity);
    expect(sky("OVERCAST").outdoorSunIntensity).toBeLessThan(sky("PARTLY_CLOUDY").outdoorSunIntensity);
    expect(sky("RAIN").outdoorSunIntensity).toBeLessThan(sky("OVERCAST").outdoorSunIntensity);
    expect(sky("THUNDERSTORM").outdoorSunIntensity).toBeLessThan(sky("RAIN").outdoorSunIntensity);
    expect(luminance(sky("THUNDERSTORM").skyTop)).toBeLessThan(luminance(sky("RAIN").skyTop));
    expect(luminance(sky("RAIN").skyTop)).toBeLessThan(luminance(sky("CLEAR").skyTop));
    expect(saturation(sky("OVERCAST").skyTop)).toBeLessThan(saturation(sky("CLEAR").skyTop));
    // 안개는 밝은 회색이고 위아래가 거의 같다
    const fog = sky("FOG");
    expect(Math.abs(luminance(fog.skyTop) - luminance(fog.skyHorizon))).toBeLessThan(Math.abs(luminance(sky("CLEAR").skyTop) - luminance(sky("CLEAR").skyHorizon)));
    expect(luminance(fog.skyHorizon)).toBeGreaterThan(luminance(sky("RAIN").skyHorizon));
    // 바닥 창문 빛은 흐리면 옅다
    expect(sky("OVERCAST").windowStrength).toBeLessThan(sky("CLEAR").windowStrength);
  });

  test("맑음과 흐림은 한눈에 다르다: 흐리면 햇빛이 맑음의 1/3 아래(그림자가 옅다)·서늘한 회청색이고, 하늘은 채도·밝기가 확연히 낮은 잿빛이다. 반사광은 남아 어둡게 죽지 않는다", () => {
    const at = (c: WeatherCondition) => daylightAt(PHASE_TIMES.day, { condition: c }).ambience;
    const clear = at("CLEAR");
    const overcast = at("OVERCAST");
    expect(overcast.outdoorSunIntensity).toBeLessThan(clear.outdoorSunIntensity / 3);
    expect(overcast.outdoorHemiIntensity).toBeGreaterThan(clear.outdoorHemiIntensity * 0.85);
    // 햇빛 색: 맑음은 따뜻하고(빨강 ≥ 파랑) 흐림은 서늘하다(파랑 ≥ 빨강)
    expect(red(clear.outdoorSunColor)).toBeGreaterThanOrEqual(blue(clear.outdoorSunColor));
    expect(blue(overcast.outdoorSunColor)).toBeGreaterThanOrEqual(red(overcast.outdoorSunColor));
    // 하늘: 채도는 맑음의 절반 아래, 위 하늘은 더 어둡다
    expect(saturation(overcast.skyTop)).toBeLessThan(saturation(clear.skyTop) * 0.5);
    expect(saturation(overcast.skyMid)).toBeLessThan(saturation(clear.skyMid) * 0.5);
    expect(luminance(overcast.skyTop)).toBeLessThan(luminance(clear.skyTop) - 12);
    // 회청: 회색이되 파랑이 빨강보다 조금 많다
    expect(blue(overcast.skyMid)).toBeGreaterThan(red(overcast.skyMid));
    // 앞을 뿌옇게 덮는 안개는 옅다
    expect(weatherLookOf("OVERCAST").fog).toBeLessThanOrEqual(0.1);
  });

  test("밤: 맑으면 별이 보이고 구름이 끼면 가려진다", () => {
    const stars = (c: WeatherCondition) => daylightAt(PHASE_TIMES.night, { condition: c }).ambience.stars;
    expect(stars("CLEAR")).toBe(1);
    expect(stars("PARTLY_CLOUDY")).toBeCloseTo(0.5);
    for (const c of ["OVERCAST", "FOG", "RAIN", "THUNDERSTORM", "SNOW"] as const) expect(stars(c)).toBe(0);
  });

  test("가로등·천장 조명: 밤에는 늘 켜지고, 낮에는 흐림·안개·비·폭우만 은은히 켜진다", () => {
    for (const c of WEATHER_CONDITIONS) expect(daylightAt(PHASE_TIMES.night, { condition: c }).ceilingLevel).toBe(1);
    const day = (c: WeatherCondition) => daylightAt(PHASE_TIMES.day, { condition: c }).ceilingLevel;
    expect(day("CLEAR")).toBe(0);
    expect(day("PARTLY_CLOUDY")).toBe(0);
    expect(day("SNOW")).toBe(0);
    for (const c of ["OVERCAST", "FOG", "RAIN", "THUNDERSTORM"] as const) {
      expect(day(c)).toBeGreaterThan(0.2);
      expect(day(c)).toBeLessThan(1);
    }
    expect(day("THUNDERSTORM")).toBeGreaterThan(day("OVERCAST"));
    expect(lampLevel(true, "CLEAR")).toBe(1);
    expect(lampLevelAt(0.3, "CLEAR")).toBeCloseTo(0.3);
    expect(lampLevelAt(0.1, "THUNDERSTORM")).toBeCloseTo(0.7);
    expect(lampLevelAt(2, "CLEAR")).toBe(1);
    // 8단계: 깊은 새벽·어스름·밤은 맑아도 1, 아침·한낮·골든아워는 맑으면 0, 석양은 켜지기 시작
    for (const phase of ["predawn", "dusk", "night"] as const) expect(daylightAt(PHASE_TIMES[phase]).ceilingLevel).toBe(1);
    for (const phase of ["morning", "day", "golden_hour"] as const) expect(daylightAt(PHASE_TIMES[phase]).ceilingLevel).toBe(0);
    expect(daylightAt(PHASE_TIMES.sunset).ceilingLevel).toBeGreaterThan(0);
    expect(daylightAt(PHASE_TIMES.sunset).ceilingLevel).toBeLessThan(1);
    // ceilingLight(하루의 때만)는 날씨와 관계없이 예전 그대로다
    expect(daylightAt(PHASE_TIMES.day, { condition: "THUNDERSTORM" }).ceilingLight).toBe(false);
  });

  test("안개 짙기·비·눈 양은 날씨를 따르고, 섞으면 사이 값이다", () => {
    expect(weatherLookOf("FOG").fog).toBe(1);
    expect(weatherLookOf("CLEAR").fog).toBe(0);
    expect(weatherLookOf("RAIN").rain).toBeGreaterThan(0);
    expect(weatherLookOf("THUNDERSTORM").storm).toBe(1);
    expect(weatherLookOf("SNOW").snow).toBe(1);
    expect(weatherLookOf("SNOW").rain).toBe(0);
    const half = blendWeatherLook(weatherLookOf("CLEAR"), weatherLookOf("FOG"), 0.5);
    expect(half.fog).toBeCloseTo(0.5);
    expect(blendWeatherLook(weatherLookOf("CLEAR"), weatherLookOf("RAIN"), 2).rain).toBe(weatherLookOf("RAIN").rain);
  });
});

describe("특수 연출 켜짐 조건", () => {
  const base = { condition: "CLEAR" as WeatherCondition, season: "summer" as const, phase: "day" as DayPhase, recentRainEnded: false };

  test("벚꽃잎은 봄 + 강수 없음, 낙엽은 가을 + 강수 없음(흐림·안개 포함, 비·폭우·눈 제외)", () => {
    for (const c of WEATHER_CONDITIONS) {
      const dry = c !== "RAIN" && c !== "THUNDERSTORM" && c !== "SNOW";
      expect(weatherEffectsFor({ ...base, condition: c, season: "spring" }).petals).toBe(dry);
      expect(weatherEffectsFor({ ...base, condition: c, season: "autumn" }).leaves).toBe(dry);
      expect(weatherEffectsFor({ ...base, condition: c, season: "summer" }).petals).toBe(false);
      expect(weatherEffectsFor({ ...base, condition: c, season: "winter" }).leaves).toBe(false);
    }
  });

  test("무지개: 비 그친 뒤 + 강수 없음(안개 포함) + 낮·노을. 강제면 언제나", () => {
    expect(weatherEffectsFor({ ...base, recentRainEnded: true }).rainbow).toBe(true);
    expect(weatherEffectsFor({ ...base, recentRainEnded: true, phase: "sunset", condition: "PARTLY_CLOUDY" }).rainbow).toBe(true);
    expect(weatherEffectsFor({ ...base, recentRainEnded: true, condition: "OVERCAST" }).rainbow).toBe(true);
    expect(weatherEffectsFor({ ...base, recentRainEnded: false }).rainbow).toBe(false);
    expect(weatherEffectsFor({ ...base, recentRainEnded: true, condition: "FOG" }).rainbow).toBe(true);
    expect(weatherEffectsFor({ ...base, recentRainEnded: true, phase: "sunset", condition: "FOG" }).rainbow).toBe(true);
    for (const c of ["RAIN", "THUNDERSTORM", "SNOW"] as const) expect(weatherEffectsFor({ ...base, condition: c, recentRainEnded: true }).rainbow).toBe(false);
    for (const p of ["predawn", "dawn", "dusk", "night"] as const) expect(weatherEffectsFor({ ...base, phase: p, recentRainEnded: true }).rainbow).toBe(false);
    for (const p of ["morning", "day", "golden_hour", "sunset"] as const) expect(weatherEffectsFor({ ...base, phase: p, recentRainEnded: true }).rainbow).toBe(true);
    expect(weatherEffectsFor({ ...base, condition: "RAIN", phase: "night", force: { rainbow: true } }).rainbow).toBe(true);
  });

  test("별똥별: 맑음·구름 조금 + 밤(어스름 제외). 강제면 언제나", () => {
    expect(weatherEffectsFor({ ...base, phase: "night" }).meteors).toBe(true);
    expect(weatherEffectsFor({ ...base, phase: "dusk" }).meteors).toBe(false);
    expect(weatherEffectsFor({ ...base, phase: "dawn" }).meteors).toBe(false);
    for (const p of DAY_PHASES) expect(weatherEffectsFor({ ...base, phase: p }).meteors).toBe(p === "night");
    for (const c of ["OVERCAST", "FOG", "RAIN", "THUNDERSTORM", "SNOW"] as const) expect(weatherEffectsFor({ ...base, phase: "night", condition: c }).meteors).toBe(false);
    expect(weatherEffectsFor({ ...base, phase: "dusk", force: { meteors: true } }).meteors).toBe(true);
    expect(weatherEffectsFor({ ...base, phase: "day" }).meteors).toBe(false);
    expect(weatherEffectsFor({ ...base, phase: "night", condition: "PARTLY_CLOUDY" }).meteors).toBe(true);
    expect(weatherEffectsFor({ ...base, phase: "day", condition: "PARTLY_CLOUDY" }).meteors).toBe(false);
    expect(weatherEffectsFor({ ...base, phase: "day", force: { meteors: true } }).meteors).toBe(true);
  });

  test("7종 × 8단계 모든 조합: 무지개·별똥별·번개·꽃잎이 조건대로 켜진다", () => {
    for (const phase of DAY_PHASES) {
      const bright = phase === "morning" || phase === "day" || phase === "golden_hour" || phase === "sunset";
      for (const condition of WEATHER_CONDITIONS) {
        const dry = condition !== "RAIN" && condition !== "THUNDERSTORM" && condition !== "SNOW";
        const fx = weatherEffectsFor({ condition, season: "spring", phase, recentRainEnded: true });
        expect({ phase, condition, fx }).toEqual({
          phase,
          condition,
          fx: { petals: dry, leaves: false, rainbow: bright && dry, meteors: (condition === "CLEAR" || condition === "PARTLY_CLOUDY") && phase === "night", lightning: condition === "THUNDERSTORM" }
        });
      }
    }
  });

  test("번개는 폭우·천둥에서만", () => {
    for (const c of WEATHER_CONDITIONS) expect(weatherEffectsFor({ ...base, condition: c }).lightning).toBe(c === "THUNDERSTORM");
  });

  test("daylightAt이 계절·하루의 때로 연출을 정한다(4월 맑은 낮 = 벚꽃, 10월 = 낙엽, 맑은 밤 = 별똥별)", () => {
    expect(daylightAt(at(4, 10, 12, 30), { condition: "CLEAR" }).weather.effects.petals).toBe(true);
    expect(daylightAt(at(10, 15, 12, 30), { condition: "PARTLY_CLOUDY" }).weather.effects.leaves).toBe(true);
    expect(daylightAt(at(10, 15, 23, 0), { condition: "CLEAR" }).weather.effects.meteors).toBe(true);
    expect(daylightAt(at(7, 1, 14, 0), { condition: "CLEAR", recentRainEnded: true }).weather.effects.rainbow).toBe(true);
  });

  test("daylightAt: 흐린 4월 낮 = 벚꽃, 안개 낀 10월 낮 = 낙엽, 비 그친 뒤 안개 낮 = 무지개, 맑은 어스름 = 별똥별 없음", () => {
    expect(daylightAt(at(4, 10, 12, 30), { condition: "OVERCAST" }).weather.effects.petals).toBe(true);
    expect(daylightAt(at(4, 10, 12, 30), { condition: "RAIN" }).weather.effects.petals).toBe(false);
    expect(daylightAt(at(10, 15, 12, 30), { condition: "FOG" }).weather.effects.leaves).toBe(true);
    expect(daylightAt(at(10, 15, 12, 30), { condition: "SNOW" }).weather.effects.leaves).toBe(false);
    expect(daylightAt(at(7, 1, 14, 0), { condition: "FOG", recentRainEnded: true }).weather.effects.rainbow).toBe(true);
    expect(daylightAt(PHASE_TIMES.dusk, { condition: "CLEAR" }).weather.effects.meteors).toBe(false);
  });
});

describe("번개 섬광", () => {
  test("번쩍했다가 잦아들고 다시 번쩍인 뒤 꺼진다", () => {
    expect(lightningEnvelope(-0.1)).toBe(0);
    expect(lightningEnvelope(0.07)).toBeCloseTo(1);
    expect(lightningEnvelope(0.18)).toBeLessThan(0.3);
    expect(lightningEnvelope(0.24)).toBeGreaterThan(0.7);
    expect(lightningEnvelope(LIGHTNING_SECONDS - 0.01)).toBeLessThan(0.01);
    expect(lightningEnvelope(LIGHTNING_SECONDS)).toBe(0);
  });

  test("다음 번개는 7~20초 뒤", () => {
    expect(nextLightningDelay(0)).toBe(7);
    expect(nextLightningDelay(1)).toBe(20);
    expect(nextLightningDelay(5)).toBe(20);
  });
});

describe("눈 발소리", () => {
  // 길 밖 풀밭 자리 하나(마을 가장자리)를 찾는다
  const index = villagePathIndex();
  // 섬 확장(2026-12-05): 마을 칸 모서리는 모래사장이라 풀밭 점은 경계 원 안(z 26 줄 왼쪽)에서 고른다
  let grass = { x: 5, z: 26 };
  for (let x = 5; x < 60 && index.inside(grass.x, grass.z); x += 1) grass = { x, z: 26 };
  // 발소리는 마을 땅과 같은 바닥 상태(resolveVillageSurfaceState)를 따른다
  const step = (season: "spring" | "summer" | "autumn" | "winter", weather: WeatherCondition = "CLEAR", temperatureC: number | null = null) => {
    const { hasSnowCover } = resolveVillageSurfaceState({ season, weather, temperatureC, hasLiveTemperature: temperatureC !== null });
    return footstepSurfaceAt({ area: "village", x: grass.x, z: grass.z, hasSnowCover, layout: null });
  };

  test("눈이 내리면 계절이 겨울이 아니어도 풀밭에서 눈을 밟고, 겨울이어도 눈에 덮이지 않으면 풀밭이다", () => {
    expect(index.inside(grass.x, grass.z)).toBe(false);
    expect(step("summer")).toBe("grass");
    expect(step("summer", "SNOW")).toBe("snow");
    expect(step("spring", "SNOW")).toBe("snow");
    expect(step("autumn", "RAIN")).toBe("grass");
    // 겨울 맑음: 실제 영하면 눈, 영상이거나 기온을 모르면(FALLBACK) 풀밭
    expect(step("winter", "CLEAR", -2)).toBe("snow");
    expect(step("winter", "PARTLY_CLOUDY", 5.6)).toBe("grass");
    expect(step("winter", "CLEAR")).toBe("grass");
    // 겨울 영하라도 비가 오면 눈이 녹는다
    expect(step("winter", "RAIN", -1)).toBe("grass");
  });

  test("방은 눈 덮임과 관계없이 나무 마루", () => {
    expect(footstepSurfaceAt({ area: "room", x: 1, z: 1, hasSnowCover: true, layout: null })).toBe("wood");
  });
});
