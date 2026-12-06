import {
  claimableStampMilestone, postcardDateLabel, postcardReward, postcardSender, postcardUnopened, stampMilestones, withStampMilestoneClaimed
} from "@/lib/village-postcard";
import { completedStamps, nineStamps } from "../__fixtures__/village-notebook";
import { loopPointsNotice, readLoopPoints } from "@/lib/loop-points";
import type { LoopPointsReward, VillagePostcard } from "@/lib/types";

const card: VillagePostcard = {
  postcardDate: "2026-12-04", senderId: "oliver", messageEn: "Hi", messageKo: "안녕",
  suggestedExpression: { expression: "hi", meaningKo: "안녕", exampleEn: "Hi!" }, opened: false
};

test("발신자 열 명의 이름·역할을 알고, 모르는 발신자는 이웃으로 보인다", () => {
  for (const id of ["oliver", "hazel", "arthur", "chloe", "leo", "celine", "milo", "luna", "kyle", "bruno"]) {
    expect(postcardSender(id).name).not.toBe("이웃");
  }
  expect(postcardSender("arthur")).toEqual({ name: "아서", role: "가구점 주인" });
  expect(["milo", "luna", "kyle"].map(postcardSender)).toEqual([
    { name: "마일로", role: "빵 굽는 먹보 이웃" },
    { name: "루나", role: "별과 음악을 좋아하는 이웃" },
    { name: "카일", role: "캠핑과 여행을 즐기는 이웃" }
  ]);
  expect(postcardSender("bruno")).toEqual({ name: "브루노", role: "인테리어 공방 목수" });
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

describe("우표북 완성 단계(2026-12-05: 6종 +50룹, 9종 +80룹)", () => {
  test("서버 단계가 있으면 그대로, 옛 서버는 보상 필드 하나를 전체 종수 단계로 본다", () => {
    expect(stampMilestones(nineStamps(7, { six: true, nine: false })).map((m) => [m.count, m.rewardPoints, m.reached, m.claimed])).toEqual([
      [6, 50, true, true], [9, 80, false, false]
    ]);
    expect(stampMilestones(completedStamps(false))).toEqual([{ count: 6, rewardPoints: 50, reached: true, claimed: false }]);
  });

  test("받을 수 있는 단계는 달성했지만 받지 않은 가장 낮은 단계다", () => {
    expect(claimableStampMilestone(nineStamps(5, { six: false, nine: false }))).toBeNull();
    expect(claimableStampMilestone(nineStamps(9, { six: false, nine: false }))?.count).toBe(6);
    expect(claimableStampMilestone(nineStamps(9, { six: true, nine: false }))?.count).toBe(9);
    expect(claimableStampMilestone(nineStamps(9, { six: true, nine: true }))).toBeNull();
    expect(claimableStampMilestone(completedStamps(false))?.count).toBe(6);
  });

  test("단계를 받으면 옛 보상 필드는 다음 미수령 단계(모두 받았으면 마지막 단계)를 가리킨다", () => {
    const afterSix = withStampMilestoneClaimed(nineStamps(9, { six: false, nine: false }), 6);
    expect(afterSix.milestones?.map((m) => m.claimed)).toEqual([true, false]);
    expect({ completed: afterSix.completed, rewardPoints: afterSix.rewardPoints, rewardClaimed: afterSix.rewardClaimed })
      .toEqual({ completed: true, rewardPoints: 80, rewardClaimed: false });
    const afterNine = withStampMilestoneClaimed(afterSix, 9);
    expect({ rewardPoints: afterNine.rewardPoints, rewardClaimed: afterNine.rewardClaimed }).toEqual({ rewardPoints: 80, rewardClaimed: true });
    expect(withStampMilestoneClaimed(completedStamps(false), 6).rewardClaimed).toBe(true);
  });
});
