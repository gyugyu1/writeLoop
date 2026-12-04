// NPC 여섯의 말소리(2026-12-05): 파일 열여덟 규격·피크·용량·억양, 캐릭터·억양 선택, 쿨다운·음소거·팡파르·라룹이 분리, 두 구절 잇기·취소, 플레이어 수 상한.
// expo-audio는 가짜 플레이어로 대신한다.
import fs from "node:fs";
import path from "node:path";

import {
  NPC_VOICE_IDS,
  VOICE_BUBBLE_COOLDOWN_MS,
  VOICE_DURATION_MS,
  VOICE_LONG_TEXT_CHARS,
  VOICE_MAX_PLAYERS,
  VOICE_PHRASE_GAP_MS,
  VOICE_VARIANTS,
  VOICE_VOLUME,
  activeNpcVoice,
  cancelNpcVoice,
  npcVoiceOfArea,
  playNpcBubbleVoice,
  playNpcDialogueVoice,
  resetNpcVoiceForTest,
  voiceKeyOf,
  voicePhrasePlan,
  voiceVariantOf,
  type NpcVoiceId
} from "@/lib/audio/npc-voice";
import { FANFARE_QUIET_MS, NPC_BUBBLE_AFTER_PET_MS, SFX_VOLUME, playFriendshipFanfareSfx, playSfx, releaseSfx, resetSfxForTest } from "@/lib/audio/sfx";
import { resetSoundSettingsForTest, setSoundSetting } from "@/lib/audio/sound-settings";

const VOICE_DIR = path.join(__dirname, "../../../assets/audio/sfx/voice");
const NAMES = NPC_VOICE_IDS.flatMap((npc) => VOICE_VARIANTS.map((variant) => `voice-${npc}-${variant}`));

