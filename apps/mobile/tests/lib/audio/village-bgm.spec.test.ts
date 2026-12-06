// 마을 배경음악 시나리오(02-qa-scenarios.md)의 [T]를 옮긴 테스트. 기대값은 시나리오에서만 가져온다.
// 마을 곡 규칙 개편(2026-12-06 사용자 요청): 날씨 곡(비·눈·흐림)이 먼저, 맑음·구름 조금은 하루의 때 5단계(새벽·아침·오후·노을·밤) 고정 곡. 낮 곡 번갈아 틀기와 저장은 없앴다.
// expo-audio는 가짜로 대신하고, 시간은 가짜 타이머로 흘린다.
import fs from "node:fs";
import path from "node:path";
import { AppState } from "react-native";

import { setSoundSetting } from "@/lib/audio/sound-settings";
import { DAY_PHASES, dayPhaseOf, phasePresetHours, sunPosition, type DayPhase } from "@/lib/lobby3d/daylight";
import { WEATHER_CONDITIONS, type WeatherCondition } from "@/lib/lobby3d/weather";
import {
  VILLAGE_AMBIENCE_VOLUME,
  VILLAGE_THUNDER_INDOOR_RATIO,
  VILLAGE_THUNDER_VOLUME,
  VILLAGE_WEATHER_VOLUMES,
  type VillageBgmPlace,
  playVillageThunder,
  resetVillageBgmForTest,
  scheduleVillageThunder,
  setVillageBgmArea,
  setVillageBgmHomeFocused,
  setVillageBgmWeather,
  setVillageBgmWriting,
  villageBgmGroupOf,
  villageWeatherAmbienceOf,
  villageWeatherBgmOf
} from "@/lib/audio/village-bgm";

class FakePlayer {
  source: unknown;
  volume = 1;
  loop = false;
  playing = false;
  removed = false;
  playCalls = 0;
  pauseCalls = 0;
  seekCalls = 0;
  listeners: Array<(status: { didJustFinish: boolean }) => void> = [];
  constructor(source: unknown) {
    this.source = source;
  }
  play() {
    this.playCalls += 1;
    this.playing = true;
  }
  pause() {
    this.pauseCalls += 1;
    this.playing = false;
  }
  seekTo() {
    this.seekCalls += 1;
  }
  remove() {
    this.removed = true;
    this.playing = false;
  }
  addListener(_event: string, listener: (status: { didJustFinish: boolean }) => void) {
    this.listeners.push(listener);
    return { remove: () => (this.listeners = this.listeners.filter((l) => l !== listener)) };
  }
  finish() {
    for (const l of [...this.listeners]) l({ didJustFinish: true });
  }
}

// 파일이 테스트 환경에서 같은 번호가 되므로, 곡을 구별하려고 파일마다 다른 값으로 대신한다
jest.mock("../../../assets/audio/village_day.m4a", () => "A");
jest.mock("../../../assets/audio/village_day_cheerful.m4a", () => "B");
jest.mock("../../../assets/audio/village_sunset.m4a", () => "S");
jest.mock("../../../assets/audio/village_night.m4a", () => "N");
jest.mock("../../../assets/audio/village_dawn.m4a", () => "D");
jest.mock("../../../assets/audio/village_rain.m4a", () => "RN");
jest.mock("../../../assets/audio/village_snow.m4a", () => "SN");
jest.mock("../../../assets/audio/village_cloudy.m4a", () => "CL");
jest.mock("../../../assets/audio/room_bgm.m4a", () => "R");
jest.mock("../../../assets/audio/shop_furniture.m4a", () => "F");
jest.mock("../../../assets/audio/shop_clothing.m4a", () => "C");
jest.mock("../../../assets/audio/shop_hair_salon.m4a", () => "H");
jest.mock("../../../assets/audio/shop_makeup.m4a", () => "M");
jest.mock("../../../assets/audio/house_oliver.m4a", () => "OL");
jest.mock("../../../assets/audio/house_hazel.m4a", () => "HZ");
jest.mock("../../../assets/audio/village_ambience_day.m4a", () => "AD");
jest.mock("../../../assets/audio/village_ambience_night.m4a", () => "AN");
jest.mock("../../../assets/audio/ambience-rain.m4a", () => "WR");
jest.mock("../../../assets/audio/ambience-heavy-rain.m4a", () => "WS");
jest.mock("../../../assets/audio/ambience-wind.m4a", () => "WW");
jest.mock("../../../assets/audio/ambience-ocean.m4a", () => "OC");
jest.mock("../../../assets/audio/sfx-thunder.m4a", () => "TH");
jest.mock("expo-audio", () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }));

const audio = jest.requireMock("expo-audio") as { createAudioPlayer: jest.Mock; setAudioModeAsync: jest.Mock };
const A = require("../../../assets/audio/village_day.m4a");
const B = require("../../../assets/audio/village_day_cheerful.m4a");
const S = require("../../../assets/audio/village_sunset.m4a");
const N = require("../../../assets/audio/village_night.m4a");
const D = require("../../../assets/audio/village_dawn.m4a");
const RN = require("../../../assets/audio/village_rain.m4a");
const SN = require("../../../assets/audio/village_snow.m4a");
const CL = require("../../../assets/audio/village_cloudy.m4a");
const R = require("../../../assets/audio/room_bgm.m4a");
const F = require("../../../assets/audio/shop_furniture.m4a");
const C = require("../../../assets/audio/shop_clothing.m4a");
const H = require("../../../assets/audio/shop_hair_salon.m4a");
const M = require("../../../assets/audio/shop_makeup.m4a");
const OL = require("../../../assets/audio/house_oliver.m4a");
const HZ = require("../../../assets/audio/house_hazel.m4a");
const AD = require("../../../assets/audio/village_ambience_day.m4a");
const AN = require("../../../assets/audio/village_ambience_night.m4a");
const WR = require("../../../assets/audio/ambience-rain.m4a");
const WS = require("../../../assets/audio/ambience-heavy-rain.m4a");
const WW = require("../../../assets/audio/ambience-wind.m4a");
const OC = require("../../../assets/audio/ambience-ocean.m4a");
const TH = require("../../../assets/audio/sfx-thunder.m4a");
const AMBIENCE_SOURCES = new Set<unknown>([AD, AN, WR, WS, WW]);

// 배경음악 곡 플레이어와 환경음 플레이어를 따로 모은다(앞의 시나리오는 곡만 센다)
let players: FakePlayer[] = [];
let ambPlayers: FakePlayer[] = [];
let thunderPlayers: FakePlayer[] = [];
let oceanPlayers: FakePlayer[] = [];
let appListener: ((s: string) => void) | null = null;
const alive = () => players.filter((p) => !p.removed);
const playingNow = () => alive().filter((p) => p.playing);
const tick = (ms = 0) => jest.advanceTimersByTimeAsync(ms);
const NAMES = new Map<unknown, string>([[A, "A"], [B, "B"], [S, "S"], [N, "N"], [D, "D"], [RN, "RN"], [SN, "SN"], [CL, "CL"], [R, "R"], [F, "F"], [C, "C"], [H, "H"], [M, "M"], [OL, "OL"], [HZ, "HZ"]]);
const nameOf = (p: FakePlayer) => NAMES.get(p.source) ?? "?";
const aliveNames = () => alive().map(nameOf);
const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);

async function enter(phase: DayPhase = "day") {
  setVillageBgmHomeFocused(true);
  setVillageBgmArea("village", phase);
  await tick(0);
}
async function leaveHome() {
  setVillageBgmHomeFocused(false);
  await tick(1000);
}
async function openWriting() {
  setVillageBgmWriting(true);
  setVillageBgmHomeFocused(false);
  await tick(1000);
}
async function setApp(state: string) {
  appListener?.(state);
  await tick(0);
}

beforeEach(() => {
  jest.useFakeTimers();
  players = [];
  ambPlayers = [];
  thunderPlayers = [];
  oceanPlayers = [];
  appListener = null;
  warn.mockClear();
  audio.createAudioPlayer.mockReset();
  audio.createAudioPlayer.mockImplementation((source: unknown) => {
    const p = new FakePlayer(source);
    (AMBIENCE_SOURCES.has(source) ? ambPlayers : source === TH ? thunderPlayers : source === OC ? oceanPlayers : players).push(p);
    return p;
  });
  audio.setAudioModeAsync.mockReset();
  audio.setAudioModeAsync.mockResolvedValue(undefined);
  jest.spyOn(AppState, "addEventListener").mockImplementation(((_t: string, l: (s: string) => void) => {
    appListener = l;
    return { remove: () => undefined };
  }) as never);
  (AppState as unknown as { currentState: string }).currentState = "active";
  resetVillageBgmForTest();
});

afterEach(() => {
  resetVillageBgmForTest();
  jest.useRealTimers();
});

const assetsDir = path.resolve(__dirname, "../../../assets/audio");
const srcDir = path.resolve(__dirname, "../../../src");

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

describe("하루의 때 8단계 → 곡 5단계, 날씨 곡 우선", () => {
  it("맑음에서 새벽(여명)·아침·오후(한낮·골든아워)·노을(석양)·밤(깊은 새벽·어스름·밤)으로 가른다(8단계 빠짐없이)", () => {
    const groups = Object.fromEntries(DAY_PHASES.map((phase) => [phase, villageBgmGroupOf(phase)]));
    expect(groups).toEqual({
      predawn: "night",
      dawn: "dawn",
      morning: "morning",
      day: "afternoon",
      golden_hour: "afternoon",
      sunset: "sunset",
      dusk: "night",
      night: "night"
    });
    // 날씨를 모를 때(null)와 구름 조금도 맑음과 같다
    for (const phase of DAY_PHASES) {
      expect(villageBgmGroupOf(phase, null)).toBe(groups[phase]);
      expect(villageBgmGroupOf(phase, "PARTLY_CLOUDY")).toBe(groups[phase]);
      expect(villageBgmGroupOf(phase, "CLEAR")).toBe(groups[phase]);
    }
  });
  it("날씨 곡은 밤·노을 포함 모든 때에서 하루의 때 곡보다 먼저다: 비·폭우·천둥은 비, 눈은 눈, 흐림·안개는 흐림", () => {
    const expected: Record<WeatherCondition, string | null> = { CLEAR: null, PARTLY_CLOUDY: null, OVERCAST: "cloudy", FOG: "cloudy", RAIN: "rain", THUNDERSTORM: "rain", SNOW: "snow" };
    for (const condition of WEATHER_CONDITIONS) {
      expect(villageWeatherBgmOf(condition)).toBe(expected[condition]);
      for (const phase of DAY_PHASES) {
        expect(villageBgmGroupOf(phase, condition)).toBe(expected[condition] ?? villageBgmGroupOf(phase));
      }
    }
    expect(villageWeatherBgmOf(null)).toBeNull();
  });
  it("개발 화면의 8단계 시간대 단추(phasePresetHours)가 고른 시각은 곧 그 때이고, 곡도 그 때의 곡이다(사계절)", () => {
    const expectedGroup: Record<DayPhase, string> = { predawn: "night", dawn: "dawn", morning: "morning", day: "afternoon", golden_hour: "afternoon", sunset: "sunset", dusk: "night", night: "night" };
    for (const month of [3, 6, 9, 12]) {
      for (const phase of DAY_PHASES) {
        const hours = phasePresetHours(phase, month);
        const date = new Date(2026, month - 1, 15, Math.floor(hours), Math.round((hours % 1) * 60));
        const found = dayPhaseOf(sunPosition(date));
        expect({ month, phase, found }).toEqual({ month, phase, found: phase });
        expect(villageBgmGroupOf(found)).toBe(expectedGroup[phase]);
      }
    }
  });
});

