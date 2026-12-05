// NPC 아홉(2026-12-05 마일로·루나·카일 추가)의 '다다다다' 한 글자 블립: 파일 36개 규격·길이(35~55ms)·피크·용량·음역 순서·금속 배음 없음,
// 글자별 재생(공백·문장부호 침묵, 최소 간격, 1→2→3 순환, ? ! 강조 hi), 캐릭터 풀 교체·플레이어 수 상한, 음소거·팡파르·라룹이 분리, 취소·정리.
// expo-audio는 가짜 플레이어로 대신한다.
import fs from "node:fs";
import path from "node:path";

import {
  BLIP_MIN_INTERVAL_MS,
  BLIP_VARIANTS,
  NPC_VOICE_IDS,
  VOICE_MAX_PLAYERS,
  VOICE_VOLUME,
  cancelNpcVoice,
  heldBlipKeys,
  isEmphasizedChar,
  isSilentChar,
  npcVoiceOfArea,
  playNpcCharBlip,
  resetNpcVoiceForTest,
  type BlipVariant,
  type NpcVoiceId
} from "@/lib/audio/npc-voice";
import { FANFARE_QUIET_MS, NPC_BUBBLE_AFTER_PET_MS, SFX_VOLUME, playFriendshipFanfareSfx, playSfx, releaseSfx, resetSfxForTest } from "@/lib/audio/sfx";
import { resetSoundSettingsForTest, setSoundSetting } from "@/lib/audio/sound-settings";

const VOICE_DIR = path.join(__dirname, "../../../assets/audio/sfx/voice");
const NAMES = NPC_VOICE_IDS.flatMap((npc) => BLIP_VARIANTS.map((variant) => `blip-${npc}-${variant}`));
const RATE = 44100;

