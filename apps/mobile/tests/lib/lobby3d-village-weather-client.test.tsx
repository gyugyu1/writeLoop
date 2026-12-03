// 서울 날씨 받기(GET /api/weather 클라이언트, useVillageWeather 훅) 테스트: 받은 값 기억, 실패 시 마지막 값·맑음 유지, 주기·앱 복귀 때 다시 받기.
import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { FALLBACK_WEATHER, type WeatherSnapshot } from "@/lib/lobby3d/weather";
import {
  WEATHER_FOREGROUND_MIN_MS,
  WEATHER_REFRESH_MS,
  fetchVillageWeather,
  lastVillageWeather,
  resetVillageWeatherForTest,
  useVillageWeather
} from "@/lib/lobby3d/use-village-weather";

const mockApiFetch = jest.fn();
jest.mock("@/lib/api/http", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  parseApiError: async (_response: unknown, message: string) => new Error(message)
}));

const RAIN: WeatherSnapshot = { ...FALLBACK_WEATHER, condition: "RAIN", stale: false, source: "kma", fetchedAt: "2026-07-01T14:00:00+09:00" };
const SNOW: WeatherSnapshot = { ...RAIN, condition: "SNOW", fetchedAt: "2026-07-01T14:10:00+09:00" };

const flush = () => act(async () => {
  await Promise.resolve();
  await Promise.resolve();
});

beforeEach(() => {
  resetVillageWeatherForTest();
  mockApiFetch.mockReset();
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("getVillageWeather", () => {
  test("응답을 정규화해 돌려주고, 모르는 날씨는 맑음", async () => {
    const { getVillageWeather } = jest.requireActual("@/lib/api/weather") as typeof import("@/lib/api/weather");
    mockApiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ condition: "HAIL", recentRainEnded: true }) });
    const snapshot = await getVillageWeather();
    expect(mockApiFetch).toHaveBeenCalledWith("/api/weather");
    expect(snapshot.condition).toBe("CLEAR");
    expect(snapshot.recentRainEnded).toBe(true);
  });

  test("서버 오류·이상한 응답은 오류", async () => {
    const { getVillageWeather } = jest.requireActual("@/lib/api/weather") as typeof import("@/lib/api/weather");
    mockApiFetch.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    await expect(getVillageWeather()).rejects.toThrow("날씨를 불러오지 못했어요.");
    mockApiFetch.mockResolvedValueOnce({ ok: true, json: async () => "RAIN" });
    await expect(getVillageWeather()).rejects.toThrow("날씨 정보를 읽을 수 없어요.");
  });
});

describe("fetchVillageWeather", () => {
  test("받으면 기억하고, 실패하면 마지막 값을 그대로 둔다", async () => {
    expect(lastVillageWeather()).toBe(FALLBACK_WEATHER);
    await expect(fetchVillageWeather(async () => RAIN)).resolves.toBe(RAIN);
    expect(lastVillageWeather()).toBe(RAIN);
    await expect(fetchVillageWeather(async () => Promise.reject(new Error("offline")))).resolves.toBeNull();
    expect(lastVillageWeather()).toBe(RAIN);
  });

  test("한 번도 받지 못했으면 맑음", async () => {
    await expect(fetchVillageWeather(async () => Promise.reject(new Error("offline")))).resolves.toBeNull();
    expect(lastVillageWeather().condition).toBe("CLEAR");
  });

  test("받는 중에 또 부르면 같은 요청을 기다린다", async () => {
    const load = jest.fn(async () => RAIN);
    const [a, b] = await Promise.all([fetchVillageWeather(load), fetchVillageWeather(load)]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });
});

describe("useVillageWeather", () => {
  test("받으면 그 날씨. 실패해도 마지막 값을 유지한다", async () => {
    const load = jest.fn<Promise<WeatherSnapshot>, []>().mockResolvedValueOnce(RAIN).mockRejectedValueOnce(new Error("offline"));
    jest.useFakeTimers();
    const { result } = await renderHook(() => useVillageWeather(true, load));
    await flush();
    expect(result.current).toBe(RAIN);
    await act(async () => {
      jest.advanceTimersByTime(WEATHER_REFRESH_MS);
    });
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(RAIN);
  });

  test("10분마다, 그리고 앱으로 돌아오면(1분 넘게 지났을 때) 다시 받는다", async () => {
    let listener: ((state: AppStateStatus) => void) | null = null;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      listener = handler as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const load = jest.fn<Promise<WeatherSnapshot>, []>().mockResolvedValueOnce(RAIN).mockResolvedValueOnce(SNOW).mockResolvedValue(SNOW);
    jest.useFakeTimers();
    const { result } = await renderHook(() => useVillageWeather(true, load));
    await flush();
    expect(result.current.condition).toBe("RAIN");
    // 막 받았으니 바로 돌아와도 다시 받지 않는다
    await act(async () => listener?.("active"));
    expect(load).toHaveBeenCalledTimes(1);
    jest.setSystemTime(Date.now() + WEATHER_FOREGROUND_MIN_MS + 1);
    await act(async () => listener?.("active"));
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.current.condition).toBe("SNOW");
    await act(async () => {
      jest.advanceTimersByTime(WEATHER_REFRESH_MS);
    });
    await flush();
    expect(load).toHaveBeenCalledTimes(3);
  });

  test("받기 전에는 맑음", async () => {
    const { result } = await renderHook(() => useVillageWeather(false));
    expect(result.current).toBe(FALLBACK_WEATHER);
  });

  test("다시 열면 마지막 값으로 시작한다(맑음으로 깜빡이지 않는다)", async () => {
    await fetchVillageWeather(async () => SNOW);
    const { result } = await renderHook(() => useVillageWeather(false));
    expect(result.current).toBe(SNOW);
  });
});
