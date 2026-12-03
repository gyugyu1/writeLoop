import { useEffect, useState } from "react";
import { AppState } from "react-native";
import * as api from "@/lib/api";
import { FALLBACK_WEATHER, type WeatherSnapshot } from "./weather";

// 서울 실시간 날씨. 로비 화면이 열릴 때, 앱으로 돌아올 때, 10분마다 서버(GET /api/weather)에서 받는다.
// 받지 못하면(오프라인·서버 오류·이상한 응답) 마지막으로 받은 값을 그대로 쓰고, 한 번도 받지 못했으면 맑음이다.
// 마지막 값은 앱이 켜져 있는 동안 모듈에 남겨, 로비 화면을 다시 열어도 맑음으로 깜빡이지 않는다. 사용자 설정은 없다(서울 고정).

/** 다시 받는 간격(ms). */
export const WEATHER_REFRESH_MS = 10 * 60_000;
/** 앱으로 돌아왔을 때 이보다 최근에 받았으면 다시 받지 않는다(ms). */
export const WEATHER_FOREGROUND_MIN_MS = 60_000;

let lastSnapshot: WeatherSnapshot | null = null;
let lastFetchedAt = Number.NEGATIVE_INFINITY;
let inFlight: Promise<WeatherSnapshot | null> | null = null;

type Loader = () => Promise<WeatherSnapshot>;

/** 마지막으로 받은 날씨(없으면 맑음). */
export function lastVillageWeather(): WeatherSnapshot {
  return lastSnapshot ?? FALLBACK_WEATHER;
}

/** 한 번 받아 마지막 값으로 기억한다. 받지 못하면 null(마지막 값은 그대로). 받는 중에 또 부르면 같은 요청을 기다린다. */
export function fetchVillageWeather(load?: Loader): Promise<WeatherSnapshot | null> {
  if (inFlight) return inFlight;
  const loader = load ?? (api.getVillageWeather as Loader | undefined);
  const request = (async () => {
    try {
      if (typeof loader !== "function") return null;
      const snapshot = await loader();
      lastSnapshot = snapshot;
      lastFetchedAt = Date.now();
      return snapshot;
    } catch (error) {
      console.warn("[weather] 날씨를 받지 못해 마지막 값을 씁니다", error instanceof Error ? error.message : error);
      return null;
    } finally {
      inFlight = null;
    }
  })();
  inFlight = request;
  return request;
}

const sameWeather = (a: WeatherSnapshot, b: WeatherSnapshot) =>
  a.condition === b.condition && a.recentRainEnded === b.recentRainEnded && a.observedAt === b.observedAt && a.stale === b.stale &&
  a.temperatureC === b.temperatureC && a.fetchedAt === b.fetchedAt;

/** 서울 날씨를 받아 둔다. enabled가 거짓이면(개발 화면에서 날씨를 골랐을 때 등) 받지 않고 마지막 값을 돌려준다. */
export function useVillageWeather(enabled = true, load?: Loader): WeatherSnapshot {
  const [snapshot, setSnapshot] = useState<WeatherSnapshot>(lastVillageWeather);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const refresh = () => {
      void fetchVillageWeather(load).then((next) => {
        if (!alive || !next) return;
        setSnapshot((prev) => (sameWeather(prev, next) ? prev : next));
      });
    };
    refresh();
    const timer = setInterval(refresh, WEATHER_REFRESH_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && Date.now() - lastFetchedAt >= WEATHER_FOREGROUND_MIN_MS) refresh();
    });
    return () => {
      alive = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [enabled, load]);
  return snapshot;
}

/** 테스트용 */
export function resetVillageWeatherForTest(): void {
  lastSnapshot = null;
  lastFetchedAt = Number.NEGATIVE_INFINITY;
  inFlight = null;
}
