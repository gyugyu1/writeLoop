// 마을 바다 파도소리 레이어: 해안 근접도에 따른 볼륨, 날씨 감쇠, 실내·영작 화면·백그라운드·음소거 정지, 볼륨 갱신 솎아내기.
// expo-audio는 가짜로 대신하고, 시간은 가짜 타이머로 흘린다.
import { AppState } from "react-native";

import { setSoundSetting } from "@/lib/audio/sound-settings";
import type { WeatherCondition } from "@/lib/lobby3d/weather";
import {
  OCEAN_VOLUME_MIN_DELTA,
  OCEAN_VOLUME_MIN_INTERVAL_MS,
  VILLAGE_BGM_CROSSFADE_MS,
  VILLAGE_OCEAN_VOLUMES,
  type VillageBgmPlace,
  resetVillageBgmForTest,
  setVillageBgmArea,
  setVillageBgmHomeFocused,
  setVillageBgmWeather,
  setVillageBgmWriting,
  setVillageOceanProximity,
  villageOceanMaxVolumeOf
} from "@/lib/audio/village-bgm";

class FakePlayer {
  source: unknown;
  loop = false;
  playing = false;
  removed = false;
  playCalls = 0;
  pauseCalls = 0;
  volumeWrites = 0;
  private current = 1;
  constructor(source: unknown) {
    this.source = source;
  }
  get volume() {
    return this.current;
  }
  set volume(value: number) {
    this.volumeWrites += 1;
    this.current = value;
  }
  play() {
    this.playCalls += 1;
    this.playing = true;
  }
  pause() {
    this.pauseCalls += 1;
    this.playing = false;
  }
  seekTo() {}
  remove() {
    this.removed = true;
    this.playing = false;
  }
}

jest.mock("../../../assets/audio/ambience-ocean.m4a", () => "OC");
jest.mock("../../../assets/audio/ambience-rain.m4a", () => "WR");
jest.mock("../../../assets/audio/ambience-heavy-rain.m4a", () => "WS");
jest.mock("../../../assets/audio/ambience-wind.m4a", () => "WW");
jest.mock("../../../assets/audio/village_ambience_day.m4a", () => "AD");
jest.mock("../../../assets/audio/village_ambience_night.m4a", () => "AN");
jest.mock("../../../assets/audio/sfx-thunder.m4a", () => "TH");
jest.mock("expo-audio", () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }));

const audio = jest.requireMock("expo-audio") as { createAudioPlayer: jest.Mock; setAudioModeAsync: jest.Mock };

let ocean: FakePlayer[] = [];
let others: FakePlayer[] = [];
let appListener: ((s: string) => void) | null = null;
const tick = (ms = 0) => jest.advanceTimersByTimeAsync(ms);
const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
const CALM = VILLAGE_OCEAN_VOLUMES.calm;
const RAIN = VILLAGE_OCEAN_VOLUMES.rain;
const FADE = VILLAGE_BGM_CROSSFADE_MS + 100;

async function enterVillage(phase: "day" | "night" = "day") {
  setVillageBgmHomeFocused(true);
  setVillageBgmArea("village", phase);
  await tick(0);
}
async function setApp(state: string) {
  appListener?.(state);
  await tick(0);
}
const alive = () => ocean.filter((p) => !p.removed);