function readBlip(name: string) {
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
/** 꺾임이 끝난 뒤(10ms 이후) 구간의 기본 주파수(Hz): 정규화 자기상관이 가장 큰 지연을 고른다(170~900Hz 탐색). */
function steadyHz(samples: Float32Array) {
  const start = Math.round(0.01 * RATE);
  const end = Math.min(samples.length, start + Math.round(0.03 * RATE));
  let bestLag = 0;
  let best = -Infinity;
  for (let lag = Math.floor(RATE / 900); lag <= Math.ceil(RATE / 170); lag++) {
    let sum = 0;
    let energy = 0;
    for (let i = start; i + lag < end; i++) {
      sum += samples[i] * samples[i + lag];
      energy += samples[i] * samples[i];
    }
    const score = sum / (energy || 1);
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  return RATE / bestLag;
}
/** 3kHz 위쪽(금속·벨 배음이 있을 자리)의 에너지 비율. 3~12kHz를 250Hz 간격 푸리에 성분으로 잰다. */
function highBandRatio(samples: Float32Array) {
  const power = (hz: number) => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < samples.length; i++) {
      re += samples[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
      im += samples[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
    }
    return re * re + im * im;
  };
  let high = 0;
  let all = 0;
  for (let hz = 100; hz <= 12000; hz += 250) {
    const p = power(hz);
    all += p;
    if (hz >= 3000) high += p;
  }
  return high / all;
}
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe("블립 파일", () => {
  it("캐릭터 아홉 × 블립 넷(1·2·3·hi) = 서른여섯 파일이 모두 있고, 폴더에는 그 파일뿐이다", () => {
    expect(NAMES).toHaveLength(36);
    expect(fs.readdirSync(VOICE_DIR).sort()).toEqual(NAMES.map((name) => `${name}.wav`).sort());
  });

  it("모두 표준 44바이트 헤더의 PCM 16비트·44.1kHz·모노 WAV이고 길이는 35~55ms, 용량은 6KB 이하(상한 90KB)다", () => {
    for (const name of NAMES) {
      const { file } = readBlip(name);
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
      expect(file.length).toBeLessThanOrEqual(6 * 1024);
      expect(file.length).toBeLessThanOrEqual(90 * 1024);
      const ms = ((file.length - 44) / 2 / RATE) * 1000;
      expect(ms).toBeGreaterThanOrEqual(35);
      expect(ms).toBeLessThanOrEqual(55);
    }
  });

  it("피크는 -1dBFS 이하(실제 -10dBFS 이하)이고 소리가 나는 부분의 RMS는 -25~-22dBFS다", () => {
    for (const name of NAMES) {
      const { samples } = readBlip(name);
      const peakDb = 20 * Math.log10(peakOf(samples));
      expect(peakDb).toBeLessThanOrEqual(-1);
      expect(peakDb).toBeLessThanOrEqual(-10);
      const rms = activeRmsDb(samples);
      expect(rms).toBeGreaterThanOrEqual(-25);
      expect(rms).toBeLessThanOrEqual(-22);
    }
  });

  it("앞뒤 불필요한 무음이 없고, 끝이 뚝 끊기지 않고 깔끔하게 멈춘다(여운 없음)", () => {
    for (const name of NAMES) {
      const { samples } = readBlip(name);
      const threshold = peakOf(samples) * 0.02;
      const first = samples.findIndex((v) => Math.abs(v) > threshold);
      let last = samples.length - 1;
      while (last > 0 && Math.abs(samples[last]) <= threshold) last -= 1;
      expect(first / RATE).toBeLessThanOrEqual(0.003);
      expect((samples.length - 1 - last) / RATE).toBeLessThanOrEqual(0.012);
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.002);
      // 마지막 12ms는 처음 12ms의 몸통보다 훨씬 작다(길게 울리지 않는다)
      const tail = samples.slice(samples.length - Math.round(0.012 * RATE));
      expect(peakOf(tail)).toBeLessThan(peakOf(samples) * 0.25);
    }
  });

  it("금속·벨 배음이 없다(3kHz 위쪽 에너지가 전체의 2% 미만)", () => {
    for (const name of NAMES) {
      expect(highBandRatio(readBlip(name).samples)).toBeLessThan(0.02);
    }
  });

  it("npc-voice.ts가 서른여섯 파일을 모두 키에 맞게 require로 연결한다", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../../src/lib/audio/npc-voice.ts"), "utf8");
    for (const npc of NPC_VOICE_IDS) {
      for (const variant of BLIP_VARIANTS) {
        expect(source).toContain(`"${npc}-${variant}": require("../../../assets/audio/sfx/voice/blip-${npc}-${variant}.wav")`);
      }
    }
  });

  it("캐릭터마다 음역이 낮은 쪽부터 다르다(아서 < 올리버 < 마일로 < 레오 < 루나 < 헤이즐 < 카일 < 클로이 < 셀린)", () => {
    const RANGE: Record<NpcVoiceId, [number, number]> = {
      arthur: [180, 220],
      oliver: [230, 275],
      milo: [262, 310],
      leo: [290, 345],
      luna: [325, 385],
      hazel: [360, 430],
      kyle: [400, 475],
      chloe: [430, 510],
      celine: [490, 570]
    };
    const medians: number[] = [];
    for (const npc of ["arthur", "oliver", "milo", "leo", "luna", "hazel", "kyle", "chloe", "celine"] as const) {
      const hz = Object.fromEntries(BLIP_VARIANTS.map((variant) => [variant, steadyHz(readBlip(`blip-${npc}-${variant}`).samples)])) as Record<BlipVariant, number>;
      // 1·2·3은 캐릭터 음역 안(측정 오차 3%)이고, 변주는 1 < 2 < 3 순서로 올라간다
      for (const variant of ["1", "2", "3"] as const) {
        expect(hz[variant]).toBeGreaterThanOrEqual(RANGE[npc][0] * 0.97);
        expect(hz[variant]).toBeLessThanOrEqual(RANGE[npc][1] * 1.03);
      }
      expect(hz["1"]).toBeLessThan(hz["2"]);
      expect(hz["2"]).toBeLessThan(hz["3"]);
      // 강조(hi)는 기본(2)보다 높다
      expect(hz.hi).toBeGreaterThan(hz["2"]);
      medians.push(median(BLIP_VARIANTS.map((variant) => hz[variant])));
    }
    expect([...medians].sort((a, b) => a - b)).toEqual(medians);
  });

  it("서른여섯 파일이 모두 서로 다른 소리다", () => {
    const seen = new Set(NAMES.map((name) => readBlip(name).file.subarray(44).toString("base64")));
    expect(seen.size).toBe(36);
  });
});

