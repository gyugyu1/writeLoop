import {
  NPC_BUBBLE_STACK_GAP,
  NPC_BUBBLE_TAIL_GAP,
  npcBubbleLift,
  npcBubbleOffset,
  npcBubbleTop
} from "@/lib/lobby3d/npc-bubble-layout";

describe("NPC 말풍선과 장소 말풍선 겹침 방지", () => {
  test("장소 말풍선이 없으면 올리지 않는다", () => {
    expect(npcBubbleLift(false, 80)).toBe(0);
    expect(npcBubbleOffset(48, 0)).toBe(-48 - NPC_BUBBLE_TAIL_GAP);
  });

  test("장소 말풍선이 보이면 그 높이 + 여백만큼 올린다(가구점·옷집·미용실·메이크업 숍 같은 규칙)", () => {
    expect(npcBubbleLift(true, 80)).toBe(80 + NPC_BUBBLE_STACK_GAP);
    expect(npcBubbleLift(true, 63.4)).toBe(63 + NPC_BUBBLE_STACK_GAP);
    expect(npcBubbleOffset(48, npcBubbleLift(true, 80))).toBe(-48 - NPC_BUBBLE_TAIL_GAP - 80 - NPC_BUBBLE_STACK_GAP);
  });

  test("올린 NPC 말풍선의 아래 끝이 장소 말풍선 위 끝보다 항상 위에 있다", () => {
    const placeHeight = 72;
    const lifted = npcBubbleLift(true, placeHeight);
    // 같은 높이에 선 두 말풍선(이름표 자리 = 라룹이 머리 자리)에서 장소 말풍선은 [top - h - 12, top - 12]를 차지한다
    const anchor = 400;
    const placeTop = anchor - placeHeight - 12;
    const npcBottom = anchor + npcBubbleOffset(48, lifted) + 48;
    expect(npcBottom).toBeLessThanOrEqual(placeTop);
  });

  test("화면 위 안전 영역 밖으로 나가지 않게 막는다", () => {
    expect(npcBubbleTop(300, -150, 44)).toBe(150);
    expect(npcBubbleTop(100, -150, 44)).toBe(44);
  });
});
