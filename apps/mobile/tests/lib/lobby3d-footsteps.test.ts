// 발소리: 발 디딤 판정(character-clips), 밟은 바닥 재질(footstep-surface), 재생(footsteps).
// expo-audio는 가짜 플레이어로 대신한다.
import fs from "node:fs";
import path from "node:path";

import { characterClipState, footPlanted, footstepGait } from "@/lib/lobby3d/character-clips";
import { footstepSurfaceAt, type FootstepSurface } from "@/lib/lobby3d/footstep-surface";
import { DEFAULT_LOBBY_LAYOUT, type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { VILLAGE_PATH_RECTS, VILLAGE_TREES } from "@/lib/lobby3d/village";
import { villagePathIndex } from "@/lib/lobby3d/village-decor";
import { APP_AUDIO_MODE } from "@/lib/audio/audio-mode";
import {
  FOOTSTEP_VOLUME,
  footstepVariantCount,
  pickFootstepVariant,
  playFootstep,
  releaseFootsteps,
  resetFootstepsForTest
} from "@/lib/audio/footsteps";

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
  resetFootstepsForTest();
  players = [];
  playLog = new Map();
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
  const village = (x: number, z: number, season: "summer" | "winter" = "summer") =>
    footstepSurfaceAt({ area: "village", x, z, season, layout: null });
  const [px0, pz0, px1, pz1] = VILLAGE_PATH_RECTS[0];
  const pathPoint = { x: (px0 + px1) / 2, z: (pz0 + pz1) / 2 };
  const [tx, tz] = VILLAGE_TREES.find(([x, z]) => !villagePathIndex().inside(x, z))!;

  it("마을의 길은 흙길, 길 밖은 풀밭이다", () => {
    expect(villagePathIndex().inside(pathPoint.x, pathPoint.z)).toBe(true);
    expect(village(pathPoint.x, pathPoint.z)).toBe("dirt");
    expect(village(tx, tz)).toBe("grass");
  });

  it("겨울에는 풀밭이 눈이고, 길은 흙길 그대로다", () => {
    expect(village(tx, tz, "winter")).toBe("snow");
    expect(village(pathPoint.x, pathPoint.z, "winter")).toBe("dirt");
  });

  it("방은 나무 마루이고, 깔개 모델(2.576칸) 위만 깔개다", () => {
    const room = (x: number, z: number, layout: LobbyLayout = DEFAULT_LOBBY_LAYOUT) => footstepSurfaceAt({ area: "room", x, z, season: "winter", layout });
    // 처음 배치의 깔개: 가운데 (4.6, 7.2)
    expect(room(4.6, 7.2)).toBe("rug");
    expect(room(4.6 + 1.2, 7.2 - 1.2)).toBe("rug");
    expect(room(4.6 + 1.4, 7.2)).toBe("wood");
    expect(room(2, 2)).toBe("wood");
    // 깔개를 치우면 그 자리도 나무 마루다
    const noRug: LobbyLayout = { items: DEFAULT_LOBBY_LAYOUT.items.filter((item) => item.type !== "rug") };
    expect(room(4.6, 7.2, noRug)).toBe("wood");
  });

  it("가구점·옷가게 두 층은 나무 마루다(겨울에도)", () => {
    for (const area of ["shop", "clothing1", "clothing2"] as const) {
      expect(footstepSurfaceAt({ area, x: 0, z: 0, season: "winter", layout: DEFAULT_LOBBY_LAYOUT })).toBe("wood");
    }
  });
});

describe("발소리 재생", () => {
  const surfaces: FootstepSurface[] = ["grass", "dirt", "snow", "wood", "rug"];

  it("재질마다 걷기 소리 3~4개(흙길만 3개), 달리기 소리 3개가 있고 파일이 모두 있다", () => {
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

  it("처음 디딜 때 그 재질·걸음의 플레이어만 만들고, 처음부터 틀며, 같은 소리가 연달아 나지 않는다", () => {
    let seed = 0.123;
    const random = () => (seed = (seed * 9301 + 0.49297) % 1);
    let previous: FakePlayer | undefined;
    for (let step = 0; step < 40; step += 1) {
      playFootstep("grass", "walk", 1, random);
      const played = lastPlayed();
      expect(played).toBeDefined();
      expect(played).not.toBe(previous);
      previous = played;
    }
    expect(players).toHaveLength(4);
    expect(players.every((p) => p.playCalls > 0)).toBe(true);
    expect(players.every((p) => p.seekCalls.every((s) => s === 0))).toBe(true);
    expect(audio.setAudioModeAsync).toHaveBeenCalledWith(APP_AUDIO_MODE);
  });

  it("볼륨은 발소리 볼륨 × 세기에서 15% 안으로만 줄어든다", () => {
    playFootstep("wood", "run", 1, () => 0);
    expect(lastPlayed()!.volume).toBeCloseTo(FOOTSTEP_VOLUME, 5);
    playFootstep("wood", "run", 0.5, () => 0.999);
    expect(lastPlayed()!.volume).toBeCloseTo(FOOTSTEP_VOLUME * 0.5 * (1 - 0.15 * 0.999), 5);
  });

  it("최근에 쓴 재질·걸음 묶음 넷만 남기고 오래된 묶음의 플레이어는 놓는다. 떠나면 모두 놓는다", () => {
    playFootstep("grass", "walk", 1, () => 0);
    playFootstep("dirt", "walk", 1, () => 0);
    playFootstep("grass", "run", 1, () => 0);
    playFootstep("dirt", "run", 1, () => 0);
    expect(players.some((p) => p.removed)).toBe(false);
    // 풀밭 걷기를 다시 쓰면 가장 오래된 묶음은 흙길 걷기가 된다
    playFootstep("grass", "walk", 1, () => 0.5);
    expect(players).toHaveLength(4 + 3 + 3 + 3);
    playFootstep("snow", "walk", 1, () => 0);
    const removed = players.filter((p) => p.removed);
    expect(removed).toHaveLength(3);
    expect(removed.every((p) => players.indexOf(p) >= 4 && players.indexOf(p) < 7)).toBe(true);
    releaseFootsteps();
    expect(players.every((p) => p.removed)).toBe(true);
  });

  it("재생 모듈을 쓸 수 없으면 소리 없이 넘어간다", () => {
    audio.createAudioPlayer.mockImplementation(() => {
      throw new Error("no native module");
    });
    expect(() => playFootstep("grass", "walk")).not.toThrow();
  });
});

/** 지난번 부른 뒤로 play가 늘어난 플레이어(한 번 디딜 때 하나). */
let playLog = new Map<FakePlayer, number>();
function lastPlayed(): FakePlayer | undefined {
  const changed = players.filter((p) => p.playCalls !== (playLog.get(p) ?? 0));
  playLog = new Map(players.map((p) => [p, p.playCalls]));
  return changed.length === 1 ? changed[0] : undefined;
}
