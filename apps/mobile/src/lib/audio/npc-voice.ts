import { isFanfareQuiet, msSinceSfx, registerSfxHooks, sfxAudioModule, SFX_VOLUME, NPC_BUBBLE_AFTER_PET_MS } from "./sfx";
import { isSfxEnabled, subscribeSoundSettings } from "./sound-settings";

// NPC 여섯(올리버·헤이즐·아서·클로이·레오·셀린)의 어쿠스틱 마림바·칼림바 '톡톡' 대화음(펜타토닉 3~4음, 0.33~0.46초).
// - 말소리 파일 18개(캐릭터 6 × 억양 3: 인사 greet·평서 talk·질문 ask)는 assets/audio/sfx/voice(만든 방법은 sfx/SOURCE.md).
// - 억양은 말풍선 영어 글의 끝 부호로 고른다: 물음표는 ask(끝이 올라감), 느낌표는 greet(통통 튀는 인사·감탄), 그 밖은 talk.
// - 로비 말풍선(playNpcBubbleVoice): 한 번 내고, 1.5초 안에 다시 뜬 말풍선에는 내지 않는다(npcBubble과 같은 쿨다운). 라룹이 펫 소리 직후나 우정 팡파르가 울리는 동안도 건너뛴다.
// - 이웃 대화창(playNpcDialogueVoice): 짧은 대사는 한 구절, 긴 대사는 짧은 간격으로 두 구절을 잇는다. 돌려준 취소 함수(또는 cancelNpcVoice)로 예약한 구절을 거둔다.
// - 플레이어는 처음 낼 때 만들어 다시 쓰고, 동시에 VOICE_MAX_PLAYERS개까지만 둔다(오래 안 쓴 것부터 놓는다). 말소리끼리는 겹치지 않고 새 소리가 앞 소리를 끊는다.
// - 효과음을 끄면(sound-settings) 내지 않고, 켜진 소리도 멈춘다. 로비가 닫히면(releaseSfx) 모두 놓는다. 불러오거나 틀지 못하면 소리만 없다.

export type NpcVoiceId = "oliver" | "hazel" | "arthur" | "chloe" | "leo" | "celine";
export type VoiceVariant = "greet" | "talk" | "ask";
export type VoiceKey = `${NpcVoiceId}-${VoiceVariant}`;

export const NPC_VOICE_IDS: readonly NpcVoiceId[] = ["oliver", "hazel", "arthur", "chloe", "leo", "celine"];
export const VOICE_VARIANTS: readonly VoiceVariant[] = ["greet", "talk", "ask"];

const SOURCES: Record<VoiceKey, number> = {
  "oliver-greet": require("../../../assets/audio/sfx/voice/voice-oliver-greet.wav"),
  "oliver-talk": require("../../../assets/audio/sfx/voice/voice-oliver-talk.wav"),
  "oliver-ask": require("../../../assets/audio/sfx/voice/voice-oliver-ask.wav"),
  "hazel-greet": require("../../../assets/audio/sfx/voice/voice-hazel-greet.wav"),
  "hazel-talk": require("../../../assets/audio/sfx/voice/voice-hazel-talk.wav"),
  "hazel-ask": require("../../../assets/audio/sfx/voice/voice-hazel-ask.wav"),
  "arthur-greet": require("../../../assets/audio/sfx/voice/voice-arthur-greet.wav"),
  "arthur-talk": require("../../../assets/audio/sfx/voice/voice-arthur-talk.wav"),
  "arthur-ask": require("../../../assets/audio/sfx/voice/voice-arthur-ask.wav"),
  "chloe-greet": require("../../../assets/audio/sfx/voice/voice-chloe-greet.wav"),
  "chloe-talk": require("../../../assets/audio/sfx/voice/voice-chloe-talk.wav"),
  "chloe-ask": require("../../../assets/audio/sfx/voice/voice-chloe-ask.wav"),
  "leo-greet": require("../../../assets/audio/sfx/voice/voice-leo-greet.wav"),
  "leo-talk": require("../../../assets/audio/sfx/voice/voice-leo-talk.wav"),
  "leo-ask": require("../../../assets/audio/sfx/voice/voice-leo-ask.wav"),
  "celine-greet": require("../../../assets/audio/sfx/voice/voice-celine-greet.wav"),
  "celine-talk": require("../../../assets/audio/sfx/voice/voice-celine-talk.wav"),
  "celine-ask": require("../../../assets/audio/sfx/voice/voice-celine-ask.wav")
};

