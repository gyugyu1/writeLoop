// 앱 효과음(문·계단·커튼·구매·룹 적립·엽서·표현 저장·피드백 도착·가구·외모·옷·말풍선). expo-audio는 가짜 플레이어로 대신한다.
import fs from "node:fs";
import path from "node:path";

import { APP_AUDIO_MODE } from "@/lib/audio/audio-mode";
import {
  FEEDBACK_POINTS_DELAY_MS,
  SFX_COOLDOWN_MS,
  SFX_RATES,
  SFX_VOLUME,
  FANFARE_QUIET_MS,
  NPC_BUBBLE_AFTER_PET_MS,
  playFeedbackReadySfx,
  playFriendshipFanfareSfx,
  playPointsSfx,
  playSfx,
  releaseSfx,
  resetSfxForTest,
  travelSfx
} from "@/lib/audio/sfx";
import { resetSoundSettingsForTest, setSoundSetting } from "@/lib/audio/sound-settings";

const SFX_FILES = [
  "door-open", "door-close", "stairs-up", "stairs-down", "curtain-close", "curtain-open", "purchase", "points",
  "postcard-open", "expression-save", "feedback-ready", "furniture-place", "furniture-rotate", "furniture-remove",
  "makeover-hair", "makeover-makeup", "outfit-change", "npc-bubble", "pet-tap"
];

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
  resetSoundSettingsForTest();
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
  it("소리 파일 열아홉이 모두 규격(PCM 16비트·44.1kHz·모노, 90KB 이하)의 WAV로 있다", () => {
    expect(SFX_FILES).toHaveLength(19);
    for (const name of SFX_FILES) {
      const file = fs.readFileSync(path.join(__dirname, "../../../assets/audio/sfx", `${name}.wav`));
      expect(file.subarray(0, 4).toString("latin1")).toBe("RIFF");
      expect(file.subarray(8, 12).toString("latin1")).toBe("WAVE");
      expect(file.readUInt16LE(20)).toBe(1); // PCM
      expect(file.readUInt16LE(22)).toBe(1); // 모노
      expect(file.readUInt32LE(24)).toBe(44100);
      expect(file.readUInt16LE(34)).toBe(16);
      expect(file.length).toBeLessThanOrEqual(90 * 1024);
    }
  });

  it("sfx.ts가 열아홉 파일을 모두 require로 연결한다(jest는 wav를 모두 같은 값으로 바꾸므로 소스 글로 확인)", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../../src/lib/audio/sfx.ts"), "utf8");
    for (const name of SFX_FILES) expect(source).toContain(`require("../../../assets/audio/sfx/${name}.wav")`);
  });

  it("소리 파일 폴더에는 위 열아홉 파일과 출처 문서, NPC 말소리 폴더(voice, npc-voice.test.ts가 규격을 본다)뿐이다", () => {
    const names = fs.readdirSync(path.join(__dirname, "../../../assets/audio/sfx")).sort();
    expect(names).toEqual([...SFX_FILES.map((n) => `${n}.wav`), "SOURCE.md", "voice"].sort());
  });

  it("소리 파일의 피크는 -1dBFS 이하이고 소리가 나는 부분의 RMS는 -26~-20dBFS다", () => {
    for (const name of SFX_FILES) {
      const file = fs.readFileSync(path.join(__dirname, "../../../assets/audio/sfx", `${name}.wav`));
      const count = (file.length - 44) / 2;
      let peak = 0;
      for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(file.readInt16LE(44 + i * 2)) / 32768);
      let energy = 0;
      let active = 0;
      for (let i = 0; i < count; i++) {
        const v = file.readInt16LE(44 + i * 2) / 32768;
        if (Math.abs(v) > peak * 0.03) {
          energy += v * v;
          active += 1;
        }
      }
      expect(20 * Math.log10(peak)).toBeLessThanOrEqual(-1);
      const rms = 10 * Math.log10(energy / active);
      expect(rms).toBeGreaterThanOrEqual(-26);
      expect(rms).toBeLessThanOrEqual(-20);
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

  it("새 소리 열 가지가 각자 파일로 플레이어를 만든다", () => {
    const ids = ["postcardOpen", "expressionSave", "feedbackReady", "furniturePlace", "furnitureRotate", "furnitureRemove", "makeoverHair", "makeoverMakeup", "outfitChange", "npcBubble"] as const;
    for (const id of ids) playSfx(id);
    expect(players).toHaveLength(10);
    expect(players.every((p) => p.playCalls === 1 && p.volume === SFX_VOLUME)).toBe(true);
  });

  it("말풍선 소리는 쿨다운 안에서는 한 번만 나고, 지나면 다시 난다", () => {
    const now = jest.spyOn(Date, "now");
    now.mockReturnValue(10_000);
    playSfx("npcBubble");
    now.mockReturnValue(10_000 + SFX_COOLDOWN_MS.npcBubble! - 1);
    playSfx("npcBubble");
    expect(players[0].playCalls).toBe(1);
    now.mockReturnValue(10_000 + SFX_COOLDOWN_MS.npcBubble!);
    playSfx("npcBubble");
    expect(players[0].playCalls).toBe(2);
    now.mockRestore();
  });

  it("쿨다운이 없는 소리는 바로 다시 난다", () => {
    playSfx("furniturePlace");
    playSfx("furniturePlace");
    expect(players[0].playCalls).toBe(2);
  });

  it("효과음을 끄면 새 소리도 나지 않는다", () => {
    setSoundSetting("sfx", false);
    for (const id of ["postcardOpen", "npcBubble", "furnitureRotate"] as const) playSfx(id);
    playFeedbackReadySfx();
    expect(players).toHaveLength(0);
  });

  it("우정 팡파르는 M4A(AAC 64k, 1.5초 초과)이고 sfx.ts가 require로 연결한다", () => {
    const file = fs.readFileSync(path.join(__dirname, "../../../assets/audio/sfx-friendship-fanfare.m4a"));
    expect(file.toString("ascii", 4, 8)).toBe("ftyp");
    expect(file.length).toBeLessThanOrEqual(1_500_000);
    const source = fs.readFileSync(path.join(__dirname, "../../../src/lib/audio/sfx.ts"), "utf8");
    expect(source).toContain('require("../../../assets/audio/sfx-friendship-fanfare.m4a")');
  });

  it("펫 탭 소리는 1초 이하의 짧은 WAV다", () => {
    const file = fs.readFileSync(path.join(__dirname, "../../../assets/audio/sfx/pet-tap.wav"));
    const seconds = (file.length - 44) / 2 / 44100;
    expect(seconds).toBeLessThanOrEqual(1);
    expect(seconds).toBeGreaterThan(0.3);
  });

  it("펫 탭 소리는 쿨다운 안에서는 한 번만 나고, 지나면 다시 난다", () => {
    const now = jest.spyOn(Date, "now");
    now.mockReturnValue(20_000);
    playSfx("petTap");
    now.mockReturnValue(20_000 + SFX_COOLDOWN_MS.petTap! - 1);
    playSfx("petTap");
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
    now.mockReturnValue(20_000 + SFX_COOLDOWN_MS.petTap!);
    playSfx("petTap");
    expect(players[0].playCalls).toBe(2);
    now.mockRestore();
  });

  it("펫 탭 소리 직후의 말풍선 소리는 건너뛰고, 시간이 지나면 다시 난다", () => {
    const now = jest.spyOn(Date, "now");
    now.mockReturnValue(30_000);
    playSfx("petTap");
    now.mockReturnValue(30_000 + NPC_BUBBLE_AFTER_PET_MS - 1);
    playSfx("npcBubble");
    expect(players).toHaveLength(1);
    now.mockReturnValue(30_000 + NPC_BUBBLE_AFTER_PET_MS);
    playSfx("npcBubble");
    expect(players).toHaveLength(2);
    expect(players[1].playCalls).toBe(1);
    now.mockRestore();
  });

  it("펫을 누른 적이 없으면 말풍선 소리는 그대로 난다", () => {
    playSfx("npcBubble");
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
  });

  it("효과음을 끄면 팡파르·펫 탭 소리도 나지 않는다", () => {
    setSoundSetting("sfx", false);
    playSfx("petTap");
    playFriendshipFanfareSfx();
    expect(players).toHaveLength(0);
  });

  describe("우정 팡파르", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("팡파르를 한 번 내고 다시 부르면 처음부터 다시 튼다", () => {
      playFriendshipFanfareSfx();
      expect(players).toHaveLength(1);
      expect(players[0].playCalls).toBe(1);
      expect(players[0].volume).toBe(SFX_VOLUME);
    });

    it("팡파르가 울리는 동안의 룹 적립 소리는 내지 않고, 끝난 뒤에는 다시 난다", () => {
      playFriendshipFanfareSfx();
      playPointsSfx({ earned: 20 });
      expect(players).toHaveLength(1);
      jest.advanceTimersByTime(FANFARE_QUIET_MS - 1);
      playPointsSfx({ earned: 20 });
      expect(players).toHaveLength(1);
      jest.advanceTimersByTime(1);
      playPointsSfx({ earned: 20 });
      expect(players).toHaveLength(2);
    });

    it("기다리던 룹 적립 소리가 있으면 팡파르가 거둔다", () => {
      playFeedbackReadySfx();
      playPointsSfx({ earned: 5 });
      playFriendshipFanfareSfx();
      jest.advanceTimersByTime(FEEDBACK_POINTS_DELAY_MS * 2);
      expect(players).toHaveLength(2);
      expect(players.map((p) => p.playCalls)).toEqual([1, 1]);
    });
  });

  describe("피드백 도착과 룹 적립", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("피드백 도착 소리 바로 뒤의 룹 적립 소리는 도착 소리가 끝난 뒤에 난다", () => {
      playFeedbackReadySfx();
      playPointsSfx({ earned: 5 });
      expect(players).toHaveLength(1);
      jest.advanceTimersByTime(FEEDBACK_POINTS_DELAY_MS - 1);
      expect(players).toHaveLength(1);
      jest.advanceTimersByTime(1);
      expect(players).toHaveLength(2);
      expect(players.map((p) => p.playCalls)).toEqual([1, 1]);
    });

    it("기다리는 동안 룹 적립을 또 알려도 한 번만 낸다", () => {
      playFeedbackReadySfx();
      playPointsSfx({ earned: 5 });
      playPointsSfx({ earned: 5 });
      jest.advanceTimersByTime(FEEDBACK_POINTS_DELAY_MS);
      expect(players).toHaveLength(2);
      expect(players[1].playCalls).toBe(1);
    });

    it("피드백 도착 소리를 낸 지 오래됐거나 낸 적이 없으면 룹 적립 소리는 바로 난다", () => {
      playPointsSfx({ earned: 5 });
      expect(players).toHaveLength(1);
      expect(players[0].playCalls).toBe(1);
    });

    it("적립한 룹이 없으면 피드백 도착 뒤에도 룹 적립 소리는 없다", () => {
      playFeedbackReadySfx();
      playPointsSfx({ earned: 0 });
      jest.advanceTimersByTime(FEEDBACK_POINTS_DELAY_MS * 2);
      expect(players).toHaveLength(1);
    });

    it("화면을 떠나 플레이어를 놓으면 기다리던 룹 적립 소리도 거둔다", () => {
      playFeedbackReadySfx();
      playPointsSfx({ earned: 5 });
      releaseSfx();
      jest.advanceTimersByTime(FEEDBACK_POINTS_DELAY_MS * 2);
      expect(players).toHaveLength(1);
      expect(players[0].removed).toBe(true);
    });

    it("기다리는 중에 효과음을 끄면 룹 적립 소리도 나지 않는다", () => {
      playFeedbackReadySfx();
      playPointsSfx({ earned: 5 });
      setSoundSetting("sfx", false);
      jest.advanceTimersByTime(FEEDBACK_POINTS_DELAY_MS * 2);
      expect(players).toHaveLength(1);
    });
  });
});