beforeEach(() => {
  jest.useFakeTimers();
  ocean = [];
  others = [];
  appListener = null;
  warn.mockClear();
  audio.createAudioPlayer.mockReset();
  audio.createAudioPlayer.mockImplementation((source: unknown) => {
    const p = new FakePlayer(source);
    (source === "OC" ? ocean : others).push(p);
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
  setSoundSetting("bgm", true);
});

afterEach(() => {
  resetVillageBgmForTest();
  setSoundSetting("bgm", true);
  jest.useRealTimers();
});

describe("파도소리 볼륨 규칙", () => {
  it("맑음·구름·흐림·안개·눈은 0.4 안팎, 비·폭우·천둥은 0.23 안팎이다(비가 더 작다)", () => {
    expect(CALM).toBeGreaterThanOrEqual(0.38);
    expect(CALM).toBeLessThanOrEqual(0.42);
    expect(RAIN).toBeGreaterThanOrEqual(0.22);
    expect(RAIN).toBeLessThanOrEqual(0.25);
    for (const c of ["CLEAR", "PARTLY_CLOUDY", "OVERCAST", "FOG", "SNOW"] as WeatherCondition[]) expect(villageOceanMaxVolumeOf(c)).toBe(CALM);
    for (const c of ["RAIN", "THUNDERSTORM"] as WeatherCondition[]) expect(villageOceanMaxVolumeOf(c)).toBe(RAIN);
    expect(villageOceanMaxVolumeOf(null)).toBe(CALM);
  });
});

describe("해안 근접도에 따라 켜고 끈다", () => {
  it("마을 안쪽(근접도 0)에서는 플레이어를 만들지 않는다", async () => {
    await enterVillage();
    setVillageOceanProximity(0);
    await tick(3000);
    expect(ocean).toHaveLength(0);
  });
  it("해안(근접도 1)에서 되풀이 플레이어 하나를 만들어 1.5초에 걸쳐 0.4까지 키운다", async () => {
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(0);
    expect(ocean).toHaveLength(1);
    expect(ocean[0].loop).toBe(true);
    expect(ocean[0].playing).toBe(true);
    expect(ocean[0].volume).toBeLessThan(CALM);
    await tick(FADE);
    expect(ocean[0].volume).toBeCloseTo(CALM, 5);
  });
  it("근접도가 중간이면 볼륨도 그만큼이다(0.5 → 0.2)", async () => {
    await enterVillage();
    setVillageOceanProximity(0.5);
    await tick(FADE);
    expect(ocean[0].volume).toBeCloseTo(CALM * 0.5, 5);
  });
  it("해안으로 걸어갈 때 볼륨이 근접도를 따라 커지고, 마을 안쪽으로 돌아오면 0이 되어 멈춘다(플레이어는 그대로 둔다)", async () => {
    await enterVillage();
    setVillageOceanProximity(0.3);
    await tick(FADE);
    for (const p of [0.4, 0.55, 0.7, 0.85, 1]) {
      setVillageOceanProximity(p);
      await tick(OCEAN_VOLUME_MIN_INTERVAL_MS + 10);
      expect(ocean[0].volume).toBeCloseTo(CALM * p, 5);
    }
    for (const p of [0.6, 0.3, 0.1, 0]) {
      setVillageOceanProximity(p);
      await tick(OCEAN_VOLUME_MIN_INTERVAL_MS + 10);
    }
    expect(ocean[0].volume).toBe(0);
    expect(ocean[0].playing).toBe(false);
    expect(ocean[0].removed).toBe(false);
    // 다시 해안으로 가면 같은 플레이어를 다시 튼다
    setVillageOceanProximity(0.8);
    await tick(OCEAN_VOLUME_MIN_INTERVAL_MS + 10);
    expect(ocean).toHaveLength(1);
    expect(ocean[0].playing).toBe(true);
    expect(ocean[0].volume).toBeCloseTo(CALM * 0.8, 5);
  });
  it("범위 밖·숫자가 아닌 근접도는 0~1로 자른다", async () => {
    await enterVillage();
    setVillageOceanProximity(7);
    await tick(FADE);
    expect(ocean[0].volume).toBeCloseTo(CALM, 5);
    setVillageOceanProximity(Number.NaN);
    await tick(FADE);
    expect(ocean[0].volume).toBe(0);
    expect(ocean[0].playing).toBe(false);
  });
});

describe("날씨에 따른 볼륨", () => {
  it.each([
    ["CLEAR", CALM],
    ["PARTLY_CLOUDY", CALM],
    ["OVERCAST", CALM],
    ["FOG", CALM],
    ["SNOW", CALM],
    ["RAIN", RAIN],
    ["THUNDERSTORM", RAIN]
  ] as [WeatherCondition, number][])("%s에서 해안 최대 볼륨은 %s이다", async (condition, volume) => {
    setVillageBgmWeather(condition);
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    expect(ocean[0].volume).toBeCloseTo(volume, 5);
  });
  it("해안에서 날씨가 맑음에서 비로 바뀌면 1.5초에 걸쳐 0.23으로, 개면 다시 0.4로 부드럽게 바뀐다", async () => {
    setVillageBgmWeather("CLEAR");
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    setVillageBgmWeather("RAIN");
    await tick(700);
    expect(ocean[0].volume).toBeGreaterThan(RAIN);
    expect(ocean[0].volume).toBeLessThan(CALM);
    await tick(FADE);
    expect(ocean[0].volume).toBeCloseTo(RAIN, 5);
    setVillageBgmWeather("CLEAR");
    await tick(FADE);
    expect(ocean[0].volume).toBeCloseTo(CALM, 5);
    expect(ocean).toHaveLength(1);
  });
  it("파도소리 때문에 마을 환경음(낮·밤·빗소리)이나 배경음악 플레이어 수가 바뀌지 않는다", async () => {
    await enterVillage();
    const before = others.length;
    setVillageOceanProximity(1);
    await tick(FADE);
    expect(others.length).toBe(before);
  });
});

describe("실내·영작 화면·백그라운드·음소거", () => {
  it.each<VillageBgmPlace>(["room", "shop", "clothing", "hairSalon", "makeupShop", "oliverHouse", "hazelHouse", "miloHouse", "lunaHouse", "kyleHouse"])(
    "마을 해안에서 %s 안으로 들어가면 1.5초에 걸쳐 0으로 줄이고 멈추며, 나오면 같은 플레이어가 다시 켜진다",
    async (place) => {
      await enterVillage();
      setVillageOceanProximity(1);
      await tick(FADE);
      setVillageBgmArea(place, "day");
      await tick(700);
      expect(ocean[0].volume).toBeGreaterThan(0);
      expect(ocean[0].volume).toBeLessThan(CALM);
      expect(ocean[0].playing).toBe(true);
      await tick(FADE);
      expect(ocean[0].volume).toBe(0);
      expect(ocean[0].playing).toBe(false);
      expect(ocean[0].pauseCalls).toBeGreaterThanOrEqual(1);
      expect(ocean[0].removed).toBe(false);
      // 안에서는 근접도가 바뀌어도 켜지지 않는다
      setVillageOceanProximity(0.6);
      await tick(1000);
      expect(ocean[0].playing).toBe(false);
      setVillageOceanProximity(1);
      setVillageBgmArea("village", "day");
      await tick(FADE);
      expect(ocean).toHaveLength(1);
      expect(ocean[0].playing).toBe(true);
      expect(ocean[0].volume).toBeCloseTo(CALM, 5);
    }
  );
  it("영작 화면을 열면(홈이 초점을 잃으면) 줄여 끄고 플레이어를 놓는다. 돌아오면 다시 만들어 켠다", async () => {
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    setVillageBgmWriting(true);
    setVillageBgmHomeFocused(false);
    await tick(700);
    expect(ocean[0].volume).toBeLessThan(CALM);
    expect(ocean[0].removed).toBe(false);
    await tick(FADE);
    expect(ocean[0].removed).toBe(true);
    setVillageBgmWriting(false);
    setVillageBgmHomeFocused(true);
    await tick(FADE);
    expect(alive()).toHaveLength(1);
    expect(alive()[0].volume).toBeCloseTo(CALM, 5);
  });
  it("영작 화면에서 돌아와도 줄이던 중이면 곧바로 다시 키운다(플레이어는 하나)", async () => {
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    setVillageBgmHomeFocused(false);
    await tick(500);
    setVillageBgmHomeFocused(true);
    await tick(FADE);
    expect(alive()).toHaveLength(1);
    expect(alive()[0].volume).toBeCloseTo(CALM, 5);
  });
  it("로비를 떠나(언마운트: 구역 없음) 줄이고 나면 플레이어를 놓는다", async () => {
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    setVillageBgmArea(null, "day");
    await tick(FADE);
    expect(ocean[0].removed).toBe(true);
  });
  it("실내에서 멈춰 둔 채 로비를 떠나도 플레이어를 놓는다", async () => {
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    setVillageBgmArea("room", "day");
    await tick(FADE);
    expect(ocean[0].removed).toBe(false);
    setVillageBgmHomeFocused(false);
    await tick(0);
    expect(ocean[0].removed).toBe(true);
  });
  it("백그라운드로 가면 곧바로 놓고, 돌아오면 근접도에 맞게 다시 만들어 키운다", async () => {
    await enterVillage();
    setVillageOceanProximity(0.8);
    await tick(FADE);
    await setApp("background");
    expect(ocean[0].removed).toBe(true);
    setVillageOceanProximity(1);
    await tick(1000);
    expect(ocean).toHaveLength(1);
    await setApp("active");
    await tick(FADE);
    expect(ocean).toHaveLength(2);
    expect(ocean[1].playing).toBe(true);
    expect(ocean[1].volume).toBeCloseTo(CALM, 5);
  });
  it("옵션에서 배경음악을 끄면 바로 놓고 다시 틀지 않으며, 켜면 근접도에 맞게 다시 튼다", async () => {
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    setSoundSetting("bgm", false);
    await tick(0);
    expect(ocean[0].removed).toBe(true);
    setVillageOceanProximity(0.6);
    await tick(2000);
    expect(ocean).toHaveLength(1);
    setSoundSetting("bgm", true);
    await tick(FADE);
    expect(alive()).toHaveLength(1);
    expect(alive()[0].volume).toBeCloseTo(CALM * 0.6, 5);
  });
  it("배경음악이 꺼진 채 마을에 들어가면 해안이어도 파도소리를 만들지 않는다", async () => {
    setSoundSetting("bgm", false);
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(2000);
    expect(ocean).toHaveLength(0);
  });
  it("마을에 들어가기 전(구역 없음)에 근접도를 알려도 소리를 만들지 않고, 마을에 들어가면 그 값으로 켠다", async () => {
    setVillageOceanProximity(1);
    await tick(2000);
    expect(ocean).toHaveLength(0);
    await enterVillage();
    await tick(FADE);
    expect(ocean).toHaveLength(1);
    expect(ocean[0].volume).toBeCloseTo(CALM, 5);
  });
});

describe("60 FPS 보호: 볼륨 갱신 솎아내기", () => {
  it("매 프레임(16ms) 근접도가 조금씩 바뀌어도 네이티브 볼륨 쓰기는 120ms 간격으로만 한다", async () => {
    await enterVillage();
    setVillageOceanProximity(0.2);
    await tick(FADE);
    const before = ocean[0].volumeWrites;
    let p = 0.2;
    for (let frame = 0; frame < 60; frame += 1) {
      p += 0.01;
      setVillageOceanProximity(p);
      await tick(16);
    }
    const writes = ocean[0].volumeWrites - before;
    // 960ms 동안 120ms에 한 번 이하(여덟 번 안팎)
    expect(writes).toBeLessThanOrEqual(Math.ceil(960 / OCEAN_VOLUME_MIN_INTERVAL_MS) + 1);
    expect(writes).toBeGreaterThan(0);
    // 걸음이 멈추면 마지막 값이 반영된다
    await tick(OCEAN_VOLUME_MIN_INTERVAL_MS * 2);
    expect(ocean[0].volume).toBeCloseTo(CALM * p, 2);
  });
  it("볼륨 변화가 0.015 미만이면 쓰지 않는다", async () => {
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    const before = ocean[0].volumeWrites;
    // 0.4 × 0.03 = 0.012 < 0.015
    setVillageOceanProximity(0.97);
    await tick(1000);
    expect(ocean[0].volumeWrites).toBe(before);
    expect(CALM * 0.03).toBeLessThan(OCEAN_VOLUME_MIN_DELTA);
  });
  it("볼륨 0에 닿으면 pause하고, 그 뒤 마을 안쪽에서 근접도가 계속 0이면 더 쓰지 않는다", async () => {
    await enterVillage();
    setVillageOceanProximity(0.5);
    await tick(FADE);
    setVillageOceanProximity(0);
    await tick(OCEAN_VOLUME_MIN_INTERVAL_MS + 10);
    expect(ocean[0].playing).toBe(false);
    const pauses = ocean[0].pauseCalls;
    const writes = ocean[0].volumeWrites;
    for (let i = 0; i < 20; i += 1) {
      setVillageOceanProximity(0);
      await tick(16);
    }
    expect(ocean[0].pauseCalls).toBe(pauses);
    expect(ocean[0].volumeWrites).toBe(writes);
  });
  it("같은 근접도를 되풀이해 알려도 아무 일도 하지 않는다", async () => {
    await enterVillage();
    setVillageOceanProximity(0.7);
    await tick(FADE);
    const writes = ocean[0].volumeWrites;
    for (let i = 0; i < 30; i += 1) {
      setVillageOceanProximity(0.7);
      await tick(16);
    }
    expect(ocean[0].volumeWrites).toBe(writes);
  });
  it("정리하면 걸음 뒤따르기 타이머가 남지 않는다", async () => {
    await enterVillage();
    setVillageOceanProximity(0.3);
    await tick(FADE);
    setVillageOceanProximity(0.9);
    setVillageOceanProximity(0.5);
    resetVillageBgmForTest();
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe("플레이어 하나를 지연 생성해 다시 쓴다", () => {
  it("실내·바깥을 여러 번 오가도 파도소리 플레이어는 하나만 만든다", async () => {
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    for (let i = 0; i < 4; i += 1) {
      setVillageBgmArea("shop", "day");
      await tick(FADE);
      setVillageBgmArea("village", "day");
      await tick(FADE);
    }
    expect(ocean).toHaveLength(1);
    expect(ocean[0].volume).toBeCloseTo(CALM, 5);
  });
  it("파일을 만들지 못하면 경고만 하고 이어서 동작한다", async () => {
    audio.createAudioPlayer.mockImplementation((source: unknown) => {
      if (source === "OC") throw new Error("boom");
      const p = new FakePlayer(source);
      others.push(p);
      return p;
    });
    await enterVillage();
    setVillageOceanProximity(1);
    await tick(FADE);
    expect(warn).toHaveBeenCalled();
    expect(ocean).toHaveLength(0);
  });
});
