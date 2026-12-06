// 발소리: 발 디딤 판정(character-clips), 밟은 바닥 재질(footstep-surface), 재생(footsteps).
// expo-audio는 가짜 플레이어로 대신한다.
import { AppState, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { Asset } from "expo-asset";
import fs from "node:fs";
import path from "node:path";

import { characterClipState, footPlanted, footstepGait } from "@/lib/lobby3d/character-clips";
import { footstepSurfaceAt, type FootstepSurface } from "@/lib/lobby3d/footstep-surface";
import { DEFAULT_LOBBY_LAYOUT, type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { DEFAULT_VILLAGE_LAYOUT, VILLAGE_PATH_RECTS, VILLAGE_TREES, insidePlaza } from "@/lib/lobby3d/village";
import { villagePathIndex } from "@/lib/lobby3d/village-decor";
import { APP_AUDIO_MODE } from "@/lib/audio/audio-mode";
import {
  FOOTSTEP_VOLUME,
  footstepVariantCount,
  pickFootstepVariant,
  mountFootsteps
} from "@/lib/audio/footsteps";

class FakePlayer {
  volume = 1;
  playCalls = 0;
  removed = false;
  replace = jest.fn();
  play() {
    this.playCalls += 1;
  }
  remove() {
    this.removed = true;
  }
}

jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn() }));
jest.mock("expo-asset", () => ({ Asset: { fromModule: jest.fn() } }));
// jest-expo는 모든 WAV를 1로 바꾸므로, 연속 변주 검증에 쓰는 네 파일의 ID를 구분한다.
jest.mock("../../assets/audio/footsteps/grass-walk-1.wav", () => 101);
jest.mock("../../assets/audio/footsteps/grass-walk-2.wav", () => 102);
jest.mock("../../assets/audio/footsteps/grass-walk-3.wav", () => 103);
jest.mock("../../assets/audio/footsteps/grass-walk-4.wav", () => 104);
jest.mock("../../assets/audio/footsteps/stone-walk-1.wav", () => 201);
jest.mock("../../assets/audio/footsteps/stone-run-1.wav", () => 211);
jest.mock("expo-audio", () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }));
const audio = jest.requireMock("expo-audio") as { createAudioPlayer: jest.Mock; setAudioModeAsync: jest.Mock };
let players: FakePlayer[] = [];
let session: ReturnType<typeof mountFootsteps>;
let changeState: (state: "active" | "background") => void;
const originalOS = Platform.OS;
const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);

beforeEach(() => {
  jest.useFakeTimers();
  (AppState as { currentState: string }).currentState = "active";
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    changeState = listener;
    return { remove: jest.fn() };
  });
  jest.mocked(requireOptionalNativeModule).mockReset().mockReturnValue(null);
  jest.mocked(Asset.fromModule).mockImplementation(() => ({
    downloadAsync: async () => ({ localUri: "file:///cache/sample.wav" })
  } as Asset));
  session = mountFootsteps();
  players = [];
  warn.mockClear();
  audio.createAudioPlayer.mockReset();
  audio.createAudioPlayer.mockImplementation(() => {
    const p = new FakePlayer();
    players.push(p);
    return p;
  });
  audio.setAudioModeAsync.mockReset();
  audio.setAudioModeAsync.mockResolvedValue(undefined);
});

afterEach(() => {
  session.release();
  jest.useRealTimers();
  Platform.OS = originalOS;
  jest.mocked(AppState.addEventListener).mockRestore();
});

describe("발 디딤 판정", () => {
  it("오른발(0.5)을 지나거나 한 바퀴를 넘어 왼발(0)을 지나면 디딘 것이다", () => {
    expect(footPlanted(0.45, 0.55)).toBe(true);
    expect(footPlanted(0.4, 0.5)).toBe(true);
    expect(footPlanted(0.95, 0.05)).toBe(true);
    expect(footPlanted(0.1, 0.3)).toBe(false);
    expect(footPlanted(0.5, 0.6)).toBe(false);
    expect(footPlanted(0.3, 0.3)).toBe(false);
  });

  it("걷는 속력은 walk, 달리기·빠른 달리기 속력은 run, 서는 중·동작 중은 소리를 내지 않는다", () => {
    expect(footstepGait(characterClipState({ speed: 2.4, action: null }))).toBe("walk");
    expect(footstepGait(characterClipState({ speed: 3.6, action: null }))).toBe("run");
    expect(footstepGait(characterClipState({ speed: 5.0, action: null }))).toBe("run");
    // 움직이는 몫 = 속력 / 1.6: 0.8보다 느리면 반이 안 된다
    expect(footstepGait(characterClipState({ speed: 0.7, action: null }))).toBeNull();
    expect(footstepGait(characterClipState({ speed: 0, action: null }))).toBeNull();
    expect(footstepGait({ walkWeight: 1, runWeight: 0, sprintWeight: 0, actionWeight: 0.6 })).toBeNull();
  });
});

