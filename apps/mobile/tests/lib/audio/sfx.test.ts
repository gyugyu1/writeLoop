// 앱 효과음(문·계단·커튼·구매·룹 적립). expo-audio는 가짜 플레이어로 대신한다.
import fs from "node:fs";
import path from "node:path";

import { APP_AUDIO_MODE } from "@/lib/audio/audio-mode";
import { SFX_VOLUME, playPointsSfx, playSfx, releaseSfx, resetSfxForTest, travelSfx } from "@/lib/audio/sfx";

class FakePlayer {
  volume = 1;
  playCalls = 0;
  seekCalls: number[] = [];
  removed = false;
  constructor(readonly source: unknown) {}
  play() {
    this.playCalls += 1;
  }
  seekTo(seconds: number) {
    this.seekCalls.push(seconds);
    return Promise.resolve();
  }
  remove() {
    this.removed = true;
  }
}

jest.mock("expo-audio", () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }));
const audio = jest.requireMock("expo-audio") as { createAudioPlayer: jest.Mock; setAudioModeAsync: jest.Mock };
let players: FakePlayer[] = [];
const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);

beforeEach(() => {
  resetSfxForTest();
  players = [];
  warn.mockClear();
  audio.createAudioPlayer.mockReset();
  audio.createAudioPlayer.mockImplementation((source: unknown) => {
    const p = new FakePlayer(source);
    players.push(p);
    return p;
  });
  audio.setAudioModeAsync.mockReset();
  audio.setAudioModeAsync.mockResolvedValue(undefined);
});

describe("효과음", () => {
  it("소리 파일 여덟이 모두 WAV로 있다", () => {
    for (const name of ["door-open", "door-close", "stairs-up", "stairs-down", "curtain-close", "curtain-open", "purchase", "points"]) {
      const head = fs.readFileSync(path.join(__dirname, "../../../assets/audio/sfx", `${name}.wav`)).subarray(0, 12).toString("latin1");
      expect(head.startsWith("RIFF") && head.endsWith("WAVE")).toBe(true);
    }
  });

  it("옷가게 층 사이는 계단 소리 한 번, 그 밖의 구역 이동은 문을 열고 닫는다", () => {
    expect(travelSfx("clothing1", "clothing2")).toEqual({ start: "stairsUp", end: null });
    expect(travelSfx("clothing2", "clothing1")).toEqual({ start: "stairsDown", end: null });
    for (const [from, to] of [["room", "village"], ["village", "room"], ["village", "shop"], ["shop", "village"], ["village", "clothing1"], ["clothing1", "village"]]) {
      expect(travelSfx(from, to)).toEqual({ start: "doorOpen", end: "doorClose" });
    }
  });

  it("소리마다 처음 낼 때 플레이어를 하나 만들고, 다시 낼 때는 같은 플레이어를 처음부터 튼다", () => {
    playSfx("doorOpen");
    playSfx("doorOpen");
    playSfx("doorClose");
    expect(players).toHaveLength(2);
    expect(players[0].playCalls).toBe(2);
    expect(players[0].seekCalls).toEqual([0, 0]);
    expect(players[0].volume).toBe(SFX_VOLUME);
    expect(audio.setAudioModeAsync).toHaveBeenCalledWith(APP_AUDIO_MODE);
    releaseSfx();
    expect(players.every((p) => p.removed)).toBe(true);
    playSfx("doorOpen");
    expect(players).toHaveLength(3);
  });

  it("재생 모듈을 쓸 수 없으면 소리 없이 넘어간다", () => {
    audio.createAudioPlayer.mockImplementation(() => {
      throw new Error("no native module");
    });
    expect(() => playSfx("curtainClose")).not.toThrow();
    expect(() => playSfx("curtainClose")).not.toThrow();
  });

  it("룹 적립 소리는 적립한 룹이 있을 때만 낸다(한도에 닿았거나 없으면 내지 않는다)", () => {
    playPointsSfx(null);
    playPointsSfx(undefined);
    playPointsSfx({ earned: 0 });
    expect(players).toHaveLength(0);
    playPointsSfx({ earned: 3 });
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
  });
});
