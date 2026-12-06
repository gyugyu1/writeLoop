import { AppState, type AppStateStatus } from "react-native";
import { isBrightPhase, type DayPhase } from "@/lib/lobby3d/daylight";
import type { WeatherCondition } from "@/lib/lobby3d/weather";
import { APP_AUDIO_MODE } from "./audio-mode";
import { isBgmEnabled, subscribeSoundSettings } from "./sound-settings";

// 마을 배경음악을 관리하는 곳(하나). 홈 화면(초점), 로비 화면(구역·하루의 때·날씨), 영작 화면(열림), 앱 상태가 이곳에 알린다.
// - 구역마다 곡이 다르다: 가구점 안은 가구점 곡, 옷가게(두 층)는 옷가게 곡, 미용실·메이크업 숍 안은 각자의 곡, 올리버 집·헤이즐 집 안도 각자의 곡, 방은 방 곡 하나.
//   가게·이웃집·방 곡은 하루의 때·날씨 없이 되풀이한다. 구역이 바뀌면(방↔마을↔가게) 겹쳐 바꾼다. 옷가게 층을 옮겨도 같은 곡이 이어진다.
// - 마을은 날씨 곡이 먼저다(밤·노을 포함 모든 때): 비·폭우·천둥은 비 곡, 눈은 눈 곡, 흐림·안개는 흐림 곡을 되풀이한다.
//   맑음·구름 조금에는 하루의 때 5단계로 곡을 고정한다: 새벽(dawn)은 새벽 곡, 아침(morning)은 Crisp Autumn Morning, 오후(day·golden_hour)는 Golden Afternoon Hello,
//   노을(sunset)은 Autumn Goodnight, 밤(predawn·dusk·night)은 Goodnight, Little Village를 되풀이한다. 곡이 끝나도 다른 곡으로 넘어가지 않는다.
// - 마을에 머무는 중 날씨·때가 바뀌어 곡이 달라지거나 구역이 바뀌면 약 1.5초 동안 두 곡을 겹쳐 바꾼다(이때만 플레이어가 둘이다). 같은 곡이 이어지는 변화(오후 안의 한낮↔골든아워 등)는 그대로다.
// - 마을·가게·방에서 연 영작 화면에서는 재생 위치를 지키고 볼륨을 평소의 40%로 낮춘다. 홈으로 돌아오면 되돌린다.
// - 로비와 이어진 화면(마을·가게·방, 홈 안의 시트, 거기서 연 영작 화면)을 벗어나면 정리하고, 백그라운드에서는 일시정지한다.
// - 옵션 메뉴에서 배경음악을 끄면(sound-settings) 바로 정리하고 다시 틀지 않는다. 켜면 그때 있는 곳에 맞게 다시 튼다(처음부터).
// - 마을 밖(가게 안 제외)에 서 있는 동안에는 배경음악 밑에 환경음을 작게 되풀이한다: 낮(노을 포함)은 초원(새·풀벌레·바람), 밤(dusk·night·dawn·predawn)은 숲의 풀벌레.
//   마을을 벗어나거나(가게·방) 영작 화면을 열면 줄여 끄고, 낮↔밤이 바뀌면 겹쳐 바꾼다. 백그라운드로 가면 바로 끈다.
//   환경음도 깔리는 소리라 옵션의 배경음악 스위치를 따른다(끄면 같이 끈다).
// - 날씨(setVillageBgmWeather)가 마을 환경음을 정한다. 맑음·구름 많음·흐림은 낮·밤 환경음 그대로, 안개·눈은 바람, 비는 빗소리,
//   폭우·천둥은 거센 빗소리다. 빗소리(비·폭우)는 방·가게·이웃집에 들어가도 끄지 않고 작게(실내 볼륨) 낮춰 창밖 빗소리처럼 남긴다.
//   바람은 마을 밖에서만 들린다. 날씨·하루의 때가 바뀌면 약 1.5초 겹쳐 바꾸고, 영작 화면·백그라운드에서는 끈다.
// - 번개가 치면(scheduleVillageThunder) 0.3~1.2초 뒤 천둥을 한 번 튼다(실내는 작게). 영작 화면·백그라운드·로비를 떠나면 기다리던 천둥도 버린다.
// - 바다 파도소리(2026-12-06): 마을 밖에서 해안에 가까울수록(setVillageOceanProximity 0..1, lobby3d/coast-proximity) 파도소리 레이어를 키운다. 마을 안쪽은 0이라 틀지 않는다.
//   맑음·구름·흐림·안개·눈은 가장 클 때 0.4, 비·폭우·천둥은 빗소리와 겹치지 않게 0.23이다. 방·가게·이웃집 안으로 들어가면 1.5초에 걸쳐 0으로 줄이고 멈춘다(플레이어는 하나를 만들어 다시 쓴다).
//   걸을 때의 볼륨 갱신은 120ms 간격·0.015 이상 변할 때만 하고, 0이 되면 멈춘다. 영작 화면·로비 밖이면 줄여 놓고, 백그라운드에서는 바로 놓는다. 배경음악 스위치를 따른다.
// 재생 모듈(expo-audio)은 처음 틀 때 불러온다. 불러오거나 틀지 못하면 소리만 없다.

