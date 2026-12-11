import { isFanfareQuiet, msSinceSfx, registerSfxHooks, sfxAudioModule, SFX_VOLUME, NPC_BUBBLE_AFTER_PET_MS } from "./sfx";
import { isSfxEnabled, subscribeSoundSettings } from "./sound-settings";
import { NEIGHBOR_HOUSES, isNeighborHouse } from "../lobby3d/neighbor-house";

// NPC 열(올리버·헤이즐·마일로·루나·카일·아서·클로이·레오·셀린·브루노)과 라룹이 펫의 '다다다다' 한 글자 블립(소리 57~70ms + 무음 꼬리, 파일 전체 175ms).
// - 블립 파일 44개(캐릭터 11 × 1·2·3·hi)는 assets/audio/sfx/voice(만든 방법은 sfx/SOURCE.md).
//   브루노(인테리어 공방)는 2026-12-06부터 아서 블립을 빌려 썼고, 2026-12-11부터 아서보다 한 음 낮은 자기 블립(보보보보)을 쓴다. 1·2·3은 말투 피치 변주, hi는 ?·! 앞에서 올라가는 강조 블립이다.
//   뒤의 무음 꼬리는 안드로이드 ExoPlayer가 끝 근처의 아주 짧은 소리를 씹지 않게 하는 안전 꼬리다(소리가 끝나도 곧 다시 감아 틀 수 있다).
//   2026-12-06부터 소리는 1.0~3.5kHz 중·고중역 배음(모음 포먼트)과 5ms 자음 타격으로 글자 윤곽이 또렷하고, 활성 RMS -10dBFS·피크 -1.2dBFS로 크다(전에는 -14.5 / -3.5).
// - 말풍선·대화창 글이 한 글자씩 찍힐 때마다 playNpcCharBlip를 부른다. 공백·줄바꿈·문장부호(. , ; :)는 소리를 내지 않고, 글자마다 BLIP_MIN_INTERVAL_MS 이상 간격을 둔다.
//   소리 나는 글자는 1→2→3 순서로 돈다(? ! 앞 글자와 ? ! 자리는 hi).
// - 플레이어는 지금 말하는 NPC의 네 블립만(최대 VOICE_MAX_PLAYERS개) 돌려 쓴다. 대화창이 열리거나 구역에 들어설 때 preloadNpcVoice로 미리 만들어
//   첫 글자부터 지연 없이 울리게 한다(없으면 처음 낼 때 만든다). 다른 NPC가 말하면 앞 NPC의 것은 놓는다.
// - 막 만든 플레이어는 이미 맨 앞이라 되감지 않고 바로 play()한다. 한 번 쓴 플레이어는 seekTo(0)으로 되감은 뒤 play()한다
//   (expo-audio Android: seekTo는 메인 큐 비동기, play는 메인에서 playWhenReady를 켜서 순서가 바뀌어도 되감긴 뒤부터 소리가 난다).
//   같은 플레이어를 소리가 아직 나는 중(VOICE_ACTIVE_MS 안)에 되감으면 앞 음절이 끊겨 씹히므로, 1·2·3 순환은 되감기까지 96ms 이상 두고(32ms 간격 × 세 플레이어),
//   바로 이어지는 hi("y?"처럼 ? 앞 글자와 ? 자리)는 둘째를 일반 순환 블립으로 낮춰 앞 hi 음절이 끝까지 울리게 한다.
// - 효과음을 끄면(sound-settings) 내지 않고 켜진 소리도 멈춘다. 우정 팡파르가 울리는 동안과 라룹이 펫을 누른 직후(라룹이 대화 블립은 제외)는 내지 않는다.
//   로비가 닫히면(releaseSfx) 모두 놓고, 화면을 떠나거나 대화창을 닫으면 cancelNpcVoice로 멈춘다. 불러오거나 틀지 못하면 소리만 없다.

