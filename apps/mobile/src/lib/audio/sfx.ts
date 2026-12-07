import { APP_AUDIO_MODE } from "./audio-mode";
import { isSfxEnabled } from "./sound-settings";

// 앱 효과음(한 번 울리는 짧은 소리).
// - 로비: 문 열기·닫기(방↔마을, 마을↔가게), 이웃 집 문 두드리기(똑·똑·똑 3연타 doorKnock, 집에 있는 이웃 앞은 똑·똑 doorKnock2), 옷가게 계단 오르기·내리기, 피팅룸 커튼 닫기·열기.
// - 구매(옷가게 계산대, 홈쇼핑 주문이 끝났을 때. 새 옷·가구가 생기는 때와 같다), 룹 적립(완료 응답에 적립한 룹이 있을 때).
// - 엽서 열기, 내 표현함 저장, 영작 피드백 도착, 방 가구 놓기·돌리기·치우기, 미용실·메이크업 저장, 옷 갈아입기, 상점 NPC·이웃 말풍선.
// - 우정 레벨업·3일 연작 에피소드 완주 축하 팡파르(M4A, 4.6초). 팡파르가 울리는 동안은 룹 적립 소리를 내지 않는다(playFriendshipFanfareSfx).
// - 플레이어가 NPC와 부딪힘(npcBump '퉁')·계속 밀어 NPC가 놀람(npcFlustered '뿅'). 있는 소리를 빠르게 틀어 쓴다(SFX_RATES).
// - 라룹이 펫을 톡 눌렀을 때 강아지 반응음(petTap). 말풍선 소리(npcBubble)와 겹치지 않게 펫 소리 직후의 말풍선 소리는 건너뛴다.
// - 연속으로 날 수 있는 소리(말풍선, 가구 돌리기)는 쿨다운으로 겹침을 막고, 피드백 도착 소리 바로 뒤의 룹 적립 소리는 조금 늦춰 겹치지 않게 한다.
// - NPC 여섯의 말소리(올리버·헤이즐·아서·클로이·레오·셀린)는 npc-voice.ts가 맡는다. 이 파일은 그쪽에 오디오 모듈·팡파르 상태·정리 시점을 알려 준다(registerSfxHooks).
// - 소리 파일은 assets/audio/sfx(만든 방법은 그 폴더의 SOURCE.md).
// - 소리마다 플레이어를 처음 낼 때 만들어 두고 다시 쓴다(처음부터 다시 튼다). 로비가 닫히면 모두 놓는다(다음에 낼 때 다시 만든다).
// 재생 모듈(expo-audio)은 처음 낼 때 불러온다. 불러오거나 틀지 못하면 소리만 없다.
// 옵션 메뉴에서 효과음을 끄면(sound-settings) 아무 소리도 내지 않는다.

export type SfxId =
  | "doorOpen"
  | "doorClose"
  | "doorKnock"
  | "doorKnock2"
  | "stairsUp"
  | "stairsDown"
  | "curtainClose"
  | "curtainOpen"
  | "purchase"
  | "points"
  | "postcardOpen"
  | "expressionSave"
  | "feedbackReady"
  | "furniturePlace"
  | "furnitureRotate"
  | "furnitureRemove"
  | "makeoverHair"
  | "makeoverMakeup"
  | "outfitChange"
  | "npcBubble"
  | "friendshipFanfare"
  | "petTap"
  | "npcBump"
  | "npcFlustered"
  | "giftReceive";

/** 효과음 볼륨(배경음악은 1, 발소리는 0.48). 파일은 RMS -21~-27dBFS로 맞춰 두었다. */
export const SFX_VOLUME = 0.7;
/** 효과음 볼륨 예외. 문 두드리기(똑똑똑)는 파일이 소리 나는 부분 RMS -12dBFS·피크 -1.2dBFS로 이미 크게 만들어져 있어, 폰 스피커에서 BGM(-20 LUFS) 위로 또렷하게 들리도록 1.0으로 튼다. */
export const SFX_VOLUME_OVERRIDES: Partial<Record<SfxId, number>> = { doorKnock: 1, doorKnock2: 1 };

