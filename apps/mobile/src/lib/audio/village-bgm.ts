import { AppState, type AppStateStatus } from "react-native";
import type { DayPhase } from "@/lib/lobby3d/daylight";
import type { WeatherCondition } from "@/lib/lobby3d/weather";
import { APP_AUDIO_MODE } from "./audio-mode";
import { isBgmEnabled, subscribeSoundSettings } from "./sound-settings";

// 마을 배경음악을 관리하는 곳(하나). 홈 화면(초점), 로비 화면(구역·하루의 때), 영작 화면(열림), 앱 상태가 이곳에 알린다.
// - 구역마다 곡이 다르다: 마을은 하루의 때에 따라 낮 곡·밤 곡, 가구점 안은 가구점 곡, 옷가게(두 층)는 옷가게 곡, 미용실·메이크업 숍 안은 각자의 곡, 올리버 집·헤이즐 집 안도 각자의 곡, 방은 낮·밤 없이 방 곡 하나.
//   가구점·옷가게·미용실·메이크업 숍·이웃집·방 곡은 낮·밤 없이 되풀이한다. 구역이 바뀌면(방↔마을↔가게) 낮↔밤처럼 겹쳐 바꾼다. 옷가게 층을 옮겨도 같은 곡이 이어진다.
// - 마을의 낮(morning·day·golden_hour)에는 포근한 곡과 명랑한 곡을 한 곡이 끝날 때마다 번갈아 틀고, 노을(sunset)에는 노을 곡을 되풀이하며, 밤(predawn·dawn·dusk·night)에는 밤 곡을 되풀이한다.
//   마지막으로 들은 낮 곡을 기기에 저장해, 마을에 다시 들어오면 그 다음 곡부터 튼다(노을 곡·밤 곡은 이 기록을 바꾸지 않는다).
// - 마을에 머무는 중 낮↔노을↔밤이 바뀌거나 구역이 바뀌면 약 1.5초 동안 두 곡을 겹쳐 바꾼다(이때만 플레이어가 둘이다).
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
// 재생 모듈(expo-audio)은 처음 틀 때 불러온다. 불러오거나 틀지 못하면 소리만 없다.

/** 배경음악이 나오는 로비 구역. 방은 낮·밤 없이 방 곡 하나다. */
// 이웃집(올리버 집·헤이즐 집) 안은 각자의 곡을 낮·밤 없이 되풀이하고, 야외 환경음은 문 밖에서만 들린다.
// 새 이웃집(마일로·루나·카일, 2026-12-05)은 새 곡 없이 성격에 맞는 실내 곡을 다시 쓴다(NEW_HOUSE_TRACKS).
export type VillageBgmPlace = "village" | "room" | "shop" | "clothing" | "hairSalon" | "makeupShop" | "oliverHouse" | "hazelHouse"
  | "miloHouse" | "lunaHouse" | "kyleHouse";
export type VillageBgmGroup = "day" | "sunset" | "night" | "room" | "shop" | "clothing" | "hairSalon" | "makeupShop" | "oliverHouse" | "hazelHouse"
  | "miloHouse" | "lunaHouse" | "kyleHouse";
type TrackId = "dayCozy" | "dayCheerful" | "sunset" | "night" | "room" | "shop" | "clothing" | "hairSalon" | "makeupShop" | "oliverHouse" | "hazelHouse";

/**
 * 새 이웃집이 다시 쓰는 실내 곡(앱 용량을 아끼려고 새 곡을 넣지 않는다):
 * 마일로의 빵 오두막은 포근한 올리버 집 곡(Cloud Post Office), 루나의 초승달 오두막은 차분한 방 곡(Cozy Desk Corner),
 * 카일의 숲길 통나무집은 풀숲 느낌의 헤이즐 온실 곡(Spotted Mushroom Greenhouse).
 */
export const NEW_HOUSE_TRACKS = { miloHouse: "oliverHouse", lunaHouse: "room", kyleHouse: "hazelHouse" } as const satisfies Record<string, TrackId>;

/** 낮 두 곡의 차례(포근한 곡이 먼저). */
const DAY_TRACKS: readonly TrackId[] = ["dayCozy", "dayCheerful"];
/** 낮↔밤을 겹쳐 바꾸는 시간(ms). */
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
/** 마지막으로 들은 낮 곡을 저장하는 열쇠. */
export const VILLAGE_BGM_LAST_DAY_KEY = "writeloop.villageBgm.lastDayTrack";