/** 배경음악이 나오는 로비 구역. 방은 하루의 때·날씨 없이 방 곡 하나다. */
// 이웃집(올리버 집·헤이즐 집) 안은 각자의 곡을 되풀이하고, 야외 환경음은 문 밖에서만 들린다.
// 새 이웃집(마일로·루나·카일, 2026-12-05)은 새 곡 없이 성격에 맞는 실내 곡을 다시 쓴다(NEW_HOUSE_TRACKS).
// 브루노의 인테리어 공방(2026-12-06)도 새 곡 없이 가구점 곡(집 꾸미기 가게)을 다시 쓴다.
export type VillageBgmPlace = "village" | "room" | "shop" | "clothing" | "hairSalon" | "makeupShop" | "oliverHouse" | "hazelHouse"
  | "miloHouse" | "lunaHouse" | "kyleHouse" | "interiorShop";
/** 마을 곡 묶음: 날씨 곡 셋(비·눈·흐림)과 하루의 때 곡 다섯(새벽·아침·오후·노을·밤). 곡 하나가 한 묶음이다. */
export type VillageBgmTimeGroup = "dawn" | "morning" | "afternoon" | "sunset" | "night";
export type VillageBgmWeatherGroup = "rain" | "snow" | "cloudy";
export type VillageBgmGroup = VillageBgmTimeGroup | VillageBgmWeatherGroup | "room" | "shop" | "clothing" | "hairSalon" | "makeupShop" | "oliverHouse" | "hazelHouse"
  | "miloHouse" | "lunaHouse" | "kyleHouse" | "interiorShop";
type TrackId = Exclude<VillageBgmGroup, "miloHouse" | "lunaHouse" | "kyleHouse" | "interiorShop">;

/**
 * 새 이웃집이 다시 쓰는 실내 곡(앱 용량을 아끼려고 새 곡을 넣지 않는다):
 * 마일로의 빵 오두막은 포근한 올리버 집 곡(Cloud Post Office), 루나의 초승달 오두막은 차분한 방 곡(Cozy Desk Corner),
 * 카일의 숲길 통나무집은 풀숲 느낌의 헤이즐 온실 곡(Spotted Mushroom Greenhouse).
 */
export const NEW_HOUSE_TRACKS = { miloHouse: "oliverHouse", lunaHouse: "room", kyleHouse: "hazelHouse", interiorShop: "shop" } as const satisfies Record<string, TrackId>;

/** 곡을 겹쳐 바꾸는 시간(ms). */
export const VILLAGE_BGM_CROSSFADE_MS = 1500;
/** 영작 화면에서 볼륨을 낮추고 되돌리는 시간(ms). */
export const VILLAGE_BGM_DUCK_MS = 600;
/** 영작 화면에서의 볼륨(평소의 비율). */
export const VILLAGE_BGM_DUCK_RATIO = 0.4;
/** 평소 볼륨(앱에 음량 설정이 없어 플레이어 최대로 두고 기기 음량을 따른다). */
const FULL_VOLUME = 1;
/** 마을도 영작 화면도 아니게 된 뒤 정리하기까지 기다리는 시간(ms). 화면을 넘길 때 초점이 잠깐 비는 사이에 끊지 않으려고. */
const LEAVE_GRACE_MS = 400;
/** 마을 환경음 볼륨(배경음악은 1). 파일은 배경음악과 같은 -20 LUFS로 맞춰 두었다. */
export const VILLAGE_AMBIENCE_VOLUME = 0.35;
/** 볼륨을 바꿀 때 한 걸음 간격(ms). */
const RAMP_STEP_MS = 50;

/**
 * 하루의 때 8단계 → 곡 5단계. 여명(dawn)은 새벽, 아침(morning), 한낮·골든아워는 오후, 석양(sunset)은 노을,
 * 깊은 새벽(predawn)·어스름(dusk)·밤(night)은 밤이다. 개발 화면의 8단계 단추가 그대로 곡 하나를 가리킨다.
 */
const BGM_GROUP_OF_PHASE: Record<DayPhase, VillageBgmTimeGroup> = {
  predawn: "night",
  dawn: "dawn",
  morning: "morning",
  day: "afternoon",
  golden_hour: "afternoon",
  sunset: "sunset",
  dusk: "night",
  night: "night"
};

/** 날씨 → 마을 날씨 곡(없으면 null: 하루의 때 곡). 비·폭우·천둥은 비, 눈은 눈, 흐림·안개는 흐림 곡이다. 맑음·구름 조금(·모름)은 날씨 곡이 없다. */
export function villageWeatherBgmOf(condition: WeatherCondition | null): VillageBgmWeatherGroup | null {
  if (condition === "RAIN" || condition === "THUNDERSTORM") return "rain";
  if (condition === "SNOW") return "snow";
  if (condition === "OVERCAST" || condition === "FOG") return "cloudy";
  return null;
}

/** 마을에서 틀 곡 묶음: 날씨 곡이 먼저(밤·노을 포함), 없으면 하루의 때 곡(모르는 값은 오후). */
export function villageBgmGroupOf(phase: DayPhase, weather: WeatherCondition | null = null): VillageBgmGroup {
  return villageWeatherBgmOf(weather) ?? BGM_GROUP_OF_PHASE[phase] ?? "afternoon";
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
    console.warn("[bgm] 재생 모듈을 불러오지 못했습니다", error);
    audio = null;
  }
  return audio;
}

