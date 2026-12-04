import { useEffect, useMemo, useState } from "react";
import { type LobbyArea } from "@/lib/lobby3d/engine";
import { daylightAt } from "@/lib/lobby3d/daylight";
import { type WeatherCondition } from "@/lib/lobby3d/weather";
import { isLiveTemperature } from "@/lib/lobby3d/village-surface";
import { useVillageWeather } from "@/lib/lobby3d/use-village-weather";
import { useLightningFlash } from "@/lib/lobby3d/weather-events";
import { useLobbyClock, type ClockOverride } from "@/lib/lobby3d/use-lobby-clock";
import { releaseSfx } from "@/lib/audio/sfx";
import { scheduleVillageThunder, setVillageBgmArea, setVillageBgmWeather } from "@/lib/audio/village-bgm";

export function useLobbyEnvironment({ area }: { area: LobbyArea }) {
  // 방의 시각: 폰의 지금 시각. 시험판에서 시각·달을 고르면 "지금 시각으로"를 누르기 전까지 그 시각으로 본다.
  const [clockOverride, setClockOverride] = useState<ClockOverride | null>(null);
  const clock = useLobbyClock(clockOverride);
  const clockMinute = Math.floor(clock.getTime() / 60_000);
  // 날씨: 서울 실시간(서버). 시험판에서 날씨를 고르면 그 날씨로 보고, 무지개·별똥별을 조건과 관계없이 켤 수 있다
  const liveWeather = useVillageWeather();
  const [weatherOverride, setWeatherOverride] = useState<WeatherCondition | null>(null);
  const [forceRainbow, setForceRainbow] = useState(false);
  const [forceMeteors, setForceMeteors] = useState(false);
  const [meteorRequest, setMeteorRequest] = useState(0);
  // 기온: 서울 실시간 관측값(source KMA)만 실제 기온으로 본다. 시험판에서 기온을 고르면 그 기온을 실제 값처럼 쓴다(설경·초겨울 비교)
  const [temperatureOverride, setTemperatureOverride] = useState<number | null>(null);
  const weatherCondition = weatherOverride ?? liveWeather.condition;
  const recentRainEnded = liveWeather.recentRainEnded;
  const liveTemperature = isLiveTemperature(liveWeather.source, liveWeather.temperatureC) ? liveWeather.temperatureC : null;
  const temperatureC = temperatureOverride ?? liveTemperature;
  const daylight = useMemo(
    () =>
      daylightAt(new Date(clockMinute * 60_000), {
        condition: weatherCondition,
        recentRainEnded,
        force: { rainbow: forceRainbow, meteors: forceMeteors },
        temperatureC,
        hasLiveTemperature: temperatureC !== null
      }),
    [clockMinute, weatherCondition, recentRainEnded, forceRainbow, forceMeteors, temperatureC]
  );
  // 개발 화면에서 고른 시각·날씨·기온·연출. 바뀌면 장면이 활성 속도로 넘어간다(1분 정기 갱신은 정지 속도로 넘어간다)
  const daylightSelection = `${clockOverride ? `${clockOverride.hours}/${clockOverride.month}` : "now"}|${weatherOverride ?? "live"}|${temperatureOverride ?? "liveT"}|${+forceRainbow}${+forceMeteors}`;

  // 배경음악: 구역(마을·방·가구점·옷가게·미용실·메이크업 숍)과 하루의 때를 알린다(같은 값이면 곡은 그대로). 방은 낮·밤 없이 방 곡, 가게 안은 가게 곡이다. 로비가 닫히면 구역이 없다.
  useEffect(() => {
    const place = area === "clothing1" || area === "clothing2" ? "clothing" : area;
    setVillageBgmArea(place, daylight.phase);
  }, [area, daylight.phase]);
  useEffect(() => () => setVillageBgmArea(null, "day"), []);
  // 날씨 소리: 날씨를 알리고(흐림·안개·눈은 바람, 비·폭우는 빗소리), 번개가 치면 조금 뒤 천둥을 붙인다
  useEffect(() => {
    setVillageBgmWeather(weatherCondition);
  }, [weatherCondition]);
  useEffect(() => () => setVillageBgmWeather(null), []);
  useLightningFlash((flash) => {
    scheduleVillageThunder(flash.strength);
  });
  // 효과음(문·계단·커튼) 플레이어는 로비가 닫히면 놓는다
  useEffect(() => () => releaseSfx(), []);

  const shownHours = clockOverride?.hours ?? Math.round((clock.getHours() + clock.getMinutes() / 60) * 4) / 4;
  const shownMonth = clockOverride?.month ?? clock.getMonth() + 1;
  return {
    clockOverride,
    setClockOverride,
    clock,
    liveWeather,
    weatherOverride,
    setWeatherOverride,
    temperatureOverride,
    setTemperatureOverride,
    forceRainbow,
    setForceRainbow,
    forceMeteors,
    setForceMeteors,
    meteorRequest,
    setMeteorRequest,
    daylight,
    daylightSelection,
    shownHours,
    shownMonth
  };
}
