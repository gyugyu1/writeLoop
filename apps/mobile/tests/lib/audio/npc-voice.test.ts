// NPC 열(마일로·루나·카일, 2026-12-11 브루노 포함) + 라룹이의 '다다다다' 한 글자 블립(2026-12-06 또렷하게 개정): 파일 44개 규격(소리 55~75ms + 무음 꼬리 100ms 넘게 = 전체 170~180ms, 활성 RMS -10.5~-9.5dBFS·피크 -1.5~-1.0dBFS,
// 용량 16KB 이하)·1.0~3.5kHz 중·고중역 배음과 자음 타격·음역 순서(10인)·4.5kHz 위쪽 치찰음 없음, 글자별 재생(공백·문장부호 침묵, 최소 간격 32ms, 1→2→3 순환, ? ! 강조 hi, 이어지는 hi는 앞 음절을 끊지 않음, 볼륨 1.0),
// 미리 만들기(preloadNpcVoice)·처음 재생은 되감지 않고 재사용은 되감아 재생, 캐릭터 풀 교체·플레이어 수 상한, 음소거·팡파르·라룹이 펫 소리 분리, 취소·정리.
// expo-audio는 가짜 플레이어로 대신한다.
import fs from "node:fs";
import path from "node:path";

import {
  BLIP_MIN_INTERVAL_MS,
  BLIP_VARIANTS,
  NPC_VOICE_IDS,
  VOICE_ACTIVE_MS,
  VOICE_MAX_PLAYERS,
  VOICE_VOLUME,
  cancelNpcVoice,
  heldBlipKeys,
  isEmphasizedChar,
  isSilentChar,
  npcVoiceOfArea,
  playNpcCharBlip,
  preloadNpcVoice,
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
/** 소리가 나는 길이(ms): 피크의 0.5%를 넘는 마지막 샘플까지. 그 뒤는 무음 꼬리다. */
function activeMs(samples: Float32Array) {
  const threshold = peakOf(samples) * 0.005;
  let last = samples.length - 1;
  while (last > 0 && Math.abs(samples[last]) <= threshold) last -= 1;
  return ((last + 1) / RATE) * 1000;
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
  // 가장 낮은 브루노(150Hz 안팎)까지 잰다(2026-12-11, 전에는 170Hz까지)
  for (let lag = Math.floor(RATE / 900); lag <= Math.ceil(RATE / 140); lag++) {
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
/** 푸리에 변환(2의 거듭제곱 길이, 제자리). */
function fftInPlace(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(angle * k);
        const wi = Math.sin(angle * k);
        const a = i + k;
        const b = i + k + len / 2;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}
/** 전체 에너지(0~22kHz) 가운데 [from, to) Hz 대역의 비율(8192점 푸리에 변환, 0 채움). 짧은 조각(어택)도 거칠지 않게 잰다. */
function spectrumShare(samples: Float32Array, from: number, to: number) {
  const n = 8192;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < samples.length && i < n; i++) re[i] = samples[i];
  fftInPlace(re, im);
  let band = 0;
  let all = 0;
  for (let k = 1; k < n / 2; k++) {
    const hz = (k * RATE) / n;
    const power = re[k] * re[k] + im[k] * im[k];
    all += power;
    if (hz >= from && hz < to) band += power;
  }
  return band / all;
}
/** 100~12kHz(250Hz 간격 푸리에 성분) 가운데 [from, to) Hz 대역의 에너지 비율. */
function bandRatio(samples: Float32Array, from: number, to: number) {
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
    if (hz >= from && hz < to) high += p;
  }
  return high / all;
}
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe("블립 파일", () => {
  it("캐릭터 열하나 × 블립 넷(1·2·3·hi) = 마흔네 파일이 모두 있고, 폴더에는 그 파일뿐이다", () => {
    expect(NAMES).toHaveLength(44);
    expect(fs.readdirSync(VOICE_DIR).sort()).toEqual(NAMES.map((name) => `${name}.wav`).sort());
  });

  it("모두 표준 44바이트 헤더의 PCM 16비트·44.1kHz·모노 WAV이고 전체 길이는 170~180ms, 용량은 16KB 이하(상한 90KB)다", () => {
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
      expect(file.length).toBeLessThanOrEqual(16 * 1024);
      expect(file.length).toBeLessThanOrEqual(90 * 1024);
      const ms = ((file.length - 44) / 2 / RATE) * 1000;
      expect(ms).toBeGreaterThanOrEqual(170);
      expect(ms).toBeLessThanOrEqual(180);
    }
  });

  it("폰 스피커에서도 BGM 위에 확연히 들리도록 소리 나는 부분의 RMS는 -10.5~-9.5dBFS, 피크는 -1.5~-1.0dBFS(-1dBTP 이하, 클리핑 없음)다", () => {
    for (const name of NAMES) {
      const { samples } = readBlip(name);
      const peakDb = 20 * Math.log10(peakOf(samples));
      expect(peakDb).toBeLessThanOrEqual(-1);
      expect(peakDb).toBeGreaterThanOrEqual(-1.5);
      expect(peakDb).toBeLessThan(0);
      const rms = activeRmsDb(samples);
      expect(rms).toBeGreaterThanOrEqual(-10.5);
      expect(rms).toBeLessThanOrEqual(-9.5);
    }
  });

  it("소리는 앞에서 바로(3ms 안) 시작해 55~75ms에 깔끔히 끊기고, 뒤에는 100ms 넘는 순수 무음(0) 꼬리가 붙는다", () => {
    for (const name of NAMES) {
      const { samples } = readBlip(name);
      const threshold = peakOf(samples) * 0.02;
      const first = samples.findIndex((v) => Math.abs(v) > threshold);
      expect(first / RATE).toBeLessThanOrEqual(0.003);
      const active = activeMs(samples);
      expect(active).toBeGreaterThanOrEqual(55);
      expect(active).toBeLessThanOrEqual(75);
      // 파일 뒤쪽 100ms는 정확히 0인 순수 무음 꼬리다(ExoPlayer가 끝 근처의 짧은 소리를 씹지 않게 하는 안전 꼬리)
      const tail = samples.slice(samples.length - Math.round(0.1 * RATE));
      expect(peakOf(tail)).toBe(0);
      expect(samples[Math.round((active / 1000) * RATE) + 1]).toBeDefined();
      // 소리 끝은 페이드돼 뚝 끊기지 않는다(마지막 소리 구간 12ms는 몸통 피크보다 훨씬 작다)
      const fade = samples.slice(Math.round((active / 1000) * RATE) - Math.round(0.012 * RATE), Math.round((active / 1000) * RATE));
      expect(peakOf(fade)).toBeLessThan(peakOf(samples) * 0.25);
    }
  });

  it("폰 스피커가 잘 울리는 1.0~3.5kHz 중·고중역에 자음 타격(처음 6ms 에너지의 40% 넘음)과 모음 배음(전체 에너지의 30% 넘음)이 실려 있다(12-05판은 어택 15%·전체 10~40%)", () => {
    for (const name of NAMES) {
      const { samples } = readBlip(name);
      const attack = samples.slice(0, Math.round(0.006 * RATE));
      expect(spectrumShare(attack, 1000, 3500)).toBeGreaterThan(0.4);
      expect(spectrumShare(samples, 1000, 3500)).toBeGreaterThan(0.3);
    }
  });

  it("금속·벨·날카로운 치찰음이 없다(4.5kHz 위쪽 에너지가 전체의 2% 미만)", () => {
    for (const name of NAMES) {
      expect(spectrumShare(readBlip(name).samples, 4500, Infinity)).toBeLessThan(0.02);
    }
  });

  it("글자마다 윤곽이 또렷하다: 40ms 타자 간격에서 다음 글자가 시작할 때 앞 글자는 피크보다 10dB 넘게 가라앉아 있다", () => {
    for (const name of NAMES) {
      const { samples } = readBlip(name);
      const peak = peakOf(samples);
      const at40 = peakOf(samples.slice(Math.round(0.04 * RATE), Math.round(0.043 * RATE)));
      expect(20 * Math.log10(at40 / peak)).toBeLessThan(-10);
    }
  });

  it("npc-voice.ts가 마흔네 파일을 모두 키에 맞게 require로 연결한다", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../../src/lib/audio/npc-voice.ts"), "utf8");
    for (const npc of NPC_VOICE_IDS) {
      for (const variant of BLIP_VARIANTS) {
        expect(source).toContain(`"${npc}-${variant}": require("../../../assets/audio/sfx/voice/blip-${npc}-${variant}.wav")`);
      }
    }
  });

  it("캐릭터마다 음역이 낮은 쪽부터 다르다(브루노 < 아서 < 올리버 < 마일로 < 레오 < 루나 < 헤이즐 < 카일 < 클로이 < 라룹이 < 셀린)", () => {
    const RANGE: Record<NpcVoiceId, [number, number]> = {
      bruno: [145, 185],
      arthur: [180, 220],
      oliver: [230, 275],
      milo: [262, 310],
      leo: [290, 345],
      luna: [325, 385],
      hazel: [360, 430],
      kyle: [400, 475],
      chloe: [430, 510],
      laroop: [460, 540],
      celine: [490, 570]
    };
    const medians: number[] = [];
    for (const npc of ["bruno", "arthur", "oliver", "milo", "leo", "luna", "hazel", "kyle", "chloe", "laroop", "celine"] as const) {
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

  it("마흔네 파일이 모두 서로 다른 소리다", () => {
    const seen = new Set(NAMES.map((name) => readBlip(name).file.subarray(44).toString("base64")));
    expect(seen.size).toBe(44);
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

  it("구역으로 말하는 NPC를 정한다(가게 다섯과 이웃 주민 다섯의 집, 방·마을은 없다)", () => {
    expect(npcVoiceOfArea("shop")).toBe("arthur");
    expect(npcVoiceOfArea("clothing1")).toBe("chloe");
    expect(npcVoiceOfArea("clothing2")).toBe("chloe");
    expect(npcVoiceOfArea("hairSalon")).toBe("leo");
    expect(npcVoiceOfArea("makeupShop")).toBe("celine");
    // 인테리어 공방의 브루노는 아서 블립을 빌리지 않고 자기 블립을 쓴다(2026-12-11)
    expect(npcVoiceOfArea("interiorShop")).toBe("bruno");
    expect(npcVoiceOfArea("oliverHouse")).toBe("oliver");
    expect(npcVoiceOfArea("hazelHouse")).toBe("hazel");
    expect(npcVoiceOfArea("miloHouse")).toBe("milo");
    expect(npcVoiceOfArea("lunaHouse")).toBe("luna");
    expect(npcVoiceOfArea("kyleHouse")).toBe("kyle");
    expect(npcVoiceOfArea("room")).toBeNull();
    expect(npcVoiceOfArea("village")).toBeNull();
  });

  it("NpcVoiceId는 NPC 열(브루노 포함) + 라룹이, 열한 명이다", () => {
    const ids: NpcVoiceId[] = ["oliver", "hazel", "milo", "luna", "kyle", "arthur", "chloe", "leo", "celine", "bruno", "laroop"];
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
  it("플레이어를 만들어 되감지 않고 바로 틀고, 볼륨은 BGM 위에서 또렷하도록 효과음보다 높은 최대(1.0)다", () => {
    expect(playNpcCharBlip("arthur", "W")).toBe(true);
    expect(players).toHaveLength(1);
    expect(players[0].playCalls).toBe(1);
    expect(players[0].seekCalls).toEqual([]);
    expect(players[0].volume).toBe(VOICE_VOLUME);
    expect(VOICE_VOLUME).toBe(1);
    expect(VOICE_VOLUME).toBeGreaterThan(SFX_VOLUME);
    expect(heldBlipKeys()).toEqual(["arthur-1"]);
  });

  it("한 번 튼 플레이어를 다시 틀 때는 처음으로 되감은 뒤 튼다", () => {
    for (const ch of "abcd") {
      playNpcCharBlip("hazel", ch);
      jest.advanceTimersByTime(STEP);
    }
    // a(1) b(2) c(3)는 첫 재생이라 되감지 않고, d(1)는 다시 틀므로 되감는다
    expect(players.map((p) => p.seekCalls)).toEqual([[0], [], []]);
    expect(players.map((p) => p.playCalls)).toEqual([2, 1, 1]);
  });

  it("라룹이도 말한다: 일곱 번째 NPC로 1→2→3→hi 블립을 낸다", () => {
    typeText("laroop", "abcd?");
    expect(heldBlipKeys()).toEqual(["laroop-1", "laroop-2", "laroop-3", "laroop-hi"]);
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
    // "ab?": a(1) b(? 앞이라 hi) ?(바로 이어지는 hi는 앞 음절을 끊지 않게 일반 순환 블립 2로 낮춘다)
    typeText("chloe", "ab?");
    expect(heldBlipKeys()).toEqual(["chloe-1", "chloe-hi", "chloe-2"]);
    jest.advanceTimersByTime(STEP);
    // 낮춘 블립은 순환을 앞으로 보낸다: 다음 일반 글자는 3
    playNpcCharBlip("chloe", "c");
    expect(heldBlipKeys()).toEqual(["chloe-1", "chloe-hi", "chloe-2", "chloe-3"]);
    // 앞 hi가 다 울린 뒤(VOICE_ACTIVE_MS)의 ? 자리(isEmphasized)는 다시 hi로 되감아 낸다
    jest.advanceTimersByTime(VOICE_ACTIVE_MS);
    playNpcCharBlip("chloe", "?", true);
    expect(players[1].playCalls).toBe(2);
    expect(players[1].seekCalls).toEqual([0]);
  });

  it("바로 이어지는 hi(\"y?\" 같은 ? 앞 글자와 ? 자리)는 같은 hi 플레이어를 소리 나는 중에 되감지 않는다(앞 음절이 씹히지 않게)", () => {
    typeText("kyle", "y?");
    expect(heldBlipKeys()).toEqual(["kyle-hi", "kyle-1"]);
    expect(players[0].playCalls).toBe(1);
    expect(players[0].seekCalls).toEqual([]);
    // 어떤 플레이어도 마지막 소리가 끝나기(VOICE_ACTIVE_MS) 전에 다시 되감기지 않는다: 긴 글을 32ms·40ms로 찍어도 같은 플레이어의 두 번 틀기 사이는 75ms 넘는다
    for (const gap of [32, 40]) {
      resetNpcVoiceForTest();
      players = [];
      jest.advanceTimersByTime(1000);
      const played: Array<{ player: FakePlayer; at: number }> = [];
      const text = "Really? Yes! Hi there, friend? Wow!!";
      Array.from(text).forEach((ch, i) => {
        const before = players.map((p) => p.playCalls);
        if (playNpcCharBlip("kyle", ch, isEmphasizedChar(text, i))) {
          players.forEach((p, k) => {
            if (p.playCalls > (before[k] ?? 0)) played.push({ player: p, at: Date.now() });
          });
        }
        jest.advanceTimersByTime(gap);
      });
      expect(played.length).toBeGreaterThan(20);
      const lastAt = new Map<FakePlayer, number>();
      for (const { player, at } of played) {
        const prev = lastAt.get(player);
        if (prev !== undefined) expect(at - prev).toBeGreaterThanOrEqual(VOICE_ACTIVE_MS);
        lastAt.set(player, at);
      }
    }
  });

  it("직전 블립과 최소 간격(32ms) 안의 글자는 건너뛴다", () => {
    expect(playNpcCharBlip("oliver", "a")).toBe(true);
    jest.advanceTimersByTime(STEP - 1);
    expect(playNpcCharBlip("oliver", "b")).toBe(false);
    jest.advanceTimersByTime(1);
    expect(playNpcCharBlip("oliver", "c")).toBe(true);
    expect(BLIP_MIN_INTERVAL_MS).toBe(32);
    // 건너뛴 글자는 순환도 앞으로 가지 않는다
    expect(heldBlipKeys()).toEqual(["oliver-1", "oliver-2"]);
  });

  it("글자가 40ms(대화창)·32ms(말풍선) 간격으로 찍히면 거의 모든 글자마다 울리고, 더 빠른 20ms 간격이면 두 글자에 한 번꼴이다", () => {
    expect(typeText("leo", "abcdefgh", 40).filter(Boolean)).toHaveLength(8);
    jest.advanceTimersByTime(1000);
    expect(typeText("leo", "abcdefgh", 32).filter(Boolean)).toHaveLength(8);
    jest.advanceTimersByTime(1000);
    expect(typeText("leo", "abcdefgh", 20).filter(Boolean)).toHaveLength(4);
  });
});

describe("미리 만들기(preloadNpcVoice)", () => {
  it("이 NPC의 블립 플레이어 넷(1·2·3·hi)을 미리 만들고, 첫 글자는 만들기 지연 없이 되감지 않고 바로 튼다", () => {
    expect(preloadNpcVoice("laroop")).toBe(true);
    expect(players).toHaveLength(4);
    expect(heldBlipKeys()).toEqual(["laroop-1", "laroop-2", "laroop-3", "laroop-hi"]);
    expect(players.every((p) => p.playCalls === 0 && p.seekCalls.length === 0)).toBe(true);
    audio.createAudioPlayer.mockClear();
    expect(playNpcCharBlip("laroop", "a")).toBe(true);
    expect(audio.createAudioPlayer).not.toHaveBeenCalled();
    expect(players[0].playCalls).toBe(1);
    expect(players[0].seekCalls).toEqual([]);
  });

  it("여러 번 불러도 플레이어를 더 만들지 않는다", () => {
    preloadNpcVoice("hazel");
    preloadNpcVoice("hazel");
    expect(players).toHaveLength(4);
  });

  it("다른 NPC를 미리 만들면 앞 NPC의 플레이어는 놓는다", () => {
    preloadNpcVoice("arthur");
    const arthurPlayers = [...players];
    preloadNpcVoice("celine");
    expect(arthurPlayers.every((p) => p.removed)).toBe(true);
    expect(heldBlipKeys()).toEqual(["celine-1", "celine-2", "celine-3", "celine-hi"]);
  });

  it("효과음이 꺼져 있거나 재생 모듈·플레이어가 없으면 소리 없이 false다", () => {
    setSoundSetting("sfx", false);
    expect(preloadNpcVoice("oliver")).toBe(false);
    expect(players).toHaveLength(0);
    setSoundSetting("sfx", true);
    audio.createAudioPlayer.mockImplementation(() => {
      throw new Error("no native module");
    });
    expect(() => preloadNpcVoice("oliver")).not.toThrow();
    expect(preloadNpcVoice("oliver")).toBe(false);
    expect(heldBlipKeys()).toEqual([]);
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
    // 순환 순서는 NPC가 바뀌어도 이어진다(d·? 가 hi와 낮춘 순환 블립을 냈으므로 다음은 2)
    expect(heldBlipKeys()).toEqual(["celine-2"]);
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

  it("펫 소리 직후에도 라룹이 대화창의 라룹이 블립은 막히지 않는다(다른 NPC만 억제)", () => {
    playSfx("petTap");
    expect(playNpcCharBlip("laroop", "a")).toBe(true);
    jest.advanceTimersByTime(STEP);
    expect(playNpcCharBlip("laroop", "b")).toBe(true);
    jest.advanceTimersByTime(STEP);
    expect(playNpcCharBlip("oliver", "a")).toBe(false);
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