function trackSource(id: TrackId): number {
  if (id === "room") return require("../../../assets/audio/room_bgm.m4a") as number;
  if (id === "shop") return require("../../../assets/audio/shop_furniture.m4a") as number;
  if (id === "clothing") return require("../../../assets/audio/shop_clothing.m4a") as number;
  if (id === "hairSalon") return require("../../../assets/audio/shop_hair_salon.m4a") as number;
  if (id === "makeupShop") return require("../../../assets/audio/shop_makeup.m4a") as number;
  if (id === "oliverHouse") return require("../../../assets/audio/house_oliver.m4a") as number;
  if (id === "hazelHouse") return require("../../../assets/audio/house_hazel.m4a") as number;
  if (id === "dawn") return require("../../../assets/audio/village_dawn.m4a") as number;
  if (id === "morning") return require("../../../assets/audio/village_day_cheerful.m4a") as number;
  if (id === "afternoon") return require("../../../assets/audio/village_day.m4a") as number;
  if (id === "sunset") return require("../../../assets/audio/village_sunset.m4a") as number;
  if (id === "rain") return require("../../../assets/audio/village_rain.m4a") as number;
  if (id === "snow") return require("../../../assets/audio/village_snow.m4a") as number;
  if (id === "cloudy") return require("../../../assets/audio/village_cloudy.m4a") as number;
  return require("../../../assets/audio/village_night.m4a") as number;
}

/** 플레이어 하나와 그 볼륨(배경음악 곡, 환경음). */
interface Voice {
  player: Player;
  /** 지금 볼륨(바꾸는 중이면 바뀌고 있는 값). */
  volume: number;
  ramp: ReturnType<typeof setInterval> | null;
}

interface Playing extends Voice {
  group: VillageBgmGroup;
}

/** 날씨 환경음 종류: 비, 폭우(천둥 치는 비), 바람(눈 오는 날). */
export type WeatherAmbienceId = "rain" | "storm" | "wind";
type AmbienceId = "day" | "night" | WeatherAmbienceId;
interface Ambience extends Voice {
  id: AmbienceId;
}

/** 날씨 소리 파일(처음 틀 때 불러온다). 빠진 종류가 있으면 그 날씨는 예전 낮·밤 환경음, 천둥은 소리 없음이다. */
export const WEATHER_AUDIO_SOURCES: Partial<Record<WeatherAmbienceId | "thunder", () => number>> = {
  rain: () => require("../../../assets/audio/ambience-rain.m4a") as number,
  storm: () => require("../../../assets/audio/ambience-heavy-rain.m4a") as number,
  wind: () => require("../../../assets/audio/ambience-wind.m4a") as number,
  thunder: () => require("../../../assets/audio/sfx-thunder.m4a") as number
};

/** 날씨 환경음 볼륨: 마을 밖(outdoor)과 방·가게·이웃집 안(indoor, 0이면 끈다). 파일은 -20 LUFS로 맞춰 두었다. */
export const VILLAGE_WEATHER_VOLUMES: Record<WeatherAmbienceId, { outdoor: number; indoor: number }> = {
  rain: { outdoor: 0.4, indoor: 0.13 },
  storm: { outdoor: 0.45, indoor: 0.15 },
  wind: { outdoor: 0.28, indoor: 0 }
};
/** 천둥 볼륨(세기 1, 마을 밖)과 실내에서 줄이는 비율. */
export const VILLAGE_THUNDER_VOLUME = 0.85;
export const VILLAGE_THUNDER_INDOOR_RATIO = 0.4;
/** 번개에서 천둥까지 기다리는 시간(ms, 이 범위에서 무작위). */
export const VILLAGE_THUNDER_DELAY_MS = { min: 300, max: 1200 };

/**
 * 날씨에 맞는 환경음 종류(없으면 null: 낮·밤 환경음). 비 → 비, 폭우·천둥 → 폭우, 안개·눈 → 바람.
 * 흐림은 비가 오지 않으므로 낮·밤 환경음이다(숲 바람 루프가 빗소리처럼 들려 흐림에서 바람을 빼 둔다).
 */
export function villageWeatherAmbienceOf(condition: WeatherCondition | null): WeatherAmbienceId | null {
  if (condition === "RAIN") return "rain";
  if (condition === "THUNDERSTORM") return "storm";
  if (condition === "FOG" || condition === "SNOW") return "wind";
  return null;
}

/** 바다 파도소리 파일(처음 틀 때 불러온다). */
export const OCEAN_AUDIO_SOURCE = (): number => require("../../../assets/audio/ambience-ocean.m4a") as number;
/** 파도소리 볼륨: 해안 근접도가 1일 때(가장 클 때). 비·폭우·천둥은 빗소리와 겹치지 않게 낮춘다. 파일은 -20 LUFS로 맞춰 두었다. */
export const VILLAGE_OCEAN_VOLUMES = { calm: 0.4, rain: 0.23 } as const;
/** 네이티브 볼륨을 바꾸는 가장 짧은 간격(ms)과 가장 작은 변화량(걸을 때 매 프레임 호출을 막는다). 이보다 작은 볼륨은 0으로 보고 멈춘다. */
export const OCEAN_VOLUME_MIN_INTERVAL_MS = 120;
export const OCEAN_VOLUME_MIN_DELTA = 0.015;

/** 날씨에 따른 파도소리 가장 큰 볼륨(비·폭우·천둥은 낮게). */
export function villageOceanMaxVolumeOf(condition: WeatherCondition | null): number {
  return condition === "RAIN" || condition === "THUNDERSTORM" ? VILLAGE_OCEAN_VOLUMES.rain : VILLAGE_OCEAN_VOLUMES.calm;
}

function ambienceSource(id: AmbienceId): number | null {
  if (id === "day") return require("../../../assets/audio/village_ambience_day.m4a") as number;
  if (id === "night") return require("../../../assets/audio/village_ambience_night.m4a") as number;
  return WEATHER_AUDIO_SOURCES[id]?.() ?? null;
}


