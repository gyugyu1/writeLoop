import { apiFetch } from "@/lib/api/http";
import { getTodayNpcMission } from "@/lib/api/npc-missions";
import { DAY_PHASES } from "@/lib/lobby3d/daylight";
import { WEATHER_CONDITIONS } from "@/lib/lobby3d/weather";
import { ROAM_STATES } from "@/lib/lobby3d/village-roaming";
import {
  NPC_VISIT_PLACE_TAGS, NPC_VISIT_ACTIVITIES, NPC_VISIT_TIMES, NPC_VISIT_WEATHERS,
  homeNpcVisit, npcVisitActivity, npcVisitQuery, npcVisitTime, npcVisitWeather, villageNpcVisit, type NpcVisitContext
} from "@/lib/npc-visit-context";

jest.mock("@/lib/api/http", () => ({
  apiFetch: jest.fn(),
  parseApiError: jest.fn(async () => new Error("조회 실패"))
}));

beforeEach(() => jest.mocked(apiFetch).mockReset());

describe("쿼리 직렬화", () => {
  it("보낼 상황이 없으면 쿼리를 붙이지 않는다(옛 호출과 같은 주소)", () => {
    expect(npcVisitQuery()).toBe("");
    expect(npcVisitQuery(null)).toBe("");
    expect(npcVisitQuery({})).toBe("");
  });

  it("마을 야외는 날씨·시간대·장소·활동을 서버가 읽는 순서와 대문자로 싣는다", () => {
    expect(npcVisitQuery({ weather: "RAIN", timeOfDay: "EVENING", location: "VILLAGE", activity: "BENCH_READ" }))
      .toBe("?weather=RAIN&timeOfDay=EVENING&location=VILLAGE&activity=BENCH_READ");
  });

  it.each(NPC_VISIT_PLACE_TAGS)("마을 대상 %s를 그대로 직렬화하고 실내와 수다는 생략한다", placeTag => {
    expect(npcVisitQuery({ location: "VILLAGE", placeTag })).toBe(`?location=VILLAGE&placeTag=${placeTag}`);
    expect(npcVisitQuery({ location: "HOME", placeTag })).toBe("?location=HOME");
    expect(npcVisitQuery({ location: "VILLAGE", activity: "SOCIAL", placeTag })).toBe("?location=VILLAGE&activity=SOCIAL");
  });
  it.each(["bench", "SIGN", "", null])("미지원 태그 %s는 생략한다", placeTag => {
    expect(npcVisitQuery({ location: "VILLAGE", placeTag } as NpcVisitContext)).toBe("?location=VILLAGE");
  });

  it("엿들은 수다(chatterId·chatterPartner)는 마을 야외에서 둘 다 있을 때만 맨 뒤에 짝으로 싣는다", () => {
    expect(npcVisitQuery({ location: "VILLAGE", activity: "SOCIAL", chatterId: "milo-kyle-1", chatterPartner: "milo" }))
      .toBe("?location=VILLAGE&activity=SOCIAL&chatterId=milo-kyle-1&chatterPartner=milo");
    expect(npcVisitQuery({ location: "HOME", chatterId: "milo-kyle-1", chatterPartner: "milo" })).toBe("?location=HOME");
    expect(npcVisitQuery({ location: "VILLAGE", chatterId: "milo-kyle-1" })).toBe("?location=VILLAGE");
    expect(npcVisitQuery({ location: "VILLAGE", chatterPartner: "milo" })).toBe("?location=VILLAGE");
  });

  it.each([
    ["milo kyle", "milo"], ["MILO-KYLE-1", "milo"], ["milo-kyle-1&x=1", "milo"], ["", "milo"], ["milo-kyle-1", "Milo"],
    ["milo-kyle-1", "mi lo"], ["a".repeat(65), "milo"]
  ])("모양이 다른 수다 맥락(%s, %s)은 둘 다 버린다", (chatterId, chatterPartner) => {
    expect(npcVisitQuery({ location: "VILLAGE", chatterId, chatterPartner })).toBe("?location=VILLAGE");
  });

  it("villageNpcVisit는 엿들은 수다를 chatterId·chatterPartner로 옮기고, 없으면 키를 두지 않는다", () => {
    expect(villageNpcVisit({ activity: "SOCIAL", chatter: { id: "hazel-luna-2", partner: "luna" } }))
      .toEqual({ location: "VILLAGE", activity: "SOCIAL", chatterId: "hazel-luna-2", chatterPartner: "luna" });
    expect(villageNpcVisit({ activity: "WALK" })).toEqual({ location: "VILLAGE", activity: "WALK" });
  });

  it("집 안은 활동을 싣지 않는다(활동이 들어와도 버린다)", () => {
    expect(npcVisitQuery({ weather: "CLEAR", timeOfDay: "MORNING", location: "HOME" })).toBe("?weather=CLEAR&timeOfDay=MORNING&location=HOME");
    expect(npcVisitQuery({ location: "HOME", activity: "FISH" })).toBe("?location=HOME");
    expect(npcVisitQuery({ activity: "FISH" })).toBe("");
  });

  it("일부만 있으면 있는 것만 싣는다", () => {
    expect(npcVisitQuery({ timeOfDay: "NIGHT" })).toBe("?timeOfDay=NIGHT");
    expect(npcVisitQuery({ location: "VILLAGE" })).toBe("?location=VILLAGE");
  });

  it("서버가 알아보지 못하는 값(소문자·모르는 값)은 싣지 않는다", () => {
    const wrong = { weather: "rain", timeOfDay: "AFTERNOON", location: "village", activity: "DANCE" } as unknown as NpcVisitContext;
    expect(npcVisitQuery(wrong)).toBe("");
    expect(npcVisitQuery({ ...wrong, location: "VILLAGE" })).toBe("?location=VILLAGE");
  });
});