describe("[spec] 자산·의존성 (S01~S06)", () => {
  // 발소리(2026-11-29)를 더하며 바꿈: 발소리 파일은 하위 폴더 footsteps에 둔다. 가게 곡 둘(2026-11-29)을 더하며 바꿈
  // 날씨 소리(2026-12-04)를 더하며 바꿈: 날씨 환경음 셋(비·폭우·바람)과 천둥 원샷 하나
  // 방 곡(2026-12-04)을 더하며 바꿈: 방 배경음악 하나
  // 미용실·메이크업 숍 곡(2026-12-04)을 더하며 바꿈: 가게 곡 둘 더
  // 이웃집 곡·우정 팡파르(2026-12-04)를 더하며 바꿈: 올리버 집·헤이즐 집 곡 둘, 팡파르 하나 더
  // 마을 날씨·새벽 곡(2026-12-06)을 더하며 바꿈: 비·눈·흐림·새벽 곡 넷 더
  // 바다 파도소리(2026-12-06)를 더하며 바꿈: 해안 환경음 하나 더
  it("S01 오디오 폴더의 파일은 M4A 스물셋(마을 여덟·방 하나·가게 넷·이웃집 둘·마을 환경음 둘·날씨 환경음 셋·바다 파도소리 하나·천둥 하나·우정 팡파르 하나)와 출처 문서이고, 하위 폴더는 발소리(footsteps)·로비 효과음(sfx) 둘이다", () => {
    const entries = fs.readdirSync(assetsDir, { withFileTypes: true });
    expect(entries.filter((e) => e.isFile()).map((e) => e.name).sort()).toEqual([
      "CREDITS.md",
      "ambience-heavy-rain.m4a",
      "ambience-ocean.m4a",
      "ambience-rain.m4a",
      "ambience-wind.m4a",
      "house_hazel.m4a",
      "house_oliver.m4a",
      "room_bgm.m4a",
      "sfx-friendship-fanfare.m4a",
      "sfx-thunder.m4a",
      "shop_clothing.m4a",
      "shop_furniture.m4a",
      "shop_hair_salon.m4a",
      "shop_makeup.m4a",
      "village_ambience_day.m4a",
      "village_ambience_night.m4a",
      "village_cloudy.m4a",
      "village_dawn.m4a",
      "village_day.m4a",
      "village_day_cheerful.m4a",
      "village_night.m4a",
      "village_rain.m4a",
      "village_snow.m4a",
      "village_sunset.m4a"
    ]);
    expect(entries.filter((e) => e.isDirectory()).map((e) => e.name).sort()).toEqual(["footsteps", "sfx"]);
  });
  it.each([
    "village_day.m4a",
    "village_day_cheerful.m4a",
    "village_night.m4a",
    "village_sunset.m4a",
    "village_dawn.m4a",
    "village_rain.m4a",
    "village_snow.m4a",
    "village_cloudy.m4a",
    "room_bgm.m4a",
    "shop_furniture.m4a",
    "shop_clothing.m4a",
    "shop_hair_salon.m4a",
    "shop_makeup.m4a",
    "house_oliver.m4a",
    "house_hazel.m4a",
    "village_ambience_day.m4a",
    "village_ambience_night.m4a",
    "ambience-rain.m4a",
    "ambience-heavy-rain.m4a",
    "ambience-wind.m4a",
    "ambience-ocean.m4a",
    "sfx-thunder.m4a",
    "sfx-friendship-fanfare.m4a"
  ])("S02 %s는 유효한 ftyp 헤더가 있는 1.5 MB 이하의 파일이다", (name) => {
    const file = fs.readFileSync(path.join(assetsDir, name));
    expect(file.length).toBeGreaterThan(16);
    expect(file.length).toBeLessThanOrEqual(1_500_000);
    expect(file.toString("ascii", 4, 8)).toBe("ftyp");
    const ftypSize = file.readUInt32BE(0);
    expect(ftypSize).toBeGreaterThanOrEqual(16);
    expect(ftypSize).toBeLessThan(file.length);
  });
  it.each(["village_dawn.m4a", "village_rain.m4a", "village_snow.m4a", "village_cloudy.m4a"])(
    "S02 %s는 BGM 규격이다: AAC(mp4a) 스테레오 44.1kHz, moov가 mdat보다 앞(faststart), 평균 비트레이트 64k 안팎",
    (name) => {
      const file = fs.readFileSync(path.join(assetsDir, name));
      const moov = file.indexOf("moov");
      const mdat = file.indexOf("mdat");
      expect(moov).toBeGreaterThan(0);
      expect(mdat).toBeGreaterThan(moov);
      const mp4a = file.indexOf("mp4a");
      expect(mp4a).toBeGreaterThan(0);
      expect(file.readUInt16BE(mp4a + 4 + 16)).toBe(2);
      expect(file.readUInt16BE(mp4a + 4 + 24)).toBe(44100);
      // 2분 안팎의 곡(1.5 MB 이하면 64k는 한참 아래 비트레이트가 아니다)
      expect(file.length).toBeGreaterThan(800_000);
    }
  );
  it("S02 ambience-ocean.m4a는 환경음 규격이다: AAC(mp4a) 모노 44.1kHz, moov가 mdat보다 앞(faststart), 600 KB 이하, 약 47초 루프(48k 안팎)", () => {
    const file = fs.readFileSync(path.join(assetsDir, "ambience-ocean.m4a"));
    expect(file.length).toBeLessThanOrEqual(600_000);
    const moov = file.indexOf("moov");
    const mdat = file.indexOf("mdat");
    expect(moov).toBeGreaterThan(0);
    expect(mdat).toBeGreaterThan(moov);
    const mp4a = file.indexOf("mp4a");
    expect(mp4a).toBeGreaterThan(0);
    expect(file.readUInt16BE(mp4a + 4 + 16)).toBe(1);
    expect(file.readUInt16BE(mp4a + 4 + 24)).toBe(44100);
    // 약 47초 × 48 kbps ≈ 280 KB: 너무 작으면 루프가 짧거나 비트레이트가 규격 밖이다
    expect(file.length).toBeGreaterThan(150_000);
  });
  it("S03 expo-audio는 있고 expo-av는 없다", () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../package.json"), "utf8"));
    expect(pkg.dependencies["expo-audio"]).toBeDefined();
    expect(pkg.dependencies["expo-av"]).toBeUndefined();
  });
  it("S04 src의 코드가 배경음·날씨음 파일을 require로 연결한다", () => {
    const code = walk(srcDir).filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(f, "utf8")).join("\n");
    for (const name of [
      "village_day.m4a",
      "village_day_cheerful.m4a",
      "village_night.m4a",
      "village_sunset.m4a",
      "village_dawn.m4a",
      "village_rain.m4a",
      "village_snow.m4a",
      "village_cloudy.m4a",
      "room_bgm.m4a",
      "shop_furniture.m4a",
      "shop_clothing.m4a",
      "shop_hair_salon.m4a",
      "shop_makeup.m4a",
      "house_oliver.m4a",
      "house_hazel.m4a",
      "ambience-rain.m4a",
      "ambience-heavy-rain.m4a",
      "ambience-wind.m4a",
      "ambience-ocean.m4a",
      "sfx-thunder.m4a",
      "sfx-friendship-fanfare.m4a"
    ]) {
      expect(code).toMatch(new RegExp(`require\\(["'][^"']*assets/audio/${name.replace(".", "\\.")}["']\\)`));
    }
  });
  // 발소리·효과음(2026-11-29)을 더하며 바꿈: 그 플레이어는 각 관리 모듈이 만든다. NPC 말소리(2026-12-05)도 자기 플레이어를 상한(4개)·정리와 함께 관리한다
  it("S06 플레이어 생성은 관리 모듈(배경음악·발소리·효과음·NPC 말소리)에서만 일어난다", () => {
    const users = walk(srcDir).filter((f) => /\.tsx?$/.test(f)).filter((f) => /createAudioPlayer|useAudioPlayer|new AudioPlayer/.test(fs.readFileSync(f, "utf8")));
    expect(users.map((f) => path.basename(f)).sort()).toEqual(["footstep-output.ts", "npc-voice.ts", "sfx.ts", "village-bgm.ts"]);
  });
});

describe("[spec] 시작과 곡 고르기 (S07~S14, S52)", () => {
  it("S08 마을·포그라운드면 시간대 묶음의 곡 하나를 튼다", async () => {
    await enter("day");
    expect(playingNow().map(nameOf)).toEqual(["A"]);
  });
  it("S07 정상 흐름에서는 살아 있는 플레이어가 하나다", async () => {
    await enter("day");
    setVillageBgmArea("village", "sunset");
    await tick(3000);
    expect(alive()).toHaveLength(1);
  });
  it("S09 로비가 닫혀 구역이 없으면 틀지 않는다", async () => {
    setVillageBgmHomeFocused(true);
    setVillageBgmArea(null, "day");
    await tick(3000);
    expect(players).toHaveLength(0);
  });
  it("S09 홈이 초점을 잃었으면 틀지 않는다", async () => {
    setVillageBgmHomeFocused(false);
    setVillageBgmArea("village", "day");
    await tick(3000);
    expect(players).toHaveLength(0);
  });
  it("S09 앱이 백그라운드면 틀지 않는다", async () => {
    (AppState as unknown as { currentState: string }).currentState = "background";
    resetVillageBgmForTest();
    await enter("day");
    await tick(3000);
    expect(playingNow()).toHaveLength(0);
  });
  it.each([
    ["morning", "B"],
    ["day", "A"],
    ["golden_hour", "A"],
    ["sunset", "S"],
    ["dusk", "N"],
    ["night", "N"],
    ["predawn", "N"],
    ["dawn", "D"]
  ] as const)("S10 %s 로 들어가면 %s", async (phase, name) => {
    await enter(phase);
    expect(aliveNames()).toEqual([name]);
  });
  it("S11 마을 오후는 늘 포근한 곡 A, 아침은 늘 명랑한 곡 B로 시작한다(기기 기록이 없다)", async () => {
    await enter("day");
    expect(aliveNames()).toEqual(["A"]);
    await leaveHome();
    resetVillageBgmForTest();
    players = [];
    await enter("day");
    expect(aliveNames()).toEqual(["A"]);
    await leaveHome();
    resetVillageBgmForTest();
    players = [];
    await enter("morning");
    expect(aliveNames()).toEqual(["B"]);
  });
  it("S12 마을에 다시 들어오거나 모듈을 다시 불러와도 같은 때에는 같은 곡이다(저장·번갈아 틀기 없음)", async () => {
    for (const [phase, name] of [["morning", "B"], ["golden_hour", "A"], ["sunset", "S"], ["night", "N"], ["dawn", "D"]] as const) {
      for (let round = 0; round < 3; round += 1) {
        resetVillageBgmForTest();
        players = [];
        await enter(phase);
        expect(aliveNames()).toEqual([name]);
        await leaveHome();
      }
    }
  });
  it("S13 곡이 끝나도(재생 상태 알림) 다른 곡으로 넘어가지 않고, 모든 마을 곡은 되풀이한다", async () => {
    for (const phase of DAY_PHASES) {
      resetVillageBgmForTest();
      players = [];
      await enter(phase);
      const p = alive()[0];
      expect(p.loop).toBe(true);
      expect(p.listeners).toHaveLength(0);
      p.finish();
      await tick(0);
      expect(alive()).toEqual([p]);
      expect(players).toHaveLength(1);
    }
  });
  it("S52 구역이 없으면 플레이어를 만들지 않는다", async () => {
    setVillageBgmHomeFocused(true);
    setVillageBgmArea(null, "night");
    await tick(5000);
    expect(audio.createAudioPlayer).not.toHaveBeenCalled();
  });
});