const state = {
  homeFocused: false,
  place: null as VillageBgmPlace | null,
  phase: null as DayPhase | null,
  weather: null as WeatherCondition | null,
  writing: 0,
  appActive: AppState.currentState !== "background",
  /** 마을에서 시작해 이어지는 중인지(영작 화면은 이때만 낮춰 이어 간다). */
  linked: false,
  /** 백그라운드에서 막 돌아왔는지(이때 묶음이 바뀌었으면 겹치지 않고 바로 바꾼다). */
  resumed: false
};
let current: Playing | null = null;
let fading: Playing | null = null;
let ambience: Ambience | null = null;
let ambienceFading: Ambience | null = null;
/** 천둥 플레이어(한 번 트는 소리. 번개마다 새로 만들지 않고 처음으로 되감아 다시 쓴다)와 번개 뒤 기다리는 천둥 타이머. */
let thunder: Voice | null = null;
let thunderTimer: ReturnType<typeof setTimeout> | null = null;
/** 바다 파도소리 플레이어(하나를 만들어 다시 쓴다), 멈춰 있는지, 알려 둔 해안 근접도(0..1), 마지막 볼륨 갱신 시각과 뒤따라 갱신할 타이머. */
let ocean: Voice | null = null;
let oceanPaused = false;
let oceanProximity = 0;
let oceanAppliedAt = 0;
let oceanTrailing: ReturnType<typeof setTimeout> | null = null;
let leaveTimer: ReturnType<typeof setTimeout> | null = null;
/** 시작할 때마다 늘린다. 준비를 기다린 시작이 끝났을 때 번호가 다르면 그 사이 다른 일이 있었던 것이라 버린다. */
let startToken = 0;
let prepared: Promise<void> | null = null;
let appStateSubscription: { remove(): void } | null = null;
let unsubscribeSound: (() => void) | null = null;

function prepare(): Promise<void> {
  prepared ??= (async () => {
    const module = audioModule();
    if (!module) return;
    try {
      await module.setAudioModeAsync(APP_AUDIO_MODE);
    } catch (error) {
      console.warn("[bgm] 오디오 모드를 정하지 못했습니다", error);
    }
  })();
  return prepared;
}

function watchAppState() {
  if (appStateSubscription) return;
  appStateSubscription = AppState.addEventListener("change", (next: AppStateStatus) => {
    const active = next !== "background";
    if (active === state.appActive) return;
    state.appActive = active;
    if (active) state.resumed = true;
    evaluate();
  });
}

/** 소리 설정(배경음악 켜기/끄기)이 바뀌면 다시 판단한다. */
function watchSoundSettings() {
  if (unsubscribeSound) return;
  let enabled = isBgmEnabled();
  unsubscribeSound = subscribeSoundSettings(() => {
    if (isBgmEnabled() === enabled) return;
    enabled = isBgmEnabled();
    evaluate();
  });
}

function stopRamp(item: Voice) {
  if (item.ramp) clearInterval(item.ramp);
  item.ramp = null;
}

function setVolume(item: Voice, volume: number) {
  item.volume = volume;
  try {
    item.player.volume = volume;
  } catch (error) {
    console.warn("[bgm] 볼륨을 바꾸지 못했습니다", error);
  }
}

/** item의 볼륨을 ms 동안 to로 바꾼다(0이면 바로). 다 바꾸면 done. */
function rampTo(item: Voice, to: number, ms: number, done?: () => void) {
  stopRamp(item);
  if (ms <= 0 || Math.abs(item.volume - to) < 1e-3) {
    setVolume(item, to);
    done?.();
    return;
  }
  const from = item.volume;
  const steps = Math.max(1, Math.round(ms / RAMP_STEP_MS));
  let step = 0;
  item.ramp = setInterval(() => {
    step += 1;
    setVolume(item, from + ((to - from) * step) / steps);
    if (step >= steps) {
      stopRamp(item);
      done?.();
    }
  }, RAMP_STEP_MS);
}

function release(item: Voice | null) {
  if (!item) return;
  stopRamp(item);
  try {
    item.player.pause();
  } catch {
    // 이미 놓은 플레이어
  }
  try {
    item.player.remove();
  } catch (error) {
    console.warn("[bgm] 플레이어를 놓지 못했습니다", error);
  }
}

/** 곡 하나를 새 플레이어로 처음부터 되풀이해 튼다(볼륨 volume). */
function startTrack(group: VillageBgmGroup, track: TrackId, volume: number): Playing | null {
  const module = audioModule();
  if (!module) return null;
  let player: Player;
  try {
    player = module.createAudioPlayer(trackSource(track));
  } catch (error) {
    console.warn("[bgm] 플레이어를 만들지 못했습니다", error);
    return null;
  }
  const item: Playing = { player, group, volume, ramp: null };
  try {
    player.loop = true;
    player.volume = volume;
    player.play();
  } catch (error) {
    console.warn("[bgm] 곡을 틀지 못했습니다", error);
    release(item);
    return null;
  }
  return item;
}

/** 로비(마을·가게·방)에 있는지: 홈이 초점이고 로비가 배경음악 구역이다. */
function inVillage(): boolean {
  return state.homeFocused && state.place !== null;
}