describe("마을 값 → 서버 값", () => {
  it("날씨 7종은 서버가 허용하는 대문자 5종으로만 옮긴다", () => {
    const mapped = WEATHER_CONDITIONS.map((condition) => npcVisitWeather(condition));
    for (const value of mapped) expect(NPC_VISIT_WEATHERS).toContain(value);
    expect(npcVisitWeather("PARTLY_CLOUDY")).toBe("CLEAR");
    expect(npcVisitWeather("OVERCAST")).toBe("CLOUDY");
    expect(npcVisitWeather("FOG")).toBe("CLOUDY");
    expect(npcVisitWeather("RAIN")).toBe("RAIN");
    expect(npcVisitWeather("SNOW")).toBe("SNOW");
    expect(npcVisitWeather("THUNDERSTORM")).toBe("THUNDERSTORM");
    expect(npcVisitWeather(undefined)).toBeUndefined();
  });

  it("하루의 때 8단계는 서버 시간대 4종으로만 옮긴다", () => {
    for (const phase of DAY_PHASES) expect(NPC_VISIT_TIMES).toContain(npcVisitTime(phase));
    expect(npcVisitTime("morning")).toBe("MORNING");
    expect(npcVisitTime("day")).toBe("DAY");
    expect(npcVisitTime("sunset")).toBe("EVENING");
    expect(npcVisitTime("night")).toBe("NIGHT");
    expect(npcVisitTime(null)).toBeUndefined();
  });

  it("산책 이웃의 직전 활동을 서버 활동으로 옮긴다", () => {
    expect(npcVisitActivity("walk")).toBe("WALK");
    expect(npcVisitActivity("greetPlayer")).toBe("WALK");
    expect(npcVisitActivity("idle")).toBe("IDLE");
    expect(npcVisitActivity("fidget")).toBe("IDLE");
    expect(npcVisitActivity("hobby")).toBe("IDLE");
    expect(npcVisitActivity("sit", "read")).toBe("BENCH_READ");
    expect(npcVisitActivity("sit", "daydream")).toBe("BENCH_DAYDREAM");
    expect(npcVisitActivity("fish")).toBe("FISH");
    expect(npcVisitActivity("jog")).toBe("JOG");
    expect(npcVisitActivity("water")).toBe("WATER");
    expect(npcVisitActivity("social")).toBe("SOCIAL");
    // 이미 대화 자세라 직전 활동을 알 수 없으면 보내지 않는다
    expect(npcVisitActivity("talking")).toBeUndefined();
    expect(npcVisitActivity(undefined)).toBeUndefined();
  });

  it("모든 산책 상태는 서버가 허용하는 활동이거나 생략이다", () => {
    for (const state of ROAM_STATES) {
      const activity = npcVisitActivity(state, "read");
      if (activity !== undefined) expect(NPC_VISIT_ACTIVITIES).toContain(activity);
    }
  });
});

