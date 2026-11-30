import { useSyncExternalStore } from "react";

// 소리 설정(로비 옵션 메뉴의 배경음악·효과음 켜기/끄기). 기기에 저장하고, 처음에는 둘 다 켜짐이다.
// - 배경음악을 끄면 마을 배경음악(village-bgm)이 멈추고 다시 틀지 않는다. 켜면 그곳에 맞게 다시 튼다.
// - 효과음을 끄면 효과음(sfx: 문·계단·커튼·구매·룹)과 발소리(footsteps)를 내지 않는다.
// 저장한 값은 앱이 처음 로비를 그릴 때 불러온다(hydrateSoundSettings). 불러오기 전에 바꾼 값이 있으면 그 값을 지킨다.

export interface SoundSettings {
  bgm: boolean;
  sfx: boolean;
}

export const SOUND_SETTINGS_KEY = "writeloop.sound-settings.v1";

const DEFAULT_SETTINGS: SoundSettings = { bgm: true, sfx: true };

let settings: SoundSettings = DEFAULT_SETTINGS;
let hydration: Promise<void> | null = null;
/** 이번 실행에서 사용자가 바꾼 설정(그 설정은 늦게 읽은 저장값으로 덮지 않는다). */
const changedByUser = new Set<keyof SoundSettings>();
const listeners = new Set<() => void>();

type Storage = typeof import("@react-native-async-storage/async-storage").default;

function storage(): Storage | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("@react-native-async-storage/async-storage") as { default: Storage }).default;
  } catch (error) {
    console.warn("[sound] 기기 저장소를 불러오지 못했습니다", error);
    return null;
  }
}

function emit() {
  for (const listener of [...listeners]) listener();
}

function parse(raw: string | null): SoundSettings | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SoundSettings> | null;
    if (!value || typeof value !== "object") return null;
    return {
      bgm: typeof value.bgm === "boolean" ? value.bgm : DEFAULT_SETTINGS.bgm,
      sfx: typeof value.sfx === "boolean" ? value.sfx : DEFAULT_SETTINGS.sfx
    };
  } catch {
    return null;
  }
}

export function soundSettings(): SoundSettings {
  return settings;
}

export function isBgmEnabled(): boolean {
  return settings.bgm;
}

export function isSfxEnabled(): boolean {
  return settings.sfx;
}

export function subscribeSoundSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 기기에 저장한 소리 설정을 한 번 불러온다(여러 번 불러도 한 번만 읽는다). */
export function hydrateSoundSettings(): Promise<void> {
  hydration ??= (async () => {
    try {
      const saved = parse((await storage()?.getItem(SOUND_SETTINGS_KEY)) ?? null);
      if (!saved) return;
      const next: SoundSettings = {
        bgm: changedByUser.has("bgm") ? settings.bgm : saved.bgm,
        sfx: changedByUser.has("sfx") ? settings.sfx : saved.sfx
      };
      if (next.bgm !== settings.bgm || next.sfx !== settings.sfx) {
        settings = next;
        emit();
      }
      // 읽기 전에 바꾼 설정이 있으면 합친 값을 다시 저장한다(먼저 저장한 값이 읽지 않은 다른 설정을 덮었을 수 있다)
      if (changedByUser.size > 0) persist();
    } catch (error) {
      console.warn("[sound] 소리 설정을 읽지 못했습니다", error);
    }
  })();
  return hydration;
}

/** 소리 설정 하나를 바꾸고 기기에 저장한다(저장에 실패해도 이번 실행 동안은 바꾼 값을 쓴다). */
export function setSoundSetting(key: keyof SoundSettings, enabled: boolean): void {
  if (settings[key] === enabled) return;
  changedByUser.add(key);
  settings = { ...settings, [key]: enabled };
  emit();
  persist();
}

function persist() {
  const store = storage();
  if (!store) return;
  Promise.resolve()
    .then(() => store.setItem(SOUND_SETTINGS_KEY, JSON.stringify(settings)))
    .catch((error: unknown) => console.warn("[sound] 소리 설정을 저장하지 못했습니다", error));
}

/** 화면에서 소리 설정을 읽는다(바뀌면 다시 그린다). */
export function useSoundSettings(): SoundSettings {
  return useSyncExternalStore(subscribeSoundSettings, soundSettings, soundSettings);
}

/** 테스트용: 처음 상태(둘 다 켜짐, 아직 불러오지 않음)로 되돌린다. 구독은 지우지 않는다(모듈끼리 잇는 구독이 있다). */
export function resetSoundSettingsForTest(): void {
  settings = DEFAULT_SETTINGS;
  hydration = null;
  changedByUser.clear();
  emit();
}
