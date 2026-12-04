// 마을 바닥 상태(설경·초겨울·젖음) 판정 단위 테스트. 땅·나무·창밖·발소리가 모두 이 규칙 하나를 따른다.
import { daylightAt } from "@/lib/lobby3d/daylight";
import {
  daylightSurface,
  isColdSeason,
  isLiveTemperature,
  leavesFallen,
  legacySurfaceOf,
  resolveVillageSurfaceState,
  surfaceKey,
  treeTintHex,
  wetHex
} from "@/lib/lobby3d/village-surface";
import { weatherEffectsFor } from "@/lib/lobby3d/weather";

describe("resolveVillageSurfaceState", () => {
  test("12월 영상 5.6° 구름 많음: 눈 없음·젖지 않음·초겨울 톤", () => {
    expect(resolveVillageSurfaceState({ season: "winter", month: 12, weather: "PARTLY_CLOUDY", temperatureC: 5.6, hasLiveTemperature: true })).toEqual({
      hasSnowCover: false,
      isWet: false,
      groundMood: "bareWinter"
    });
  });

  test("12월 -2° 맑음: 설경", () => {
    expect(resolveVillageSurfaceState({ season: "winter", month: 12, weather: "CLEAR", temperatureC: -2, hasLiveTemperature: true })).toEqual({
      hasSnowCover: true,
      isWet: false,
      groundMood: "snow"
    });
  });

  test("0°는 영하 쪽(이하)으로 본다", () => {
    expect(resolveVillageSurfaceState({ season: "winter", weather: "OVERCAST", temperatureC: 0, hasLiveTemperature: true }).hasSnowCover).toBe(true);
    expect(resolveVillageSurfaceState({ season: "winter", weather: "OVERCAST", temperatureC: 0.1, hasLiveTemperature: true }).hasSnowCover).toBe(false);
  });

  test("12월 -1° 비: 눈이 녹고 젖은 초겨울 톤", () => {
    expect(resolveVillageSurfaceState({ season: "winter", month: 12, weather: "RAIN", temperatureC: -1, hasLiveTemperature: true })).toEqual({
      hasSnowCover: false,
      isWet: true,
      groundMood: "bareWinter"
    });
    expect(resolveVillageSurfaceState({ season: "winter", month: 1, weather: "THUNDERSTORM", temperatureC: -5, hasLiveTemperature: true })).toMatchObject({
      hasSnowCover: false,
      isWet: true
    });
  });

  test("여름이어도 눈이 내리면(SNOW) 설경이다(계절·기온 무관)", () => {
    expect(resolveVillageSurfaceState({ season: "summer", month: 7, weather: "SNOW", temperatureC: 28, hasLiveTemperature: true })).toEqual({
      hasSnowCover: true,
      isWet: false,
      groundMood: "snow"
    });
    expect(resolveVillageSurfaceState({ season: "autumn", weather: "SNOW", hasLiveTemperature: false }).groundMood).toBe("snow");
  });

  test("FALLBACK(기온 모름) 12월 맑음: 영하를 확인하지 못해 눈 없음", () => {
    expect(resolveVillageSurfaceState({ season: "winter", month: 12, weather: "CLEAR", temperatureC: null, hasLiveTemperature: false })).toEqual({
      hasSnowCover: false,
      isWet: false,
      groundMood: "bareWinter"
    });
    // 값이 있어도 실제 값이 아니면 보지 않는다
    expect(resolveVillageSurfaceState({ season: "winter", weather: "CLEAR", temperatureC: -10, hasLiveTemperature: false }).hasSnowCover).toBe(false);
  });

  test("11월·3월 영하 맑음은 설경, 4월·10월 영하는 설경이 아니다", () => {
    expect(resolveVillageSurfaceState({ season: "autumn", month: 11, weather: "CLEAR", temperatureC: -1, hasLiveTemperature: true }).groundMood).toBe("snow");
    expect(resolveVillageSurfaceState({ season: "spring", month: 3, weather: "FOG", temperatureC: -1, hasLiveTemperature: true }).groundMood).toBe("snow");
    expect(resolveVillageSurfaceState({ season: "spring", month: 4, weather: "CLEAR", temperatureC: -1, hasLiveTemperature: true }).groundMood).toBe("spring");
    expect(resolveVillageSurfaceState({ season: "autumn", month: 10, weather: "CLEAR", temperatureC: -1, hasLiveTemperature: true }).groundMood).toBe("autumn");
    expect(isColdSeason("winter")).toBe(true);
    expect(isColdSeason("autumn", 11)).toBe(true);
    expect(isColdSeason("autumn")).toBe(false);
  });

  test("봄·여름·가을 비는 그 계절 색에 젖은 톤", () => {
    expect(resolveVillageSurfaceState({ season: "summer", weather: "RAIN", temperatureC: 24, hasLiveTemperature: true })).toEqual({
      hasSnowCover: false,
      isWet: true,
      groundMood: "summer"
    });
  });
});

