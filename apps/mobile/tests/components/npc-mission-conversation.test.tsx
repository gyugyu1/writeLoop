import { render, screen } from "@testing-library/react-native";
import { NpcMissionConversation, NpcMissionRewardBadge } from "@/components/npc-mission-conversation";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { cleared, keepInTouch, mission, personalizedDoubleReward } from "../__fixtures__/npc-mission";

const bonusOnly = { ...mission, practiceSucceeded: true, practiceBonusPoints: 10 };

test("클리어 전에 실전 활용 보너스만 받았으면 남은 기본 클리어 보상 안내를 함께 보인다", async () => {
  await render(<NpcMissionRewardBadge session={bonusOnly} />);
  expect(screen.getByText("+10룹 적립됨 · 클리어 시 +20룹")).toBeOnTheScreen();
});

test("지난 기록은 클리어하지 못한 채 보너스만 받았어도 남은 보상 안내를 붙이지 않는다", async () => {
  await render(<NpcMissionRewardBadge session={bonusOnly} historical />);
  expect(screen.getByText("+10룹 적립됨")).toBeOnTheScreen();
});

test("클리어했으면 완료 문구와 합계만 보이고 남은 보상 안내는 없다", async () => {
  await render(<NpcMissionRewardBadge session={personalizedDoubleReward.session} />);
  expect(screen.getByText("오늘 미션 완료 · +30룹 적립됨")).toBeOnTheScreen();
  await render(<NpcMissionRewardBadge session={{ ...cleared, rewardEarned: false, rewardPoints: 0 }} historical />);
  expect(screen.getByText("미션 완료")).toBeOnTheScreen();
});

test("보상이 없으면 기존 안내 문구를 유지한다", async () => {
  await render(<NpcMissionRewardBadge session={mission} />);
  expect(screen.getByText("클리어 시 +20룹 (일 1회)")).toBeOnTheScreen();
  await render(<NpcMissionRewardBadge session={mission} historical />);
  expect(screen.getByText("미완료")).toBeOnTheScreen();
});

test("'✓ 저장됨'은 글자 속성이 아니라 감싼 상자로 세로 가운데에 놓는다", async () => {
  const session = personalizedDoubleReward.session;
  const saves = {
    savedKeys: new Set([normalizeExpressionKey(keepInTouch.expression)]), savingKeys: new Set<string>(), errors: {}, onSave: jest.fn()
  };
  await render(<NpcMissionConversation session={session} saves={saves} />);
  const label = screen.getByText("✓ 저장됨");
  expect(label).not.toHaveStyle({ textAlignVertical: "center" });
  expect(label.parent).toHaveStyle({ minHeight: 48, justifyContent: "center", alignItems: "center" });
});