/** 말소리 볼륨(효과음과 같다). 파일은 소리가 나는 부분의 RMS -23.5dBFS로 맞춰 두었다. */
export const VOICE_VOLUME = SFX_VOLUME;
/** 같은 말풍선 말소리를 다시 내기까지 기다릴 시간(밀리초). 말풍선 '뽁'(npcBubble)과 같다. */
export const VOICE_BUBBLE_COOLDOWN_MS = 1500;
/** 동시에 들고 있을 말소리 플레이어 수의 상한. */
export const VOICE_MAX_PLAYERS = 4;
/** 대화창에서 두 구절을 이을 때 앞 구절이 끝난 뒤 쉬는 시간(밀리초). */
export const VOICE_PHRASE_GAP_MS = 110;
/** 이 글자 수 이상인 대사는 두 구절로 잇는다. */
export const VOICE_LONG_TEXT_CHARS = 50;

/** 말소리 파일 길이(밀리초). 두 구절을 이을 때 앞 구절이 끝나는 때를 맞추는 데 쓴다(테스트가 실제 파일 길이와 맞는지 본다). */
export const VOICE_DURATION_MS: Record<VoiceKey, number> = {
  "oliver-greet": 428, "oliver-talk": 443, "oliver-ask": 382,
  "hazel-greet": 409, "hazel-talk": 427, "hazel-ask": 380,
  "arthur-greet": 435, "arthur-talk": 443, "arthur-ask": 419,
  "chloe-greet": 353, "chloe-talk": 368, "chloe-ask": 328,
  "leo-greet": 441, "leo-talk": 460, "leo-ask": 408,
  "celine-greet": 434, "celine-talk": 442, "celine-ask": 449
};

type Player = import("expo-audio").AudioPlayer;

/** 구역(로비 영역 이름)의 말소리 주인. 가게 NPC 넷과 올리버·헤이즐 집 안이고, 그 밖(방·마을)은 null이다. */
export function npcVoiceOfArea(area: string): NpcVoiceId | null {
  if (area === "shop") return "arthur";
  if (area === "clothing1" || area === "clothing2") return "chloe";
  if (area === "hairSalon") return "leo";
  if (area === "makeupShop") return "celine";
  if (area === "oliverHouse") return "oliver";
  if (area === "hazelHouse") return "hazel";
  return null;
}

/** 글에서 영어 줄(없으면 전체)을 고른다. 말풍선은 "영어\n한국어" 모양이다. */
function voiceLineOf(text: string): string {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => /[A-Za-z]/.test(line)) ?? lines[0] ?? "";
}