describe("상황 만들기", () => {
  it("집 안: 장소 HOME에 날씨·시간대, 활동은 없다", () => {
    expect(homeNpcVisit({ weather: "RAIN", phase: "day" })).toEqual({ weather: "RAIN", timeOfDay: "DAY", location: "HOME" });
  });

  it("마을 야외: 장소 VILLAGE와 이웃의 활동이 함께 간다", () => {
    expect(villageNpcVisit({ weather: "CLEAR", phase: "morning", activity: "FISH" }))
      .toEqual({ weather: "CLEAR", timeOfDay: "MORNING", location: "VILLAGE", activity: "FISH" });
  });

  it("활동이나 날씨를 모르면 그 키를 뺀다", () => {
    expect(villageNpcVisit({ phase: "night" })).toEqual({ timeOfDay: "NIGHT", location: "VILLAGE" });
    expect(homeNpcVisit({})).toEqual({ location: "HOME" });
  });
});

describe("getTodayNpcMission", () => {
  const ok = () => jest.mocked(apiFetch).mockResolvedValueOnce({ ok: true, json: async () => ({ id: 1 }) } as Response);

  it("상황 없이 부르면 예전과 같은 주소로 조회한다", async () => {
    ok();
    await getTodayNpcMission("oliver");
    expect(apiFetch).toHaveBeenCalledWith("/api/npc-missions/oliver/today", { headers: { "X-Npc-Mood-UX": "1" } });
  });

  it("상황을 주면 대문자 쿼리로 붙여 조회한다", async () => {
    ok();
    await getTodayNpcMission("luna", villageNpcVisit({ weather: "OVERCAST", phase: "dusk", activity: "BENCH_DAYDREAM", placeTag: "BENCH" }));
    expect(apiFetch).toHaveBeenCalledWith("/api/npc-missions/luna/today?weather=CLOUDY&timeOfDay=EVENING&location=VILLAGE&activity=BENCH_DAYDREAM&placeTag=BENCH", { headers: { "X-Npc-Mood-UX": "1" } });
  });

  it("수다를 엿듣고 말을 걸면 GET /today에 chatterId·chatterPartner를 함께 보낸다", async () => {
    ok();
    await getTodayNpcMission("kyle", villageNpcVisit({ weather: "CLEAR", phase: "day", activity: "SOCIAL", chatter: { id: "milo-kyle-1", partner: "milo" } }));
    expect(apiFetch).toHaveBeenCalledWith("/api/npc-missions/kyle/today?weather=CLEAR&timeOfDay=DAY&location=VILLAGE&activity=SOCIAL&chatterId=milo-kyle-1&chatterPartner=milo",
      { headers: { "X-Npc-Mood-UX": "1" } });
  });

  it("집 안 상황은 활동 없이 조회한다", async () => {
    ok();
    await getTodayNpcMission("milo", homeNpcVisit({ weather: "SNOW", phase: "predawn" }));
    expect(apiFetch).toHaveBeenCalledWith("/api/npc-missions/milo/today?weather=SNOW&timeOfDay=NIGHT&location=HOME", { headers: { "X-Npc-Mood-UX": "1" } });
  });
});