describe("[spec] 곡 되풀이 (S15, S16)", () => {
  it("S15 아침·오후 곡도 되풀이하고 번갈아 넘어가지 않는다(플레이어는 하나)", async () => {
    for (const [phase, name] of [["morning", "B"], ["day", "A"]] as const) {
      resetVillageBgmForTest();
      players = [];
      await enter(phase);
      for (let i = 0; i < 4; i += 1) {
        expect(aliveNames()).toEqual([name]);
        expect(alive()).toHaveLength(1);
        expect(alive()[0].loop).toBe(true);
        alive()[0].finish();
        await tick(0);
        expect(alive()[0].playing).toBe(true);
      }
      expect(players).toHaveLength(1);
    }
  });
  it("S16 밤 곡은 되풀이하고 다른 곡으로 넘어가지 않는다", async () => {
    await enter("night");
    const p = alive()[0];
    expect(p.loop).toBe(true);
    p.finish();
    await tick(0);
    expect(aliveNames()).toEqual(["N"]);
    expect(players).toHaveLength(1);
  });
});

describe("[spec] 낮·밤 전환 (S17~S20)", () => {
  it("S17 낮→밤은 1.5초 겹쳐 바꾼 뒤 나간 곡을 해제한다", async () => {
    await enter("sunset");
    const day = alive()[0];
    setVillageBgmArea("village", "dusk");
    await tick(750);
    expect(alive()).toHaveLength(2);
    const night = alive().find((p) => p !== day)!;
    expect(nameOf(night)).toBe("N");
    expect(day.volume).toBeLessThan(1);
    expect(day.volume).toBeGreaterThan(0);
    expect(night.volume).toBeGreaterThan(0);
    expect(night.volume).toBeLessThan(1);
    await tick(900);
    expect(day.removed).toBe(true);
    expect(aliveNames()).toEqual(["N"]);
    expect(night.volume).toBeCloseTo(1, 2);
  });
  it("S18 새벽→아침→오후도 그때마다 겹쳐 바꾼다", async () => {
    await enter("dawn");
    const dawn = alive()[0];
    expect(nameOf(dawn)).toBe("D");
    setVillageBgmArea("village", "morning");
    await tick(750);
    expect(alive()).toHaveLength(2);
    expect(alive().map(nameOf).sort()).toEqual(["B", "D"]);
    await tick(900);
    expect(dawn.removed).toBe(true);
    expect(aliveNames()).toEqual(["B"]);
    const morning = alive()[0];
    setVillageBgmArea("village", "day");
    await tick(750);
    expect(alive().map(nameOf).sort()).toEqual(["A", "B"]);
    await tick(900);
    expect(morning.removed).toBe(true);
    expect(aliveNames()).toEqual(["A"]);
  });
  it("S19 같은 곡 안의 시간대 변화(한낮↔골든아워, 어스름·밤·깊은 새벽)는 곡을 바꾸지 않는다", async () => {
    for (const [from, to] of [
      ["day", "golden_hour"],
      ["golden_hour", "day"],
      ["dusk", "night"],
      ["night", "predawn"],
      ["predawn", "dusk"]
    ] as const) {
      resetVillageBgmForTest();
      players = [];
      await enter(from);
      const p = alive()[0];
      setVillageBgmArea("village", to);
      await tick(3000);
      expect(players).toHaveLength(1);
      expect(alive()[0]).toBe(p);
      expect(p.removed).toBe(false);
      expect(p.seekCalls).toBe(0);
      expect(p.playing).toBe(true);
    }
  });
  it("S20 같은 값이 다시 전달돼도 플레이어를 새로 만들지 않는다", async () => {
    await enter("day");
    const p = alive()[0];
    for (let i = 0; i < 5; i += 1) {
      setVillageBgmHomeFocused(true);
      setVillageBgmArea("village", "day");
      await tick(500);
    }
    expect(players).toHaveLength(1);
    expect(alive()[0]).toBe(p);
    expect(p.pauseCalls).toBe(0);
  });
});

describe("[spec] 영작 화면 (S22~S27)", () => {
  it("S22 영작 화면을 열면 끄지 않고 0.6초에 걸쳐 평소의 40%로 낮춘다", async () => {
    await enter("day");
    const p = alive()[0];
    expect(p.volume).toBe(1);
    setVillageBgmWriting(true);
    setVillageBgmHomeFocused(false);
    await tick(300);
    expect(p.volume).toBeLessThan(1);
    expect(p.volume).toBeGreaterThan(0.4);
    await tick(400);
    expect(p.volume).toBeCloseTo(0.4, 2);
    expect(p.pauseCalls).toBe(0);
    expect(p.removed).toBe(false);
    expect(p.seekCalls).toBe(0);
    expect(players).toHaveLength(1);
    expect(p.playing).toBe(true);
  });
  it("S23 영작 화면 사이를 오가는 동안 낮춘 채 이어 간다", async () => {
    await enter("day");
    const p = alive()[0];
    await openWriting();
    // 다음 영작 화면이 먼저 초점을 얻고 앞 화면이 뒤에 잃는 경우
    setVillageBgmWriting(true);
    setVillageBgmWriting(false);
    await tick(3000);
    // 앞 화면이 잃은 뒤 다음 화면이 얻는 경우
    setVillageBgmWriting(false);
    await tick(100);
    setVillageBgmWriting(true);
    await tick(3000);
    expect(players).toHaveLength(1);
    expect(p.removed).toBe(false);
    expect(p.volume).toBeCloseTo(0.4, 2);
    expect(p.playing).toBe(true);
  });
  it("S24 영작 화면 중 묶음이 바뀌면 겹쳐 바꾸되 볼륨은 40%를 넘지 않는다", async () => {
    await enter("day");
    await openWriting();
    const day = alive()[0];
    setVillageBgmArea("village", "night");
    let max = 0;
    for (let t = 0; t < 1600; t += 50) {
      await tick(50);
      for (const p of alive()) max = Math.max(max, p.volume);
      expect(alive().length).toBeLessThanOrEqual(2);
    }
    expect(max).toBeLessThanOrEqual(0.4 + 1e-6);
    expect(day.removed).toBe(true);
    expect(aliveNames()).toEqual(["N"]);
    expect(alive()[0].volume).toBeCloseTo(0.4, 2);
    // 같은 곡 안 변화는 곡을 바꾸지 않는다
    const n = alive()[0];
    setVillageBgmArea("village", "predawn");
    await tick(3000);
    expect(alive()[0]).toBe(n);
    expect(players).toHaveLength(2);
  });
  it("S25 마을로 돌아오면 0.6초에 걸쳐 평소 볼륨으로 돌아오고 곡은 끊기지 않는다", async () => {
    await enter("day");
    const p = alive()[0];
    await openWriting();
    setVillageBgmHomeFocused(true);
    setVillageBgmWriting(false);
    await tick(300);
    expect(p.volume).toBeGreaterThan(0.4);
    expect(p.volume).toBeLessThan(1);
    await tick(400);
    expect(p.volume).toBeCloseTo(1, 2);
    expect(p.pauseCalls).toBe(0);
    expect(p.removed).toBe(false);
    expect(players).toHaveLength(1);
  });
  it("S26 구역이 없을 때 연 영작 화면은 아무것도 틀지 않는다", async () => {
    setVillageBgmHomeFocused(true);
    setVillageBgmArea(null, "day");
    await tick(100);
    await openWriting();
    await tick(3000);
    expect(players).toHaveLength(0);
  });
  it("S26 다른 화면에서 연 영작 화면은 아무것도 틀지 않는다", async () => {
    setVillageBgmWriting(true);
    await tick(3000);
    expect(players).toHaveLength(0);
  });
  it("S27 영작 화면에서 홈이 아닌 화면으로 가면 정리한다", async () => {
    await enter("day");
    const p = alive()[0];
    await openWriting();
    setVillageBgmWriting(false);
    await tick(1000);
    expect(alive()).toHaveLength(0);
    expect(p.removed).toBe(true);
  });
});

describe("[spec] 마을과 이어진 화면 (S29~S33)", () => {
  it("S29 홈 안의 시트를 열고 닫아도(같은 값 재알림) 음악은 그대로 이어진다", async () => {
    await enter("day");
    const p = alive()[0];
    setVillageBgmHomeFocused(true);
    await tick(5000);
    expect(p.pauseCalls).toBe(0);
    expect(p.removed).toBe(false);
    expect(p.volume).toBe(1);
    expect(p.playing).toBe(true);
  });
  it("S30 로비를 닫으면(구역 없음) 정리한다", async () => {
    await enter("day");
    const p = alive()[0];
    setVillageBgmArea(null, "day");
    await tick(1000);
    expect(alive()).toHaveLength(0);
    expect(p.removed).toBe(true);
    expect(p.playing).toBe(false);
  });
  it("S31 홈이 초점을 잃으면(학습 기록 등) 정리한다", async () => {
    await enter("night");
    await leaveHome();
    expect(alive()).toHaveLength(0);
  });
  it("S32 정리 뒤 다시 마을에 들어오면 새로 시작한다", async () => {
    await enter("day");
    await leaveHome();
    expect(alive()).toHaveLength(0);
    await enter("day");
    expect(aliveNames()).toEqual(["A"]);
    expect(playingNow()).toHaveLength(1);
  });
  it("S33 영작 화면에서 정리된 뒤 마을에 들어오면 볼륨은 평소다", async () => {
    await enter("day");
    await openWriting();
    setVillageBgmWriting(false);
    await tick(1000);
    expect(alive()).toHaveLength(0);
    await enter("day");
    expect(alive()).toHaveLength(1);
    expect(alive()[0].volume).toBe(1);
  });
});