describe("NPC와 부딪힘 소리(새 파일 없이 있는 소리를 빠르게)", () => {
  it("'퉁'(npcBump)과 '뿅'(npcFlustered)은 음높이를 지키지 않고 빠르게 틀며, 쿨다운 안에 다시 내지 않는다", () => {
    const now = jest.spyOn(Date, "now");
    now.mockReturnValue(50_000);
    playSfx("npcBump");
    expect(players).toHaveLength(1);
    const bump = players[0] as FakePlayer & { playbackRate?: number; shouldCorrectPitch?: boolean };
    expect(bump.playCalls).toBe(1);
    expect(bump.playbackRate).toBe(SFX_RATES.npcBump);
    expect(bump.shouldCorrectPitch).toBe(false);
    now.mockReturnValue(50_000 + SFX_COOLDOWN_MS.npcBump! - 1);
    playSfx("npcBump");
    expect(bump.playCalls).toBe(1);
    playSfx("npcFlustered");
    const flustered = players[1] as FakePlayer & { playbackRate?: number };
    expect(flustered.playCalls).toBe(1);
    expect(flustered.playbackRate).toBe(SFX_RATES.npcFlustered);
    // 다른 소리는 빠르기를 건드리지 않는다
    playSfx("furniturePlace");
    expect((players[2] as FakePlayer & { playbackRate?: number }).playbackRate).toBeUndefined();
    now.mockRestore();
  });
});
