// 소리 설정(로비 옵션 메뉴의 배경음악·효과음 켜기/끄기): 기기 저장, 기본값, 효과음·발소리·마을 배경음악이 설정을 따르는지.
// expo-audio와 기기 저장소는 가짜로 대신한다.
import { AppState } from "react-native";

import { mountFootsteps } from "@/lib/audio/footsteps";
import { playSfx, resetSfxForTest } from "@/lib/audio/sfx";
import {
  SOUND_SETTINGS_KEY,
  hydrateSoundSettings,
  isBgmEnabled,
  isSfxEnabled,
  resetSoundSettingsForTest,
  setSoundSetting,
  soundSettings
} from "@/lib/audio/sound-settings";
import { resetVillageBgmForTest, setVillageBgmArea, setVillageBgmHomeFocused } from "@/lib/audio/village-bgm";

class FakePlayer {
  volume = 1;
  loop = false;
  playing = false;
  removed = false;
  playCalls = 0;
  constructor(readonly source: unknown) {}
  replace() {}
  play() {
    this.playCalls += 1;
    this.playing = true;
  }
  pause() {
    this.playing = false;
  }
  seekTo() {
    return Promise.resolve();
  }
  remove() {
    this.removed = true;
    this.playing = false;
  }
  addListener() {
    return { remove: () => undefined };
  }
}

const mockStore = new Map<string, string>();
const mockStorage = {
  getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value);
  })
};
jest.mock("@react-native-async-storage/async-storage", () => ({ __esModule: true, default: mockStorage }));
// 마을 곡(오후)은 되풀이하는 환경음과 구별하려고 파일 값을 따로 둔다(2026-12-06: 마을 곡도 모두 되풀이해 loop로는 구별할 수 없다)
jest.mock("../../../assets/audio/village_day.m4a", () => "VILLAGE_MUSIC");
jest.mock("expo-audio", () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }));
const audio = jest.requireMock("expo-audio") as { createAudioPlayer: jest.Mock; setAudioModeAsync: jest.Mock };

let players: FakePlayer[] = [];
const playingNow = () => players.filter((p) => !p.removed && p.playing);
jest.spyOn(console, "warn").mockImplementation(() => undefined);

beforeEach(() => {
  mockStore.clear();
  players = [];
  audio.createAudioPlayer.mockReset();
  audio.createAudioPlayer.mockImplementation((source: unknown) => {
    const p = new FakePlayer(source);
    players.push(p);
    return p;
  });
  audio.setAudioModeAsync.mockReset();
  audio.setAudioModeAsync.mockResolvedValue(undefined);
  jest.spyOn(AppState, "addEventListener").mockImplementation((() => ({ remove: () => undefined })) as never);
  (AppState as unknown as { currentState: string }).currentState = "active";
  resetSoundSettingsForTest();
  resetSfxForTest();
  resetVillageBgmForTest();
});

afterEach(() => {
  resetVillageBgmForTest();
  jest.useRealTimers();
});