/** 지금 틀어야 할 묶음. 방이면 방 곡, 가게·이웃집 안이면 그 곡, 마을이면 날씨 곡이 먼저고 없으면 하루의 때 곡(구역을 모르면 마을 오후). */
function currentGroup(): VillageBgmGroup {
  if (state.place === "room") return "room";
  if (state.place === "shop") return "shop";
  if (state.place === "clothing") return "clothing";
  if (state.place === "hairSalon") return "hairSalon";
  if (state.place === "makeupShop") return "makeupShop";
  if (state.place === "oliverHouse") return "oliverHouse";
  if (state.place === "hazelHouse") return "hazelHouse";
  if (state.place === "miloHouse" || state.place === "lunaHouse" || state.place === "kyleHouse" || state.place === "interiorShop") return state.place;
  return villageBgmGroupOf(state.phase ?? "day", state.weather);
}

function targetVolume(): number {
  return inVillage() ? FULL_VOLUME : FULL_VOLUME * VILLAGE_BGM_DUCK_RATIO;
}

function trackFor(group: VillageBgmGroup): TrackId {
  return group === "miloHouse" || group === "lunaHouse" || group === "kyleHouse" || group === "interiorShop" ? NEW_HOUSE_TRACKS[group] : group;
}

function stopAmbience() {
  release(ambienceFading);
  ambienceFading = null;
  release(ambience);
  ambience = null;
}

/** 지금 있는 곳: 마을 밖, 실내(방·가게·이웃집), 그 밖(영작 화면·홈의 다른 화면·로비 밖). */
function whereNow(): "outdoor" | "indoor" | null {
  if (!state.homeFocused) return null;
  if (state.place === "village") return "outdoor";
  if (state.place !== null) return "indoor";
  return null;
}

/**
 * 지금 틀어야 할 환경음과 볼륨: 배경음악이 켜져 있고 앱이 앞에 있을 때.
 * 마을 밖은 날씨 소리(파일이 없으면 낮·밤 소리), 실내는 빗소리(비·폭우)만 작게. 그 밖에는 없다.
 */
function wantedAmbience(): { id: AmbienceId; volume: number } | null {
  if (!isBgmEnabled() || !state.appActive) return null;
  const where = whereNow();
  if (!where) return null;
  const weather = villageWeatherAmbienceOf(state.weather);
  const hasWeather = weather !== null && Boolean(WEATHER_AUDIO_SOURCES[weather]);
  if (where === "outdoor") {
    if (weather && hasWeather) return { id: weather, volume: VILLAGE_WEATHER_VOLUMES[weather].outdoor };
    return { id: isBrightPhase(state.phase ?? "day") ? "day" : "night", volume: VILLAGE_AMBIENCE_VOLUME };
  }
  if (weather && hasWeather && VILLAGE_WEATHER_VOLUMES[weather].indoor > 0) return { id: weather, volume: VILLAGE_WEATHER_VOLUMES[weather].indoor };
  return null;
}

/** 환경음을 지금 상태에 맞춘다(같으면 그대로, 바뀌면 겹쳐 바꾸고, 필요 없으면 줄여 끈다). */
function updateAmbience() {
  if (!state.appActive) {
    stopAmbience();
    return;
  }
  const wanted = wantedAmbience();
  const want = wanted?.id ?? null;
  if (ambience && wanted && ambience.id === want) {
    // 같은 소리면 볼륨만 맞춘다(마을 ↔ 방·가게를 오가면 빗소리가 끊기지 않고 부드럽게 커지고 작아진다)
    rampTo(ambience, wanted.volume, VILLAGE_BGM_CROSSFADE_MS);
    return;
  }
  if (ambience) {
    // 더 먼저 나가던 것은 바로 놓는다(둘을 넘지 않게)
    release(ambienceFading);
    const leaving = ambience;
    ambienceFading = leaving;
    ambience = null;
    rampTo(leaving, 0, VILLAGE_BGM_CROSSFADE_MS, () => {
      if (ambienceFading === leaving) ambienceFading = null;
      release(leaving);
    });
  }
  if (!wanted || !want) return;
  const module = audioModule();
  if (!module) return;
  const source = ambienceSource(want);
  if (source === null) return;
  let player: Player;
  try {
    player = module.createAudioPlayer(source);
  } catch (error) {
    console.warn("[bgm] 환경음 플레이어를 만들지 못했습니다", error);
    return;
  }
  const item: Ambience = { player, id: want, volume: 0, ramp: null };
  try {
    player.loop = true;
    player.volume = 0;
    player.play();
  } catch (error) {
    console.warn("[bgm] 환경음을 틀지 못했습니다", error);
    release(item);
    return;
  }
  ambience = item;
  rampTo(item, wanted.volume, VILLAGE_BGM_CROSSFADE_MS);
}

function cancelThunder() {
  if (thunderTimer) clearTimeout(thunderTimer);
  thunderTimer = null;
}

function stopThunder() {
  cancelThunder();
  release(thunder);
  thunder = null;
}

/** 지금 틀어야 할 파도소리 볼륨(0이면 없음): 배경음악이 켜져 있고 앞에 있는 앱의 마을 밖에서, 날씨별 가장 큰 볼륨 × 해안 근접도. 작으면 0으로 본다. */
function wantedOceanVolume(): number {
  if (!isBgmEnabled() || !state.appActive || whereNow() !== "outdoor") return 0;
  const volume = villageOceanMaxVolumeOf(state.weather) * oceanProximity;
  return volume < OCEAN_VOLUME_MIN_DELTA ? 0 : volume;
}

function cancelOceanTrailing() {
  if (oceanTrailing) clearTimeout(oceanTrailing);
  oceanTrailing = null;
}

function stopOcean() {
  cancelOceanTrailing();
  release(ocean);
  ocean = null;
  oceanPaused = false;
}

