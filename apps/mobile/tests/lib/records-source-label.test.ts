import { getSavedExpressionSourceLabel, getSavedExpressionSourceTag, SAVED_EXPRESSION_TAG_LABELS } from "@/components/records/records-helpers";

test("마을 엽서에서 저장한 표현은 표현함에서 '엽서 표현'으로 보인다", () => {
  expect(getSavedExpressionSourceLabel("VILLAGE_POSTCARD")).toBe("엽서 표현");
  const tag = getSavedExpressionSourceTag("VILLAGE_POSTCARD");
  expect(tag).toBe("village_postcard");
  expect(SAVED_EXPRESSION_TAG_LABELS[tag as string]).toBe("엽서 표현");
});

test("기존 출처 표시는 그대로다", () => {
  expect(getSavedExpressionSourceLabel("NPC_MISSION")).toBe("이웃 대화 표현");
  expect(getSavedExpressionSourceTag("NPC_MISSION")).toBe("npc_mission");
});
