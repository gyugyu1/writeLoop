// 연속 칩의 폭: 맨 윗줄에 룹 잔액 알약을 두려고 칩을 줄였다(요일 도장 16pt). 좁은 칩은 요일 줄을 숨기고 제목을 두 줄까지 쓰며,
// 칩 뒤 불꽃 그림은 칩 판 폭에 맞춰 늘린다.
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import StreakHero from "@/components/lobby-hud/streak-hero";
import { STREAK_HERO_WIDTH_FULL, STREAK_HERO_WIDTH_NARROW } from "@/lib/lobby-top-row";
import { buildStreakHero } from "@/lib/streak-hero";

const hero = buildStreakHero({ date: "2026-12-03", completed: true, streakDays: 4 }, new Date("2026-12-03T03:00:00Z"));

function widthOf(testID: string) {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style).width;
}

test("넓은 칩(269pt): 요일 도장 7칸(16pt)과 한 줄 제목, 불꽃은 칩 판(239pt)보다 양쪽 7pt 좁다", async () => {
  await render(<StreakHero hero={hero} playing={false} width={STREAK_HERO_WIDTH_FULL} showWeek />);
  expect(widthOf("streak-hero")).toBe(269);
  const days = screen.getAllByTestId(/^streak-week-/);
  expect(days.map((day) => StyleSheet.flatten(day.props.style).width)).toEqual([16, 16, 16, 16, 16, 16, 16]);
  expect(screen.getByText("일 연속 이어가는 중").props.numberOfLines).toBe(1);
  expect(widthOf("streak-flame-small")).toBe(225);
});

test("좁은 칩(238pt): 요일 도장 줄이 없고 제목은 두 줄까지, 불꽃도 좁아진다", async () => {
  await render(<StreakHero hero={hero} playing={false} width={STREAK_HERO_WIDTH_NARROW} showWeek={false} />);
  expect(widthOf("streak-hero")).toBe(238);
  expect(screen.queryAllByTestId(/^streak-week-/)).toHaveLength(0);
  expect(screen.getByText("일 연속 이어가는 중").props.numberOfLines).toBe(2);
  expect(widthOf("streak-flame-small")).toBe(194);
});