function pauseOcean(item: Voice) {
  try {
    item.player.pause();
  } catch (error) {
    console.warn("[bgm] 파도소리를 멈추지 못했습니다", error);
  }
  oceanPaused = true;
}

function resumeOcean(item: Voice) {
  try {
    item.player.play();
  } catch (error) {
    console.warn("[bgm] 파도소리를 다시 틀지 못했습니다", error);
  }
  oceanPaused = false;
}

/** 파도소리 플레이어를 처음 만들어 볼륨 0으로 되풀이해 튼다(없으면 null). */
function startOcean(): Voice | null {
  const module = audioModule();
  if (!module) return null;
  let player: Player;
  try {
    player = module.createAudioPlayer(OCEAN_AUDIO_SOURCE());
  } catch (error) {
    console.warn("[bgm] 파도소리 플레이어를 만들지 못했습니다", error);
    return null;
  }
  const item: Voice = { player, volume: 0, ramp: null };
  try {
    player.loop = true;
    player.volume = 0;
    player.play();
  } catch (error) {
    console.warn("[bgm] 파도소리를 틀지 못했습니다", error);
    release(item);
    return null;
  }
  return item;
}

/** 줄이는 일이 끝난 뒤(또는 걸음이 멈춘 뒤) 지금 있어야 할 볼륨에 맞춘다: 로비를 떠났으면 놓고, 0이면 멈추고, 어긋나 있으면 맞춘다. */
function settleOcean(item: Voice) {
  if (ocean !== item) return;
  const wanted = wantedOceanVolume();
  if (wanted === 0 && item.volume < OCEAN_VOLUME_MIN_DELTA) {
    setVolume(item, 0);
    if (whereNow() === null || !isBgmEnabled() || !state.appActive) stopOcean();
    else if (!oceanPaused) pauseOcean(item);
    return;
  }
  if (Math.abs(wanted - item.volume) >= OCEAN_VOLUME_MIN_DELTA) applyOceanVolume(item, wanted);
}

/** 걸음에 따라 파도소리 볼륨을 바로 바꾼다(120ms·0.015 이하의 변화는 모아서). 0이면 멈춘다. */
function applyOceanVolume(item: Voice, wanted: number) {
  stopRamp(item);
  oceanAppliedAt = Date.now();
  if (wanted === 0) {
    setVolume(item, 0);
    if (!oceanPaused) pauseOcean(item);
    return;
  }
  if (oceanPaused) resumeOcean(item);
  setVolume(item, wanted);
}

/** 해안 근접도가 바뀔 때(걸을 때마다): 만들 필요가 있으면 만들고, 있으면 가볍게 볼륨만 맞춘다. */
function trackOcean() {
  const wanted = wantedOceanVolume();
  if (!ocean) {
    if (wanted > 0) fadeOceanTo(wanted);
    return;
  }
  const item = ocean;
  // 부드럽게 줄이거나 키우는 중이면 끝났을 때 맞춘다(settleOcean)
  if (item.ramp) return;
  const stillZero = wanted === 0 && oceanPaused;
  if (stillZero || (wanted > 0 && Math.abs(wanted - item.volume) < OCEAN_VOLUME_MIN_DELTA && !oceanPaused)) return;
  const wait = OCEAN_VOLUME_MIN_INTERVAL_MS - (Date.now() - oceanAppliedAt);
  if (wait > 0) {
    // 너무 잦다: 간격이 지난 뒤 한 번만 맞춘다(걸음이 멈춰도 마지막 값이 반영되게)
    if (!oceanTrailing) {
      oceanTrailing = setTimeout(() => {
        oceanTrailing = null;
        if (ocean === item) trackOcean();
      }, wait);
    }
    return;
  }
  applyOceanVolume(item, wanted);
}

/** 파도소리를 wanted로 겹쳐 바꾼다(없으면 만들고, 멈춰 있으면 다시 튼다). 0이면 줄이고 멈춘다(로비를 떠났으면 놓는다). */
function fadeOceanTo(wanted: number) {
  if (!ocean) {
    if (wanted === 0) return;
    ocean = startOcean();
    if (!ocean) return;
    oceanPaused = false;
  }
  const item = ocean;
  const needsPause = wanted === 0 && !oceanPaused;
  const needsResume = wanted > 0 && oceanPaused;
  if (!item.ramp && !needsPause && !needsResume && Math.abs(item.volume - wanted) < OCEAN_VOLUME_MIN_DELTA) return;
  cancelOceanTrailing();
  if (needsResume) resumeOcean(item);
  oceanAppliedAt = Date.now();
  rampTo(item, wanted, VILLAGE_BGM_CROSSFADE_MS, () => settleOcean(item));
}

/** 파도소리를 지금 상태(구역·날씨·앱·배경음악 스위치)에 맞춘다. 백그라운드·배경음악 끔이면 바로 놓고, 마을 밖이 아니면 줄여 멈춘다. */
function updateOcean() {
  if (!state.appActive || !isBgmEnabled()) {
    stopOcean();
    return;
  }
  const wanted = wantedOceanVolume();
  if (!ocean) {
    if (wanted > 0) fadeOceanTo(wanted);
    return;
  }
  // 이미 멈춰 있는데 로비를 떠났으면 놓는다
  if (wanted === 0 && oceanPaused && whereNow() === null) {
    stopOcean();
    return;
  }
  fadeOceanTo(wanted);
}