function readVoice(name: string) {
  const file = fs.readFileSync(path.join(VOICE_DIR, `${name}.wav`));
  const count = (file.length - 44) / 2;
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) samples[i] = file.readInt16LE(44 + i * 2) / 32768;
  return { file, samples };
}
function peakOf(samples: Float32Array) {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  return peak;
}
/** 소리가 나는 부분(피크의 3% 넘는 샘플)의 RMS(dBFS). 기존 효과음 테스트와 같은 정의. */
function activeRmsDb(samples: Float32Array) {
  const peak = peakOf(samples);
  let energy = 0;
  let active = 0;
  for (const v of samples) {
    if (Math.abs(v) > peak * 0.03) {
      energy += v * v;
      active += 1;
    }
  }
  return 10 * Math.log10(energy / active);
}
/** 자기상관으로 잰 프레임별 기본 주파수(Hz). 소리가 없거나 상관이 약한 프레임은 뺀다. */
function f0Track(samples: Float32Array): number[] {
  const rate = 44100, win = 768, hop = 1102;
  const found: number[] = [];
  for (let start = 0; start + win + 520 < samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < win; i++) energy += samples[start + i] ** 2;
    if (energy / win < 1e-5) continue;
    let best = 0;
    let bestLag = 0;
    for (let lag = Math.floor(rate / 420); lag < Math.floor(rate / 85); lag++) {
      let cross = 0;
      let tail = 0;
      for (let i = 0; i < win; i++) {
        cross += samples[start + i] * samples[start + i + lag];
        tail += samples[start + i + lag] ** 2;
      }
      const corr = cross / Math.sqrt(energy * tail + 1e-12);
      if (corr > best) {
        best = corr;
        bestLag = lag;
      }
    }
    if (best > 0.6) found.push(rate / bestLag);
  }
  return found;
}
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe("말소리 파일", () => {
  it("캐릭터 여섯 × 억양 셋 = 열여덟 파일이 모두 있고, 폴더에는 그 파일뿐이다", () => {
    expect(NAMES).toHaveLength(18);
    expect(fs.readdirSync(VOICE_DIR).sort()).toEqual(NAMES.map((name) => `${name}.wav`).sort());
  });

  it("모두 표준 44바이트 헤더의 PCM 16비트·44.1kHz·모노 WAV이고 90KB 이하이며 길이는 0.45~0.8초다", () => {
    for (const name of NAMES) {
      const { file } = readVoice(name);
      expect(file.subarray(0, 4).toString("latin1")).toBe("RIFF");
      expect(file.readUInt32LE(4)).toBe(file.length - 8);
      expect(file.subarray(8, 12).toString("latin1")).toBe("WAVE");
      expect(file.subarray(12, 16).toString("latin1")).toBe("fmt ");
      expect(file.readUInt32LE(16)).toBe(16);
      expect(file.readUInt16LE(20)).toBe(1); // PCM
      expect(file.readUInt16LE(22)).toBe(1); // 모노
      expect(file.readUInt32LE(24)).toBe(44100);
      expect(file.readUInt32LE(28)).toBe(88200);
      expect(file.readUInt16LE(32)).toBe(2);
      expect(file.readUInt16LE(34)).toBe(16);
      expect(file.subarray(36, 40).toString("latin1")).toBe("data");
      expect(file.readUInt32LE(40)).toBe(file.length - 44);
      expect(file.length).toBeLessThanOrEqual(90 * 1024);
      const seconds = (file.length - 44) / 2 / 44100;
      expect(seconds).toBeGreaterThanOrEqual(0.45);
      expect(seconds).toBeLessThanOrEqual(0.8);
    }
  });

  it("피크는 -1dBFS 이하이고 소리가 나는 부분의 RMS는 -24~-21dBFS다(기존 효과음과 균형)", () => {
    for (const name of NAMES) {
      const { samples } = readVoice(name);
      expect(20 * Math.log10(peakOf(samples))).toBeLessThanOrEqual(-1);
      const rms = activeRmsDb(samples);
      expect(rms).toBeGreaterThanOrEqual(-24);
      expect(rms).toBeLessThanOrEqual(-21);
    }
  });

  it("앞뒤 불필요한 무음이 없다(앞 40ms·뒤 90ms 안에 소리가 있다)", () => {
    for (const name of NAMES) {
      const { samples } = readVoice(name);
      const threshold = peakOf(samples) * 0.02;
      const first = samples.findIndex((v) => Math.abs(v) > threshold);
      let last = samples.length - 1;
      while (last > 0 && Math.abs(samples[last]) <= threshold) last -= 1;
      expect(first / 44100).toBeLessThanOrEqual(0.04);
      expect((samples.length - 1 - last) / 44100).toBeLessThanOrEqual(0.09);
      // 끝이 뚝 끊기지 않는다(마지막 샘플이 거의 0)
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.003);
    }
  });

  it("VOICE_DURATION_MS가 실제 파일 길이와 맞는다(두 구절 이음 간격의 기준)", () => {
    for (const npc of NPC_VOICE_IDS) {
      for (const variant of VOICE_VARIANTS) {
        const { samples } = readVoice(`voice-${npc}-${variant}`);
        expect(Math.abs((samples.length / 44100) * 1000 - VOICE_DURATION_MS[`${npc}-${variant}`])).toBeLessThanOrEqual(15);
      }
    }
  });

  it("npc-voice.ts가 열여덟 파일을 모두 키에 맞게 require로 연결한다", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../../src/lib/audio/npc-voice.ts"), "utf8");
    for (const npc of NPC_VOICE_IDS) {
      for (const variant of VOICE_VARIANTS) {
        expect(source).toContain(`"${npc}-${variant}": require("../../../assets/audio/sfx/voice/voice-${npc}-${variant}.wav")`);
      }
    }
  });

  it("캐릭터마다 음역이 다르다(아서 < 올리버 < 레오 < 헤이즐·클로이·셀린), 억양도 의도대로다", () => {
    const medians: Record<string, number> = {};
    for (const npc of NPC_VOICE_IDS) {
      const all: number[] = [];
      for (const variant of VOICE_VARIANTS) {
        const track = f0Track(readVoice(`voice-${npc}-${variant}`).samples);
        expect(track.length).toBeGreaterThanOrEqual(6);
        all.push(...track);
        const head = median(track.slice(0, Math.max(3, Math.floor(track.length / 2))));
        const tail = median(track.slice(-Math.max(3, Math.floor(track.length / 4))));
        // 질문은 끝이 올라가고, 인사·평서는 끝이 내려간다
        if (variant === "ask") expect(tail).toBeGreaterThan(head * 1.05);
        else expect(tail).toBeLessThan(head);
      }
      medians[npc] = median(all);
    }
    expect(medians.arthur).toBeLessThan(medians.oliver);
    expect(medians.oliver).toBeLessThan(medians.leo);
    for (const high of ["hazel", "chloe", "celine"]) expect(medians[high]).toBeGreaterThan(medians.leo * 1.2);
    expect(medians.arthur).toBeLessThan(120);
    expect(medians.celine).toBeGreaterThan(250);
  });

  it("같은 캐릭터의 세 억양과 여섯 캐릭터의 소리가 모두 서로 다르다", () => {
    const seen = new Set(NAMES.map((name) => fs.readFileSync(path.join(VOICE_DIR, `${name}.wav`)).toString("base64")));
    expect(seen.size).toBe(18);
  });
});