describe("[spec] 백그라운드 (S34~S38)", () => {
  it("S34 백그라운드로 가면 일시정지한다", async () => {
    await enter("day");
    await setApp("background");
    expect(playingNow()).toHaveLength(0);
    expect(alive()[0].pauseCalls).toBeGreaterThan(0);
  });
  it("S35 같은 곡이면 멈춘 자리부터 다시 튼다", async () => {
    await enter("day");
    const p = alive()[0];
    await setApp("background");
    await setApp("active");
    await tick(100);
    expect(players).toHaveLength(1);
    expect(p.seekCalls).toBe(0);
    expect(p.playing).toBe(true);
    expect(p.removed).toBe(false);
  });
  it("S36 백그라운드 중 묶음이 바뀌었으면 겹치지 않고 바로 새 곡을 처음부터 튼다", async () => {
    await enter("day");
    const day = alive()[0];
    await setApp("background");
    setVillageBgmArea("village", "night");
    await tick(0);
    await setApp("active");
    expect(alive()).toHaveLength(1);
    expect(day.removed).toBe(true);
    expect(aliveNames()).toEqual(["N"]);
    expect(alive()[0].playing).toBe(true);
    expect(alive()[0].volume).toBe(1);
    expect(alive()[0].seekCalls).toBe(0);
    await tick(3000);
    expect(alive()).toHaveLength(1);
  });
  it("S37 백그라운드 중 마을을 벗어났으면 돌아와도 틀지 않는다", async () => {
    await enter("day");
    await setApp("background");
    setVillageBgmHomeFocused(false);
    await tick(0);
    await setApp("active");
    await tick(3000);
    expect(playingNow()).toHaveLength(0);
    expect(alive()).toHaveLength(0);
  });
  it("S38 영작 화면에서 백그라운드를 다녀오면 40% 볼륨으로 다시 튼다", async () => {
    await enter("day");
    await openWriting();
    await setApp("background");
    await setApp("active");
    await tick(1000);
    const p = alive()[0];
    expect(alive()).toHaveLength(1);
    expect(p.playing).toBe(true);
    expect(p.volume).toBeCloseTo(0.4, 2);
  });
});

describe("[spec] 겹침 방지·경합 (S40~S44)", () => {
  it("S40 진입·이탈을 빠르게 반복해도 마지막 상태에 맞는 개수만 남는다(이탈로 끝)", async () => {
    audio.setAudioModeAsync.mockImplementation(() => new Promise((r) => setTimeout(() => r(undefined), 80)));
    for (let i = 0; i < 4; i += 1) {
      setVillageBgmHomeFocused(true);
      setVillageBgmArea("village", "day");
      await tick(30);
      setVillageBgmHomeFocused(false);
      await tick(30);
    }
    await tick(5000);
    expect(alive()).toHaveLength(0);
  });
  it("S40 진입·이탈을 빠르게 반복해도 마지막 상태에 맞는 개수만 남는다(진입으로 끝)", async () => {
    audio.setAudioModeAsync.mockImplementation(() => new Promise((r) => setTimeout(() => r(undefined), 80)));
    for (let i = 0; i < 4; i += 1) {
      setVillageBgmHomeFocused(true);
      setVillageBgmArea("village", "day");
      await tick(30);
      setVillageBgmHomeFocused(false);
      await tick(30);
    }
    setVillageBgmHomeFocused(true);
    await tick(5000);
    expect(alive()).toHaveLength(1);
    expect(playingNow()).toHaveLength(1);
  });
  it("S41 준비가 끝나기 전에 정리가 들어오면 늦게 끝난 시작은 재생하지 않고 남기지 않는다", async () => {
    audio.setAudioModeAsync.mockImplementation(() => new Promise((r) => setTimeout(() => r(undefined), 1500)));
    setVillageBgmHomeFocused(true);
    setVillageBgmArea("village", "day");
    await tick(100);
    setVillageBgmArea(null, "day");
    await tick(3000);
    expect(alive()).toHaveLength(0);
    expect(players.every((p) => p.playCalls === 0)).toBe(true);
  });
  it("S42 영작과 홈을 빠르게 오가면 마지막 상태로 볼륨이 수렴하고 플레이어는 하나다", async () => {
    await enter("day");
    for (let i = 0; i < 4; i += 1) {
      setVillageBgmWriting(true);
      setVillageBgmHomeFocused(false);
      await tick(120);
      setVillageBgmHomeFocused(true);
      setVillageBgmWriting(false);
      await tick(120);
    }
    await tick(2000);
    expect(alive()).toHaveLength(1);
    expect(alive()[0].volume).toBeCloseTo(1, 2);
    setVillageBgmWriting(true);
    setVillageBgmHomeFocused(false);
    await tick(120);
    setVillageBgmHomeFocused(true);
    setVillageBgmWriting(false);
    await tick(120);
    setVillageBgmWriting(true);
    setVillageBgmHomeFocused(false);
    await tick(2000);
    expect(alive()).toHaveLength(1);
    expect(alive()[0].volume).toBeCloseTo(0.4, 2);
  });
  it("S43 겹침 전환 중에 정리가 들어오면 두 플레이어가 모두 해제된다", async () => {
    await enter("day");
    setVillageBgmArea("village", "night");
    await tick(700);
    expect(alive()).toHaveLength(2);
    setVillageBgmArea(null, "night");
    await tick(2000);
    expect(alive()).toHaveLength(0);
  });
  it("S44 겹침 중 또 묶음이 바뀌어도 동시에 둘을 넘지 않고 끝나면 하나다", async () => {
    await enter("day");
    setVillageBgmArea("village", "night");
    await tick(500);
    setVillageBgmArea("village", "day");
    for (let t = 0; t < 1500; t += 50) {
      await tick(50);
      expect(alive().length).toBeLessThanOrEqual(2);
    }
    setVillageBgmArea("village", "night");
    for (let t = 0; t < 700; t += 50) {
      await tick(50);
      expect(alive().length).toBeLessThanOrEqual(2);
    }
    await tick(5000);
    expect(alive()).toHaveLength(1);
  });
});

describe("[spec] 음량·오디오 모드 (S46, S47)", () => {
  it("S46 평소는 플레이어 최대 볼륨, 영작 중은 그 0.4배다", async () => {
    await enter("day");
    expect(alive()[0].volume).toBe(1);
    await openWriting();
    expect(alive()[0].volume).toBeCloseTo(0.4, 2);
  });
  it("S47 무음 모드에서 재생하지 않고 다른 앱 소리와 섞는다", async () => {
    await enter("day");
    expect(audio.setAudioModeAsync).toHaveBeenCalledWith(expect.objectContaining({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }));
  });
});

describe("[spec] 실패 처리 (S49, S50)", () => {
  it("S49 플레이어 생성이 예외를 던져도 예외가 전파되지 않는다", async () => {
    audio.createAudioPlayer.mockImplementation(() => {
      throw new Error("읽지 못함");
    });
    expect(() => {
      setVillageBgmHomeFocused(true);
      setVillageBgmArea("village", "day");
    }).not.toThrow();
    await expect(tick(3000)).resolves.toBeUndefined();
    expect(playingNow()).toHaveLength(0);
  });
  it("S49 재생 호출이 예외를 던져도 전파되지 않는다", async () => {
    audio.createAudioPlayer.mockImplementation((source: unknown) => {
      const p = new FakePlayer(source);
      p.play = () => {
        throw new Error("재생 실패");
      };
      players.push(p);
      return p;
    });
    await expect(enter("day")).resolves.toBeUndefined();
    await expect(tick(3000)).resolves.toBeUndefined();
    expect(playingNow()).toHaveLength(0);
  });
  it("S49 오디오 모드 설정이 거부돼도 곡은 튼다", async () => {
    audio.setAudioModeAsync.mockRejectedValue(new Error("모드 실패"));
    await enter("day");
    await tick(100);
    expect(aliveNames()).toEqual(["A"]);
  });
});

// 방 배경음악(2026-12-04 사용자 요청: 방 구역 전용 곡 하나를 낮·밤 없이 되풀이)
describe("방 배경음악", () => {
  async function enterRoom(phase: DayPhase = "day") {
    setVillageBgmHomeFocused(true);
    setVillageBgmArea("room", phase);
    await tick(0);
  }

  it("방 안에서는 낮·밤 모두 방 곡 하나를 되풀이해 튼다", async () => {
    for (const phase of ["predawn", "dawn", "morning", "day", "golden_hour", "sunset", "dusk", "night"] as const) {
      resetVillageBgmForTest();
      players = [];
      await enterRoom(phase);
      expect(aliveNames()).toEqual(["R"]);
      expect(alive()[0].loop).toBe(true);
      expect(alive()[0].playing).toBe(true);
      alive()[0].finish();
      await tick(0);
      expect(players).toHaveLength(1);
    }
  });

  it("방에서 하루의 때가 바뀌어도 곡이 끊기지 않는다", async () => {
    await enterRoom("day");
    const p = alive()[0];
    setVillageBgmArea("room", "dusk");
    setVillageBgmArea("room", "night");
    await tick(3000);
    expect(players).toHaveLength(1);
    expect(p.removed).toBe(false);
    expect(p.playing).toBe(true);
  });

  it("방에서는 마을 환경음을 틀지 않는다", async () => {
    await enterRoom("day");
    await tick(2000);
    expect(ambPlayers.filter((p) => !p.removed)).toHaveLength(0);
  });

  it("방→마을은 1.5초 겹쳐 마을 오후 곡으로 바꾸고, 마을→방도 겹쳐 방 곡으로 바꾼다", async () => {
    await enterRoom("day");
    const room = alive()[0];
    setVillageBgmArea("village", "day");
    await tick(750);
    expect(aliveNames().sort()).toEqual(["A", "R"]);
    await tick(900);
    expect(room.removed).toBe(true);
    expect(aliveNames()).toEqual(["A"]);
    expect(alive()[0].volume).toBeCloseTo(1, 2);
    setVillageBgmArea("room", "day");
    await tick(750);
    expect(aliveNames().sort()).toEqual(["A", "R"]);
    await tick(900);
    expect(aliveNames()).toEqual(["R"]);
    expect(alive()[0].volume).toBeCloseTo(1, 2);
  });

  it("방↔가게도 겹쳐 바꾼다", async () => {
    await enterRoom("day");
    setVillageBgmArea("shop", "day");
    await tick(750);
    expect(aliveNames().sort()).toEqual(["F", "R"]);
    await tick(900);
    expect(aliveNames()).toEqual(["F"]);
    setVillageBgmArea("room", "day");
    await tick(2000);
    expect(aliveNames()).toEqual(["R"]);
  });

  it("방에서 연 영작 화면에서는 방 곡을 40%로 낮춰 이어 가고, 홈으로 돌아오면 되돌리며, 홈을 벗어나면 정리한다", async () => {
    await enterRoom("day");
    const p = alive()[0];
    await openWriting();
    expect(p.removed).toBe(false);
    expect(p.playing).toBe(true);
    expect(p.volume).toBeCloseTo(0.4, 2);
    setVillageBgmWriting(false);
    setVillageBgmHomeFocused(true);
    await tick(1000);
    expect(p.volume).toBeCloseTo(1, 2);
    await leaveHome();
    expect(alive()).toHaveLength(0);
    expect(p.removed).toBe(true);
  });

  it("배경음악을 끄면 방 곡도 바로 정리하고, 백그라운드에서는 일시정지한다", async () => {
    await enterRoom("day");
    const p = alive()[0];
    await setApp("background");
    expect(p.playing).toBe(false);
    expect(p.removed).toBe(false);
    await setApp("active");
    expect(p.playing).toBe(true);
  });
});