/** 하루의 때 8단계 → 배경음악 묶음. 해가 떠 있는 아침·한낮·골든아워는 낮, 석양(sunset)은 노을, 여명·어스름·깊은 새벽·밤은 밤이다. */
const BGM_GROUP_OF_PHASE: Record<DayPhase, "day" | "sunset" | "night"> = {
  predawn: "night",
  dawn: "night",
  morning: "day",
  day: "day",
  golden_hour: "day",
  sunset: "sunset",
  dusk: "night",
  night: "night"
};

/** 하루의 때를 배경음악 묶음으로(모르는 값은 낮). */
export function villageBgmGroupOf(phase: DayPhase): VillageBgmGroup {
  return BGM_GROUP_OF_PHASE[phase] ?? "day";
}

/** 마을 환경음이 낮 소리(초원)인지. 노을도 해가 떠 있는 때라 낮 소리를 쓴다. */
function isDaylightGroup(group: VillageBgmGroup): boolean {
  return group === "day" || group === "sunset";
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

type Storage = typeof import("@react-native-async-storage/async-storage").default;

/** 기기 저장소(마지막 낮 곡). 처음 쓸 때 불러오고, 못 불러오면 저장하지 않는다(처음 쓰는 기기처럼 포근한 곡부터). */
function storage(): Storage | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("@react-native-async-storage/async-storage") as { default: Storage }).default;
  } catch (error) {
    console.warn("[bgm] 기기 저장소를 불러오지 못했습니다", error);
    return null;
  }
}

function trackSource(id: TrackId): number {
  if (id === "room") return require("../../../assets/audio/room_bgm.m4a") as number;
  if (id === "shop") return require("../../../assets/audio/shop_furniture.m4a") as number;
  if (id === "clothing") return require("../../../assets/audio/shop_clothing.m4a") as number;
  if (id === "hairSalon") return require("../../../assets/audio/shop_hair_salon.m4a") as number;
  if (id === "makeupShop") return require("../../../assets/audio/shop_makeup.m4a") as number;
  if (id === "oliverHouse") return require("../../../assets/audio/house_oliver.m4a") as number;
  if (id === "hazelHouse") return require("../../../assets/audio/house_hazel.m4a") as number;
  if (id === "dayCozy") return require("../../../assets/audio/village_day.m4a") as number;
  if (id === "dayCheerful") return require("../../../assets/audio/village_day_cheerful.m4a") as number;
  if (id === "sunset") return require("../../../assets/audio/village_sunset.m4a") as number;
  return require("../../../assets/audio/village_night.m4a") as number;
}

/** 플레이어 하나와 그 볼륨(배경음악 곡, 환경음). */
interface Voice {
  player: Player;
  /** 지금 볼륨(바꾸는 중이면 바뀌고 있는 값). */
  volume: number;
  ramp: ReturnType<typeof setInterval> | null;
  finished: { remove(): void } | null;
}