describe("소리 설정 저장", () => {
  it("처음에는 배경음악·효과음이 모두 켜져 있다", async () => {
    await hydrateSoundSettings();
    expect(soundSettings()).toEqual({ bgm: true, sfx: true });
    expect(isBgmEnabled()).toBe(true);
    expect(isSfxEnabled()).toBe(true);
  });

  it("바꾼 값을 기기에 저장하고, 다시 불러오면 그 값이다", async () => {
    setSoundSetting("bgm", false);
    await Promise.resolve();
    await Promise.resolve();
    expect(JSON.parse(mockStore.get(SOUND_SETTINGS_KEY) ?? "null")).toEqual({ bgm: false, sfx: true });

    resetSoundSettingsForTest();
    expect(isBgmEnabled()).toBe(true);
    await hydrateSoundSettings();
    expect(soundSettings()).toEqual({ bgm: false, sfx: true });
  });

  it("저장값을 읽기 전에 사용자가 바꾼 설정은 늦게 읽은 저장값으로 덮지 않고, 나머지는 저장값을 따른다", async () => {
    mockStore.set(SOUND_SETTINGS_KEY, JSON.stringify({ bgm: false, sfx: true }));
    let release: () => void = () => undefined;
    // 읽기를 시작한 때의 저장값을 늦게 돌려준다(그 사이 사용자가 바꿔 저장한다)
    mockStorage.getItem.mockImplementationOnce((key: string) => {
      const value = mockStore.get(key) ?? null;
      return new Promise<string | null>((resolve) => (release = () => resolve(value)));
    });
    const loading = hydrateSoundSettings();
    setSoundSetting("sfx", false);
    await Promise.resolve();
    await Promise.resolve();
    release();
    await loading;
    await Promise.resolve();
    await Promise.resolve();
    expect(soundSettings()).toEqual({ bgm: false, sfx: false });
    expect(JSON.parse(mockStore.get(SOUND_SETTINGS_KEY) ?? "null")).toEqual({ bgm: false, sfx: false });
  });

  it("저장값이 깨져 있으면 기본값(둘 다 켜짐)이다", async () => {
    mockStore.set(SOUND_SETTINGS_KEY, "{not json");
    await hydrateSoundSettings();
    expect(soundSettings()).toEqual({ bgm: true, sfx: true });
  });
});

describe("효과음 끄기", () => {
  it("효과음을 끄면 효과음을 내지 않고, 켜면 다시 낸다", () => {
    setSoundSetting("sfx", false);
    playSfx("doorOpen");
    expect(players.reduce((sum, p) => sum + p.playCalls, 0)).toBe(0);

    setSoundSetting("sfx", true);
    playSfx("doorOpen");
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
  });

  it("효과음을 끄면 발소리도 내지 않고, 켜면 다시 낸다", () => {
    jest.useFakeTimers();
    const session = mountFootsteps();
    session.playFootstep("wood", "walk");
    setSoundSetting("sfx", false);
    session.playFootstep("wood", "walk");
    jest.runAllTimers();
    expect(players).toHaveLength(0);
    expect(players.reduce((sum, p) => sum + p.playCalls, 0)).toBe(0);

    setSoundSetting("sfx", true);
    session.playFootstep("wood", "walk");
    jest.runAllTimers();
    expect(players.reduce((sum, p) => sum + p.playCalls, 0)).toBe(1);
    session.release();
  });
});

describe("배경음악 끄기", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  // (2026-11-30 feat/3d-game 병합) 마을에는 배경음악 밑에 환경음(되풀이, loop)이 함께 깔린다. 환경음도 배경음악 스위치를 따른다
  it("마을에서 틀던 배경음악과 환경음은 끄면 바로 멈추고, 켜면 다시 튼다", async () => {
    const music = () => playingNow().filter((p) => p.source === "VILLAGE_MUSIC");
    const ambience = () => playingNow().filter((p) => p.source !== "VILLAGE_MUSIC" && p.loop);
    setVillageBgmHomeFocused(true);
    setVillageBgmArea("village", "day");
    await jest.advanceTimersByTimeAsync(0);
    expect(music()).toHaveLength(1);
    expect(ambience()).toHaveLength(1);

    setSoundSetting("bgm", false);
    await jest.advanceTimersByTimeAsync(0);
    expect(playingNow()).toHaveLength(0);
    expect(players.every((p) => p.removed)).toBe(true);

    setSoundSetting("bgm", true);
    await jest.advanceTimersByTimeAsync(0);
    expect(music()).toHaveLength(1);
    expect(ambience()).toHaveLength(1);
  });

  it("배경음악을 꺼 두면 마을에 들어가도 틀지 않는다", async () => {
    setSoundSetting("bgm", false);
    setVillageBgmHomeFocused(true);
    setVillageBgmArea("village", "night");
    await jest.advanceTimersByTimeAsync(1000);
    expect(players).toHaveLength(0);
  });
});