// 가게 배경음악(2026-11-29 사용자 요청: 가구점·옷가게 폴더의 곡을 각 가게의 배경음악으로)
describe("가게 배경음악", () => {
  async function enterPlace(place: "shop" | "clothing" | "hairSalon" | "makeupShop", phase: DayPhase = "day") {
    setVillageBgmHomeFocused(true);
    setVillageBgmArea(place, phase);
    await tick(0);
  }

  it("가구점·옷가게·미용실·메이크업 숍 안에서는 각자의 곡을 되풀이해 튼다(낮·밤 모두)", async () => {
    for (const [place, name] of [["shop", "F"], ["clothing", "C"], ["hairSalon", "H"], ["makeupShop", "M"]] as const) {
      for (const phase of ["day", "night"] as const) {
        resetVillageBgmForTest();
        players = [];
        await enterPlace(place, phase);
        expect(aliveNames()).toEqual([name]);
        expect(alive()[0].loop).toBe(true);
        expect(alive()[0].playing).toBe(true);
        alive()[0].finish();
        await tick(0);
        expect(players).toHaveLength(1);
      }
    }
  });

  it("미용실·메이크업 숍에서 마을로 나오면 1.5초 겹쳐 마을 오후 곡으로 바꾼다", async () => {
    for (const [place, name] of [["hairSalon", "H"], ["makeupShop", "M"]] as const) {
      resetVillageBgmForTest();
      players = [];
      await enterPlace(place);
      setVillageBgmArea("village", "day");
      await tick(750);
      expect(aliveNames().sort()).toEqual(["A", name]);
      await tick(900);
      expect(aliveNames()).toEqual(["A"]);
    }
  });

  it("마을→미용실→메이크업 숍→옷가게로 옮길 때마다 1.5초 겹쳐 곡을 바꾼다", async () => {
    await enter("day");
    const hops: [Parameters<typeof setVillageBgmArea>[0], string][] = [["hairSalon", "H"], ["makeupShop", "M"], ["clothing", "C"]];
    let before = alive()[0];
    let beforeName = nameOf(before);
    for (const [place, name] of hops) {
      setVillageBgmArea(place, "day");
      await tick(750);
      expect(aliveNames().sort()).toEqual([beforeName, name].sort());
      await tick(900);
      expect(before.removed).toBe(true);
      expect(aliveNames()).toEqual([name]);
      expect(alive()[0].volume).toBeCloseTo(1, 2);
      before = alive()[0];
      beforeName = name;
    }
  });

  it("미용실·메이크업 숍 안에서 하루의 때가 바뀌어도 곡이 끊기지 않고, 영작 화면에서는 40%로 낮춰 이어 가며 홈을 벗어나면 정리한다", async () => {
    for (const place of ["hairSalon", "makeupShop"] as const) {
      resetVillageBgmForTest();
      players = [];
      await enterPlace(place, "sunset");
      const p = alive()[0];
      setVillageBgmArea(place, "dusk");
      setVillageBgmArea(place, "night");
      await tick(3000);
      expect(players).toHaveLength(1);
      expect(p.playing).toBe(true);
      await openWriting();
      expect(p.removed).toBe(false);
      expect(p.volume).toBeCloseTo(0.4, 2);
      setVillageBgmWriting(false);
      setVillageBgmHomeFocused(true);
      await tick(1000);
      expect(p.volume).toBeCloseTo(1, 2);
      await leaveHome();
      expect(alive()).toHaveLength(0);
    }
  });

  it("마을에서 가구점에 들어가면 1.5초 겹쳐 가구점 곡으로, 나오면 다시 마을 곡으로 바꾼다", async () => {
    await enter("day");
    const day = alive()[0];
    setVillageBgmArea("shop", "day");
    await tick(750);
    expect(aliveNames().sort()).toEqual(["A", "F"]);
    await tick(900);
    expect(day.removed).toBe(true);
    expect(aliveNames()).toEqual(["F"]);
    expect(alive()[0].volume).toBeCloseTo(1, 2);
    setVillageBgmArea("village", "day");
    await tick(1600);
    expect(aliveNames()).toEqual(["A"]);
  });

  it("옷가게 층을 옮겨도(같은 구역 재알림) 곡이 끊기지 않고, 가게 안에서 하루의 때가 바뀌어도 그대로다", async () => {
    await enterPlace("clothing", "sunset");
    const p = alive()[0];
    setVillageBgmArea("clothing", "sunset");
    setVillageBgmArea("clothing", "dusk");
    setVillageBgmArea("clothing", "night");
    await tick(3000);
    expect(players).toHaveLength(1);
    expect(p.removed).toBe(false);
    expect(p.playing).toBe(true);
  });

  it("가게에서 로비를 닫으면 정리하고, 가게에서 연 영작 화면에서는 가게 곡을 40%로 낮춰 이어 간다", async () => {
    await enterPlace("shop");
    const p = alive()[0];
    await openWriting();
    expect(p.removed).toBe(false);
    expect(p.volume).toBeCloseTo(0.4, 2);
    setVillageBgmWriting(false);
    setVillageBgmHomeFocused(true);
    await tick(1000);
    expect(p.volume).toBeCloseTo(1, 2);
    setVillageBgmArea(null, "day");
    await tick(1000);
    expect(alive()).toHaveLength(0);
  });
});

// 마을 환경음(2026-11-30 사용자 요청: 마을 분위기 환경음. Sonniss GDC 2026 번들의 초원·숲 풀벌레 녹음)
describe("마을 환경음", () => {
  const ambAlive = () => ambPlayers.filter((p) => !p.removed);
  const ambName = (p: FakePlayer) => (p.source === AD ? "AD" : p.source === AN ? "AN" : "?");

  it("마을 낮에는 초원 소리, 밤에는 풀벌레 소리를 작은 볼륨으로 되풀이한다", async () => {
    for (const [phase, name] of [["day", "AD"], ["sunset", "AD"], ["dusk", "AN"], ["night", "AN"], ["dawn", "AN"]] as const) {
      resetVillageBgmForTest();
      ambPlayers = [];
      await enter(phase);
      await tick(2000);
      expect(ambAlive().map(ambName)).toEqual([name]);
      expect(ambAlive()[0].loop).toBe(true);
      expect(ambAlive()[0].playing).toBe(true);
      expect(ambAlive()[0].volume).toBeCloseTo(VILLAGE_AMBIENCE_VOLUME, 2);
    }
  });

  it("낮→밤이 바뀌면 겹쳐 바꾸고, 같은 묶음 안의 변화는 그대로다", async () => {
    await enter("day");
    await tick(2000);
    const day = ambAlive()[0];
    setVillageBgmArea("village", "sunset");
    await tick(2000);
    expect(ambAlive()).toEqual([day]);
    setVillageBgmArea("village", "dusk");
    await tick(750);
    expect(ambAlive().map(ambName).sort()).toEqual(["AD", "AN"]);
    await tick(900);
    expect(day.removed).toBe(true);
    expect(ambAlive().map(ambName)).toEqual(["AN"]);
  });

  it("가게에 들어가거나 영작 화면을 열면 줄여 끄고, 마을로 돌아오면 다시 튼다", async () => {
    await enter("day");
    await tick(2000);
    setVillageBgmArea("shop", "day");
    await tick(2000);
    expect(ambAlive()).toHaveLength(0);
    setVillageBgmArea("village", "day");
    await tick(2000);
    expect(ambAlive().map(ambName)).toEqual(["AD"]);
    await openWriting();
    await tick(2000);
    expect(ambAlive()).toHaveLength(0);
    setVillageBgmWriting(false);
    setVillageBgmHomeFocused(true);
    await tick(2000);
    expect(ambAlive().map(ambName)).toEqual(["AD"]);
    setVillageBgmArea(null, "day");
    await tick(2000);
    expect(ambAlive()).toHaveLength(0);
  });

  it("백그라운드로 가면 바로 끄고, 돌아오면 다시 튼다", async () => {
    await enter("night");
    await tick(2000);
    await setApp("background");
    expect(ambAlive()).toHaveLength(0);
    await setApp("active");
    await tick(2000);
    expect(ambAlive().map(ambName)).toEqual(["AN"]);
  });
});

