import type { FootstepSurface } from "@/lib/lobby3d/footstep-surface";
import { APP_AUDIO_MODE } from "./audio-mode";
import { isSfxEnabled } from "./sound-settings";

// 플레이어 발소리. 로비 캐릭터가 발을 디딜 때마다(걸음 위상 0·0.5) 밟은 바닥 재질과 걸음(걷기·달리기)에 맞는 소리 하나를 낸다.
// - 재질·걸음마다 소리가 3~4개 있고, 바로 앞에 낸 소리는 피해 고른다(같은 소리가 연달아 나지 않게). 볼륨도 조금씩 흔든다.
// - 소리 파일은 assets/audio/footsteps(원본에서 발 닿는 순간부터 잘라 음량을 맞춘 것. 출처는 그 폴더의 SOURCE.md).
// - 재질·걸음 묶음마다 처음 밟을 때 플레이어를 만들고, 최근에 쓴 묶음 몇 개만 남긴다(기기의 재생기를 너무 많이 잡지 않게).
// 재생 모듈(expo-audio)은 처음 디딜 때 불러온다. 불러오거나 틀지 못하면 소리만 없다.

export type FootstepGait = "walk" | "run";

/** 발소리 볼륨(배경음악은 1). 소리 파일은 걷기 RMS -24dBFS 안팎으로 맞춰 두었다. 0.6에서 폰으로 들어 보고 조금 줄였다(2026-11-29). */
export const FOOTSTEP_VOLUME = 0.48;
/** 디딜 때마다 볼륨을 이 비율 안에서 줄인다(1 - 이 값 ~ 1). */
const VOLUME_JITTER = 0.15;
/** 플레이어를 남겨 둘 재질·걸음 묶음 수. 마을에서 풀밭·흙길을 걷고 뛰어도 다시 만들지 않는 만큼. */
const KEEP_GROUPS = 4;

const SOURCES: Record<FootstepSurface, Record<FootstepGait, number[]>> = {
  grass: {
    walk: [
      require("../../../assets/audio/footsteps/grass-walk-1.wav"),
      require("../../../assets/audio/footsteps/grass-walk-2.wav"),
      require("../../../assets/audio/footsteps/grass-walk-3.wav"),
      require("../../../assets/audio/footsteps/grass-walk-4.wav")
    ],
    run: [
      require("../../../assets/audio/footsteps/grass-run-1.wav"),
      require("../../../assets/audio/footsteps/grass-run-2.wav"),
      require("../../../assets/audio/footsteps/grass-run-3.wav")
    ]
  },
  dirt: {
    walk: [
      require("../../../assets/audio/footsteps/dirt-walk-1.wav"),
      require("../../../assets/audio/footsteps/dirt-walk-2.wav"),
      require("../../../assets/audio/footsteps/dirt-walk-3.wav")
    ],
    run: [
      require("../../../assets/audio/footsteps/dirt-run-1.wav"),
      require("../../../assets/audio/footsteps/dirt-run-2.wav"),
      require("../../../assets/audio/footsteps/dirt-run-3.wav")
    ]
  },
  snow: {
    walk: [
      require("../../../assets/audio/footsteps/snow-walk-1.wav"),
      require("../../../assets/audio/footsteps/snow-walk-2.wav"),
      require("../../../assets/audio/footsteps/snow-walk-3.wav"),
      require("../../../assets/audio/footsteps/snow-walk-4.wav")
    ],
    run: [
      require("../../../assets/audio/footsteps/snow-run-1.wav"),
      require("../../../assets/audio/footsteps/snow-run-2.wav"),
      require("../../../assets/audio/footsteps/snow-run-3.wav")
    ]
  },
  wood: {
    walk: [
      require("../../../assets/audio/footsteps/wood-walk-1.wav"),
      require("../../../assets/audio/footsteps/wood-walk-2.wav"),
      require("../../../assets/audio/footsteps/wood-walk-3.wav"),
      require("../../../assets/audio/footsteps/wood-walk-4.wav")
    ],
    run: [
      require("../../../assets/audio/footsteps/wood-run-1.wav"),
      require("../../../assets/audio/footsteps/wood-run-2.wav"),
      require("../../../assets/audio/footsteps/wood-run-3.wav")
    ]
  },
  rug: {
    walk: [
      require("../../../assets/audio/footsteps/rug-walk-1.wav"),
      require("../../../assets/audio/footsteps/rug-walk-2.wav"),
      require("../../../assets/audio/footsteps/rug-walk-3.wav"),
      require("../../../assets/audio/footsteps/rug-walk-4.wav")
    ],
    run: [
      require("../../../assets/audio/footsteps/rug-run-1.wav"),
      require("../../../assets/audio/footsteps/rug-run-2.wav"),
      require("../../../assets/audio/footsteps/rug-run-3.wav")
    ]
  }
};

