import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import type { ShopNpcId } from "@/lib/lobby3d/shop-chatter";

// 동물의 숲처럼 화면 아래에 뜨는 NPC 대화창의 이름표(이름·역할)와 이름표 색.
// 이름표 색은 NPC마다 다르게 두고, 흰 굵은 글자가 작은 글자 대비(4.5:1)를 넘도록 짙게 고른다.

export type DialogueNpcId = NeighborId | ShopNpcId;

/**
 * 대화창이 보낸 NPC의 3D 반응(Talk·Surprised). 마을 이웃 주민과 상점 NPC(아서·클로이·레오·셀린·브루노) 모두 받는다.
 * sequence가 바뀔 때마다 그 NPC가 한 번 한다.
 */
export type NpcReaction = { npcId: DialogueNpcId; clip: "Talk" | "Surprised"; sequence: number };

/** 아래 대화창에서 말하는 쪽: NPC 아홉과 라룹이 펫(라룹이를 직접 눌러 건 대화). */
export type DialogueSpeakerId = DialogueNpcId | "laroop";

/**
 * 라룹이 이름표 색: 라룹이 주황(accent #E36A00)을 짙게 눌러 흰 굵은 글자(15px)가 작은 글자 대비 4.5:1을 넘게 한다
 * (#E36A00·#D97706 위 흰 글자는 약 3.2~3.3:1이라 모자란다. 이 색은 약 4.9:1).
 */
export const LAROOP_DIALOGUE_COLOR = "#B85200";
export const LAROOP_DIALOGUE_TITLE = "라룹이";

/** 말하는 쪽의 이름표 색 */
export function dialogueTagColor(speaker: DialogueSpeakerId): string {
  return speaker === "laroop" ? LAROOP_DIALOGUE_COLOR : NPC_DIALOGUE_COLORS[speaker];
}

export const NPC_DIALOGUE_COLORS: Record<DialogueNpcId, string> = {
  /** 구름 우체부: 하늘색을 짙게 */
  oliver: "#2D6AA8",
  /** 버섯 온실 원예가: 이끼 초록 */
  hazel: "#3E7432",
  /** 빵 굽는 먹보 이웃: 구운 테라코타(흰 글자 대비 약 6.0:1) */
  milo: "#A84324",
  /** 별과 음악을 좋아하는 이웃: 한밤 남색(약 8.1:1) */
  luna: "#3B4C8A",
  /** 캠핑과 여행을 즐기는 이웃: 숲 청록(약 6.3:1) */
  kyle: "#1F6B5C",
  /** 가구점: 나무 갈색 */
  arthur: "#8A4A1E",
  /** 옷집: 장미 분홍 */
  chloe: "#B23D6C",
  /** 미용실: 보라 */
  leo: "#6448AE",
  /** 메이크업 숍: 산호 빨강 */
  celine: "#B0384F",
  /** 인테리어 공방: 원목 캐러멜 갈색(흰 글자 대비 약 6.1:1, 2026-12-06 확정 #8A4F1D) */
  bruno: "#8A4F1D"
};

/** 이름표 글: 캐릭터 이름만(직업은 적지 않는다). 이웃은 서버 응답(npcName)이 오기 전 이 글을 쓴다. */
export const NPC_DIALOGUE_TITLES: Record<DialogueNpcId, string> = {
  oliver: "올리버",
  hazel: "헤이즐",
  milo: "마일로",
  luna: "루나",
  kyle: "카일",
  arthur: "아서",
  chloe: "클로이",
  leo: "레오",
  celine: "셀린",
  bruno: "브루노"
};