describe("날씨 소리(환경음·실내 빗소리·천둥)", () => {
  const AMB_NAMES = new Map<unknown, string>([[AD, "AD"], [AN, "AN"], [WR, "rain"], [WS, "storm"], [WW, "wind"]]);
  const ambAlive = () => ambPlayers.filter((p) => !p.removed);
  const ambNow = () => ambAlive().map((p) => AMB_NAMES.get(p.source) ?? "?");
  const thunderAlive = () => thunderPlayers.filter((p) => !p.removed);

  it("날씨마다 환경음: 맑음·구름 많음·흐림은 낮·밤 소리, 안개·눈은 바람, 비는 비, 폭우·천둥은 거센 비", () => {
    expect(villageWeatherAmbienceOf("CLEAR")).toBeNull();
    expect(villageWeatherAmbienceOf("PARTLY_CLOUDY")).toBeNull();
    expect(villageWeatherAmbienceOf("OVERCAST")).toBeNull();
    expect(villageWeatherAmbienceOf("FOG")).toBe("wind");
    expect(villageWeatherAmbienceOf("SNOW")).toBe("wind");
    expect(villageWeatherAmbienceOf("RAIN")).toBe("rain");
    expect(villageWeatherAmbienceOf("THUNDERSTORM")).toBe("storm");
  });

  it.each([
    ["CLEAR", "AD", VILLAGE_AMBIENCE_VOLUME],
    ["PARTLY_CLOUDY", "AD", VILLAGE_AMBIENCE_VOLUME],
    ["OVERCAST", "AD", VILLAGE_AMBIENCE_VOLUME],
    ["FOG", "wind", VILLAGE_WEATHER_VOLUMES.wind.outdoor],
    ["SNOW", "wind", VILLAGE_WEATHER_VOLUMES.wind.outdoor],
    ["RAIN", "rain", VILLAGE_WEATHER_VOLUMES.rain.outdoor],
    ["THUNDERSTORM", "storm", VILLAGE_WEATHER_VOLUMES.storm.outdoor]
  ] as const)("마을 밖 낮 %s: %s 소리를 %s 볼륨으로 되풀이한다", async (condition, name, volume) => {
    setVillageBgmWeather(condition);
    await enter("day");
    await tick(2000);
    expect(ambNow()).toEqual([name]);
    expect(ambAlive()[0].loop).toBe(true);
    expect(ambAlive()[0].volume).toBeCloseTo(volume);
  });

  it("밤 맑음은 풀벌레, 비가 오기 시작하면 1.5초 겹쳐 빗소리로 바뀐다", async () => {
    setVillageBgmWeather("CLEAR");
    await enter("night");
    await tick(2000);
    expect(ambNow()).toEqual(["AN"]);
    setVillageBgmWeather("RAIN");
    await tick(700);
    expect(ambNow().sort()).toEqual(["AN", "rain"]);
    await tick(1000);
    expect(ambNow()).toEqual(["rain"]);
    // 같은 날씨에서 하루의 때가 바뀌어도 빗소리는 그대로다
    setVillageBgmArea("village", "day");
    await tick(2000);
    expect(ambNow()).toEqual(["rain"]);
    expect(ambPlayers.filter((p) => p.source === WR)).toHaveLength(1);
  });

  it("흐림은 처음 들어가도, 비에서 넘어와도 빗소리 없이 낮 소리만 낸다. 흐림에서 비로 가면 빗소리가 겹쳐 시작한다", async () => {
    // 흐림으로 처음 들어간다: 빗소리·바람 플레이어를 만들지 않는다
    setVillageBgmWeather("OVERCAST");
    await enter("day");
    await tick(2000);
    expect(ambNow()).toEqual(["AD"]);
    expect(ambPlayers.some((p) => p.source === WR || p.source === WS)).toBe(false);
    // 흐림 → 비: 1.5초 겹쳐 빗소리로 바뀐다
    setVillageBgmWeather("RAIN");
    await tick(700);
    expect(ambNow().sort()).toEqual(["AD", "rain"]);
    await tick(1000);
    expect(ambNow()).toEqual(["rain"]);
    // 비 → 흐림: 빗소리는 겹쳐 끄고 낮 소리로 돌아온다
    setVillageBgmWeather("OVERCAST");
    await tick(2000);
    expect(ambNow()).toEqual(["AD"]);
    expect(ambPlayers.filter((p) => p.source === WR).every((p) => p.removed)).toBe(true);
    // 실내(창밖)에서도 흐림이면 빗소리가 없다
    setVillageBgmArea("room", "day");
    await tick(2000);
    expect(ambNow()).not.toContain("rain");
    expect(ambNow()).not.toContain("storm");
  });

  it("비·폭우는 방·가게에 들어가도 끄지 않고 실내 볼륨으로 부드럽게 낮춘다(같은 플레이어)", async () => {
    setVillageBgmWeather("RAIN");
    await enter("day");
    await tick(2000);
    const rain = ambAlive()[0];
    setVillageBgmArea("room", "day");
    await tick(700);
    expect(rain.volume).toBeGreaterThan(VILLAGE_WEATHER_VOLUMES.rain.indoor);
    await tick(2000);
    expect(ambAlive()).toEqual([rain]);
    expect(rain.volume).toBeCloseTo(VILLAGE_WEATHER_VOLUMES.rain.indoor);
    expect(VILLAGE_WEATHER_VOLUMES.rain.indoor).toBeGreaterThanOrEqual(0.12);
    expect(VILLAGE_WEATHER_VOLUMES.rain.indoor).toBeLessThanOrEqual(0.15);
    // 방에서는 방 곡이 나오고 빗소리는 실내 볼륨으로 남는다
    expect(aliveNames()).toEqual(["R"]);
    setVillageBgmArea("shop", "day");
    await tick(2000);
    expect(ambAlive()).toEqual([rain]);
    setVillageBgmWeather("THUNDERSTORM");
    await tick(2000);
    expect(ambNow()).toEqual(["storm"]);
    expect(ambAlive()[0].volume).toBeCloseTo(VILLAGE_WEATHER_VOLUMES.storm.indoor);
    setVillageBgmArea("village", "day");
    await tick(2000);
    expect(ambAlive()[0].volume).toBeCloseTo(VILLAGE_WEATHER_VOLUMES.storm.outdoor);
  });

  it("바람·맑은 날 소리는 실내에서 끈다", async () => {
    setVillageBgmWeather("SNOW");
    await enter("day");
    await tick(2000);
    expect(ambNow()).toEqual(["wind"]);
    setVillageBgmArea("room", "day");
    await tick(2000);
    expect(ambAlive()).toHaveLength(0);
  });

  it("영작 화면에서는 줄여 끄고, 백그라운드에서는 바로 끄고, 로비를 닫으면 놓는다", async () => {
    setVillageBgmWeather("RAIN");
    await enter("day");
    await tick(2000);
    await openWriting();
    await tick(2000);
    expect(ambAlive()).toHaveLength(0);
    setVillageBgmWriting(false);
    setVillageBgmHomeFocused(true);
    setVillageBgmArea("room", "day");
    await tick(2000);
    expect(ambNow()).toEqual(["rain"]);
    await setApp("background");
    expect(ambAlive()).toHaveLength(0);
    await setApp("active");
    await tick(2000);
    expect(ambNow()).toEqual(["rain"]);
    setVillageBgmArea(null, "day");
    await tick(2000);
    expect(ambAlive()).toHaveLength(0);
    expect(ambPlayers.every((p) => p.removed)).toBe(true);
  });

  it("번개 뒤 0.3~1.2초 기다렸다가 천둥을 한 번 튼다. 플레이어는 하나만 만들어 처음으로 되감아 다시 쓴다", async () => {
    setVillageBgmWeather("THUNDERSTORM");
    await enter("day");
    scheduleVillageThunder(1, () => 0.5);
    await tick(700);
    expect(thunderPlayers).toHaveLength(0);
    await tick(100);
    expect(thunderPlayers).toHaveLength(1);
    const t = thunderPlayers[0];
    expect(t.loop).toBe(false);
    expect(t.playing).toBe(true);
    expect(t.playCalls).toBe(1);
    expect(t.volume).toBeCloseTo(VILLAGE_THUNDER_VOLUME);
    // 다 울려도 놓지 않고 다음 천둥에 다시 쓴다
    t.playing = false;
    t.finish();
    expect(t.removed).toBe(false);
    // 가장 짧게·길게 기다리는 때(새 플레이어 없이 되감아 다시 튼다)
    scheduleVillageThunder(1, () => 0);
    await tick(299);
    expect(t.playCalls).toBe(1);
    await tick(1);
    expect(thunderPlayers).toHaveLength(1);
    expect(t.seekCalls).toBe(1);
    expect(t.playCalls).toBe(2);
    expect(t.playing).toBe(true);
    expect(t.volume).toBeCloseTo(VILLAGE_THUNDER_VOLUME);
    // 앞 천둥이 울리는 중이어도 같은 플레이어를 처음부터 다시 울리고, 이번 세기로 볼륨을 다시 정한다
    scheduleVillageThunder(0.5, () => 1);
    await tick(1199);
    expect(t.playCalls).toBe(2);
    await tick(1);
    expect(thunderPlayers).toHaveLength(1);
    expect(t.seekCalls).toBe(2);
    expect(t.playCalls).toBe(3);
    expect(t.volume).toBeCloseTo(VILLAGE_THUNDER_VOLUME * 0.5);
    expect(thunderAlive()).toEqual([t]);
    expect(audio.createAudioPlayer.mock.calls.filter(([source]) => source === TH)).toHaveLength(1);
  });

  it("다시 쓰던 천둥 플레이어는 영작 화면·백그라운드·로비 닫기·배경음악 끔에서 멈추고 놓으며, 다음 천둥은 새로 만든다", async () => {
    setVillageBgmWeather("THUNDERSTORM");
    await enter("day");
    const leaveWays: [string, () => Promise<void>, () => Promise<void>][] = [
      ["백그라운드", () => setApp("background"), () => setApp("active")],
      ["영작 화면", () => openWriting(), async () => {
        setVillageBgmWriting(false);
        setVillageBgmHomeFocused(true);
        await tick(0);
      }],
      ["로비 닫기", async () => {
        setVillageBgmArea(null, "day");
        await tick(0);
      }, async () => {
        setVillageBgmArea("village", "day");
        await tick(0);
      }],
      ["배경음악 끔", async () => {
        setSoundSetting("bgm", false);
        await tick(0);
      }, async () => {
        setSoundSetting("bgm", true);
        await tick(0);
      }]
    ];
    for (const [, leave, back] of leaveWays) {
      const before = thunderPlayers.length;
      expect(playVillageThunder(1)).toBe(true);
      expect(playVillageThunder(1)).toBe(true);
      expect(thunderPlayers).toHaveLength(before + 1);
      const t = thunderPlayers[before];
      expect(t.playCalls).toBe(2);
      await leave();
      expect(t.playing).toBe(false);
      expect(t.removed).toBe(true);
      await back();
    }
    expect(thunderAlive()).toHaveLength(0);
    // 언마운트(테스트 정리)도 울리던 천둥을 놓는다
    expect(playVillageThunder(1)).toBe(true);
    const last = thunderPlayers[thunderPlayers.length - 1];
    resetVillageBgmForTest();
    expect(last.removed).toBe(true);
  });

  it("되감아 다시 틀지 못하는 천둥 플레이어는 놓고 새로 만들어 튼다", async () => {
    setVillageBgmWeather("THUNDERSTORM");
    await enter("day");
    expect(playVillageThunder(1)).toBe(true);
    const broken = thunderPlayers[0];
    broken.play = () => {
      throw new Error("released");
    };
    expect(playVillageThunder(1)).toBe(true);
    expect(broken.removed).toBe(true);
    expect(thunderPlayers).toHaveLength(2);
    expect(thunderPlayers[1].playing).toBe(true);
    expect(thunderAlive()).toEqual([thunderPlayers[1]]);
  });

  it("실내에서는 천둥이 작고, 영작 화면·백그라운드·로비 밖에서는 울리지 않으며 기다리던 천둥도 버린다", async () => {
    setVillageBgmWeather("THUNDERSTORM");
    setVillageBgmHomeFocused(true);
    setVillageBgmArea("room", "night");
    await tick(0);
    expect(playVillageThunder(1)).toBe(true);
    expect(thunderPlayers[0].volume).toBeCloseTo(VILLAGE_THUNDER_VOLUME * VILLAGE_THUNDER_INDOOR_RATIO);
    // 기다리는 중 백그라운드로 가면 버리고, 울리던 천둥도 놓는다
    scheduleVillageThunder(1, () => 0.5);
    await setApp("background");
    await tick(2000);
    expect(thunderPlayers).toHaveLength(1);
    expect(thunderPlayers[0].removed).toBe(true);
    await setApp("active");
    // 영작 화면
    scheduleVillageThunder(1, () => 0.5);
    await openWriting();
    await tick(2000);
    expect(thunderPlayers).toHaveLength(1);
    expect(playVillageThunder(1)).toBe(false);
    setVillageBgmWriting(false);
    setVillageBgmHomeFocused(true);
    // 로비를 닫으면(구역 없음) 기다리던 천둥을 버린다
    scheduleVillageThunder(1, () => 0.5);
    setVillageBgmArea(null, "day");
    await tick(2000);
    expect(thunderPlayers).toHaveLength(1);
  });
});