const SENTENCE_PATTERN = /[^.!?…。！？]+[.!?…。！？]+["'”’)\]]*|[^.!?…。！？]+$/g;

/** 글의 문장들(끝 부호 포함, 영어 줄 기준). */
function sentencesOf(text: string): string[] {
  return (voiceLineOf(text).match(SENTENCE_PATTERN) ?? []).map((sentence) => sentence.trim()).filter(Boolean);
}

/** 글(또는 문장)의 끝 부호로 억양을 고른다: ?는 ask, !는 greet, 그 밖은 talk. */
export function voiceVariantOf(text: string): VoiceVariant {
  const end = voiceLineOf(text).replace(/["'”’)\]\s]+$/, "").slice(-1);
  if (end === "?" || end === "？") return "ask";
  if (end === "!" || end === "！") return "greet";
  return "talk";
}

/** 이 NPC가 이 글을 말할 때 쓰는 파일 이름(예: "oliver-ask"). 말풍선 한 번에 내는 소리다. */
export function voiceKeyOf(npc: NpcVoiceId, text: string): VoiceKey {
  return `${npc}-${voiceVariantOf(text)}`;
}

/** 지금 켜져 있는 말소리의 파일 이름(없으면 null). 테스트·확인용. */
export function activeNpcVoice(): VoiceKey | null {
  return active?.key ?? null;
}

/** 대사를 말소리 구절 하나 또는 둘로 나눈다(구절마다 억양). 짧은 대사는 하나, 긴 대사는 둘이다. */
export function voicePhrasePlan(text: string): VoiceVariant[] {
  const line = voiceLineOf(text);
  if (!line) return [];
  const sentences = sentencesOf(text);
  const last = voiceVariantOf(sentences[sentences.length - 1] ?? line);
  if (line.length < VOICE_LONG_TEXT_CHARS) return [last];
  // 문장이 둘 이상이면 첫 문장과 끝 문장의 억양으로, 긴 한 문장이면 평서로 이어 끝 억양으로 맺는다
  const first = sentences.length >= 2 ? voiceVariantOf(sentences[0]) : "talk";
  return [first, last];
}

const players = new Map<VoiceKey, Player>();
let active: { key: VoiceKey; player: Player } | null = null;
let lastBubbleAt = Number.NEGATIVE_INFINITY;
let pending: ReturnType<typeof setTimeout> | null = null;
let token = 0;
let unsubscribe: (() => void) | null = null;

/** 켜진 말소리를 멈춘다(플레이어는 남겨 다시 쓴다). */
function stopActive(): void {
  const current = active;
  active = null;
  if (!current) return;
  try {
    current.player.pause();
  } catch (error) {
    console.warn("[voice] 말소리를 멈추지 못했습니다", error);
  }
}

function clearPending(): void {
  token += 1;
  if (pending !== null) {
    clearTimeout(pending);
    pending = null;
  }
}

/** 예약한 구절을 거두고 켜진 말소리를 멈춘다(화면을 떠나거나 대화창을 닫거나 팡파르가 울 때). */
export function cancelNpcVoice(): void {
  clearPending();
  stopActive();
}

function releaseVoices(): void {
  cancelNpcVoice();
  lastBubbleAt = Number.NEGATIVE_INFINITY;
  for (const player of players.values()) {
    try {
      player.remove();
    } catch (error) {
      console.warn("[voice] 플레이어를 놓지 못했습니다", error);
    }
  }
  players.clear();
  unsubscribe?.();
  unsubscribe = null;
}

// 효과음의 정리(로비가 닫힘)·팡파르 시점에 맞춘다
registerSfxHooks({ release: releaseVoices, fanfare: cancelNpcVoice });

/** 말소리 구절 하나를 처음부터 낸다. 낼 수 없으면 false(효과음 꺼짐·모듈 없음·플레이어 실패). */
function startPhrase(key: VoiceKey): boolean {
  if (!isSfxEnabled()) return false;
  const module = sfxAudioModule();
  if (!module) return false;
  // 효과음을 끄면 켜진 말소리도 멈춘다(처음 낼 때 한 번 구독한다)
  unsubscribe ??= subscribeSoundSettings(() => {
    if (!isSfxEnabled()) cancelNpcVoice();
  });
  stopActive();
  let player = players.get(key);
  if (player) {
    // 가장 최근에 쓴 것으로 옮긴다
    players.delete(key);
    players.set(key, player);
  } else {
    try {
      player = module.createAudioPlayer(SOURCES[key]);
    } catch (error) {
      console.warn("[voice] 플레이어를 만들지 못했습니다", error);
      return false;
    }
    players.set(key, player);
    // 상한을 넘으면 오래 안 쓴 것부터 놓는다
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
  }
  try {
    player.volume = VOICE_VOLUME;
    Promise.resolve(player.seekTo(0)).catch(() => undefined);
    player.play();
    active = { key, player };
    return true;
  } catch (error) {
    console.warn("[voice] 말소리를 틀지 못했습니다", error);
    return false;
  }
}

/**
 * 로비 말풍선이 뜰 때 그 NPC의 말소리를 낸다(억양은 글 끝 부호로). 낸 말소리가 있으면 true.
 * 1.5초 안의 다시 뜬 말풍선, 라룹이 펫 소리 직후, 우정 팡파르가 울리는 동안은 내지 않는다(false).
 */
export function playNpcBubbleVoice(npc: NpcVoiceId, text: string): boolean {
  if (!isSfxEnabled()) return false;
  if (msSinceSfx("petTap") < NPC_BUBBLE_AFTER_PET_MS) return false;
  if (isFanfareQuiet()) return false;
  const now = Date.now();
  if (now - lastBubbleAt < VOICE_BUBBLE_COOLDOWN_MS) return false;
  clearPending();
  const played = startPhrase(voiceKeyOf(npc, text));
  if (played) lastBubbleAt = now;
  return played;
}

/**
 * 이웃 대화창에 새 대사가 보일 때 그 NPC의 말소리를 낸다. 짧은 대사는 한 구절, 긴 대사는 앞 구절이 끝난 뒤 짧은 간격(VOICE_PHRASE_GAP_MS)으로 두 구절을 잇는다.
 * 앞서 예약한 구절은 먼저 거둔다. 우정 팡파르가 울리는 동안은 내지 않는다. 돌려준 함수를 부르면 남은 구절을 거두고 켜진 말소리를 멈춘다.
 */
export function playNpcDialogueVoice(npc: NpcVoiceId, text: string): () => void {
  cancelNpcVoice();
  const plan = voicePhrasePlan(text);
  if (plan.length === 0 || isFanfareQuiet() || !isSfxEnabled()) return cancelNpcVoice;
  const mine = token;
  const step = (index: number) => {
    if (mine !== token) return;
    const key: VoiceKey = `${npc}-${plan[index]}`;
    if (isFanfareQuiet() || !startPhrase(key)) return;
    if (index + 1 >= plan.length) return;
    pending = setTimeout(() => {
      pending = null;
      step(index + 1);
    }, VOICE_DURATION_MS[key] + VOICE_PHRASE_GAP_MS);
  };
  step(0);
  return () => {
    // 내가 시작한 소리일 때만 거둔다(그 뒤 다른 말소리가 시작했다면 건드리지 않는다)
    if (mine === token) cancelNpcVoice();
  };
}

/** 테스트용: 플레이어·예약·쿨다운을 처음으로 되돌린다. */
export function resetNpcVoiceForTest(): void {
  releaseVoices();
}