function stopAll() {
  startToken += 1;
  release(fading);
  fading = null;
  release(current);
  current = null;
  // 곡은 정리하되, 실내 빗소리처럼 아직 들려야 할 환경음은 남긴다(필요 없으면 바로 끈다)
  if (wantedAmbience() === null) stopAmbience();
  else updateAmbience();
  if (whereNow() === null || !isBgmEnabled()) stopThunder();
  state.linked = false;
  // 정리했으면 '백그라운드에서 막 돌아옴'도 지운다(다음 시작은 어차피 겹치지 않는다)
  state.resumed = false;
}

function pauseAll() {
  // 겹쳐 바꾸던 중이면 나가는 곡은 놓는다(돌아오면 하나만 남게)
  release(fading);
  fading = null;
  if (!current) return;
  stopRamp(current);
  setVolume(current, targetVolume());
  try {
    current.player.pause();
  } catch (error) {
    console.warn("[bgm] 일시정지하지 못했습니다", error);
  }
}

/** 마을·가게·방에 있거나 거기서 연 영작 화면에 있으면 그때 묶음의 곡을 튼다. */
async function play() {
  const group = currentGroup();
  const volume = targetVolume();
  const resumed = state.resumed;
  state.resumed = false;
  if (current && current.group === group) {
    rampTo(current, volume, VILLAGE_BGM_DUCK_MS);
    try {
      if (!current.player.playing) current.player.play();
    } catch (error) {
      console.warn("[bgm] 다시 틀지 못했습니다", error);
    }
    if (fading) rampTo(fading, 0, VILLAGE_BGM_CROSSFADE_MS, () => {
      release(fading);
      fading = null;
    });
    return;
  }
  const token = ++startToken;
  await prepare();
  // 준비를 기다리는 사이 정리·다른 시작이 있었으면 이 시작은 버린다
  if (token !== startToken || !shouldPlay()) return;
  const stillGroup = currentGroup();
  if (current && current.group === stillGroup) return;
  if (!current || resumed) {
    // 처음 시작이거나, 백그라운드에서 돌아왔는데 묶음이 바뀌었으면 겹치지 않고 바로 바꾼다
    release(fading);
    fading = null;
    release(current);
    current = startTrack(stillGroup, trackFor(stillGroup), targetVolume());
    return;
  }
  // 로비에 머무는 중 낮↔밤이나 구역이 바뀌면 겹쳐 바꾼다. 이미 겹치는 중이었으면 더 먼저 나가던 곡은 바로 놓는다(둘을 넘지 않게)
  release(fading);
  fading = current;
  const leaving = fading;
  rampTo(leaving, 0, VILLAGE_BGM_CROSSFADE_MS, () => {
    if (fading === leaving) fading = null;
    release(leaving);
  });
  const entering = startTrack(stillGroup, trackFor(stillGroup), 0);
  current = entering;
  if (entering) rampTo(entering, targetVolume(), VILLAGE_BGM_CROSSFADE_MS);
}

function shouldPlay(): boolean {
  return isBgmEnabled() && state.appActive && state.linked && (inVillage() || state.writing > 0);
}

function evaluate() {
  evaluateMusic();
  updateAmbience();
  updateOcean();
  // 영작 화면·백그라운드·로비 밖·배경음악 끔이면 기다리던 천둥과 울리던 천둥을 버린다
  if (!state.appActive || whereNow() === null || !isBgmEnabled()) stopThunder();
}

function evaluateMusic() {
  watchAppState();
  watchSoundSettings();
  if (!isBgmEnabled()) {
    // 배경음악을 껐다: 기다리던 정리를 거두고 곧바로 놓는다(준비 중이던 시작도 버린다)
    if (leaveTimer) {
      clearTimeout(leaveTimer);
      leaveTimer = null;
    }
    stopAll();
    return;
  }
  if (inVillage()) state.linked = true;
  if (!inVillage() && state.writing === 0) {
    // 마을도 영작 화면도 아니다: 화면을 넘기는 사이일 수 있어 잠깐 기다렸다가 정리한다
    if (!leaveTimer && (current || fading || state.linked)) {
      leaveTimer = setTimeout(() => {
        leaveTimer = null;
        if (!inVillage() && state.writing === 0) stopAll();
      }, LEAVE_GRACE_MS);
    }
    return;
  }
  if (leaveTimer) {
    clearTimeout(leaveTimer);
    leaveTimer = null;
  }
  // 마을이 아닌 곳에서 연 영작 화면은 틀지 않는다
  if (!state.linked) return;
  if (!state.appActive) {
    pauseAll();
    return;
  }
  void play();
}

/** 홈 화면의 초점(다른 화면으로 넘어가면 거짓). 홈 안의 시트는 초점을 바꾸지 않는다. */
export function setVillageBgmHomeFocused(focused: boolean): void {
  if (state.homeFocused === focused) return;
  state.homeFocused = focused;
  evaluate();
}

/**
 * 로비 화면의 구역(마을·방·가구점·옷가게·미용실·메이크업 숍·올리버 집·헤이즐 집, 로비가 닫혔으면 null)과 하루의 때. 같은 값이 다시 와도 곡은 그대로다.
 */
export function setVillageBgmArea(place: VillageBgmPlace | null, phase: DayPhase): void {
  if (state.place === place && state.phase === phase) return;
  state.place = place;
  state.phase = phase;
  evaluate();
}

