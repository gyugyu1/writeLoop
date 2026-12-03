import { postcardDateLabel, postcardReward, postcardSender, postcardUnopened } from "@/lib/village-postcard";
import { loopPointsNotice, readLoopPoints } from "@/lib/loop-points";
import type { LoopPointsReward, VillagePostcard } from "@/lib/types";

const card: VillagePostcard = {
  postcardDate: "2026-12-04", senderId: "oliver", messageEn: "Hi", messageKo: "안녕",
  suggestedExpression: { expression: "hi", meaningKo: "안녕", exampleEn: "Hi!" }, opened: false
};

test("발신자 여섯 명의 이름·역할을 알고, 모르는 발신자는 이웃으로 보인다", () => {
  for (const id of ["oliver", "hazel", "arthur", "chloe", "leo", "celine"]) {
    expect(postcardSender(id).name).not.toBe("이웃");
  }
  expect(postcardSender("arthur")).toEqual({ name: "아서", role: "가구점 주인" });
  expect(postcardSender("newcomer")).toEqual({ name: "이웃", role: "마을 이웃" });
});

test("날짜는 한국어로, 모양이 다르면 그대로 보인다", () => {
  expect(postcardDateLabel("2026-12-04")).toBe("2026년 12월 4일");
  expect(postcardDateLabel("tomorrow")).toBe("tomorrow");
});

test("미개봉 배지는 opened === false일 때만, 엽서를 모르면 없다", () => {
  expect(postcardUnopened(card)).toBe(true);
  expect(postcardUnopened({ ...card, opened: true })).toBe(false);
  expect(postcardUnopened(null)).toBe(false);
});

test("첫 개봉의 +5룹만 보상이고 재개봉·적립 없음은 null이다", () => {
  const reward: LoopPointsReward = { activity: "villagePostcard", earned: 5, balance: 105, dailyLimitReached: false };
  expect(postcardReward(reward)).toEqual({ earned: 5, balance: 105 });
  expect(postcardReward(null)).toBeNull();
  expect(postcardReward({ ...reward, earned: 0 })).toBeNull();
  expect(postcardReward({ ...reward, activity: "diary" })).toBeNull();
});

test("엽서 활동은 룹 응답에서 읽히고 안내 문구는 +N룹이다", () => {
  const raw = { activity: "villagePostcard", earned: 5, balance: 9, dailyLimitReached: false };
  const reward = readLoopPoints(raw);
  expect(reward?.activity).toBe("villagePostcard");
  expect(loopPointsNotice(reward)).toBe("+5룹 쌓였어요");
  expect(loopPointsNotice({ ...reward!, earned: 0, dailyLimitReached: true })).toBe("오늘 오늘의 엽서 룹은 다 모았어요");
  expect(readLoopPoints({ ...raw, activity: "unknown" })).toBeNull();
});