// 이웃집 배경음악(2026-12-04 사용자 요청: 올리버 집 `Cloud Post Office`, 헤이즐 집 `Spotted Mushroom Greenhouse` 각자의 곡을 낮·밤 없이 되풀이)
describe("이웃집 배경음악", () => {
  async function enterHouse(place: "oliverHouse" | "hazelHouse", phase: DayPhase = "day") {
    setVillageBgmHomeFocused(true);
    setVillageBgmArea(place, phase);
    await tick(0);
  }

  it("올리버 집·헤이즐 집 안에서는 각자의 곡을 되풀이해 튼다(낮·밤 모두, 마을 곡을 틀지 않는다)", async () => {
    for (const [place, name] of [["oliverHouse", "OL"], ["hazelHouse", "HZ"]] as const) {
      for (const phase of ["day", "sunset", "night"] as const) {
        resetVillageBgmForTest();
        players = [];
        await enterHouse(place, phase);
        expect(aliveNames()).toEqual([name]);
        expect(alive()[0].loop).toBe(true);
        expect(alive()[0].playing).toBe(true);
        alive()[0].finish();
        await tick(0);
        expect(players).toHaveLength(1);
      }
    }
  });

  // 새 이웃집 셋(2026-12-05)은 새 곡 없이 실내 곡을 다시 쓴다: 마일로 → 올리버 집 곡, 루나 → 방 곡, 카일 → 헤이즐 온실 곡
  it("마일로·루나·카일 집 안에서는 다시 쓰는 실내 곡을 낮·밤 없이 되풀이해 튼다", async () => {
    for (const [place, name] of [["miloHouse", "OL"], ["lunaHouse", "R"], ["kyleHouse", "HZ"]] as const) {
      for (const phase of ["day", "night"] as const) {
        resetVillageBgmForTest();
        players = [];
        setVillageBgmHomeFocused(true);
        setVillageBgmArea(place, phase);
        await tick(0);
        expect(aliveNames()).toEqual([name]);
        expect(alive()[0].loop).toBe(true);
        expect(alive()[0].playing).toBe(true);
      }
    }
  });

  it("마을→마일로 집→마을로 옮길 때 1.5초 겹쳐 바꾼다", async () => {
    await enter("day");
    setVillageBgmArea("miloHouse", "day");
    await tick(750);
    expect(aliveNames().sort()).toEqual(["A", "OL"]);
    await tick(900);
    expect(aliveNames()).toEqual(["OL"]);
    setVillageBgmArea("village", "day");
    await tick(1650);
    expect(aliveNames()).toEqual(["A"]);
  });

  it("집 안에서 하루의 때가 바뀌어도 곡이 끊기지 않는다", async () => {
    await enterHouse("oliverHouse", "sunset");
    const p = alive()[0];
    setVillageBgmArea("oliverHouse", "dusk");
    setVillageBgmArea("oliverHouse", "night");
    await tick(3000);
    expect(players).toHaveLength(1);
    expect(p.playing).toBe(true);
  });

  it("마을→올리버 집→마을→헤이즐 집으로 옮길 때마다 1.5초 겹쳐 바꾸고, 마을로 돌아오면 그때의 마을 곡을 튼다", async () => {
    await enter("day");
    expect(aliveNames()).toEqual(["A"]);
    const hops: [Parameters<typeof setVillageBgmArea>[0], string, string][] = [
      ["oliverHouse", "A", "OL"],
      ["village", "OL", "A"],
      ["hazelHouse", "A", "HZ"]
    ];
    for (const [place, from, to] of hops) {
      setVillageBgmArea(place, "day");
      await tick(750);
      expect(aliveNames().sort()).toEqual([from, to].sort());
      await tick(900);
      expect(aliveNames()).toEqual([to]);
      expect(alive()[0].volume).toBeCloseTo(1, 2);
    }
  });

  it("집 안에서 연 영작 화면은 40%로 낮춰 이어 가고 돌아오면 되돌리며 홈을 벗어나면 정리한다", async () => {
    for (const place of ["oliverHouse", "hazelHouse"] as const) {
      resetVillageBgmForTest();
      players = [];
      await enterHouse(place);
      const p = alive()[0];
      await openWriting();
      expect(p.removed).toBe(false);
      expect(p.volume).toBeCloseTo(0.4, 2);
      setVillageBgmWriting(false);
      setVillageBgmHomeFocused(true);
      await tick(1000);
      expect(p.volume).toBeCloseTo(1, 2);
      await leaveHome();
      expect(alive()).toHaveLength(0);
    }
  });

  it("집 안에서는 빗소리를 실내 볼륨으로 남기고 바람·맑은 날 소리는 끈다", async () => {
    setVillageBgmWeather("RAIN");
    await enter("day");
    await tick(2000);
    const rain = ambPlayers.filter((p) => !p.removed)[0];
    setVillageBgmArea("hazelHouse", "day");
    await tick(2500);
    expect(ambPlayers.filter((p) => !p.removed)).toEqual([rain]);
    expect(rain.volume).toBeCloseTo(VILLAGE_WEATHER_VOLUMES.rain.indoor);
    expect(aliveNames()).toEqual(["HZ"]);
    setVillageBgmWeather("SNOW");
    await tick(2500);
    expect(ambPlayers.filter((p) => !p.removed)).toHaveLength(0);
  });
});

// 노을 배경음악(2026-12-04 사용자 요청: 마을의 sunset 시간대 전용 곡 하나를 되풀이. Suno `Autumn Goodnight`)
describe("노을 배경음악", () => {
  async function enterAt(place: VillageBgmPlace, phase: DayPhase) {
    setVillageBgmHomeFocused(true);
    setVillageBgmArea(place, phase);
    await tick(0);
  }

  it("마을의 노을에는 노을 곡 하나를 되풀이해 틀고 곡이 끝나도 다른 곡으로 넘어가지 않는다", async () => {
    await enter("sunset");
    const p = alive()[0];
    expect(nameOf(p)).toBe("S");
    expect(p.loop).toBe(true);
    expect(p.playing).toBe(true);
    p.finish();
    await tick(0);
    expect(aliveNames()).toEqual(["S"]);
    expect(players).toHaveLength(1);
  });

  it("낮→노을→밤 순으로 시간대가 바뀌면 그때마다 1.5초 겹쳐 바꾼다", async () => {
    await enter("golden_hour");
    const day = alive()[0];
    expect(nameOf(day)).toBe("A");
    setVillageBgmArea("village", "sunset");
    await tick(750);
    expect(alive().map(nameOf).sort()).toEqual(["A", "S"]);
    const sunset = alive().find((p) => p !== day)!;
    expect(day.volume).toBeGreaterThan(0);
    expect(day.volume).toBeLessThan(1);
    expect(sunset.volume).toBeGreaterThan(0);
    expect(sunset.volume).toBeLessThan(1);
    await tick(900);
    expect(day.removed).toBe(true);
    expect(aliveNames()).toEqual(["S"]);
    expect(sunset.volume).toBeCloseTo(1, 2);
    setVillageBgmArea("village", "dusk");
    await tick(750);
    expect(alive().map(nameOf).sort()).toEqual(["N", "S"]);
    await tick(900);
    expect(sunset.removed).toBe(true);
    expect(aliveNames()).toEqual(["N"]);
  });

  it("노을에서 오후로 돌아오면 오후 곡 A, 아침으로 가면 아침 곡 B를 겹쳐 튼다", async () => {
    await enter("sunset");
    expect(aliveNames()).toEqual(["S"]);
    setVillageBgmArea("village", "day");
    await tick(1600);
    expect(aliveNames()).toEqual(["A"]);
    setVillageBgmArea("village", "sunset");
    await tick(1600);
    setVillageBgmArea("village", "morning");
    await tick(1600);
    expect(aliveNames()).toEqual(["B"]);
  });

  it("가게·방에서 노을 시간대 마을로 나오면 노을 곡을 튼다", async () => {
    for (const place of ["room", "shop", "clothing", "hairSalon", "makeupShop"] as const) {
      resetVillageBgmForTest();
      players = [];
      await enterAt(place, "sunset");
      const inside = alive()[0];
      expect(nameOf(inside)).not.toBe("S");
      setVillageBgmArea("village", "sunset");
      await tick(750);
      expect(alive()).toHaveLength(2);
      await tick(900);
      expect(inside.removed).toBe(true);
      expect(aliveNames()).toEqual(["S"]);
      expect(alive()[0].volume).toBeCloseTo(1, 2);
    }
  });

  it("마을에서 가게에 들어가면 노을 곡을 겹쳐 내보낸다", async () => {
    await enter("sunset");
    const sunset = alive()[0];
    setVillageBgmArea("shop", "sunset");
    await tick(750);
    expect(aliveNames().sort()).toEqual(["F", "S"]);
    await tick(900);
    expect(sunset.removed).toBe(true);
    expect(aliveNames()).toEqual(["F"]);
  });

  it("영작 화면을 열면 노을 곡을 40%로 낮춰 이어 가고, 홈을 벗어나면 정리한다", async () => {
    await enter("sunset");
    const p = alive()[0];
    await openWriting();
    expect(p.removed).toBe(false);
    expect(p.playing).toBe(true);
    expect(p.volume).toBeCloseTo(0.4, 2);
    setVillageBgmWriting(false);
    setVillageBgmHomeFocused(true);
    await tick(1000);
    expect(p.volume).toBeCloseTo(1, 2);
    await leaveHome();
    expect(alive()).toHaveLength(0);
    expect(p.removed).toBe(true);
  });

  it("노을에도 낮 환경음(초원)을 깔고, 낮→노을에서는 환경음을 바꾸지 않는다", async () => {
    await enter("day");
    await tick(2000);
    const day = ambPlayers.filter((p) => !p.removed);
    expect(day).toHaveLength(1);
    setVillageBgmArea("village", "sunset");
    await tick(3000);
    expect(ambPlayers.filter((p) => !p.removed)).toEqual(day);
    expect(day[0].source).toBe(AD);
  });
});