export type NpcVoiceId = "oliver" | "hazel" | "milo" | "luna" | "kyle" | "arthur" | "chloe" | "leo" | "celine" | "bruno" | "laroop";
export type BlipVariant = "1" | "2" | "3" | "hi";
export type BlipKey = `${NpcVoiceId}-${BlipVariant}`;

export const NPC_VOICE_IDS: readonly NpcVoiceId[] = ["oliver", "hazel", "milo", "luna", "kyle", "arthur", "chloe", "leo", "celine", "bruno", "laroop"];
export const BLIP_VARIANTS: readonly BlipVariant[] = ["1", "2", "3", "hi"];

/** 말소리(블립)가 있는 쪽. 이제 모든 NPC가 자기 블립을 가져서 NpcVoiceId와 같다(브루노가 아서 블립을 빌리던 때의 이름을 남겨 둔다). */
export type NpcSpeakerVoice = NpcVoiceId;

/** 이 id가 블립이 있는 말소리 주인인지(부딪힌 NPC·대화 상대 id를 확인할 때). */
export function isNpcVoiceId(id: string): id is NpcVoiceId {
  return (NPC_VOICE_IDS as readonly string[]).includes(id);
}

const SOURCES: Record<BlipKey, number> = {
  "oliver-1": require("../../../assets/audio/sfx/voice/blip-oliver-1.wav"),
  "oliver-2": require("../../../assets/audio/sfx/voice/blip-oliver-2.wav"),
  "oliver-3": require("../../../assets/audio/sfx/voice/blip-oliver-3.wav"),
  "oliver-hi": require("../../../assets/audio/sfx/voice/blip-oliver-hi.wav"),
  "hazel-1": require("../../../assets/audio/sfx/voice/blip-hazel-1.wav"),
  "hazel-2": require("../../../assets/audio/sfx/voice/blip-hazel-2.wav"),
  "hazel-3": require("../../../assets/audio/sfx/voice/blip-hazel-3.wav"),
  "hazel-hi": require("../../../assets/audio/sfx/voice/blip-hazel-hi.wav"),
  "milo-1": require("../../../assets/audio/sfx/voice/blip-milo-1.wav"),
  "milo-2": require("../../../assets/audio/sfx/voice/blip-milo-2.wav"),
  "milo-3": require("../../../assets/audio/sfx/voice/blip-milo-3.wav"),
  "milo-hi": require("../../../assets/audio/sfx/voice/blip-milo-hi.wav"),
  "luna-1": require("../../../assets/audio/sfx/voice/blip-luna-1.wav"),
  "luna-2": require("../../../assets/audio/sfx/voice/blip-luna-2.wav"),
  "luna-3": require("../../../assets/audio/sfx/voice/blip-luna-3.wav"),
  "luna-hi": require("../../../assets/audio/sfx/voice/blip-luna-hi.wav"),
  "kyle-1": require("../../../assets/audio/sfx/voice/blip-kyle-1.wav"),
  "kyle-2": require("../../../assets/audio/sfx/voice/blip-kyle-2.wav"),
  "kyle-3": require("../../../assets/audio/sfx/voice/blip-kyle-3.wav"),
  "kyle-hi": require("../../../assets/audio/sfx/voice/blip-kyle-hi.wav"),
  "arthur-1": require("../../../assets/audio/sfx/voice/blip-arthur-1.wav"),
  "arthur-2": require("../../../assets/audio/sfx/voice/blip-arthur-2.wav"),
  "arthur-3": require("../../../assets/audio/sfx/voice/blip-arthur-3.wav"),
  "arthur-hi": require("../../../assets/audio/sfx/voice/blip-arthur-hi.wav"),
  "chloe-1": require("../../../assets/audio/sfx/voice/blip-chloe-1.wav"),
  "chloe-2": require("../../../assets/audio/sfx/voice/blip-chloe-2.wav"),
  "chloe-3": require("../../../assets/audio/sfx/voice/blip-chloe-3.wav"),
  "chloe-hi": require("../../../assets/audio/sfx/voice/blip-chloe-hi.wav"),
  "leo-1": require("../../../assets/audio/sfx/voice/blip-leo-1.wav"),
  "leo-2": require("../../../assets/audio/sfx/voice/blip-leo-2.wav"),
  "leo-3": require("../../../assets/audio/sfx/voice/blip-leo-3.wav"),
  "leo-hi": require("../../../assets/audio/sfx/voice/blip-leo-hi.wav"),
  "celine-1": require("../../../assets/audio/sfx/voice/blip-celine-1.wav"),
  "celine-2": require("../../../assets/audio/sfx/voice/blip-celine-2.wav"),
  "celine-3": require("../../../assets/audio/sfx/voice/blip-celine-3.wav"),
  "celine-hi": require("../../../assets/audio/sfx/voice/blip-celine-hi.wav"),
  "bruno-1": require("../../../assets/audio/sfx/voice/blip-bruno-1.wav"),
  "bruno-2": require("../../../assets/audio/sfx/voice/blip-bruno-2.wav"),
  "bruno-3": require("../../../assets/audio/sfx/voice/blip-bruno-3.wav"),
  "bruno-hi": require("../../../assets/audio/sfx/voice/blip-bruno-hi.wav"),
  "laroop-1": require("../../../assets/audio/sfx/voice/blip-laroop-1.wav"),
  "laroop-2": require("../../../assets/audio/sfx/voice/blip-laroop-2.wav"),
  "laroop-3": require("../../../assets/audio/sfx/voice/blip-laroop-3.wav"),
  "laroop-hi": require("../../../assets/audio/sfx/voice/blip-laroop-hi.wav")
};