const SOURCES: Record<SfxId, number> = {
  doorOpen: require("../../../assets/audio/sfx/door-open.wav"),
  doorClose: require("../../../assets/audio/sfx/door-close.wav"),
  doorKnock: require("../../../assets/audio/sfx/door-knock.wav"),
  doorKnock2: require("../../../assets/audio/sfx/door-knock-2.wav"),
  stairsUp: require("../../../assets/audio/sfx/stairs-up.wav"),
  stairsDown: require("../../../assets/audio/sfx/stairs-down.wav"),
  curtainClose: require("../../../assets/audio/sfx/curtain-close.wav"),
  curtainOpen: require("../../../assets/audio/sfx/curtain-open.wav"),
  purchase: require("../../../assets/audio/sfx/purchase.wav"),
  points: require("../../../assets/audio/sfx/points.wav"),
  postcardOpen: require("../../../assets/audio/sfx/postcard-open.wav"),
  expressionSave: require("../../../assets/audio/sfx/expression-save.wav"),
  feedbackReady: require("../../../assets/audio/sfx/feedback-ready.wav"),
  furniturePlace: require("../../../assets/audio/sfx/furniture-place.wav"),
  furnitureRotate: require("../../../assets/audio/sfx/furniture-rotate.wav"),
  furnitureRemove: require("../../../assets/audio/sfx/furniture-remove.wav"),
  makeoverHair: require("../../../assets/audio/sfx/makeover-hair.wav"),
  makeoverMakeup: require("../../../assets/audio/sfx/makeover-makeup.wav"),
  outfitChange: require("../../../assets/audio/sfx/outfit-change.wav"),
  npcBubble: require("../../../assets/audio/sfx/npc-bubble.wav"),
  friendshipFanfare: require("../../../assets/audio/sfx-friendship-fanfare.m4a"),
  petTap: require("../../../assets/audio/sfx/pet-tap.wav"),
  // NPC와 부딪힘(2026-12-06): 새 파일 없이 있는 소리를 빠르게(높고 짧게) 튼다(SFX_RATES).
  // 가볍게 부딪힘은 가구 놓기 '툭'을 가볍게 튕긴 '퉁', 계속 밀어 놀람은 말풍선 '뽁'을 높인 '뿅'(그 NPC의 놀란 말소리 블립과 함께 난다)
  npcBump: require("../../../assets/audio/sfx/furniture-place.wav"),
  npcFlustered: require("../../../assets/audio/sfx/npc-bubble.wav"),
  // 이웃 선물 건네기(2026-12-08): 상자가 받는 사람 앞에 닿아 톡 튀며 반짝일 때. 새 파일 없이 룹 적립 반짝 소리를 조금 높여 쓴다
  giftReceive: require("../../../assets/audio/sfx/points.wav")
};

/** 재생 빠르기(1이 원래). 있는 소리를 높고 짧게 바꿔 쓴다. 여기 없는 소리는 1. */
export const SFX_RATES: Partial<Record<SfxId, number>> = {
  npcBump: 1.3,
  npcFlustered: 1.5,
  giftReceive: 1.15
};

/** 같은 소리를 다시 내기까지 기다릴 시간(밀리초). 여기 없는 소리는 바로 다시 낸다. */
export const SFX_COOLDOWN_MS: Partial<Record<SfxId, number>> = {
  npcBubble: 1500,
  furnitureRotate: 80,
  petTap: 700,
  npcBump: 300,
  npcFlustered: 1000,
  giftReceive: 600
};

/** 라룹이 펫 소리를 낸 뒤 이 시간(밀리초) 안에는 말풍선 소리(npcBubble)를 내지 않는다. */
export const NPC_BUBBLE_AFTER_PET_MS = 900;
/** 우정 팡파르가 울리는 시간(밀리초). 이 안에는 룹 적립 소리를 내지 않는다(파일은 4.6초). */
export const FANFARE_QUIET_MS = 4600;

/** 피드백 도착 소리가 끝나기를 기다린 뒤 룹 적립 소리를 낸다(밀리초). */
export const FEEDBACK_POINTS_DELAY_MS = 750;

type AudioModule = typeof import("expo-audio");
type Player = import("expo-audio").AudioPlayer;

let audio: AudioModule | null | undefined;
/** 재생 모듈(expo-audio). 처음 부를 때 불러오고, 못 불러오면 null이다(효과음·말소리가 함께 쓴다). */
export function sfxAudioModule(): AudioModule | null {
  return audioModule();
}
function audioModule(): AudioModule | null {
  if (audio !== undefined) return audio;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    audio = require("expo-audio") as AudioModule;
  } catch (error) {
    console.warn("[sfx] 재생 모듈을 불러오지 못했습니다", error);
    audio = null;
  }
  if (audio) {
    audio.setAudioModeAsync(APP_AUDIO_MODE).catch((error: unknown) => console.warn("[sfx] 오디오 모드를 정하지 못했습니다", error));
  }
  return audio;
}

