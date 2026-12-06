// 오늘의 가구 버프 문구 규칙: 결과별 토스트, 오류 토스트, 시트 상태 글, 알약 개수, 활동 완료 보너스 안내.
import {
  FURNITURE_BUFF_LOGIN_NOTICE, activatedBuffCount, buffFurnitureName, buffPillAccessibilityLabel, buffStatusText, emptyFurnitureBuffs,
  furnitureInteractionErrorToast, furnitureInteractionToast
} from "@/lib/furniture-buffs";
import { setItemCatalog } from "@/lib/item-catalog-store";
import { furnitureBuffBonusNotice, loopPointsNotice, loopPointsTotalEarned, readFurnitureBuffBonus, readLoopPoints } from "@/lib/loop-points";
import { buildNpcCelebration, buildNpcSmalltalkCelebration } from "@/lib/npc-friendship";
import type { FurnitureBuff } from "@/lib/types";
import { firstClear } from "../__fixtures__/npc-mission";

const buff = (patch: Partial<FurnitureBuff> = {}): FurnitureBuff => ({
  category: "BED", status: "ACTIVE", furnitureType: "walnutBed", furnitureItemId: "walnutBed-1", bonusAmount: 20,
  buffLabel: "꿀잠 버프", targetActivityLabel: "질문 답변", activatedAt: "2026-12-06T03:00:00Z", consumedAt: null, ...patch
});

describe("결과별 토스트", () => {
  test("ACTIVATED: 켜졌고 오늘 어떤 활동을 마치면 몇 룹인지 알린다", () => {
    expect(furnitureInteractionToast({ outcome: "ACTIVATED", buff: buff() })).toBe("꿀잠 버프가 켜졌어요! 오늘 질문 답변 완료 시 +20룹");
    expect(furnitureInteractionToast({ outcome: "ACTIVATED", buff: buff({ category: "PLANT", buffLabel: "싱그러운 돌봄 버프", targetActivityLabel: "NPC 활동", bonusAmount: 8 }) }))
      .toBe("싱그러운 돌봄 버프가 켜졌어요! 오늘 NPC 활동 완료 시 +8룹");
  });

  test("UPGRADED: 이전 금액에서 새 금액으로 올랐다고 알린다", () => {
    expect(furnitureInteractionToast({ outcome: "UPGRADED", buff: buff(), previousBonusAmount: 10 })).toBe("더 좋은 가구로 꿀잠 버프가 업그레이드됐어요! (+10 → +20룹)");
  });

  test("ALREADY_ACTIVE·ALREADY_CONSUMED: 이미 켜졌거나 오늘 썼다고 알린다", () => {
    expect(furnitureInteractionToast({ outcome: "ALREADY_ACTIVE", buff: buff() })).toBe("꿀잠 버프는 이미 켜져 있어요. 오늘 질문 답변 완료 시 +20룹");
    expect(furnitureInteractionToast({ outcome: "ALREADY_CONSUMED", buff: buff({ status: "CONSUMED" }) })).toBe("오늘 꿀잠 버프는 이미 썼어요. 내일 다시 켤 수 있어요");
  });

  test("서버가 이름을 주지 않았으면 앱 기본 이름을 쓴다", () => {
    expect(furnitureInteractionToast({ outcome: "ACTIVATED", buff: buff({ category: "LIGHT", buffLabel: "", targetActivityLabel: "", bonusAmount: 10 }) }))
      .toBe("아늑한 불빛 버프가 켜졌어요! 오늘 지금 영어로 완료 시 +10룹");
  });
});

describe("오류 토스트", () => {
  test("서버 오류 코드마다 한국어 안내를 준다", () => {
    expect(furnitureInteractionErrorToast({ code: "FURNITURE_IN_STORAGE", status: 409 })).toContain("보관함");
    expect(furnitureInteractionErrorToast({ code: "FURNITURE_NOT_IN_ROOM" })).toContain("방에 놓은 가구");
    expect(furnitureInteractionErrorToast({ code: "FURNITURE_NOT_OWNED" })).toContain("가지고 있지 않은");
    expect(furnitureInteractionErrorToast({ code: "UNSUPPORTED_FURNITURE" })).toContain("버프를 켤 수 없어요");
    expect(furnitureInteractionErrorToast({ code: "LOGIN_REQUIRED" })).toBe(FURNITURE_BUFF_LOGIN_NOTICE);
  });

  test("네트워크 오류 같은 모르는 오류는 다시 눌러 달라고 안내한다", () => {
    expect(furnitureInteractionErrorToast(new Error("Network request failed"))).toBe("가구 버프를 켜지 못했어요. 잠시 후 다시 눌러 주세요");
    expect(furnitureInteractionErrorToast(null)).toBe("가구 버프를 켜지 못했어요. 잠시 후 다시 눌러 주세요");
  });
});