/** 블립 볼륨. 파일이 소리 나는 부분의 RMS -10dBFS·피크 -1.2dBFS로 이미 크게 만들어져 있어, 폰 스피커 + BGM(-20 LUFS) 위에서 또렷하게 들리도록 효과음(0.7)보다 높여 최대(1.0)로 튼다. */
export const VOICE_VOLUME = 1;
/** 글자 블립 사이 최소 간격(밀리초). 말풍선(32ms)·대화창(40ms) 타자 속도에서 거의 모든 글자마다 울리고, 그보다 빠르게 찍히는 글자만 건너뛴다. */
export const BLIP_MIN_INTERVAL_MS = 32;
/** 한 블립 파일의 소리가 나는 구간 상한(밀리초, 가장 긴 hi가 약 70ms). 같은 플레이어를 이 시간 안에 다시 되감지 않는다. */
export const VOICE_ACTIVE_MS = 75;
/** 동시에 들고 있을 블립 플레이어 수의 상한(말하는 NPC의 1·2·3·hi). */
export const VOICE_MAX_PLAYERS = 4;
/** 순환하는 일반 블립 순서. */
export const BLIP_CYCLE: readonly BlipVariant[] = ["1", "2", "3"];

type Player = import("expo-audio").AudioPlayer;

/** 구역(로비 영역 이름)의 말소리 주인. 가게 NPC 다섯과 이웃 주민 다섯의 집 안이고, 그 밖(방·마을)은 null이다. */
export function npcVoiceOfArea(area: string): NpcVoiceId | null {
  if (area === "shop") return "arthur";
  if (area === "clothing1" || area === "clothing2") return "chloe";
  if (area === "hairSalon") return "leo";
  if (area === "makeupShop") return "celine";
  if (area === "interiorShop") return "bruno";
  if (isNeighborHouse(area)) return NEIGHBOR_HOUSES[area].id;
  return null;
}

