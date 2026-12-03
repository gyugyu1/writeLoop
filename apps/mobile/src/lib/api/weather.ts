import { readWeatherSnapshot, type WeatherSnapshot } from "../lobby3d/weather";
import { apiFetch, parseApiError } from "./http";

/** 서울 실시간 날씨(서버가 기상청 값을 캐시해 둔 것). 응답 모양이 다르면 오류로 본다(부른 쪽이 마지막 값이나 맑음을 쓴다). */
export async function getVillageWeather(): Promise<WeatherSnapshot> {
  const response = await apiFetch("/api/weather");
  if (!response.ok) throw await parseApiError(response, "날씨를 불러오지 못했어요.");
  const snapshot = readWeatherSnapshot(await response.json());
  if (!snapshot) throw new Error("날씨 정보를 읽을 수 없어요.");
  return snapshot;
}