describe("글자 판별", () => {
  it("공백·줄바꿈·문장부호(. , ; :)와 따옴표·괄호는 소리가 없고 글자·숫자·? !는 소리가 난다", () => {
    for (const ch of [" ", "\n", "\t", ".", ",", ";", ":", "…", '"', "'", "(", ")", "-", ""]) expect(isSilentChar(ch)).toBe(true);
    for (const ch of ["a", "Z", "7", "?", "!", "가"]) expect(isSilentChar(ch)).toBe(false);
  });

  it("? ! 자신과 바로 앞 글자(닫는 따옴표·괄호는 건너뜀)가 강조 자리다", () => {
    expect(Array.from("Really?").map((_, i) => isEmphasizedChar("Really?", i))).toEqual([false, false, false, false, false, true, true]);
    expect(Array.from("Hi!").map((_, i) => isEmphasizedChar("Hi!", i))).toEqual([false, true, true]);
    expect(Array.from('"Yes!"').map((_, i) => isEmphasizedChar('"Yes!"', i))).toEqual([false, false, false, true, true, false]);
    expect(Array.from("Hi, Sam. Nice!").map((_, i) => isEmphasizedChar("Hi, Sam. Nice!", i)).filter(Boolean)).toHaveLength(2);
    expect(isEmphasizedChar("Hi!", 9)).toBe(false);
  });

  it("구역으로 말하는 NPC를 정한다(가게 넷과 이웃 주민 다섯의 집, 방·마을은 없다)", () => {
    expect(npcVoiceOfArea("shop")).toBe("arthur");
    expect(npcVoiceOfArea("clothing1")).toBe("chloe");
    expect(npcVoiceOfArea("clothing2")).toBe("chloe");
    expect(npcVoiceOfArea("hairSalon")).toBe("leo");
    expect(npcVoiceOfArea("makeupShop")).toBe("celine");
    expect(npcVoiceOfArea("oliverHouse")).toBe("oliver");
    expect(npcVoiceOfArea("hazelHouse")).toBe("hazel");
    expect(npcVoiceOfArea("miloHouse")).toBe("milo");
    expect(npcVoiceOfArea("lunaHouse")).toBe("luna");
    expect(npcVoiceOfArea("kyleHouse")).toBe("kyle");
    expect(npcVoiceOfArea("room")).toBeNull();
    expect(npcVoiceOfArea("village")).toBeNull();
  });

  it("NpcVoiceId는 아홉 명이다", () => {
    const ids: NpcVoiceId[] = ["oliver", "hazel", "milo", "luna", "kyle", "arthur", "chloe", "leo", "celine"];
    expect([...NPC_VOICE_IDS]).toEqual(ids);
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
const STEP = BLIP_MIN_INTERVAL_MS;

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

/** 글자를 STEP 간격으로 차례로 찍으며 낸 블립(true) 수를 돌려준다. */
function typeText(npc: NpcVoiceId, text: string, gap = STEP) {
  const played: boolean[] = [];
  Array.from(text).forEach((ch, i, all) => {
    played.push(playNpcCharBlip(npc, ch, isEmphasizedChar(text, i)));
    if (i < all.length - 1) jest.advanceTimersByTime(gap);
  });
  return played;
}

describe("글자별 블립 재생", () => {
  it("플레이어를 만들어 처음부터 틀고, 볼륨은 효과음과 같다", () => {
    expect(playNpcCharBlip("arthur", "W")).toBe(true);
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
    expect(players[0].seekCalls).toEqual([0]);
    expect(players[0].volume).toBe(VOICE_VOLUME);
    expect(VOICE_VOLUME).toBe(SFX_VOLUME);
    expect(heldBlipKeys()).toEqual(["arthur-1"]);
  });

  it("공백·줄바꿈·문장부호(. , ; :)에서는 소리를 내지 않는다", () => {
    expect(typeText("leo", "a b,c.d;e:f\ng")).toEqual([true, false, true, false, true, false, true, false, true, false, true, false, true]);
    expect(players.length).toBeGreaterThan(0);
  });

  it("일반 글자는 1→2→3 순서로 돌고, 같은 소리를 이어 내지 않는다", () => {
    for (const ch of "abcdefg") {
      playNpcCharBlip("hazel", ch);
      jest.advanceTimersByTime(STEP);
    }
    // 플레이어는 1·2·3 셋만 만들고 돌려 쓴다: 일곱 글자 = 1·2·3·1·2·3·1
    expect(heldBlipKeys()).toEqual(["hazel-1", "hazel-2", "hazel-3"]);
    expect(players.map((p) => p.playCalls)).toEqual([3, 2, 2]);
  });

  it("? ! 앞 글자와 ? ! 자리는 hi 블립을 내고, 일반 순환은 그대로 이어진다", () => {
    // "ab?": a(1) b(? 앞이라 hi)
    typeText("chloe", "ab?");
    expect(heldBlipKeys()).toEqual(["chloe-1", "chloe-hi"]);
    jest.advanceTimersByTime(STEP);
    // hi는 순환을 앞으로 보내지 않는다: 다음 일반 글자는 2
    playNpcCharBlip("chloe", "c");
    expect(heldBlipKeys()).toEqual(["chloe-1", "chloe-hi", "chloe-2"]);
    // ? 자리(isEmphasized)도 hi: b·?·한 번 더 = 세 번
    jest.advanceTimersByTime(STEP);
    playNpcCharBlip("chloe", "?", true);
    expect(players[1].playCalls).toBe(3);
  });

  it("직전 블립과 최소 간격(50ms) 안의 글자는 건너뛴다", () => {
    expect(playNpcCharBlip("oliver", "a")).toBe(true);
    jest.advanceTimersByTime(STEP - 1);
    expect(playNpcCharBlip("oliver", "b")).toBe(false);
    jest.advanceTimersByTime(1);
    expect(playNpcCharBlip("oliver", "c")).toBe(true);
    expect(BLIP_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(50);
    expect(BLIP_MIN_INTERVAL_MS).toBeLessThanOrEqual(60);
    // 건너뛴 글자는 순환도 앞으로 가지 않는다
    expect(heldBlipKeys()).toEqual(["oliver-1", "oliver-2"]);
  });

  it("글자가 40ms(대화창)·32ms(말풍선) 간격으로 찍혀도 두 글자에 한 번꼴(50ms 이상 간격)로 낸다", () => {
    expect(typeText("leo", "abcdefgh", 40).filter(Boolean)).toHaveLength(4);
    jest.advanceTimersByTime(1000);
    expect(typeText("leo", "abcdefgh", 32).filter(Boolean)).toHaveLength(4);
  });
});

describe("플레이어 풀", () => {
  it("말하는 NPC의 블립 플레이어만 들고 있고(최대 4개), 다른 NPC가 말하면 앞 NPC의 것은 놓는다", () => {
    expect(VOICE_MAX_PLAYERS).toBe(4);
    typeText("arthur", "abcd?");
    expect(heldBlipKeys().every((key) => key.startsWith("arthur-"))).toBe(true);
    expect(heldBlipKeys().length).toBeLessThanOrEqual(VOICE_MAX_PLAYERS);
    const arthurPlayers = [...players];
    jest.advanceTimersByTime(STEP);
    expect(playNpcCharBlip("celine", "a")).toBe(true);
    expect(arthurPlayers.every((p) => p.removed)).toBe(true);
    expect(heldBlipKeys()).toEqual(["celine-1"]);
  });

  it("로비가 닫히면(releaseSfx) 플레이어를 모두 놓는다", () => {
    typeText("celine", "abc");
    releaseSfx();
    expect(players.every((p) => p.removed)).toBe(true);
    expect(heldBlipKeys()).toEqual([]);
    // 순환·간격 기억도 지워져 바로 다시 낼 수 있고, 플레이어는 새로 만든다
    const before = players.length;
    expect(playNpcCharBlip("celine", "a")).toBe(true);
    expect(players).toHaveLength(before + 1);
    expect(heldBlipKeys()).toEqual(["celine-1"]);
  });

  it("cancelNpcVoice는 켜진 블립을 멈추고 순환·간격을 처음으로 되돌린다(플레이어는 남는다)", () => {
    playNpcCharBlip("hazel", "a");
    jest.advanceTimersByTime(STEP);
    playNpcCharBlip("hazel", "b");
    const last = players[1];
    cancelNpcVoice();
    expect(last.pauseCalls).toBe(1);
    expect(players.every((p) => !p.removed)).toBe(true);
    // 간격 안이어도 바로 다시 낼 수 있고, 순환은 1부터 다시 시작한다
    expect(playNpcCharBlip("hazel", "c")).toBe(true);
    expect(players[0].playCalls).toBe(2);
  });
});

describe("끄기·억제", () => {
  it("효과음을 끄면 내지 않고, 켜진 블립도 멈춘다", () => {
    setSoundSetting("sfx", false);
    expect(playNpcCharBlip("hazel", "a")).toBe(false);
    expect(players).toHaveLength(0);
    setSoundSetting("sfx", true);
    expect(playNpcCharBlip("hazel", "a")).toBe(true);
    setSoundSetting("sfx", false);
    expect(players[0].pauseCalls).toBe(1);
  });

  it("라룹이 펫 소리 직후에는 내지 않는다(펫은 pet-tap 소리만, 중복 재생 없음)", () => {
    playSfx("petTap");
    expect(players).toHaveLength(1); // 펫 소리 플레이어 하나
    expect(playNpcCharBlip("arthur", "a")).toBe(false);
    expect(players).toHaveLength(1);
    jest.advanceTimersByTime(NPC_BUBBLE_AFTER_PET_MS);
    expect(playNpcCharBlip("arthur", "a")).toBe(true);
    expect(players).toHaveLength(2);
  });

  it("우정 팡파르가 울리는 동안은 내지 않고, 켜진 블립은 팡파르가 울 때 멈춘다", () => {
    playNpcCharBlip("oliver", "a");
    const blip = players[0];
    playFriendshipFanfareSfx();
    expect(blip.pauseCalls).toBe(1);
    jest.advanceTimersByTime(STEP);
    expect(playNpcCharBlip("oliver", "b")).toBe(false);
    jest.advanceTimersByTime(FANFARE_QUIET_MS);
    expect(playNpcCharBlip("oliver", "c")).toBe(true);
  });

  it("재생 모듈이 없거나 플레이어를 못 만들면 소리 없이 넘어간다", () => {
    audio.createAudioPlayer.mockImplementation(() => {
      throw new Error("no native module");
    });
    expect(() => playNpcCharBlip("leo", "a")).not.toThrow();
    expect(playNpcCharBlip("leo", "a")).toBe(false);
    expect(heldBlipKeys()).toEqual([]);
  });
});