/** 지금 마을 날씨(서울 실시간 또는 개발 화면에서 고른 것). 같은 값이면 아무것도 하지 않는다. 마을 곡(날씨 곡)과 환경음을 함께 바꾼다. 날씨 소리 파일이 없으면 환경음은 그대로다. */
export function setVillageBgmWeather(condition: WeatherCondition | null): void {
  if (state.weather === condition) return;
  state.weather = condition;
  // 날씨 곡이 바뀔 수 있으니 배경음악도 다시 판단한다(곡이 그대로면 아무 일도 없다)
  evaluate();
}

/**
 * 플레이어가 선 곳의 해안 근접도(0..1, lobby3d/coast-proximity). 마을 안쪽은 0, 물가는 1이다. 걸을 때마다 불러도 되고(거의 같은 값은 무시한다),
 * 파도소리는 마을 밖에서 근접도가 0보다 클 때만 튼다. 구역을 떠나거나 영작 화면을 열면 근접도와 관계없이 줄여 멈춘다.
 */
export function setVillageOceanProximity(proximity: number): void {
  const next = Number.isFinite(proximity) ? Math.max(0, Math.min(1, proximity)) : 0;
  // 0·1 끝은 정확히 받고, 그 사이의 아주 작은 변화(걸음마다 생기는)는 무시한다
  if (next === oceanProximity || (next !== 0 && next !== 1 && Math.abs(next - oceanProximity) < 0.004)) return;
  oceanProximity = next;
  trackOcean();
}

/** 지금 알려 둔 마을 날씨(테스트·디버그용). */
export function villageBgmWeather(): WeatherCondition | null {
  return state.weather;
}

/**
 * 천둥을 지금 한 번 튼다(strength 0~1로 볼륨을 정한다). 배경음악이 켜져 있고 앱이 앞에 있으며 마을 밖이나 실내(작게)에 있을 때만이고,
 * 천둥 파일이 없으면 아무것도 하지 않는다. 플레이어는 처음 칠 때 하나 만들어 두고, 다음 천둥부터는 처음으로 되감아(seekTo(0)) 볼륨을 정하고 다시 튼다
 * (앞 천둥이 아직 울리면 처음부터 다시 울린다). 영작 화면·백그라운드·로비 밖·배경음악 끔이면 stopThunder가 멈추고 놓는다. 소리를 틀었으면 true.
 */
export function playVillageThunder(strength = 1): boolean {
  if (!isBgmEnabled() || !state.appActive) return false;
  const where = whereNow();
  if (!where) return false;
  const load = WEATHER_AUDIO_SOURCES.thunder;
  if (!load) return false;
  const module = audioModule();
  if (!module) return false;
  const volume = VILLAGE_THUNDER_VOLUME * Math.max(0.3, Math.min(1, strength)) * (where === "indoor" ? VILLAGE_THUNDER_INDOOR_RATIO : 1);
  if (thunder) {
    const item = thunder;
    try {
      // 되감기는 비동기라 실패를 따로 받는다(되감지 못해도 다음 천둥에서 다시 되감는다)
      void Promise.resolve(item.player.seekTo(0)).catch((error: unknown) => console.warn("[bgm] 천둥을 되감지 못했습니다", error));
      item.volume = volume;
      item.player.volume = volume;
      item.player.play();
      return true;
    } catch (error) {
      // 다시 쓰지 못하는 플레이어(이미 놓였거나 고장)는 놓고 새로 만든다
      console.warn("[bgm] 천둥 플레이어를 다시 쓰지 못했습니다", error);
      release(item);
      thunder = null;
    }
  }
  let player: Player;
  try {
    player = module.createAudioPlayer(load());
  } catch (error) {
    console.warn("[bgm] 천둥 플레이어를 만들지 못했습니다", error);
    return false;
  }
  const item: Voice = { player, volume, ramp: null };
  try {
    player.loop = false;
    player.volume = volume;
    player.play();
  } catch (error) {
    console.warn("[bgm] 천둥을 틀지 못했습니다", error);
    release(item);
    return false;
  }
  thunder = item;
  return true;
}

/** 번개가 친 뒤 0.3~1.2초 기다렸다가 천둥을 튼다(빛보다 소리가 늦다). 기다리는 중 또 치면 앞 것은 버리고 새로 기다린다. */
export function scheduleVillageThunder(strength = 1, random: () => number = Math.random): void {
  cancelThunder();
  if (!isBgmEnabled() || !state.appActive || whereNow() === null) return;
  const { min, max } = VILLAGE_THUNDER_DELAY_MS;
  const delay = min + Math.max(0, Math.min(1, random())) * (max - min);
  thunderTimer = setTimeout(() => {
    thunderTimer = null;
    playVillageThunder(strength);
  }, delay);
}

/** 영작 화면이 초점을 얻으면 true, 잃으면 false. 화면마다 짝을 맞춰 부른다. */
export function setVillageBgmWriting(open: boolean): void {
  state.writing = Math.max(0, state.writing + (open ? 1 : -1));
  evaluate();
}

/** 테스트용: 모든 상태와 플레이어를 처음으로 되돌린다. */
export function resetVillageBgmForTest(): void {
  stopAll();
  stopAmbience();
  stopThunder();
  stopOcean();
  oceanProximity = 0;
  oceanAppliedAt = 0;
  if (leaveTimer) clearTimeout(leaveTimer);
  leaveTimer = null;
  appStateSubscription?.remove();
  appStateSubscription = null;
  unsubscribeSound?.();
  unsubscribeSound = null;
  Object.assign(state, { homeFocused: false, place: null, phase: null, weather: null, writing: 0, appActive: AppState.currentState !== "background", linked: false, resumed: false });
  prepared = null;
  audio = undefined;
}