describe("시트 상태와 알약", () => {
  test("상태 글: 미발동 · 켜짐 +N룹 · 오늘 사용 완료", () => {
    expect(buffStatusText(buff({ status: "NONE", bonusAmount: 0 }))).toBe("미발동");
    expect(buffStatusText(buff())).toBe("켜짐 +20룹");
    expect(buffStatusText(buff({ status: "CONSUMED" }))).toBe("오늘 사용 완료");
  });

  test("사용한 가구는 카탈로그 이름으로, 발동 전이면 없다", () => {
    expect(buffFurnitureName(buff({ furnitureType: "bed" }))).toBe("침대");
    expect(buffFurnitureName(buff({ furnitureType: "unknownThing" }))).toBe("unknownThing");
    // 서버 아이템 목록에만 있는 가구(호두 침대 등)는 그 목록의 이름을 쓴다
    setItemCatalog({ version: "t", items: [{ id: "walnutBed", kind: "furniture", name: "호두 침대", shopName: "호두 침대", description: "", category: "furniture", slot: null, price: 320, draw: null, assets: null }] });
    expect(buffFurnitureName(buff())).toBe("호두 침대");
    setItemCatalog({ version: "t", items: [] });
    expect(buffFurnitureName(buff({ furnitureType: null }))).toBeNull();
  });

  test("알약은 오늘 발동한(켜짐·사용 완료) 개수를 센다", () => {
    const buffs = emptyFurnitureBuffs();
    expect(buffs.map((item) => item.category)).toEqual(["BED", "DESK", "LIGHT", "PLANT"]);
    expect(activatedBuffCount(buffs)).toBe(0);
    expect(activatedBuffCount([buff(), buff({ status: "CONSUMED" }), buff({ status: "NONE" }), buff({ status: "NONE" })])).toBe(2);
    expect(buffPillAccessibilityLabel([buff(), buff({ status: "CONSUMED" }), buff({ status: "NONE" })])).toBe("오늘의 가구 버프, 켜진 버프 1개, 사용 완료 1개, 자세히 보기");
  });
});

describe("활동 완료 보너스 안내", () => {
  const q = { activity: "question", earned: 30, balance: 250, dailyLimitReached: false } as const;

  test("보너스가 없으면 기존 문구 그대로다(옛 서버 응답)", () => {
    expect(loopPointsNotice(q)).toBe("+30룹 쌓였어요");
    expect(loopPointsTotalEarned(q)).toBe(30);
  });

  test("활동마다 그 버프 이름으로 보너스를 덧붙인다", () => {
    expect(loopPointsNotice({ ...q, furnitureBuffBonus: 20 })).toBe("+30룹 쌓였어요 (+20룹 꿀잠 버프!)");
    expect(loopPointsNotice({ ...q, activity: "diary", furnitureBuffBonus: 5 })).toBe("+30룹 쌓였어요 (+5룹 집중 버프!)");
    expect(loopPointsNotice({ ...q, activity: "nowInEnglish", earned: 10, furnitureBuffBonus: 5 })).toBe("+10룹 쌓였어요 (+5룹 아늑한 불빛 버프!)");
    expect(loopPointsNotice({ ...q, activity: "npcMission", furnitureBuffBonus: 8 })).toBe("+30룹 쌓였어요 (+8룹 싱그러운 돌봄 버프!)");
    expect(loopPointsNotice({ ...q, activity: "npcPractice", furnitureBuffBonus: 8 })).toBe("+30룹 쌓였어요 (+8룹 싱그러운 돌봄 버프!)");
    expect(loopPointsTotalEarned({ ...q, furnitureBuffBonus: 20 })).toBe(50);
  });

  test("가구 버프와 관계없는 활동(엽서 등)에는 보너스 문구를 붙이지 않는다", () => {
    expect(loopPointsNotice({ ...q, activity: "villagePostcard", furnitureBuffBonus: 5 })).toBe("+30룹 쌓였어요");
  });

  test("응답을 읽을 때 양의 정수만 인정한다", () => {
    expect(readLoopPoints({ ...q, furnitureBuffBonus: 20 })).toEqual({ ...q, furnitureBuffBonus: 20 });
    for (const bad of [0, -3, 2.5, "20", null, undefined]) {
      const read = readLoopPoints({ ...q, furnitureBuffBonus: bad });
      expect(read).toEqual(q);
      expect(read && "furnitureBuffBonus" in read).toBe(false);
    }
    expect(readFurnitureBuffBonus(7)).toBe(7);
    expect(readFurnitureBuffBonus(0)).toBeUndefined();
    expect(furnitureBuffBonusNotice(0, "꿀잠 버프")).toBeNull();
    expect(furnitureBuffBonusNotice(undefined, "꿀잠 버프")).toBeNull();
  });

  test("NPC 미션 답장: 미션 보상의 보너스가 여운 아래 한 줄로 나온다", () => {
    const response = { ...firstClear, loopReward: { ...firstClear.loopReward!, furnitureBuffBonus: 8 } };
    expect(buildNpcCelebration(response)).toMatchObject({ bonus: "(+8룹 싱그러운 돌봄 버프!)" });
  });

  test("NPC 실전 연습(보너스 보상)의 보너스도 나온다", () => {
    const response = { ...firstClear, bonusReward: { activity: "npcPractice" as const, earned: 10, balance: 105, dailyLimitReached: false, furnitureBuffBonus: 5 } };
    expect(buildNpcCelebration(response)?.bonus).toBe("(+5룹 싱그러운 돌봄 버프!)");
  });

  test("NPC 답장에 보너스가 없으면 여운에 bonus 키가 없다", () => {
    const celebration = buildNpcCelebration(firstClear);
    expect(celebration && "bonus" in celebration).toBe(false);
  });

  test("NPC 스몰톡: 최상위 보너스가 나오고, 다른 여운이 없어도 보너스만으로 한 줄이 된다", () => {
    expect(buildNpcSmalltalkCelebration({ rewarded: true, leveledUp: false, furnitureBuffBonus: 8 })).toMatchObject({ bonus: "(+8룹 싱그러운 돌봄 버프!)" });
    expect(buildNpcSmalltalkCelebration({ rewarded: false, leveledUp: false, furnitureBuffBonus: 8 })).toEqual({ line: "(+8룹 싱그러운 돌봄 버프!)", detail: null });
    expect(buildNpcSmalltalkCelebration({ rewarded: false, leveledUp: false })).toBeNull();
  });
});
