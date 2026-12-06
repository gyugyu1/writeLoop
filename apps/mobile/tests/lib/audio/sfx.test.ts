// 앱 효과음(문·계단·커튼·구매·룹 적립·엽서·표현 저장·피드백 도착·가구·외모·옷·말풍선). expo-audio는 가짜 플레이어로 대신한다.
import fs from "node:fs";
import path from "node:path";

import { APP_AUDIO_MODE } from "@/lib/audio/audio-mode";
import {
  FEEDBACK_POINTS_DELAY_MS,
  SFX_COOLDOWN_MS,
  SFX_RATES,
  SFX_VOLUME,
  SFX_VOLUME_OVERRIDES,
  FANFARE_QUIET_MS,
  NPC_BUBBLE_AFTER_PET_MS,
  playFeedbackReadySfx,
  playFriendshipFanfareSfx,
  playPointsSfx,
  playSfx,
  preloadSfx,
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
/** 문 두드리기 파일(똑·똑·똑 3연타, 똑·똑 2연타). 크게 만들어 두었으므로(피크 -1.2dBFS, RMS -12dBFS) 일반 효과음 음량 검사와 따로 본다. */
const KNOCK_FILES = ["door-knock", "door-knock-2"];
const ALL_SFX_FILES = [...SFX_FILES, ...KNOCK_FILES];

class FakePlayer {
  volume = 1;
  playCalls = 0;
  seekCalls: number[] = [];
  removed = false;
  shouldCorrectPitch = true;
  rateCalls: number[] = [];
  private rate = 1;
  constructor(readonly source: unknown) {}
  /** 실제 expo-audio처럼 읽기만 된다(대입하면 TypeError) */
  get playbackRate() {
    return this.rate;
  }
  setPlaybackRate(rate: number) {
    this.rateCalls.push(rate);
    this.rate = rate;
  }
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
  it("소리 파일 스물하나가 모두 규격(PCM 16비트·44.1kHz·모노, 90KB 이하)의 WAV로 있다", () => {
    expect(ALL_SFX_FILES).toHaveLength(21);
    for (const name of ALL_SFX_FILES) {
      const file = fs.readFileSync(path.join(__dirname, "../../../assets/audio/sfx", `${name}.wav`));
      expect(file.subarray(0, 4).toString("latin1")).toBe("RIFF");
      expect(file.subarray(8, 12).toString("latin1")).toBe("WAVE");
      expect(file.readUInt16LE(20)).toBe(1); // PCM
      expect(file.readUInt16LE(22)).toBe(1); // 모노
      expect(file.readUInt32LE(24)).toBe(44100);
      expect(file.readUInt16LE(34)).toBe(16);
      expect(file.length).toBeLessThanOrEqual(90 * 1024);
      expect(file.readUInt32LE(40)).toBe(file.length - 44); // 표준 44바이트 헤더(LIST 같은 덧청크 없음)
    }
  });

  it("sfx.ts가 스물하나 파일을 모두 require로 연결한다(jest는 wav를 모두 같은 값으로 바꾸므로 소스 글로 확인)", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../../src/lib/audio/sfx.ts"), "utf8");
    for (const name of ALL_SFX_FILES) expect(source).toContain(`require("../../../assets/audio/sfx/${name}.wav")`);
  });

  it("소리 파일 폴더에는 위 스물하나 파일과 출처 문서, NPC 말소리 폴더(voice, npc-voice.test.ts가 규격을 본다)뿐이다", () => {
    const names = fs.readdirSync(path.join(__dirname, "../../../assets/audio/sfx")).sort();
    expect(names).toEqual([...ALL_SFX_FILES.map((n) => `${n}.wav`), "SOURCE.md", "voice"].sort());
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

  it("문 두드리기 소리는 똑·똑·똑(0.16초 간격) 3연타와 똑·똑 2연타이고, 타격마다 또렷하다(피크 -1.5~-1dBFS, 소리 나는 부분 RMS -13dBFS 이상, 앞 타격이 가라앉은 뒤 다음 타격)", () => {
    const hits = { "door-knock": 3, "door-knock-2": 2 } as const;
    for (const name of KNOCK_FILES) {
      const file = fs.readFileSync(path.join(__dirname, "../../../assets/audio/sfx", `${name}.wav`));
      const count = (file.length - 44) / 2;
      const at = (i: number) => file.readInt16LE(44 + i * 2) / 32768;
      let peak = 0;
      for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(at(i)));
      expect(20 * Math.log10(peak)).toBeLessThanOrEqual(-1);
      expect(20 * Math.log10(peak)).toBeGreaterThanOrEqual(-1.5);
      let energy = 0;
      let active = 0;
      for (let i = 0; i < count; i++) {
        if (Math.abs(at(i)) > peak * 0.03) {
          energy += at(i) ** 2;
          active += 1;
        }
      }
      expect(10 * Math.log10(energy / active)).toBeGreaterThanOrEqual(-13);
      const rate = 44100;
      const n = hits[name as keyof typeof hits];
      expect(count / rate).toBeGreaterThan(0.16 * (n - 1) + 0.1);
      expect(count / rate).toBeLessThan(0.16 * (n - 1) + 0.2);
      // 타격마다 0.16초 간격으로 세게 시작하고(앞 8ms 피크), 다음 타격 직전 50ms는 앞 타격이 가라앉아 -20dB 이하다
      for (let k = 0; k < n; k++) {
        const start = Math.round(k * 0.16 * rate);
        let attack = 0;
        for (let i = start; i < start + 0.008 * rate; i++) attack = Math.max(attack, Math.abs(at(i)));
        expect(20 * Math.log10(attack / peak)).toBeGreaterThanOrEqual(-3);
        if (k < n - 1) {
          let before = 0;
          for (let i = Math.round(((k + 1) * 0.16 - 0.05) * rate); i < (k + 1) * 0.16 * rate - 8; i++) before = Math.max(before, Math.abs(at(i)));
          expect(20 * Math.log10(before / attack)).toBeLessThanOrEqual(-20);
        }
      }
    }
  });

  it("문 두드리기 소리는 효과음 기본 볼륨(0.7)이 아니라 1.0으로 틀고, 마을에서 미리 만들어 두었다가 처음부터 낸다", () => {
    expect(SFX_VOLUME_OVERRIDES).toEqual({ doorKnock: 1, doorKnock2: 1 });
    preloadSfx("doorKnock");
    preloadSfx("doorKnock");
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(0);
    playSfx("doorKnock");
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
    expect(players[0].volume).toBe(1);
    playSfx("doorKnock2");
    expect(players).toHaveLength(2);
    expect(players[1].volume).toBe(1);
    playSfx("doorOpen");
    expect(players[2].volume).toBe(SFX_VOLUME);
    setSoundSetting("sfx", false);
    preloadSfx("doorClose");
    expect(players).toHaveLength(3);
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
    const bump = players[0];
    expect(bump.playCalls).toBe(1);
    expect(bump.playbackRate).toBe(SFX_RATES.npcBump);
    expect(bump.rateCalls).toEqual([SFX_RATES.npcBump]);
    expect(bump.shouldCorrectPitch).toBe(false);
    now.mockReturnValue(50_000 + SFX_COOLDOWN_MS.npcBump! - 1);
    playSfx("npcBump");
    expect(bump.playCalls).toBe(1);
    playSfx("npcFlustered");
    const flustered = players[1];
    expect(flustered.playCalls).toBe(1);
    expect(flustered.playbackRate).toBe(SFX_RATES.npcFlustered);
    // 다른 소리는 빠르기를 건드리지 않는다
    playSfx("furniturePlace");
    expect(players[2].rateCalls).toEqual([]);
    expect(players[2].shouldCorrectPitch).toBe(true);
    // playbackRate 읽기 전용 대입 같은 TypeError로 효과음이 빠지지 않는다
    expect(warn).not.toHaveBeenCalled();
    now.mockRestore();
  });

  it("setPlaybackRate가 없거나 실패하는 환경에서도 소리는 그대로 낸다", () => {
    audio.createAudioPlayer.mockImplementationOnce((source: unknown) => {
      const p = new FakePlayer(source);
      (p as unknown as { setPlaybackRate: unknown }).setPlaybackRate = undefined;
      players.push(p);
      return p;
    });
    playSfx("npcBump");
    expect(players[0].playCalls).toBe(1);
    audio.createAudioPlayer.mockImplementationOnce((source: unknown) => {
      const p = new FakePlayer(source);
      p.setPlaybackRate = () => {
        throw new Error("native");
      };
      players.push(p);
      return p;
    });
    playSfx("npcFlustered");
    expect(players[1].playCalls).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });
});