describe("밟은 바닥 재질", () => {
  const village = (x: number, z: number, hasSnowCover = false) =>
    footstepSurfaceAt({ area: "village", x, z, hasSnowCover, layout: null });
  const [px0, pz0, px1, pz1] = VILLAGE_PATH_RECTS[0];
  const pathPoint = { x: (px0 + px1) / 2, z: (pz0 + pz1) / 2 };
  const [tx, tz] = VILLAGE_TREES.find(([x, z]) => !villagePathIndex().inside(x, z))!;

  it("마을의 길은 흙길, 길 밖은 풀밭이다", () => {
    expect(villagePathIndex().inside(pathPoint.x, pathPoint.z)).toBe(true);
    expect(village(pathPoint.x, pathPoint.z)).toBe("dirt");
    expect(village(tx, tz)).toBe("grass");
  });

  it("눈에 덮이면 풀밭이 눈이고, 길은 흙길 그대로다", () => {
    expect(village(tx, tz, true)).toBe("snow");
    expect(village(pathPoint.x, pathPoint.z, true)).toBe("dirt");
  });

  it("마을 광장 벽돌 바닥은 풀밭이 아니라 돌이다: 가운데·분수 둘레·시청 앞 길·가장자리 안쪽 모두", () => {
    const { rect: [x0, z0, x1, z1], corner } = DEFAULT_VILLAGE_LAYOUT.plaza;
    const { fountain, townHall } = DEFAULT_VILLAGE_LAYOUT;
    const inside: [number, number][] = [
      [(x0 + x1) / 2, (z0 + z1) / 2],
      [fountain.x + fountain.radius + 0.5, fountain.z],
      [townHall.door, z0 + 1],
      [x0 + 0.5, (z0 + z1) / 2],
      [x1 - 0.5, (z0 + z1) / 2],
      [(x0 + x1) / 2, z0 + 0.5],
      [(x0 + x1) / 2, z1 - 0.5],
      [x0 + corner * 0.35, z0 + corner * 0.35 + 0.8]
    ];
    for (const [x, z] of inside) {
      expect(insidePlaza(DEFAULT_VILLAGE_LAYOUT, x, z)).toBe(true);
      expect(village(x, z)).toBe("stone");
    }
    // 광장에서 한두 걸음 나가면 풀밭이다(둥근 모서리 바깥 포함)
    expect(village(x0 - 0.5, (z0 + z1) / 2)).not.toBe("stone");
    expect(village((x0 + x1) / 2, z1 + 0.5)).not.toBe("stone");
    expect(village(x0 + 0.1, z0 + 0.1)).not.toBe("stone");
  });

  it("눈이 덮여도 광장은 돌이다(풀밭은 눈, 길은 흙길). 광장 바깥 풀밭 판정은 그대로다", () => {
    const [x0, z0, x1, z1] = DEFAULT_VILLAGE_LAYOUT.plaza.rect;
    const center: [number, number] = [(x0 + x1) / 2, (z0 + z1) / 2];
    expect(village(center[0], center[1], true)).toBe("stone");
    expect(village(tx, tz)).toBe("grass");
    expect(village(tx, tz, true)).toBe("snow");
    expect(village(x0 - 0.5, center[1], true)).toBe("snow");
  });

  it("방은 나무 마루이고, 깔개 모델(2.576칸) 위만 깔개다", () => {
    const room = (x: number, z: number, layout: LobbyLayout = DEFAULT_LOBBY_LAYOUT) => footstepSurfaceAt({ area: "room", x, z, hasSnowCover: true, layout });
    // 처음 배치의 깔개: 가운데 (4.6, 7.2)
    expect(room(4.6, 7.2)).toBe("rug");
    expect(room(4.6 + 1.2, 7.2 - 1.2)).toBe("rug");
    expect(room(4.6 + 1.4, 7.2)).toBe("wood");
    expect(room(2, 2)).toBe("wood");
    // 깔개를 치우면 그 자리도 나무 마루다
    const noRug: LobbyLayout = { items: DEFAULT_LOBBY_LAYOUT.items.filter((item) => item.type !== "rug") };
    expect(room(4.6, 7.2, noRug)).toBe("wood");
  });

  it("가구점·옷가게 두 층은 나무 마루다(눈에 덮인 날에도)", () => {
    for (const area of ["shop", "clothing1", "clothing2"] as const) {
      expect(footstepSurfaceAt({ area, x: 0, z: 0, hasSnowCover: true, layout: DEFAULT_LOBBY_LAYOUT })).toBe("wood");
    }
  });
});

