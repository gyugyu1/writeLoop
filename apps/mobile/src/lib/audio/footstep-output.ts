import { requireOptionalNativeModule } from "expo";
import { Asset } from "expo-asset";
import type { AudioPlayer } from "expo-audio";
import { Platform } from "react-native";

import { APP_AUDIO_MODE } from "./audio-mode";

interface SoundPool {
  loadAsync(session: number, asset: number, fileUri: string): Promise<void>;
  playAsync(session: number, asset: number, volume: number): Promise<void>;
  releaseAsync(session: number): Promise<void>;
}

export interface FootstepOutput {
  play(source: number, volume: number): void;
  release(): void;
}

let nextSession = 0;

function warn(error: unknown) {
  console.warn("[footsteps] 발소리 출력 실패", error);
}

/** Metro가 제공하는 WAV와 APK에 내장된 WAV를 같은 로컬 파일 형태로 준비한다. */
async function warmAndroidSamples(
  samples: number[],
  released: () => boolean,
  prepare: (source: number, fileUri: string) => void | Promise<void>
) {
  for (const source of samples) {
    if (released()) return;
    try {
      const asset = await Asset.fromModule(source).downloadAsync();
      if (!released() && asset.localUri) await prepare(source, asset.localUri);
    } catch (error) {
      if (!released()) warn(error);
    }
  }
}

export function openFootstepOutput(samples: number[]): FootstepOutput {
  const pool = Platform.OS === "android" ? requireOptionalNativeModule<SoundPool>("FootstepSoundPool") : null;
  let released = false;
  if (pool) {
    const session = ++nextSession;
    void warmAndroidSamples(samples, () => released, (source, uri) => pool.loadAsync(session, source, uri));
    return {
      play(source, volume) {
        void pool.playAsync(session, source, volume).catch(warn);
      },
      release() {
        released = true;
        void pool.releaseAsync(session).catch(warn);
      }
    };
  }

  // 기존 APK·iOS·웹: 겹쳐 울릴 두 발의 플레이어를 서로 다른 타이머에서 미리 만든다.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const audio: typeof import("expo-audio") = require("expo-audio");
  void audio.setAudioModeAsync(APP_AUDIO_MODE).catch(warn);
  const players: AudioPlayer[] = [];
  function warmPlayer() {
    try {
      players.push(audio.createAudioPlayer(null));
    } catch (error) {
      warn(error);
    }
  }
  warmPlayer();
  const secondPlayer = setTimeout(warmPlayer, 32);
  const localFiles = new Map<number, string>();
  if (Platform.OS === "android") {
    void warmAndroidSamples(samples, () => released, (source, uri) => {
      localFiles.set(source, uri);
    });
  }
  let next = 0;
  return {
    play(source, volume) {
      if (!players.length) return;
      const player = players[next % players.length];
      next++;
      player.replace(localFiles.get(source) ?? source);
      player.volume = volume;
      player.play();
    },
    release() {
      released = true;
      clearTimeout(secondPlayer);
      for (const player of players) {
        try {
          player.remove();
        } catch (error) {
          warn(error);
        }
      }
    }
  };
}
