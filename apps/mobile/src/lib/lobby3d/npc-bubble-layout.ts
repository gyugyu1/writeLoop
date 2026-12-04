// 계산대·점원 앞 NPC 말풍선(아서·클로이·레오·셀린)과 라룹이의 장소 말풍선("계산하기" 등)이 함께 떠도 겹치지 않게 하는 자리 계산.
// 화면 자리(애니메이션 값)는 프레임마다 바뀌어 그리는 쪽에서 알 수 없으므로, 장소 말풍선이 보이는 동안에는 NPC 말풍선을
// 재어 둔 장소 말풍선 높이 + 여백만큼 위로 올려 항상 장소 말풍선 위에 둔다.

/** NPC 말풍선 꼬리 끝이 이름표 위 끝에 닿도록 두는 간격 */
export const NPC_BUBBLE_TAIL_GAP = 34;
/** 이름 칩이 말풍선 위 테두리 밖으로 튀어나오는 높이(말풍선 위에 비워 두는 칸). 잰 말풍선 높이에 들어가 화면 위 안전 영역 계산에 쓰인다. */
export const NPC_NAME_CHIP_OVERHANG = 14;
/** 장소 말풍선과 그 위로 올린 NPC 말풍선 사이 여백 */
export const NPC_BUBBLE_STACK_GAP = 8;

/** 장소 말풍선이 보이는 동안 NPC 말풍선을 더 올릴 높이. 장소 말풍선이 없으면 0. */
export function npcBubbleLift(placeBubbleShown: boolean, placeBubbleHeight: number): number {
  if (!placeBubbleShown) return 0;
  return Math.max(0, Math.round(placeBubbleHeight)) + NPC_BUBBLE_STACK_GAP;
}

/** NPC 이름표 자리(top)에서 말풍선 위 끝까지 올릴 거리(음수). */
export function npcBubbleOffset(npcBubbleHeight: number, lift: number): number {
  return -npcBubbleHeight - NPC_BUBBLE_TAIL_GAP - lift;
}

/** 올린 말풍선이 화면 위 안전 영역을 넘지 않게 한 위 끝 자리. */
export function npcBubbleTop(anchorTop: number, offset: number, safeTop: number): number {
  return Math.max(anchorTop + offset, safeTop);
}