/** 다른 소리 모듈(npc-voice)이 효과음의 정리·팡파르 시점에 맞춰 부를 함수들. */
interface SfxHooks {
  /** 플레이어를 모두 놓을 때(로비가 닫히거나 테스트 초기화) */
  release?: () => void;
  /** 우정 팡파르를 낼 때(말소리는 멈추고 예약을 거둔다) */
  fanfare?: () => void;
}
const hooks = new Set<SfxHooks>();
/** 정리·팡파르 시점에 부를 함수를 등록한다. 등록을 푸는 함수를 돌려준다. */
export function registerSfxHooks(next: SfxHooks): () => void {
  hooks.add(next);
  return () => {
    hooks.delete(next);
  };
}
/** 팡파르가 울리는 동안인지(FANFARE_QUIET_MS). 말소리는 이때 내지 않는다. */
export function isFanfareQuiet(): boolean {
  return Date.now() - fanfareAt < FANFARE_QUIET_MS;
}
/** 이 효과음을 마지막으로 낸 뒤 흐른 시간(밀리초). 쿨다운이 있는 소리(petTap 등)만 기록한다. 낸 적 없으면 무한대. */
export function msSinceSfx(id: SfxId): number {
  const at = lastPlayedAt.get(id);
  return at === undefined ? Number.POSITIVE_INFINITY : Date.now() - at;
}

const players = new Map<SfxId, Player | null>();
const lastPlayedAt = new Map<SfxId, number>();
let feedbackReadyAt = Number.NEGATIVE_INFINITY;
let fanfareAt = Number.NEGATIVE_INFINITY;
let pendingPoints: ReturnType<typeof setTimeout> | null = null;

/** 효과음 플레이어를 미리 만들어 둔다(소리는 내지 않는다). 처음 낼 때 만들기·준비 지연으로 첫 소리가 늦거나 빠지지 않게 한다(문 두드리기: 마을에 들어설 때). 효과음이 꺼져 있거나 모듈이 없으면 아무것도 하지 않는다. */
export function preloadSfx(id: SfxId): void {
  if (!isSfxEnabled()) return;
  const module = audioModule();
  if (!module || players.has(id)) return;
  try {
    players.set(id, module.createAudioPlayer(SOURCES[id]));
  } catch (error) {
    console.warn("[sfx] 플레이어를 만들지 못했습니다", error);
    players.set(id, null);
  }
}

/**
 * 재생 빠르기를 바꾸며 음높이도 함께 올린다(빠르기만 바꾸고 음높이를 지키면 '퉁'·'뿅'이 가볍게 튀지 않는다).
 * expo-audio의 `playbackRate`는 읽기 전용이라 대입하면 TypeError가 나 소리 전체가 빠진다. 정식 API `setPlaybackRate`를 부르고,
 * 없는 환경이거나 실패하면 빠르기만 건너뛰고 소리는 그대로 낸다.
 */
function applyPlaybackRate(player: Player, rate: number): void {
  try {
    player.shouldCorrectPitch = false;
  } catch {
    // 음높이 보정 끄기를 못 해도 빠르기는 바꾼다
  }
  try {
    if (typeof player.setPlaybackRate === "function") player.setPlaybackRate(rate);
  } catch {
    // 빠르기를 못 바꾸면 기본 빠르기로 낸다
  }
}

/** 효과음 하나를 처음부터 낸다. 쿨다운 안에 다시 부르면 내지 않는다. */
export function playSfx(id: SfxId): void {
  if (!isSfxEnabled()) return;
  if (id === "npcBubble") {
    const petAt = lastPlayedAt.get("petTap");
    if (petAt !== undefined && Date.now() - petAt < NPC_BUBBLE_AFTER_PET_MS) return;
  }
  const cooldown = SFX_COOLDOWN_MS[id];
  if (cooldown) {
    const now = Date.now();
    const last = lastPlayedAt.get(id);
    if (last !== undefined && now - last < cooldown) return;
    lastPlayedAt.set(id, now);
  }
  const module = audioModule();
  if (!module) return;
  let player = players.get(id);
  if (player === undefined) {
    try {
      player = module.createAudioPlayer(SOURCES[id]);
    } catch (error) {
      console.warn("[sfx] 플레이어를 만들지 못했습니다", error);
      player = null;
    }
    players.set(id, player);
  }
  if (!player) return;
  try {
    player.volume = SFX_VOLUME_OVERRIDES[id] ?? SFX_VOLUME;
    const rate = SFX_RATES[id];
    if (rate && rate !== 1) {
      applyPlaybackRate(player, rate);
    }
    Promise.resolve(player.seekTo(0)).catch(() => undefined);
    player.play();
  } catch (error) {
    console.warn("[sfx] 효과음을 틀지 못했습니다", error);
  }
}

