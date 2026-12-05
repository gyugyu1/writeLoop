import { isFanfareQuiet, msSinceSfx, registerSfxHooks, sfxAudioModule, SFX_VOLUME, NPC_BUBBLE_AFTER_PET_MS } from "./sfx";
import { isSfxEnabled, subscribeSoundSettings } from "./sound-settings";
import { NEIGHBOR_HOUSES, isNeighborHouse } from "../lobby3d/neighbor-house";

// NPC 아홉(올리버·헤이즐·마일로·루나·카일·아서·클로이·레오·셀린)의 '다다다다' 한 글자 블립(35~55ms 건조한 타격음).
// - 블립 파일 36개(캐릭터 9 × 1·2·3·hi)는 assets/audio/sfx/voice(만든 방법은 sfx/SOURCE.md). 1·2·3은 말투 피치 변주, hi는 ?·! 앞에서 올라가는 강조 블립이다.
// - 말풍선·대화창 글이 한 글자씩 찍힐 때마다 playNpcCharBlip를 부른다. 공백·줄바꿈·문장부호(. , ; :)는 소리를 내지 않고, 글자마다 BLIP_MIN_INTERVAL_MS 이상 간격을 둔다.
//   소리 나는 글자는 1→2→3 순서로 돈다(? ! 앞 글자와 ? ! 자리는 hi).
// - 플레이어는 지금 말하는 NPC의 네 블립만(최대 VOICE_MAX_PLAYERS개) 처음 낼 때 만들어 돌려 쓴다. 다른 NPC가 말하면 앞 NPC의 것은 놓는다.
// - 효과음을 끄면(sound-settings) 내지 않고 켜진 소리도 멈춘다. 우정 팡파르가 울리는 동안과 라룹이 펫 소리 직후는 내지 않는다.
//   로비가 닫히면(releaseSfx) 모두 놓고, 화면을 떠나거나 대화창을 닫으면 cancelNpcVoice로 멈춘다. 불러오거나 틀지 못하면 소리만 없다.

export type NpcVoiceId = "oliver" | "hazel" | "milo" | "luna" | "kyle" | "arthur" | "chloe" | "leo" | "celine";
export type BlipVariant = "1" | "2" | "3" | "hi";
export type BlipKey = `${NpcVoiceId}-${BlipVariant}`;

export const NPC_VOICE_IDS: readonly NpcVoiceId[] = ["oliver", "hazel", "milo", "luna", "kyle", "arthur", "chloe", "leo", "celine"];
export const BLIP_VARIANTS: readonly BlipVariant[] = ["1", "2", "3", "hi"];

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
  "celine-hi": require("../../../assets/audio/sfx/voice/blip-celine-hi.wav")
};

/** 블립 볼륨(효과음과 같다). 파일은 소리가 나는 부분의 RMS -23.5dBFS로 맞춰 두었다. */
export const VOICE_VOLUME = SFX_VOLUME;
/** 글자 블립 사이 최소 간격(밀리초). 이보다 빨리 찍히는 글자는 소리를 건너뛴다(타자가 빨라도 '다다다다'가 뭉개지지 않게). */
export const BLIP_MIN_INTERVAL_MS = 50;
/** 동시에 들고 있을 블립 플레이어 수의 상한(말하는 NPC의 1·2·3·hi). */
export const VOICE_MAX_PLAYERS = 4;
/** 순환하는 일반 블립 순서. */
export const BLIP_CYCLE: readonly BlipVariant[] = ["1", "2", "3"];

type Player = import("expo-audio").AudioPlayer;

/** 구역(로비 영역 이름)의 말소리 주인. 가게 NPC 넷과 이웃 주민 다섯의 집 안이고, 그 밖(방·마을)은 null이다. */
export function npcVoiceOfArea(area: string): NpcVoiceId | null {
  if (area === "shop") return "arthur";
  if (area === "clothing1" || area === "clothing2") return "chloe";
  if (area === "hairSalon") return "leo";
  if (area === "makeupShop") return "celine";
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
let poolNpc: NpcVoiceId | null = null;
let lastPlayer: Player | null = null;
let lastBlipAt = Number.NEGATIVE_INFINITY;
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
 * 글자 하나가 찍힐 때 그 NPC의 블립을 낸다. 낸 블립이 있으면 true.
 * 공백·줄바꿈·문장부호(. , ; :)는 내지 않는다. 직전 블립과 BLIP_MIN_INTERVAL_MS 안이면 건너뛴다.
 * 일반 글자는 1→2→3 순서로 돌고, isEmphasized(? ! 앞 글자·? ! 자리)는 hi를 낸다(순환은 그대로 이어진다).
 * 효과음이 꺼져 있거나 우정 팡파르가 울리는 동안·라룹이 펫 소리 직후에도 내지 않는다.
 */
export function playNpcCharBlip(npc: NpcVoiceId, char: string, isEmphasized = false): boolean {
  if (isSilentChar(char)) return false;
  if (!isSfxEnabled()) return false;
  if (msSinceSfx("petTap") < NPC_BUBBLE_AFTER_PET_MS) return false;
  if (isFanfareQuiet()) return false;
  const now = Date.now();
  if (now - lastBlipAt < BLIP_MIN_INTERVAL_MS) return false;
  const module = sfxAudioModule();
  if (!module) return false;
  // 효과음을 끄면 켜진 소리도 멈춘다(처음 낼 때 한 번 구독한다)
  unsubscribe ??= subscribeSoundSettings(() => {
    if (!isSfxEnabled()) cancelNpcVoice();
  });
  const variant: BlipVariant = isEmphasized ? "hi" : BLIP_CYCLE[cycle % BLIP_CYCLE.length];
  const player = playerFor(npc, `${npc}-${variant}`, module);
  if (!player) return false;
  try {
    player.volume = VOICE_VOLUME;
    Promise.resolve(player.seekTo(0)).catch(() => undefined);
    player.play();
  } catch (error) {
    console.warn("[voice] 블립을 틀지 못했습니다", error);
    return false;
  }
  lastPlayer = player;
  lastBlipAt = now;
  if (!isEmphasized) cycle += 1;
  return true;
}

/** 테스트용: 플레이어·순환·간격을 처음으로 되돌린다. */
export function resetNpcVoiceForTest(): void {
  releaseVoices();
}
