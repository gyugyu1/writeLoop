// NPC 여섯의 어쿠스틱 마림바·칼림바 대화음(2026-12-05): 파일 열여덟 규격·피크·용량·길이·펜타토닉 음계·음역·억양, 캐릭터·억양 선택, 쿨다운·음소거·팡파르·라룹이 분리, 두 구절 잇기·취소, 플레이어 수 상한.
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
const RATE = 44100;
/** 메이저 펜타토닉(C·D·E·G·A) C4~C6의 MIDI 번호. */
const PENTATONIC_MIDI = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** 한 구절이 두드린 음들의 MIDI 번호. 4ms 에너지가 갑자기 오르는 곳을 음의 시작으로 보고(첫 음은 파일 시작), 시작 직후 35ms를 펜타토닉 음마다 푸리에 성분으로 견줘 가장 센 음을 고른다. */
function noteTrack(samples: Float32Array): number[] {
  const hop = 44, win = 177;
  const env: number[] = [];
  for (let start = 0; start + win <= samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < win; i++) energy += samples[start + i] ** 2;
    env.push(Math.sqrt(energy / win));
  }
  const peak = Math.max(...env);
  const onsets = [0];
  for (let k = 20; k < env.length; k++) {
    const before = Math.max(...env.slice(Math.max(0, k - 16), k - 3));
    if (k - onsets[onsets.length - 1] >= 25 && env[k] > before * 1.25 + peak * 0.04 && env[k] > peak * 0.2 && env[k] >= env[k - 1]) onsets.push(k);
  }
  return onsets.map((k) => {
    const start = k * hop + Math.round(0.006 * RATE);
    const len = Math.round(0.035 * RATE);
    let best = -1;
    let bestMidi = 0;
    for (const midi of PENTATONIC_MIDI) {
      let re = 0;
      let im = 0;
      for (let i = 0; i < len; i++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / len);
        const angle = (2 * Math.PI * midiToHz(midi) * i) / RATE;
        re += samples[start + i] * w * Math.cos(angle);
        im += samples[start + i] * w * Math.sin(angle);
      }
      const power = re * re + im * im;
      if (power > best) {
        best = power;
        bestMidi = midi;
      }
    }
    return bestMidi;
  });
}
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe("말소리 파일", () => {
  it("캐릭터 여섯 × 억양 셋 = 열여덟 파일이 모두 있고, 폴더에는 그 파일뿐이다", () => {
    expect(NAMES).toHaveLength(18);
    expect(fs.readdirSync(VOICE_DIR).sort()).toEqual(NAMES.map((name) => `${name}.wav`).sort());
  });

  it("모두 표준 44바이트 헤더의 PCM 16비트·44.1kHz·모노 WAV이고 90KB 이하이며 길이는 0.28~0.48초다", () => {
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
      expect(seconds).toBeGreaterThanOrEqual(0.28);
      expect(seconds).toBeLessThanOrEqual(0.48);
    }
  });

  it("피크는 -1dBFS 이하이고 소리가 나는 부분의 RMS는 -25~-22dBFS다(기존 효과음과 균형), 피크는 부드럽게 -10dBFS 이하다", () => {
    for (const name of NAMES) {
      const { samples } = readVoice(name);
      expect(20 * Math.log10(peakOf(samples))).toBeLessThanOrEqual(-1);
      const rms = activeRmsDb(samples);
      expect(rms).toBeGreaterThanOrEqual(-24);
      expect(rms).toBeLessThanOrEqual(-21);
    }
  });

  it("앞뒤 불필요한 무음이 없다(앞 20ms·뒤 90ms 안에 소리가 있다)", () => {
    for (const name of NAMES) {
      const { samples } = readVoice(name);
      const threshold = peakOf(samples) * 0.02;
      const first = samples.findIndex((v) => Math.abs(v) > threshold);
      let last = samples.length - 1;
      while (last > 0 && Math.abs(samples[last]) <= threshold) last -= 1;
      expect(first / 44100).toBeLessThanOrEqual(0.02);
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

  it("음은 3~4개이고 모두 메이저 펜타토닉(C·D·E·G·A)이며 캐릭터별 음역 안에 든다", () => {
    const RANGE: Record<NpcVoiceId, [number, number]> = {
      arthur: [60, 69], // C4~A4
      oliver: [64, 72], // E4~C5
      leo: [67, 76], // G4~E5
      hazel: [69, 79], // A4~G5
      chloe: [72, 81], // C5~A5
      celine: [74, 84] // D5~C6
    };
    for (const npc of NPC_VOICE_IDS) {
      for (const variant of VOICE_VARIANTS) {
        const notes = noteTrack(readVoice(`voice-${npc}-${variant}`).samples);
        expect(notes.length).toBeGreaterThanOrEqual(3);
        expect(notes.length).toBeLessThanOrEqual(4);
        for (const midi of notes) {
          expect([0, 2, 4, 7, 9]).toContain(midi % 12);
          expect(midi).toBeGreaterThanOrEqual(RANGE[npc][0]);
          expect(midi).toBeLessThanOrEqual(RANGE[npc][1]);
        }
      }
    }
  });

  it("캐릭터마다 음역이 낮은 쪽부터 다르다(아서 < 올리버 < 레오 < 헤이즐 < 클로이 < 셀린), 억양도 의도대로다", () => {
    const medians: Record<string, number> = {};
    for (const npc of NPC_VOICE_IDS) {
      const all: number[] = [];
      for (const variant of VOICE_VARIANTS) {
        const notes = noteTrack(readVoice(`voice-${npc}-${variant}`).samples);
        all.push(...notes);
        const last = notes[notes.length - 1];
        const before = notes.slice(0, -1);
        if (variant === "ask") {
          // 질문: 끝음이 귀엽게 톡 올라가 구절에서 가장 높다
          expect(last).toBeGreaterThanOrEqual(before[before.length - 1] + 2);
          expect(last).toBeGreaterThan(Math.max(...before));
        } else {
          // 인사·평서: 끝음이 가장 높지 않게 안착한다. 인사는 올라갔다(첫 음보다 높은 음이 있다) 내려앉는다
          expect(last).toBeLessThan(Math.max(...before));
          if (variant === "greet") expect(Math.max(...before)).toBeGreaterThan(notes[0]);
        }
      }
      medians[npc] = median(all);
    }
    const order: NpcVoiceId[] = ["arthur", "oliver", "leo", "hazel", "chloe", "celine"];
    for (let i = 1; i < order.length; i++) expect(medians[order[i - 1]]).toBeLessThan(medians[order[i]]);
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
