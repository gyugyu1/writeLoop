import { AppState } from "react-native";
import type { FootstepSurface } from "@/lib/lobby3d/footstep-surface";
import { openFootstepOutput, type FootstepOutput } from "./footstep-output";
import { isSfxEnabled, subscribeSoundSettings } from "./sound-settings";

export type FootstepGait = "walk" | "run";

/** 발소리 볼륨(배경음악은 1). 소리 파일은 걷기 RMS -24dBFS 안팎으로 맞춰 두었다. 0.6에서 폰으로 들어 보고 조금 줄였다(2026-11-29). */
export const FOOTSTEP_VOLUME = 0.48;
/** 디딜 때마다 볼륨을 이 비율 안에서 줄인다(1 - 이 값 ~ 1). */
const VOLUME_JITTER = 0.15;

/** 흙길 소리. 모래사장(sand)도 같은 소리를 쓴다(따로 녹음한 모래 소리가 없고, 둘 다 알갱이를 밟는 소리다). */
const DIRT_SOURCES: Record<FootstepGait, number[]> = {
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
};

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
  dirt: DIRT_SOURCES,
  sand: DIRT_SOURCES,
  // 광장 벽돌·돌 포장: 팩의 돌(stone) 녹음(2026-12-06). 풀밭 소리나 흙길 소리를 빌려 쓰지 않는다
  stone: {
    walk: [
      require("../../../assets/audio/footsteps/stone-walk-1.wav"),
      require("../../../assets/audio/footsteps/stone-walk-2.wav"),
      require("../../../assets/audio/footsteps/stone-walk-3.wav"),
      require("../../../assets/audio/footsteps/stone-walk-4.wav")
    ],
    run: [
      require("../../../assets/audio/footsteps/stone-run-1.wav"),
      require("../../../assets/audio/footsteps/stone-run-2.wav"),
      require("../../../assets/audio/footsteps/stone-run-3.wav")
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

/** 바로 앞에 낸 것을 뺀 나머지에서 하나(소리가 하나뿐이면 그것). */
export function pickFootstepVariant(count: number, last: number, random: number): number {
  if (count <= 1) return 0;
  if (last < 0 || last >= count) return Math.min(count - 1, Math.floor(random * count));
  const pick = Math.min(count - 2, Math.floor(random * (count - 1)));
  return pick >= last ? pick + 1 : pick;
}

// 같은 소리를 쓰는 재질(흙길·모래사장)은 한 번만 싣는다
const samples = [...new Set(Object.values(SOURCES).flatMap(({ walk, run }) => [...walk, ...run]))];

/** 로비 한 곳의 발소리와 예약 작업을 소유한다. 착지 프레임은 최근 요청 하나만 남긴다. */
export function mountFootsteps() {
  let active = AppState.currentState == null || AppState.currentState === "active";
  let output: FootstepOutput | undefined;
  let warmup: ReturnType<typeof setTimeout> | undefined;
  let playback: ReturnType<typeof setTimeout> | undefined;
  const lastVariants = new Map<number[], number>();

  function stop() {
    clearTimeout(warmup);
    clearTimeout(playback);
    warmup = playback = undefined;
    output?.release();
    output = undefined;
    lastVariants.clear();
  }

  function sync() {
    if (!active || !isSfxEnabled()) {
      stop();
    } else if (!output && warmup === undefined) {
      warmup = setTimeout(() => {
        warmup = undefined;
        try {
          output = openFootstepOutput(samples);
        } catch (error) {
          console.warn("[footsteps] 발소리를 준비하지 못했습니다", error);
        }
      }, 0);
    }
  }

  const appState = AppState.addEventListener("change", (state) => {
    active = state === "active";
    sync();
  });
  const unsubscribe = subscribeSoundSettings(sync);
  sync();

  return {
    playFootstep(surface: FootstepSurface, gait: FootstepGait, loudness = 1, random: () => number = Math.random) {
      if (!active || !isSfxEnabled() || (!output && warmup === undefined)) return;
      // 같은 프레임의 여러 디딤과 JS 정체 뒤에 밀린 소리는 몰아 틀지 않는다.
      clearTimeout(playback);
      const plantedAt = performance.now();
      playback = setTimeout(() => {
        playback = undefined;
        if (!output || performance.now() - plantedAt > 120) return;
        const variants = SOURCES[surface][gait];
        const index = pickFootstepVariant(variants.length, lastVariants.get(variants) ?? -1, random());
        lastVariants.set(variants, index);
        const volume = FOOTSTEP_VOLUME * Math.max(0, Math.min(1, loudness)) * (1 - VOLUME_JITTER * random());
        try {
          output.play(variants[index], volume);
        } catch (error) {
          console.warn("[footsteps] 발소리를 틀지 못했습니다", error);
        }
      }, 0);
    },
    release() {
      appState?.remove();
      unsubscribe();
      stop();
    }
  };
}