/** 플레이어를 모두 놓는다(로비가 닫힐 때). 기다리던 룹 적립 소리도 거둔다. */
export function releaseSfx(): void {
  if (pendingPoints !== null) {
    clearTimeout(pendingPoints);
    pendingPoints = null;
  }
  lastPlayedAt.clear();
  for (const hook of [...hooks]) {
    try {
      hook.release?.();
    } catch (error) {
      console.warn("[sfx] 말소리를 정리하지 못했습니다", error);
    }
  }
  for (const player of players.values()) {
    try {
      player?.remove();
    } catch (error) {
      console.warn("[sfx] 플레이어를 놓지 못했습니다", error);
    }
  }
  players.clear();
}

/** 테스트용: 플레이어와 불러온 모듈을 처음으로 되돌린다. */
export function resetSfxForTest(): void {
  releaseSfx();
  feedbackReadyAt = Number.NEGATIVE_INFINITY;
  fanfareAt = Number.NEGATIVE_INFINITY;
  audio = undefined;
}

/**
 * 구역을 옮길 때 낼 소리. 옷가게 층 사이는 계단(오르기·내리기), 그 밖(방↔마을, 마을↔가게)은 문이다.
 * 문은 어두워질 때 열고 밝아질 때 닫는다. 계단은 어두워질 때 한 번(세 걸음)이다.
 */
export function travelSfx(from: string, to: string): { start: SfxId; end: SfxId | null } {
  if (from === "clothing1" && to === "clothing2") return { start: "stairsUp", end: null };
  if (from === "clothing2" && to === "clothing1") return { start: "stairsDown", end: null };
  return { start: "doorOpen", end: "doorClose" };
}

/** 영작 피드백이 도착했을 때 낸다. 곧이어 룹 적립 소리가 나면 그 소리를 조금 늦춘다(playPointsSfx). */
export function playFeedbackReadySfx(): void {
  if (!isSfxEnabled()) return;
  feedbackReadyAt = Date.now();
  playSfx("feedbackReady");
}

/**
 * 완료 응답의 룹 적립 결과에 적립한 룹이 있으면 룹 적립 소리를 낸다.
 * 피드백 도착 소리를 낸 지 얼마 안 됐으면 그 소리가 끝난 뒤에 낸다(두 소리가 겹쳐 귀에 거슬리지 않게).
 */
export function playPointsSfx(reward: { earned: number } | null | undefined): void {
  if (!reward || reward.earned <= 0) return;
  if (Date.now() - fanfareAt < FANFARE_QUIET_MS) return;
  const wait = feedbackReadyAt + FEEDBACK_POINTS_DELAY_MS - Date.now();
  if (wait <= 0) {
    playSfx("points");
    return;
  }
  if (pendingPoints !== null) return;
  pendingPoints = setTimeout(() => {
    pendingPoints = null;
    playSfx("points");
  }, wait);
}

/**
 * 우정 레벨업·에피소드 완주 축하 때 팡파르를 낸다. 팡파르가 울리는 동안(FANFARE_QUIET_MS)은 룹 적립 소리를 내지 않고,
 * 기다리던 룹 적립 소리도 거둔다(팡파르가 보상 소리를 대신한다). 효과음을 껐으면 아무것도 하지 않는다.
 */
export function playFriendshipFanfareSfx(): void {
  if (!isSfxEnabled()) return;
  if (pendingPoints !== null) {
    clearTimeout(pendingPoints);
    pendingPoints = null;
  }
  fanfareAt = Date.now();
  for (const hook of [...hooks]) {
    try {
      hook.fanfare?.();
    } catch (error) {
      console.warn("[sfx] 말소리를 멈추지 못했습니다", error);
    }
  }
  playSfx("friendshipFanfare");
}