describe("억양·캐릭터 고르기", () => {
  it("글 끝 부호로 고른다: ?는 질문, !는 인사·감탄, 그 밖은 평서", () => {
    expect(voiceVariantOf("Do you like it?")).toBe("ask");
    expect(voiceVariantOf("Welcome!")).toBe("greet");
    expect(voiceVariantOf("Nice day.")).toBe("talk");
    expect(voiceVariantOf("See you soon")).toBe("talk");
    expect(voiceVariantOf("Really? That's great!")).toBe("greet");
    expect(voiceVariantOf("What a day… right?")).toBe("ask");
    expect(voiceVariantOf('She said "Wow!"')).toBe("greet");
    expect(voiceVariantOf("Are you sure?  ")).toBe("ask");
    expect(voiceVariantOf("")).toBe("talk");
  });

  it("말풍선 글은 영어 줄의 끝 부호를 본다(한국어 줄이 아니다)", () => {
    expect(voiceVariantOf("Welcome! Take your time and look around.\n어서 와! 천천히 둘러봐.")).toBe("talk");
    expect(voiceVariantOf("Working late? Cozy beds help you rest!\n늦게까지 일하네?")).toBe("greet");
    expect(voiceVariantOf("Have you written today?\n오늘 글 썼어.")).toBe("ask");
    // 영어가 없으면 있는 글 그대로 본다
    expect(voiceVariantOf("고마워! 예쁘게 꾸며 보렴.")).toBe("talk");
    expect(voiceVariantOf("괜찮아?")).toBe("ask");
  });

  it("캐릭터와 억양으로 파일 이름이 정해진다", () => {
    expect(voiceKeyOf("oliver", "Good morning!")).toBe("oliver-greet");
    expect(voiceKeyOf("hazel", "Look at this mushroom.")).toBe("hazel-talk");
    expect(voiceKeyOf("celine", "Want a new look?")).toBe("celine-ask");
    for (const npc of NPC_VOICE_IDS) expect(voiceKeyOf(npc, "Hi!")).toBe(`${npc}-greet`);
  });

  it("구역으로 말하는 NPC를 정한다(가게 넷과 올리버·헤이즐 집, 방·마을은 없다)", () => {
    expect(npcVoiceOfArea("shop")).toBe("arthur");
    expect(npcVoiceOfArea("clothing1")).toBe("chloe");
    expect(npcVoiceOfArea("clothing2")).toBe("chloe");
    expect(npcVoiceOfArea("hairSalon")).toBe("leo");
    expect(npcVoiceOfArea("makeupShop")).toBe("celine");
    expect(npcVoiceOfArea("oliverHouse")).toBe("oliver");
    expect(npcVoiceOfArea("hazelHouse")).toBe("hazel");
    expect(npcVoiceOfArea("room")).toBeNull();
    expect(npcVoiceOfArea("village")).toBeNull();
  });

  it("짧은 대사는 한 구절, 긴 대사는 두 구절이다(문장이 둘 이상이면 첫 문장·끝 문장의 억양)", () => {
    expect(voicePhrasePlan("")).toEqual([]);
    expect(voicePhrasePlan("Hello there!")).toEqual(["greet"]);
    const long = "Welcome to my greenhouse! I grew a giant mushroom this morning. Want to see it?";
    expect(long.length).toBeGreaterThanOrEqual(VOICE_LONG_TEXT_CHARS);
    expect(voicePhrasePlan(long)).toEqual(["greet", "ask"]);
    const oneLongSentence = "I have been growing a very strange blue mushroom in the back of my greenhouse all week long.";
    expect(voicePhrasePlan(oneLongSentence)).toEqual(["talk", "talk"]);
    expect(voicePhrasePlan(`${oneLongSentence.slice(0, -1)}!`)).toEqual(["talk", "greet"]);
  });
});