describe("실제 기온 판정", () => {
  test("source가 KMA이고 유한한 값일 때만 실제 기온", () => {
    expect(isLiveTemperature("KMA", 5.6)).toBe(true);
    expect(isLiveTemperature("kma", -2)).toBe(true);
    expect(isLiveTemperature("FALLBACK", 0)).toBe(false);
    expect(isLiveTemperature("fallback", null)).toBe(false);
    expect(isLiveTemperature("KMA", null)).toBe(false);
    expect(isLiveTemperature("KMA", Number.NaN)).toBe(false);
  });
});

describe("daylightAt의 바닥 상태", () => {
  const december = new Date(2026, 11, 4, 13, 0);
  test("기온을 주지 않으면(FALLBACK) 12월에도 설경이 아니다", () => {
    expect(daylightAt(december).surface).toEqual({ hasSnowCover: false, isWet: false, groundMood: "bareWinter" });
  });
  test("실제 기온·날씨를 따라 설경·초겨울·젖음이 바뀐다", () => {
    expect(daylightAt(december, { condition: "CLEAR", temperatureC: -3, hasLiveTemperature: true }).surface.groundMood).toBe("snow");
    expect(daylightAt(december, { condition: "PARTLY_CLOUDY", temperatureC: 6, hasLiveTemperature: true }).surface.groundMood).toBe("bareWinter");
    expect(daylightAt(december, { condition: "RAIN", temperatureC: -3, hasLiveTemperature: true }).surface).toEqual({
      hasSnowCover: false,
      isWet: true,
      groundMood: "bareWinter"
    });
    expect(daylightAt(new Date(2026, 6, 4, 13, 0), { condition: "SNOW" }).surface.groundMood).toBe("snow");
  });
  test("3월 영하 설경에는 벚꽃잎이 날리지 않는다(강수 없음이어도)", () => {
    const march = new Date(2026, 2, 20, 13, 0);
    expect(daylightAt(march, { condition: "CLEAR", temperatureC: -2, hasLiveTemperature: true }).weather.effects.petals).toBe(false);
    expect(daylightAt(march, { condition: "CLEAR", temperatureC: 8, hasLiveTemperature: true }).weather.effects.petals).toBe(true);
    // 눈 덮임을 주지 않는 옛 호출은 예전과 같다
    expect(weatherEffectsFor({ condition: "CLEAR", season: "autumn", phase: "day", recentRainEnded: false }).leaves).toBe(true);
    expect(weatherEffectsFor({ condition: "CLEAR", season: "autumn", phase: "day", recentRainEnded: false, snowCover: true }).leaves).toBe(false);
  });
});

describe("바닥 상태 색·열쇠", () => {
  test("열쇠는 갈래와 젖음이 같으면 같다", () => {
    expect(surfaceKey({ hasSnowCover: false, isWet: true, groundMood: "bareWinter" })).toBe("bareWinter|wet");
    expect(surfaceKey(legacySurfaceOf("winter"))).toBe("snow|dry");
    expect(surfaceKey(legacySurfaceOf("summer"))).toBe("summer|dry");
  });
  test("젖은 톤은 어둡고 살짝 푸르며, 마른 날은 그대로", () => {
    expect(wetHex(0x7cc15a, false)).toBe(0x7cc15a);
    const wet = wetHex(0xffffff, true);
    const r = (wet >> 16) & 0xff;
    const b = wet & 0xff;
    expect(r).toBeLessThan(255);
    expect(b).toBeGreaterThan(r);
  });
  test("나무 색: 설경·여름은 그림 그대로(흰색), 초겨울은 차분한 톤, 젖으면 더 깊다", () => {
    expect(treeTintHex(legacySurfaceOf("winter"), "foliage")).toBe(0xffffff);
    expect(treeTintHex(legacySurfaceOf("summer"), "wood")).toBe(0xffffff);
    const bare = treeTintHex({ hasSnowCover: false, isWet: false, groundMood: "bareWinter" }, "foliage");
    const bareWet = treeTintHex({ hasSnowCover: false, isWet: true, groundMood: "bareWinter" }, "foliage");
    expect(bare).not.toBe(0xffffff);
    expect(bareWet & 0xff).toBeLessThan(bare & 0xff);
  });
  test("잎이 지는 때는 설경과 초겨울", () => {
    expect(leavesFallen({ hasSnowCover: true, isWet: false, groundMood: "snow" })).toBe(true);
    expect(leavesFallen({ hasSnowCover: false, isWet: false, groundMood: "bareWinter" })).toBe(true);
    expect(leavesFallen({ hasSnowCover: false, isWet: true, groundMood: "autumn" })).toBe(false);
  });
  test("surface가 없는 옛 하루의 때 값은 계절로 정한다", () => {
    expect(daylightSurface({ season: "winter" }).groundMood).toBe("snow");
    expect(daylightSurface({ season: "winter", surface: { hasSnowCover: false, isWet: false, groundMood: "bareWinter" } }).groundMood).toBe("bareWinter");
  });
});