describe("발소리 재생", () => {
  const surfaces: FootstepSurface[] = ["grass", "dirt", "snow", "wood", "rug", "stone"];

  it("착지 콜백 안에서는 오디오 생성·재생을 호출하지 않는다", () => {
    session.playFootstep("wood", "walk");
    expect(audio.createAudioPlayer).not.toHaveBeenCalled();
    jest.advanceTimersByTime(0);
    expect(players[0].playCalls).toBe(1);
    expect(players).toHaveLength(1);
    jest.advanceTimersByTime(32);
    session.playFootstep("wood", "walk");
    expect(players).toHaveLength(2);
    expect(players[1].replace).not.toHaveBeenCalled();
    jest.advanceTimersByTime(0);
    expect(players[1].playCalls).toBe(1);
  });

  it("재질마다 걷기 소리 3~4개(흙길만 3개), 달리기 소리 3개가 있고 파일이 모두 있다(돌은 풀밭·흙길 소리를 빌리지 않는 제 소리다)", () => {
    for (const s of surfaces) {
      const walks = s === "dirt" ? 3 : 4;
      expect(footstepVariantCount(s, "walk")).toBe(walks);
      expect(footstepVariantCount(s, "run")).toBe(3);
      for (const [gait, count] of [["walk", walks], ["run", 3]] as const) {
        for (let i = 1; i <= count; i += 1) {
          const file = path.join(__dirname, "../../assets/audio/footsteps", `${s}-${gait}-${i}.wav`);
          const head = fs.readFileSync(file).subarray(0, 12).toString("latin1");
          expect(head.startsWith("RIFF") && head.endsWith("WAVE")).toBe(true);
        }
      }
    }
  });

  it("돌 소리는 자기 파일을 쓰고(풀밭·흙길 소리를 빌리지 않는다) 규격에 맞는 모노 16비트 44.1kHz WAV이며 끊기지 않는다", () => {
    jest.runAllTimers();
    session.playFootstep("stone", "walk", 1, () => 0);
    jest.advanceTimersByTime(0);
    session.playFootstep("stone", "run", 1, () => 0);
    jest.advanceTimersByTime(0);
    expect(players[0].replace).toHaveBeenCalledWith(201);
    expect(players[1].replace).toHaveBeenCalledWith(211);
    expect(footstepVariantCount("stone", "walk")).toBe(4);
    expect(footstepVariantCount("stone", "run")).toBe(3);
    const dir = path.join(__dirname, "../../assets/audio/footsteps");
    const files = [1, 2, 3, 4].map((i) => `stone-walk-${i}.wav`).concat([1, 2, 3].map((i) => `stone-run-${i}.wav`));
    for (const name of files) {
      const buf = fs.readFileSync(path.join(dir, name));
      expect(buf.toString("latin1", 12, 16)).toBe("fmt ");
      expect(buf.readUInt16LE(20)).toBe(1); // PCM
      expect(buf.readUInt16LE(22)).toBe(1); // 모노
      expect(buf.readUInt32LE(24)).toBe(44100);
      expect(buf.readUInt16LE(34)).toBe(16);
      expect(buf.toString("latin1", 36, 40)).toBe("data"); // LIST 청크 없음
      expect(buf.length).toBeLessThanOrEqual(40 * 1024);
      let peak = 0;
      for (let o = 44; o + 1 < buf.length; o += 2) peak = Math.max(peak, Math.abs(buf.readInt16LE(o)));
      expect(20 * Math.log10(peak / 32768)).toBeLessThanOrEqual(-1 + 1e-3);
    }
  });

  it("바로 앞에 낸 소리는 다시 고르지 않고, 나머지는 모두 고를 수 있다", () => {
    for (let last = 0; last < 4; last += 1) {
      const picks = new Set([0, 0.3, 0.6, 0.99].map((r) => pickFootstepVariant(4, last, r)));
      expect(picks.has(last)).toBe(false);
      expect(picks.size).toBe(3);
    }
    // 처음에는 넷 다 고를 수 있다
    expect(new Set([0, 0.3, 0.6, 0.99].map((r) => pickFootstepVariant(4, -1, r))).size).toBe(4);
    expect(pickFootstepVariant(1, 0, 0.5)).toBe(0);
  });

  it("기존 Android APK는 모든 재질·걸음에 로컬 WAV와 예열한 두 플레이어를 재사용한다", async () => {
    Platform.OS = "android";
    await jest.runAllTimersAsync();
    for (const surface of surfaces) {
      for (const gait of ["walk", "run"] as const) {
        session.playFootstep(surface, gait);
        jest.advanceTimersByTime(0);
      }
    }
    expect(requireOptionalNativeModule).toHaveBeenCalledWith("FootstepSoundPool");
    expect(audio.setAudioModeAsync).toHaveBeenCalledWith(APP_AUDIO_MODE);
    expect(players).toHaveLength(2);
    expect(players.map((p) => p.playCalls)).toEqual([6, 6]);
    expect(players[0].replace).toHaveBeenCalledWith("file:///cache/sample.wav");
  });

  it.each(["ios", "web"] as const)("%s에서는 Android 모듈 없이 프레임 밖에서 재생한다", (platform) => {
    Platform.OS = platform;
    jest.runAllTimers();
    session.playFootstep("grass", "walk", 1, () => 0);
    expect(players[0].playCalls).toBe(0);
    jest.advanceTimersByTime(0);
    expect(players[0].replace).toHaveBeenCalledWith(101);
    expect(players[0].playCalls).toBe(1);
    expect(requireOptionalNativeModule).not.toHaveBeenCalled();
  });

  it("실제 출력에 바로 전 변주를 피하고 착지 세기와 볼륨 편차를 적용한다", () => {
    jest.runAllTimers();
    let seed = 0.123;
    const random = () => (seed = (seed * 9301 + 0.49297) % 1);
    const played: number[] = [];
    for (let step = 0; step < 40; step++) {
      session.playFootstep("grass", "walk", 1, random);
      jest.advanceTimersByTime(0);
      const source = players[step % 2].replace.mock.lastCall![0];
      expect(source).not.toBe(played[step - 1]);
      played.push(source);
    }
    expect(new Set(played).size).toBe(4);
    session.playFootstep("wood", "run", 1, () => 0);
    jest.advanceTimersByTime(0);
    expect(players[0].volume).toBeCloseTo(FOOTSTEP_VOLUME);
    session.playFootstep("wood", "run", 0.5, () => 0.999);
    jest.advanceTimersByTime(0);
    expect(players[1].volume).toBeCloseTo(FOOTSTEP_VOLUME * 0.5 * (1 - 0.15 * 0.999));
  });

  it("밀린 착지 중 마지막 요청만 틀고 백그라운드와 언마운트에서 예약과 플레이어를 정리한다", () => {
    jest.advanceTimersByTime(0);
    session.playFootstep("grass", "walk", 1, () => 0);
    session.playFootstep("grass", "walk", 1, () => 0.99);
    jest.advanceTimersByTime(0);
    expect(players[0].replace.mock.calls).toEqual([[104]]);
    session.playFootstep("dirt", "run");
    changeState("background");
    session.playFootstep("dirt", "run");
    jest.runAllTimers();
    expect(players).toHaveLength(1);
    expect(players[0].removed).toBe(true);
    expect(players[0].playCalls).toBe(1);
    changeState("active");
    jest.advanceTimersByTime(0);
    session.playFootstep("wood", "run");
    session.release();
    jest.runAllTimers();
    expect(players).toHaveLength(2);
    expect(players[1].removed).toBe(true);
    expect(players[1].playCalls).toBe(0);
  });

  it("SoundPool은 WAV를 미리 읽고 타이머에서만 재생하며 늦게 끝난 로드는 폐기한다", async () => {
    Platform.OS = "android";
    const pool = {
      playAsync: jest.fn().mockResolvedValue(undefined),
      loadAsync: jest.fn().mockResolvedValue(undefined),
      releaseAsync: jest.fn().mockResolvedValue(undefined)
    };
    jest.mocked(requireOptionalNativeModule).mockReturnValue(pool);
    let finish!: () => void;
    jest.mocked(Asset.fromModule).mockReturnValueOnce({
      downloadAsync: () => Promise.resolve({ localUri: "file:///cache/first.wav" })
    } as Asset).mockReturnValueOnce({
      downloadAsync: () => new Promise<Asset>((resolve) => {
        finish = () => resolve({ localUri: "file:///cache/late.wav" } as Asset);
      })
    } as Asset);
    await jest.advanceTimersByTimeAsync(0);
    const id = pool.loadAsync.mock.calls[0][0];
    expect(pool.loadAsync).toHaveBeenCalledWith(id, 101, "file:///cache/first.wav");
    session.playFootstep("grass", "walk", 0.5, () => 0);
    expect(pool.playAsync).not.toHaveBeenCalled();
    jest.advanceTimersByTime(0);
    expect(pool.playAsync).toHaveBeenCalledWith(id, 101, FOOTSTEP_VOLUME * 0.5);
    session.release();
    finish();
    await Promise.resolve();
    expect(pool.loadAsync).toHaveBeenCalledTimes(1);
    expect(pool.releaseAsync).toHaveBeenCalledWith(id);
    expect(players).toHaveLength(0);
  });

  it("재생기를 만들 수 없어도 착지와 정리는 계속된다", () => {
    audio.createAudioPlayer.mockImplementation(() => { throw new Error("no native module"); });
    session.playFootstep("grass", "walk");
    expect(() => jest.runAllTimers()).not.toThrow();
    expect(warn).toHaveBeenCalled();
  });
});