/** 소리를 내지 않는 글자: 공백·줄바꿈, 문장부호(. , ; :), 따옴표·괄호·줄임표·줄표. */
const SILENT_CHAR = /^[\s.,;:…"'“”‘’()[\]{}\-–—]$/u;
const CLOSERS = /["'”’)\]]/u;

/** 이 글자는 블립을 내지 않는다. */
export function isSilentChar(char: string): boolean {
  return char === "" || SILENT_CHAR.test(char);
}

/**
 * 글(text)의 index번째 글자(글자 단위)가 강조 블립(hi) 자리인지: ? ! 자신이거나, 바로 뒤(닫는 따옴표·괄호 건너뜀)에 ? ! 가 오는 글자.
 * 예: "Really?"의 y와 ?, "Hi!"의 i와 !.
 */
export function isEmphasizedChar(text: string, index: number): boolean {
  const chars = Array.from(text);
  const ch = chars[index];
  if (!ch) return false;
  if (ch === "?" || ch === "!" || ch === "？" || ch === "！") return true;
  if (isSilentChar(ch)) return false;
  let next = index + 1;
  while (next < chars.length && CLOSERS.test(chars[next])) next += 1;
  const after = chars[next];
  return after === "?" || after === "!" || after === "？" || after === "！";
}

/** 지금 들고 있는 플레이어의 블립 이름들(사용 순서). 테스트·확인용. */
export function heldBlipKeys(): BlipKey[] {
  return [...players.keys()];
}

const players = new Map<BlipKey, Player>();
/** 만든 뒤 아직 한 번도 틀지 않은 플레이어(맨 앞이라 되감지 않고 바로 튼다). */
const fresh = new WeakSet<Player>();
let poolNpc: NpcVoiceId | null = null;
let lastPlayer: Player | null = null;
let lastBlipAt = Number.NEGATIVE_INFINITY;
/** 강조(hi) 블립을 마지막으로 낸 때. 소리가 나는 중에 hi를 다시 되감지 않으려는 기억이다. */
let lastHiAt = Number.NEGATIVE_INFINITY;
let cycle = 0;
let unsubscribe: (() => void) | null = null;

/** 켜진 블립을 멈춘다(플레이어는 남겨 다시 쓴다). */
function stopLast(): void {
  const current = lastPlayer;
  lastPlayer = null;
  if (!current) return;
  try {
    current.pause();
  } catch (error) {
    console.warn("[voice] 블립을 멈추지 못했습니다", error);
  }
}

/** 켜진 소리를 멈추고 블립 순서·간격 기억을 처음으로 되돌린다(화면을 떠나거나 대화창을 닫거나 글이 바뀌거나 팡파르가 울 때). */
export function cancelNpcVoice(): void {
  stopLast();
  lastBlipAt = Number.NEGATIVE_INFINITY;
  lastHiAt = Number.NEGATIVE_INFINITY;
  cycle = 0;
}

function releasePool(): void {
  stopLast();
  for (const player of players.values()) {
    try {
      player.remove();
    } catch (error) {
      console.warn("[voice] 플레이어를 놓지 못했습니다", error);
    }
  }
  players.clear();
  poolNpc = null;
}

function releaseVoices(): void {
  cancelNpcVoice();
  releasePool();
  unsubscribe?.();
  unsubscribe = null;
}

// 효과음의 정리(로비가 닫힘)·팡파르 시점에 맞춘다
registerSfxHooks({ release: releaseVoices, fanfare: cancelNpcVoice });

/** 플레이어를 돌려준다(없으면 만든다). 이 NPC가 아닌 앞 NPC의 플레이어는 먼저 놓는다. 만들지 못하면 null. */
function playerFor(npc: NpcVoiceId, key: BlipKey, module: NonNullable<ReturnType<typeof sfxAudioModule>>): Player | null {
  if (poolNpc !== null && poolNpc !== npc) releasePool();
  poolNpc = npc;
  const held = players.get(key);
  if (held) return held;
  try {
    const player = module.createAudioPlayer(SOURCES[key]);
    fresh.add(player);
    players.set(key, player);
    // 상한을 넘으면(방어) 오래 안 쓴 것부터 놓는다
    for (const [oldKey, old] of players) {
      if (players.size <= VOICE_MAX_PLAYERS) break;
      if (oldKey === key) continue;
      players.delete(oldKey);
      try {
        old.remove();
      } catch (error) {
        console.warn("[voice] 플레이어를 놓지 못했습니다", error);
      }
    }
    return player;
  } catch (error) {
    console.warn("[voice] 플레이어를 만들지 못했습니다", error);
    return null;
  }
}

/**
 * 이 NPC의 블립 플레이어(1·2·3·hi)를 미리 만들어 둔다(대화창이 열리거나 구역에 들어설 때). 첫 글자부터 만들기·준비 지연 없이 울린다.
 * 효과음이 꺼져 있거나 재생 모듈이 없거나 만들지 못하면 false(소리만 없고, 처음 낼 때 다시 만든다). 네 플레이어가 모두 준비돼 있으면 true.
 */
export function preloadNpcVoice(npc: NpcSpeakerVoice): boolean {
  if (!isSfxEnabled()) return false;
  const module = sfxAudioModule();
  if (!module) return false;
  for (const variant of BLIP_VARIANTS) {
    const key: BlipKey = `${npc}-${variant}`;
    if (!playerFor(npc, key, module)) return false;
  }
  return true;
}

/**
 * 글자 하나가 찍힐 때 그 NPC의 블립을 낸다. 낸 블립이 있으면 true.
 * 공백·줄바꿈·문장부호(. , ; :)는 내지 않는다. 직전 블립과 BLIP_MIN_INTERVAL_MS 안이면 건너뛴다.
 * 일반 글자는 1→2→3 순서로 돌고, isEmphasized(? ! 앞 글자·? ! 자리)는 hi를 낸다(순환은 그대로 이어진다).
 * 효과음이 꺼져 있거나 우정 팡파르가 울리는 동안에는 내지 않고, 라룹이 펫을 누른 직후(NPC_BUBBLE_AFTER_PET_MS)에는 라룹이가 아닌 NPC의 블립을 내지 않는다
 * (라룹이 대화창이 열린 뒤 라룹이 대사 블립은 펫 소리에 막히지 않는다).
 */
export function playNpcCharBlip(npc: NpcSpeakerVoice, char: string, isEmphasized = false): boolean {
  if (isSilentChar(char)) return false;
  if (!isSfxEnabled()) return false;
  if (npc !== "laroop" && msSinceSfx("petTap") < NPC_BUBBLE_AFTER_PET_MS) return false;
  if (isFanfareQuiet()) return false;
  const now = Date.now();
  if (now - lastBlipAt < BLIP_MIN_INTERVAL_MS) return false;
  const module = sfxAudioModule();
  if (!module) return false;
  // 효과음을 끄면 켜진 소리도 멈춘다(처음 낼 때 한 번 구독한다)
  unsubscribe ??= subscribeSoundSettings(() => {
    if (!isSfxEnabled()) cancelNpcVoice();
  });
  // hi가 이어질 때("y?"): 앞 hi 음절이 아직 나는 중이면 되감지 않고 일반 순환 블립으로 낮춘다(앞 음절이 끊기지 않게)
  const emphasized = isEmphasized && now - lastHiAt >= VOICE_ACTIVE_MS;
  const variant: BlipVariant = emphasized ? "hi" : BLIP_CYCLE[cycle % BLIP_CYCLE.length];
  const player = playerFor(npc, `${npc}-${variant}`, module);
  if (!player) return false;
  try {
    player.volume = VOICE_VOLUME;
    if (!fresh.delete(player)) Promise.resolve(player.seekTo(0)).catch(() => undefined);
    player.play();
  } catch (error) {
    console.warn("[voice] 블립을 틀지 못했습니다", error);
    return false;
  }
  lastPlayer = player;
  lastBlipAt = now;
  if (emphasized) lastHiAt = now;
  else cycle += 1;
  return true;
}

/** 테스트용: 플레이어·순환·간격을 처음으로 되돌린다. */
export function resetNpcVoiceForTest(): void {
  releaseVoices();
}