/** 재질·걸음마다 소리 몇 개가 있는지(테스트·확인용). */
export function footstepVariantCount(surface: FootstepSurface, gait: FootstepGait): number {
  return SOURCES[surface][gait].length;
}

type AudioModule = typeof import("expo-audio");
type Player = import("expo-audio").AudioPlayer;

let audio: AudioModule | null | undefined;
function audioModule(): AudioModule | null {
  if (audio !== undefined) return audio;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    audio = require("expo-audio") as AudioModule;
  } catch (error) {
    console.warn("[footsteps] 재생 모듈을 불러오지 못했습니다", error);
    audio = null;
  }
  if (audio) {
    audio.setAudioModeAsync(APP_AUDIO_MODE).catch((error: unknown) => console.warn("[footsteps] 오디오 모드를 정하지 못했습니다", error));
  }
  return audio;
}

interface Group {
  players: (Player | null)[];
  last: number;
}

/** 재질·걸음 묶음("grass:walk")마다 플레이어. 넣은 차례가 최근에 쓴 차례다(쓸 때마다 맨 뒤로 옮긴다). */
const groups = new Map<string, Group>();

function release(group: Group) {
  for (const player of group.players) {
    try {
      player?.remove();
    } catch (error) {
      console.warn("[footsteps] 플레이어를 놓지 못했습니다", error);
    }
  }
}

function groupFor(surface: FootstepSurface, gait: FootstepGait, module: AudioModule): Group {
  const key = `${surface}:${gait}`;
  let group = groups.get(key);
  if (group) {
    groups.delete(key);
  } else {
    group = {
      players: SOURCES[surface][gait].map((source) => {
        try {
          return module.createAudioPlayer(source);
        } catch (error) {
          console.warn("[footsteps] 플레이어를 만들지 못했습니다", error);
          return null;
        }
      }),
      last: -1
    };
  }
  groups.set(key, group);
  while (groups.size > KEEP_GROUPS) {
    const oldest = groups.keys().next().value as string;
    release(groups.get(oldest)!);
    groups.delete(oldest);
  }
  return group;
}

/** 바로 앞에 낸 것을 뺀 나머지에서 하나(소리가 하나뿐이면 그것). */
export function pickFootstepVariant(count: number, last: number, random: number): number {
  if (count <= 1) return 0;
  if (last < 0 || last >= count) return Math.min(count - 1, Math.floor(random * count));
  const pick = Math.min(count - 2, Math.floor(random * (count - 1)));
  return pick >= last ? pick + 1 : pick;
}

/**
 * 발소리 하나를 낸다. loudness(0~1)는 움직이는 몫 같은 세기로 볼륨에 곱한다.
 * random은 테스트에서 고를 소리와 볼륨 흔들림을 정하려고 받는다.
 */
export function playFootstep(surface: FootstepSurface, gait: FootstepGait, loudness = 1, random: () => number = Math.random): void {
  // 옵션 메뉴에서 효과음을 끄면 발소리도 내지 않는다
  if (!isSfxEnabled()) return;
  const module = audioModule();
  if (!module) return;
  const group = groupFor(surface, gait, module);
  const index = pickFootstepVariant(group.players.length, group.last, random());
  group.last = index;
  const player = group.players[index];
  if (!player) return;
  try {
    player.volume = FOOTSTEP_VOLUME * Math.max(0, Math.min(1, loudness)) * (1 - VOLUME_JITTER * random());
    // 앞서 끝까지 틀었거나 아직 울리는 중이어도 처음부터 다시 튼다
    Promise.resolve(player.seekTo(0)).catch(() => undefined);
    player.play();
  } catch (error) {
    console.warn("[footsteps] 발소리를 틀지 못했습니다", error);
  }
}

/** 로비를 떠날 때 플레이어를 모두 놓는다. */
export function releaseFootsteps(): void {
  for (const group of groups.values()) release(group);
  groups.clear();
}

/** 테스트용: 모든 플레이어와 불러온 모듈을 처음으로 되돌린다. */
export function resetFootstepsForTest(): void {
  releaseFootsteps();
  audio = undefined;
}