class FakePlayer {
  volume = 1;
  playCalls = 0;
  pauseCalls = 0;
  seekCalls: number[] = [];
  removed = false;
  constructor(readonly source: unknown) {}
  play() {
    this.playCalls += 1;
  }
  pause() {
    this.pauseCalls += 1;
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
  jest.useFakeTimers({ now: 1_000_000 });
  resetSoundSettingsForTest();
  resetSfxForTest();
  resetNpcVoiceForTest();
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
afterEach(() => {
  resetNpcVoiceForTest();
  jest.useRealTimers();
});

describe("말풍선 말소리", () => {
  it("플레이어를 만들어 처음부터 틀고, 볼륨은 효과음과 같다", () => {
    expect(playNpcBubbleVoice("arthur", "Welcome!")).toBe(true);
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
    expect(players[0].seekCalls).toEqual([0]);
    expect(players[0].volume).toBe(VOICE_VOLUME);
    expect(VOICE_VOLUME).toBe(SFX_VOLUME);
    expect(activeNpcVoice()).toBe("arthur-greet");
  });

  it("글 끝 부호에 따라 같은 NPC의 다른 파일을 튼다", () => {
    playNpcBubbleVoice("leo", "Want a new style?");
    expect(activeNpcVoice()).toBe("leo-ask");
    jest.advanceTimersByTime(VOICE_BUBBLE_COOLDOWN_MS);
    playNpcBubbleVoice("leo", "Your hair is classic.");
    expect(activeNpcVoice()).toBe("leo-talk");
    jest.advanceTimersByTime(VOICE_BUBBLE_COOLDOWN_MS);
    playNpcBubbleVoice("leo", "Nice hair!");
    expect(activeNpcVoice()).toBe("leo-greet");
  });

  it("쿨다운(1.5초) 안에 다시 뜬 말풍선에는 내지 않고, 지나면 다시 낸다", () => {
    expect(playNpcBubbleVoice("chloe", "Hi!")).toBe(true);
    jest.advanceTimersByTime(VOICE_BUBBLE_COOLDOWN_MS - 1);
    expect(playNpcBubbleVoice("chloe", "Try this on!")).toBe(false);
    expect(playNpcBubbleVoice("celine", "Lovely!")).toBe(false);
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
    jest.advanceTimersByTime(1);
    expect(playNpcBubbleVoice("chloe", "Try this on!")).toBe(true);
    expect(players[0].playCalls).toBe(2);
  });

  it("효과음을 끄면 내지 않고, 켜진 말소리도 멈춘다", () => {
    setSoundSetting("sfx", false);
    expect(playNpcBubbleVoice("hazel", "Hello!")).toBe(false);
    expect(players).toHaveLength(0);
    setSoundSetting("sfx", true);
    expect(playNpcBubbleVoice("hazel", "Hello!")).toBe(true);
    setSoundSetting("sfx", false);
    expect(players[0].pauseCalls).toBe(1);
    expect(activeNpcVoice()).toBeNull();
  });

  it("라룹이 펫 소리 직후에는 내지 않는다(펫은 pet-tap 소리만, 중복 재생 없음)", () => {
    playSfx("petTap");
    expect(players).toHaveLength(1); // 펫 소리 플레이어 하나
    expect(playNpcBubbleVoice("arthur", "Hello!")).toBe(false);
    expect(players).toHaveLength(1);
    jest.advanceTimersByTime(NPC_BUBBLE_AFTER_PET_MS);
    expect(playNpcBubbleVoice("arthur", "Hello!")).toBe(true);
    expect(players).toHaveLength(2);
  });

  it("우정 팡파르가 울리는 동안은 내지 않고, 켜진 말소리는 팡파르가 울 때 멈춘다", () => {
    playNpcBubbleVoice("oliver", "Good morning!");
    const voice = players[0];
    playFriendshipFanfareSfx();
    expect(voice.pauseCalls).toBe(1);
    expect(activeNpcVoice()).toBeNull();
    jest.advanceTimersByTime(VOICE_BUBBLE_COOLDOWN_MS + 100);
    expect(playNpcBubbleVoice("oliver", "Good morning!")).toBe(false);
    jest.advanceTimersByTime(FANFARE_QUIET_MS);
    expect(playNpcBubbleVoice("oliver", "Good morning!")).toBe(true);
  });

  it("재생 모듈이 없거나 플레이어를 못 만들면 소리 없이 넘어간다", () => {
    audio.createAudioPlayer.mockImplementation(() => {
      throw new Error("no native module");
    });
    expect(() => playNpcBubbleVoice("leo", "Hi!")).not.toThrow();
    expect(playNpcBubbleVoice("leo", "Hi!")).toBe(false);
    expect(activeNpcVoice()).toBeNull();
  });
});

describe("플레이어 관리", () => {
  it("같은 파일은 플레이어를 다시 쓴다", () => {
    for (let i = 0; i < 3; i++) {
      playNpcBubbleVoice("hazel", "Look!");
      jest.advanceTimersByTime(VOICE_BUBBLE_COOLDOWN_MS);
    }
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(3);
  });

  it("플레이어는 동시에 VOICE_MAX_PLAYERS개까지만 두고 오래 안 쓴 것부터 놓는다", () => {
    const texts = ["a!", "b.", "c?"];
    const seen: FakePlayer[] = [];
    for (const npc of NPC_VOICE_IDS) {
      for (const text of texts) {
        playNpcBubbleVoice(npc, text);
        seen.push(players[players.length - 1]);
        jest.advanceTimersByTime(VOICE_BUBBLE_COOLDOWN_MS);
      }
    }
    expect(players).toHaveLength(18);
    expect(players.filter((p) => !p.removed)).toHaveLength(VOICE_MAX_PLAYERS);
    // 남은 것은 가장 나중에 쓴 넷이다
    expect(players.slice(-VOICE_MAX_PLAYERS).every((p) => !p.removed)).toBe(true);
  });

  it("새 말소리는 앞의 말소리를 끊는다(겹치지 않는다)", () => {
    playNpcBubbleVoice("arthur", "Hi!");
    jest.advanceTimersByTime(VOICE_BUBBLE_COOLDOWN_MS);
    playNpcBubbleVoice("chloe", "Hi!");
    expect(players[0].pauseCalls).toBe(1);
    expect(players[1].playCalls).toBe(1);
    expect(activeNpcVoice()).toBe("chloe-greet");
  });

  it("로비가 닫히면(releaseSfx) 플레이어를 모두 놓고 쿨다운도 지운다", () => {
    playNpcBubbleVoice("celine", "Hi!");
    releaseSfx();
    expect(players.every((p) => p.removed)).toBe(true);
    expect(activeNpcVoice()).toBeNull();
    // 쿨다운이 지워져 바로 다시 낼 수 있고, 플레이어는 새로 만든다
    expect(playNpcBubbleVoice("celine", "Hi!")).toBe(true);
    expect(players).toHaveLength(2);
  });
});

describe("이웃 대화창 말소리", () => {
  const SHORT = "Good morning! Ready to write?";
  const LONG = "Welcome to my greenhouse! I grew a giant mushroom this morning. Want to see it?";

  it("짧은 대사는 한 구절만 낸다", () => {
    playNpcDialogueVoice("oliver", SHORT);
    expect(players).toHaveLength(1);
    jest.advanceTimersByTime(5000);
    expect(players.reduce((n, p) => n + p.playCalls, 0)).toBe(1);
    expect(activeNpcVoice()).toBe("oliver-ask");
  });

  it("긴 대사는 앞 구절이 끝나고 짧은 간격 뒤에 두 번째 구절을 잇는다(최대 둘)", () => {
    playNpcDialogueVoice("hazel", LONG);
    expect(activeNpcVoice()).toBe("hazel-greet");
    jest.advanceTimersByTime(VOICE_DURATION_MS["hazel-greet"] + VOICE_PHRASE_GAP_MS - 1);
    expect(activeNpcVoice()).toBe("hazel-greet");
    jest.advanceTimersByTime(1);
    expect(activeNpcVoice()).toBe("hazel-ask");
    jest.advanceTimersByTime(10_000);
    expect(players.reduce((n, p) => n + p.playCalls, 0)).toBe(2);
  });

  it("돌려준 취소 함수를 부르면 예약한 구절을 거두고 켜진 소리를 멈춘다", () => {
    const cancel = playNpcDialogueVoice("hazel", LONG);
    cancel();
    expect(players[0].pauseCalls).toBe(1);
    jest.advanceTimersByTime(10_000);
    expect(players.reduce((n, p) => n + p.playCalls, 0)).toBe(1);
    expect(activeNpcVoice()).toBeNull();
  });

  it("새 대사를 시작하면 앞 대사의 남은 구절은 나오지 않는다", () => {
    playNpcDialogueVoice("hazel", LONG);
    jest.advanceTimersByTime(100);
    playNpcDialogueVoice("oliver", SHORT);
    jest.advanceTimersByTime(10_000);
    expect(activeNpcVoice()).toBe("oliver-ask");
    expect(players.reduce((n, p) => n + p.playCalls, 0)).toBe(2);
  });

  it("이미 끝난 대사의 취소 함수는 그 뒤에 시작한 소리를 건드리지 않는다", () => {
    const stale = playNpcDialogueVoice("hazel", SHORT);
    playNpcBubbleVoice("arthur", "Welcome!");
    stale();
    expect(activeNpcVoice()).toBe("arthur-greet");
  });

  it("cancelNpcVoice(대화창 닫기·화면 이탈)가 예약한 구절을 모두 거둔다", () => {
    playNpcDialogueVoice("oliver", LONG);
    cancelNpcVoice();
    jest.advanceTimersByTime(10_000);
    expect(players.reduce((n, p) => n + p.playCalls, 0)).toBe(1);
  });

  it("효과음을 끄면 내지 않고, 구절 사이에 끄면 둘째 구절을 내지 않는다", () => {
    setSoundSetting("sfx", false);
    playNpcDialogueVoice("hazel", LONG);
    expect(players).toHaveLength(0);
    setSoundSetting("sfx", true);
    playNpcDialogueVoice("hazel", LONG);
    setSoundSetting("sfx", false);
    jest.advanceTimersByTime(10_000);
    expect(players.reduce((n, p) => n + p.playCalls, 0)).toBe(1);
    expect(activeNpcVoice()).toBeNull();
  });

  it("우정 팡파르가 울리는 동안은 내지 않고, 구절 사이에 팡파르가 울면 둘째 구절을 거둔다", () => {
    playNpcDialogueVoice("oliver", LONG);
    playFriendshipFanfareSfx();
    jest.advanceTimersByTime(10_000);
    // 말소리 하나와 팡파르 플레이어 하나
    expect(players).toHaveLength(2);
    expect(players[0].pauseCalls).toBe(1);
    expect(players[0].playCalls).toBe(1);
    // 팡파르가 울리는 동안의 새 대사는 내지 않는다
    const before = players.length;
    playFriendshipFanfareSfx();
    playNpcDialogueVoice("hazel", SHORT);
    expect(players).toHaveLength(before);
    jest.advanceTimersByTime(FANFARE_QUIET_MS);
    playNpcDialogueVoice("hazel", SHORT);
    expect(activeNpcVoice()).toBe("hazel-ask");
  });

  it("로비가 닫히면(releaseSfx) 예약한 구절도 거둔다", () => {
    playNpcDialogueVoice("hazel", LONG);
    releaseSfx();
    jest.advanceTimersByTime(10_000);
    expect(players.reduce((n, p) => n + p.playCalls, 0)).toBe(1);
    expect(players.every((p) => p.removed)).toBe(true);
  });

  it("말풍선 소리를 새로 내면 예약한 둘째 구절은 나오지 않는다(소리가 섞이지 않는다)", () => {
    playNpcDialogueVoice("hazel", LONG);
    jest.advanceTimersByTime(100);
    playNpcBubbleVoice("arthur", "Welcome!");
    jest.advanceTimersByTime(10_000);
    expect(activeNpcVoice()).toBe("arthur-greet");
    expect(players.reduce((n, p) => n + p.playCalls, 0)).toBe(2);
  });
});

describe("말풍선 소리 상수", () => {
  it("말풍선 '뽁' 소리와 같은 쿨다운을 쓴다", () => {
    const sfxSource = fs.readFileSync(path.join(__dirname, "../../../src/lib/audio/sfx.ts"), "utf8");
    expect(sfxSource).toMatch(/npcBubble: 1500/);
    expect(VOICE_BUBBLE_COOLDOWN_MS).toBe(1500);
  });

  it("NpcVoiceId는 여섯 명이다", () => {
    const ids: NpcVoiceId[] = ["oliver", "hazel", "arthur", "chloe", "leo", "celine"];
    expect([...NPC_VOICE_IDS]).toEqual(ids);
  });
});