// 마을 날씨 곡·새벽 곡(2026-12-06 사용자 요청): 날씨 곡 우선(비·폭우·천둥 → 비, 눈 → 눈, 흐림·안개 → 흐림)이고,
// 맑음·구름 조금은 하루의 때 5단계로 곡을 고정한다(새벽 D·아침 B·오후 A·노을 S·밤 N). 개발 화면에서 날씨·시간대를 바꿔도 곧바로 1.5초 겹쳐 바꾼다.
describe("마을 날씨 곡 우선과 하루의 때 5단계 곡", () => {
  const FIVE_STAGES: [DayPhase, string][] = [
    ["dawn", "D"],
    ["morning", "B"],
    ["day", "A"],
    ["golden_hour", "A"],
    ["sunset", "S"],
    ["dusk", "N"],
    ["night", "N"],
    ["predawn", "N"]
  ];
  const WEATHER_TRACK: [WeatherCondition, string][] = [
    ["RAIN", "RN"],
    ["THUNDERSTORM", "RN"],
    ["SNOW", "SN"],
    ["OVERCAST", "CL"],
    ["FOG", "CL"]
  ];
  const fresh = () => {
    resetVillageBgmForTest();
    players = [];
    ambPlayers = [];
  };
  const ambNames = () => ambPlayers.filter((p) => !p.removed).map((p) => (p.source === AD ? "AD" : p.source === AN ? "AN" : p.source === WR ? "rain" : p.source === WS ? "storm" : p.source === WW ? "wind" : "?"));

  it("맑음·구름 조금은 5단계 곡을 되풀이한다: 새벽·아침·오후(한낮·골든아워)·노을·밤(어스름·깊은 새벽 포함)", async () => {
    for (const condition of ["CLEAR", "PARTLY_CLOUDY"] as const) {
      for (const [phase, name] of FIVE_STAGES) {
        fresh();
        setVillageBgmWeather(condition);
        await enter(phase);
        expect({ condition, phase, tracks: aliveNames() }).toEqual({ condition, phase, tracks: [name] });
        expect(alive()[0].loop).toBe(true);
        expect(alive()[0].playing).toBe(true);
        expect(alive()[0].volume).toBe(1);
        expect(players).toHaveLength(1);
      }
    }
  });

  it("날씨를 아직 모를 때(null)도 하루의 때 곡을 튼다", async () => {
    for (const [phase, name] of FIVE_STAGES) {
      fresh();
      await enter(phase);
      expect(aliveNames()).toEqual([name]);
    }
  });

  it("비·폭우·천둥은 비 곡, 눈은 눈 곡, 흐림·안개는 흐림 곡이 밤·노을을 포함한 모든 때에서 먼저다(처음 들어가도 하루의 때 곡을 틀지 않는다)", async () => {
    for (const [condition, name] of WEATHER_TRACK) {
      for (const phase of DAY_PHASES) {
        fresh();
        setVillageBgmWeather(condition);
        await enter(phase);
        expect({ condition, phase, tracks: aliveNames() }).toEqual({ condition, phase, tracks: [name] });
        expect(alive()[0].loop).toBe(true);
        expect(alive()[0].playing).toBe(true);
        // 하루의 때 곡 플레이어를 만들었다 놓은 적도 없다
        expect(players).toHaveLength(1);
      }
    }
  });

  it("날씨는 정해진 뒤에 알려져도 같다(앱을 연 뒤 날씨가 도착): 맑음 곡으로 시작해 날씨 곡으로 1.5초 겹쳐 바뀐다", async () => {
    await enter("night");
    expect(aliveNames()).toEqual(["N"]);
    const night = alive()[0];
    setVillageBgmWeather("RAIN");
    await tick(750);
    expect(alive().map(nameOf).sort()).toEqual(["N", "RN"]);
    const rain = alive().find((p) => p !== night)!;
    expect(night.volume).toBeGreaterThan(0);
    expect(night.volume).toBeLessThan(1);
    expect(rain.volume).toBeGreaterThan(0);
    expect(rain.volume).toBeLessThan(1);
    await tick(900);
    expect(night.removed).toBe(true);
    expect(aliveNames()).toEqual(["RN"]);
    expect(rain.volume).toBeCloseTo(1, 2);
  });

  it("개발 화면에서 날씨를 차례로 바꾸면 그때마다 곧바로 1.5초 겹쳐 바꾸고, 겹치는 동안에도 플레이어는 둘을 넘지 않는다", async () => {
    await enter("day");
    expect(aliveNames()).toEqual(["A"]);
    const sequence: [WeatherCondition | null, string][] = [
      ["RAIN", "RN"],
      ["SNOW", "SN"],
      ["OVERCAST", "CL"],
      ["CLEAR", "A"],
      ["THUNDERSTORM", "RN"],
      [null, "A"]
    ];
    for (const [condition, name] of sequence) {
      const before = alive()[0];
      setVillageBgmWeather(condition);
      await tick(0);
      expect(alive()).toHaveLength(2);
      for (let t = 0; t < 1500; t += 50) {
        await tick(50);
        expect(alive().length).toBeLessThanOrEqual(2);
      }
      await tick(100);
      expect(before.removed).toBe(true);
      expect(aliveNames()).toEqual([name]);
      expect(alive()[0].volume).toBeCloseTo(1, 2);
      expect(alive()[0].playing).toBe(true);
    }
  });

  it("개발 화면에서 시간대를 새벽→아침→한낮→노을→밤으로 바꾸면 그때마다 곧바로 1.5초 겹쳐 곡을 바꾼다", async () => {
    await enter("dawn");
    const order: [DayPhase, string][] = [["morning", "B"], ["day", "A"], ["sunset", "S"], ["night", "N"], ["dawn", "D"]];
    for (const [phase, name] of order) {
      const before = alive()[0];
      setVillageBgmArea("village", phase);
      await tick(0);
      expect(alive()).toHaveLength(2);
      await tick(750);
      expect(alive()).toHaveLength(2);
      expect(before.volume).toBeLessThan(1);
      await tick(900);
      expect(before.removed).toBe(true);
      expect(aliveNames()).toEqual([name]);
      expect(alive()[0].volume).toBeCloseTo(1, 2);
    }
  });

  it("같은 날씨 곡 안의 변화(비↔폭우·천둥, 흐림↔안개)와 하루의 때 변화(밤 포함)는 곡을 바꾸지 않는다", async () => {
    for (const pair of [["RAIN", "THUNDERSTORM"], ["THUNDERSTORM", "RAIN"], ["OVERCAST", "FOG"], ["FOG", "OVERCAST"]] as const) {
      fresh();
      setVillageBgmWeather(pair[0]);
      await enter("day");
      const p = alive()[0];
      setVillageBgmWeather(pair[1]);
      await tick(3000);
      for (const phase of DAY_PHASES) {
        setVillageBgmArea("village", phase);
        await tick(100);
      }
      await tick(3000);
      expect(players).toHaveLength(1);
      expect(alive()).toEqual([p]);
      expect(p.removed).toBe(false);
      expect(p.seekCalls).toBe(0);
      expect(p.pauseCalls).toBe(0);
      expect(p.playing).toBe(true);
    }
  });

  it("날씨 곡이 나오는 중 날씨가 개고 밤이면 밤 곡으로, 노을이면 노을 곡으로 돌아온다", async () => {
    setVillageBgmWeather("SNOW");
    await enter("night");
    expect(aliveNames()).toEqual(["SN"]);
    setVillageBgmWeather("CLEAR");
    await tick(2000);
    expect(aliveNames()).toEqual(["N"]);
    setVillageBgmWeather("OVERCAST");
    setVillageBgmArea("village", "sunset");
    await tick(2000);
    expect(aliveNames()).toEqual(["CL"]);
    setVillageBgmWeather("PARTLY_CLOUDY");
    await tick(2000);
    expect(aliveNames()).toEqual(["S"]);
  });

  it("방·가게·이웃집 안에서는 날씨가 바뀌어도 자기 곡이 끊기지 않고, 마을로 나오면 그때의 날씨 곡으로 겹쳐 바꾼다", async () => {
    for (const [place, name] of [["room", "R"], ["shop", "F"], ["clothing", "C"], ["hairSalon", "H"], ["makeupShop", "M"], ["oliverHouse", "OL"], ["hazelHouse", "HZ"], ["miloHouse", "OL"], ["lunaHouse", "R"], ["kyleHouse", "HZ"]] as const) {
      fresh();
      setVillageBgmHomeFocused(true);
      setVillageBgmArea(place, "day");
      await tick(0);
      const inside = alive()[0];
      expect(nameOf(inside)).toBe(name);
      for (const condition of ["RAIN", "SNOW", "OVERCAST", "THUNDERSTORM", "CLEAR"] as const) {
        setVillageBgmWeather(condition);
        await tick(2000);
      }
      setVillageBgmWeather("SNOW");
      await tick(2000);
      expect(players).toHaveLength(1);
      expect(alive()).toEqual([inside]);
      expect(inside.playing).toBe(true);
      expect(inside.volume).toBe(1);
      setVillageBgmArea("village", "day");
      await tick(750);
      expect(alive().map(nameOf).sort()).toEqual([name, "SN"].sort());
      await tick(900);
      expect(inside.removed).toBe(true);
      expect(aliveNames()).toEqual(["SN"]);
    }
  });

  it("영작 화면 중에는 날씨 곡도 40%로 낮춰 이어 가고, 날씨가 바뀌어도 40%를 넘지 않으며, 홈으로 돌아오면 되돌리고 홈을 벗어나면 정리한다", async () => {
    setVillageBgmWeather("RAIN");
    await enter("day");
    const rain = alive()[0];
    await openWriting();
    expect(rain.removed).toBe(false);
    expect(rain.volume).toBeCloseTo(0.4, 2);
    setVillageBgmWeather("SNOW");
    let max = 0;
    for (let t = 0; t < 1700; t += 50) {
      await tick(50);
      for (const p of alive()) max = Math.max(max, p.volume);
      expect(alive().length).toBeLessThanOrEqual(2);
    }
    expect(max).toBeLessThanOrEqual(0.4 + 1e-6);
    expect(rain.removed).toBe(true);
    expect(aliveNames()).toEqual(["SN"]);
    const snow = alive()[0];
    expect(snow.volume).toBeCloseTo(0.4, 2);
    setVillageBgmWriting(false);
    setVillageBgmHomeFocused(true);
    await tick(1000);
    expect(snow.volume).toBeCloseTo(1, 2);
    expect(players).toHaveLength(2);
    await leaveHome();
    expect(alive()).toHaveLength(0);
    expect(snow.removed).toBe(true);
  });

  it("백그라운드 중 날씨가 바뀌었으면 돌아올 때 겹치지 않고 바로 날씨 곡을 처음부터 튼다", async () => {
    await enter("day");
    const day = alive()[0];
    await setApp("background");
    setVillageBgmWeather("OVERCAST");
    await tick(0);
    await setApp("active");
    expect(day.removed).toBe(true);
    expect(aliveNames()).toEqual(["CL"]);
    expect(alive()[0].playing).toBe(true);
    expect(alive()[0].volume).toBe(1);
    await tick(3000);
    expect(alive()).toHaveLength(1);
  });

  it("배경음악을 끄면 날씨가 바뀌어도 아무것도 틀지 않고, 켜면 그때의 날씨 곡을 처음부터 튼다", async () => {
    setSoundSetting("bgm", false);
    try {
      setVillageBgmWeather("RAIN");
      await enter("day");
      await tick(2000);
      expect(players).toHaveLength(0);
      setSoundSetting("bgm", true);
      await tick(2000);
      expect(aliveNames()).toEqual(["RN"]);
    } finally {
      setSoundSetting("bgm", true);
    }
  });

  it("로비를 닫으면 날씨가 바뀌어도 곡이 새로 시작하지 않는다", async () => {
    await enter("day");
    setVillageBgmArea(null, "day");
    await tick(1000);
    expect(alive()).toHaveLength(0);
    setVillageBgmWeather("RAIN");
    await tick(3000);
    expect(players).toHaveLength(1);
    expect(alive()).toHaveLength(0);
  });

  it("환경음은 곡과 따로 하루의 때·날씨를 따른다: 비 곡 밑에 빗소리, 맑은 밤에는 풀벌레, 흐린 노을·새벽 곡 밑에는 각각 낮 소리·밤 소리", async () => {
    const cases: [WeatherCondition, DayPhase, string, string][] = [
      ["RAIN", "day", "RN", "rain"],
      ["RAIN", "night", "RN", "rain"],
      ["THUNDERSTORM", "sunset", "RN", "storm"],
      ["SNOW", "dawn", "SN", "wind"],
      ["FOG", "morning", "CL", "wind"],
      ["OVERCAST", "sunset", "CL", "AD"],
      ["OVERCAST", "dawn", "CL", "AN"],
      ["CLEAR", "night", "N", "AN"],
      ["CLEAR", "dawn", "D", "AN"],
      ["CLEAR", "morning", "B", "AD"]
    ];
    for (const [condition, phase, track, amb] of cases) {
      fresh();
      setVillageBgmWeather(condition);
      await enter(phase);
      await tick(2000);
      expect({ condition, phase, tracks: aliveNames(), ambience: ambNames() }).toEqual({ condition, phase, tracks: [track], ambience: [amb] });
    }
  });
});