interface Playing extends Voice {
  group: VillageBgmGroup;
  track: TrackId;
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
let leaveTimer: ReturnType<typeof setTimeout> | null = null;
/** 시작할 때마다 늘린다. 준비를 기다린 시작이 끝났을 때 번호가 다르면 그 사이 다른 일이 있었던 것이라 버린다. */
let startToken = 0;
let lastDay: TrackId | null = null;
let prepared: Promise<void> | null = null;
let appStateSubscription: { remove(): void } | null = null;
let unsubscribeSound: (() => void) | null = null;

function prepare(): Promise<void> {
  prepared ??= (async () => {
    try {
      const saved = (await storage()?.getItem(VILLAGE_BGM_LAST_DAY_KEY)) ?? null;
      if (saved === "dayCozy" || saved === "dayCheerful") lastDay = saved;
    } catch (error) {
      console.warn("[bgm] 마지막 낮 곡을 읽지 못했습니다", error);
    }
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
  item.finished?.remove();
  item.finished = null;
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

function nextDayTrack(): TrackId {
  if (lastDay === null) return DAY_TRACKS[0];
  return DAY_TRACKS[(DAY_TRACKS.indexOf(lastDay) + 1) % DAY_TRACKS.length];
}

function rememberDay(track: TrackId) {
  lastDay = track;
  Promise.resolve()
    .then(() => storage()?.setItem(VILLAGE_BGM_LAST_DAY_KEY, track))
    .catch((error: unknown) => console.warn("[bgm] 마지막 낮 곡을 저장하지 못했습니다", error));
}

/** 곡 하나를 새 플레이어로 처음부터 튼다(볼륨 volume). 낮 곡은 끝나면 다음 낮 곡으로 넘어간다. */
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
  const item: Playing = { player, group, track, volume, ramp: null, finished: null };
  try {
    // 낮 곡만 끝나면 다른 곡으로 넘어가고, 노을·밤·방·가게 곡은 되풀이한다
    player.loop = group !== "day";
    player.volume = volume;
    player.play();
  } catch (error) {
    console.warn("[bgm] 곡을 틀지 못했습니다", error);
    release(item);
    return null;
  }
  if (group === "day") {
    rememberDay(track);
    // 재생 상태 알림(곡 끝은 didJustFinish). 이 판의 형 정의에서 SharedObject의 addListener가 보이지 않아 모양만 적어 부른다
    const events = player as unknown as { addListener(event: "playbackStatusUpdate", listener: (status: { didJustFinish: boolean }) => void): { remove(): void } };
    item.finished = events.addListener("playbackStatusUpdate", (status) => {
      if (!status.didJustFinish || current !== item) return;
      // 낮 곡이 끝나면 다른 낮 곡을 처음부터 튼다(볼륨은 지금 그대로)
      const next = nextDayTrack();
      const followed = startTrack("day", next, item.volume);
      release(item);
      current = followed;
    });
  }
  return item;
}

/** 로비(마을·가게·방)에 있는지: 홈이 초점이고 로비가 배경음악 구역이다. */
function inVillage(): boolean {
  return state.homeFocused && state.place !== null;
}

/** 지금 틀어야 할 묶음. 방이면 방 곡, 가게 안이면 가게 곡, 마을이면 하루의 때(구역을 모르면 마을 낮). */
function currentGroup(): VillageBgmGroup {
  if (state.place === "room") return "room";
  if (state.place === "shop") return "shop";
  if (state.place === "clothing") return "clothing";
  if (state.place === "hairSalon") return "hairSalon";
  if (state.place === "makeupShop") return "makeupShop";
  if (state.place === "oliverHouse") return "oliverHouse";
  if (state.place === "hazelHouse") return "hazelHouse";
  if (state.place === "miloHouse" || state.place === "lunaHouse" || state.place === "kyleHouse") return state.place;
  return villageBgmGroupOf(state.phase ?? "day");
}

function targetVolume(): number {
  return inVillage() ? FULL_VOLUME : FULL_VOLUME * VILLAGE_BGM_DUCK_RATIO;
}

function trackFor(group: VillageBgmGroup): TrackId {
  if (group === "day") return nextDayTrack();
  return group === "miloHouse" || group === "lunaHouse" || group === "kyleHouse" ? NEW_HOUSE_TRACKS[group] : group;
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
    return { id: isDaylightGroup(villageBgmGroupOf(state.phase ?? "day")) ? "day" : "night", volume: VILLAGE_AMBIENCE_VOLUME };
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
  const item: Ambience = { player, id: want, volume: 0, ramp: null, finished: null };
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

/** 지금 마을 날씨(서울 실시간 또는 개발 화면에서 고른 것). 같은 값이면 아무것도 하지 않는다. 날씨 소리 파일이 없으면 환경음은 그대로다. */
export function setVillageBgmWeather(condition: WeatherCondition | null): void {
  if (state.weather === condition) return;
  state.weather = condition;
  updateAmbience();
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
  const item: Voice = { player, volume, ramp: null, finished: null };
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
  if (leaveTimer) clearTimeout(leaveTimer);
  leaveTimer = null;
  appStateSubscription?.remove();
  appStateSubscription = null;
  unsubscribeSound?.();
  unsubscribeSound = null;
  Object.assign(state, { homeFocused: false, place: null, phase: null, weather: null, writing: 0, appActive: AppState.currentState !== "background", linked: false, resumed: false });
  lastDay = null;
  prepared = null;
  audio = undefined;
}
