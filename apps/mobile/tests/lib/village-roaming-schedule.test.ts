// 마을 산책 로테이션(2026-12-05): 서울 날짜 + 시간대로 정해지는 결정적 스케줄. 늘 2~3명이 산책하고, 같은 열쇠면 같은 결과다.
import { NEIGHBOR_IDS } from "@/lib/lobby3d/neighbor-house";
import {
  ROAMING_NEIGHBOR_IDS,
  awayHouses,
  msUntilNextSlot,
  villageRoamingForWeather,
  villageRoamingKey,
  villageRoamingNeighbors,
  villageTimeSlot
} from "@/lib/lobby3d/village-roaming-schedule";

/** 서울 시각으로 그 날짜·시의 Date. */
const seoul = (date: string, hour: number, minute = 0) => new Date(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+09:00`);

describe("시간대", () => {
  it.each([
    [5, "night"], [6, "morning"], [10, "morning"], [11, "day"], [16, "day"], [17, "evening"], [20, "evening"], [21, "night"], [0, "night"]
  ] as const)("서울 %i시는 %s", (hour, slot) => {
    expect(villageTimeSlot(seoul("2026-12-05", hour))).toBe(slot);
  });

  it("기기 시간대와 관계없이 서울 기준이다(UTC 자정 = 서울 9시 아침)", () => {
    expect(villageTimeSlot(new Date("2026-12-05T00:00:00Z"))).toBe("morning");
  });

  it("자정을 넘긴 새벽은 전날 밤과 같은 열쇠다(밤새 산책하는 이웃이 자정에 바뀌지 않는다)", () => {
    expect(villageRoamingKey(seoul("2026-12-06", 2))).toBe("2026-12-05:night");
    expect(villageRoamingKey(seoul("2026-12-05", 23))).toBe("2026-12-05:night");
    expect(villageRoamingNeighbors(seoul("2026-12-06", 3))).toEqual(villageRoamingNeighbors(seoul("2026-12-05", 22)));
  });

  it("다음 시간대 경계까지 남은 시간", () => {
    expect(msUntilNextSlot(seoul("2026-12-05", 10, 30))).toBe(30 * 60_000);
    expect(msUntilNextSlot(seoul("2026-12-05", 22))).toBe(8 * 60 * 60_000);
  });
});

describe("산책 이웃", () => {
  const days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10));
  const hours = [7, 13, 19, 23];

  it("늘 2~3명이 산책하고 나머지는 집에 있다(60일 × 네 시간대)", () => {
    for (const day of days) {
      for (const hour of hours) {
        const roaming = villageRoamingNeighbors(seoul(day, hour));
        expect(roaming.length).toBeGreaterThanOrEqual(2);
        expect(roaming.length).toBeLessThanOrEqual(3);
        expect(new Set(roaming).size).toBe(roaming.length);
        for (const id of roaming) expect(NEIGHBOR_IDS).toContain(id);
        // 이웃 차례(NEIGHBOR_IDS)대로 돌려준다
        expect([...roaming]).toEqual(NEIGHBOR_IDS.filter((id) => roaming.includes(id)));
      }
    }
  });

  it("같은 날 같은 시간대면 몇 번을 불러도, 시간대 안 어느 시각이어도 같다", () => {
    const first = villageRoamingNeighbors(seoul("2026-12-05", 11, 1));
    expect(villageRoamingNeighbors(seoul("2026-12-05", 11, 1))).toEqual(first);
    expect(villageRoamingNeighbors(seoul("2026-12-05", 16, 59))).toEqual(first);
  });

  it("날짜·시간대가 바뀌면 로테이션이 돈다(60일 동안 다섯 모두 산책한 적이 있다)", () => {
    const seen = new Set<string>();
    const combos = new Set<string>();
    for (const day of days) for (const hour of hours) {
      const roaming = villageRoamingNeighbors(seoul(day, hour));
      roaming.forEach((id) => seen.add(id));
      combos.add(roaming.join(","));
    }
    expect(seen.size).toBe(5);
    expect(combos.size).toBeGreaterThan(5);
  });

  it("성격별 가중치: 아침엔 올리버·카일, 낮엔 헤이즐·마일로, 저녁·밤엔 루나가 가장 자주 산책한다", () => {
    const count = (hour: number) => {
      const tally: Record<string, number> = { oliver: 0, hazel: 0, milo: 0, luna: 0, kyle: 0 };
      for (const day of days) for (const id of villageRoamingNeighbors(seoul(day, hour))) tally[id] += 1;
      return tally;
    };
    const morning = count(8);
    expect(Math.min(morning.oliver, morning.kyle)).toBeGreaterThan(Math.max(morning.hazel, morning.luna));
    const day = count(14);
    expect(Math.min(day.hazel, day.milo)).toBeGreaterThan(Math.max(day.luna, day.kyle, day.oliver));
    for (const hour of [19, 23]) {
      const evening = count(hour);
      expect(evening.luna).toBeGreaterThan(Math.max(evening.hazel, evening.kyle));
      expect(Math.min(evening.milo, evening.oliver)).toBeGreaterThan(Math.max(evening.hazel, evening.kyle));
    }
  });

  it("로테이션 이웃 목록은 마을 이웃 주민 전원과 같은 차례다", () => {
    expect(ROAMING_NEIGHBOR_IDS).toEqual(NEIGHBOR_IDS);
  });

  it("산책 중인 이웃의 집", () => {
    expect([...awayHouses(["oliver", "luna"])]).toEqual(["oliverHouse", "lunaHouse"]);
  });
});

describe("날씨를 반영한 산책(비 오는 날은 대폭 줄인다)", () => {
  const dates = Array.from({ length: 40 }, (_, i) => `2026-12-${String((i % 28) + 1).padStart(2, "0")}`);
  const bases = dates.flatMap((d) => [6, 12, 18, 23].map((h) => villageRoamingNeighbors(seoul(d, h))));

  it("맑음·흐림·눈·안개 등 비가 아닌 날씨는 스케줄 그대로(2~3명)다", () => {
    for (const condition of ["CLEAR", "CLOUDY", "OVERCAST", "SNOW", "FOG", null] as const) {
      for (const base of bases) expect(villageRoamingForWeather(base, condition as never)).toBe(base);
    }
  });

  it("비는 0~1명이고 그 한 명은 스케줄에서 고르며, 같은 스케줄이면 결과가 늘 같다", () => {
    const counts = new Set<number>();
    for (const base of bases) {
      const rain = villageRoamingForWeather(base, "RAIN");
      expect(rain.length).toBeLessThanOrEqual(1);
      for (const id of rain) expect(base).toContain(id);
      expect(villageRoamingForWeather(base, "RAIN")).toEqual(rain);
      counts.add(rain.length);
    }
    expect([...counts].sort()).toEqual([0, 1]);
  });

  it("천둥번개는 0명이다(모두 집 안)", () => {
    for (const base of bases) expect(villageRoamingForWeather(base, "THUNDERSTORM")).toEqual([]);
  });
});
