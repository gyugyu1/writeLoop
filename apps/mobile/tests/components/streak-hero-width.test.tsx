// 연속 칩의 폭: 맨 윗줄에 룹 잔액 알약을 두려고 칩을 줄였다(요일 도장 16pt). 좁은 칩은 요일 줄을 숨기고 제목을 두 줄까지 쓰며,
// 칩 뒤 불꽃 그림은 칩 판 폭에 맞춰 늘린다.
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import StreakHero from "@/components/lobby-hud/streak-hero";
import { STREAK_HERO_WIDTH_FULL, STREAK_HERO_WIDTH_NARROW } from "@/lib/lobby-top-row";
import { buildStreakHero } from "@/lib/streak-hero";
import { colors } from "@/theme/loop-card";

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

// 칩 아래 말풍선: 작은 글자(13px)의 대비 4.5:1을 넘게 크림 바탕·진갈색 글자로 둔다(주황 위 흰 글자는 3.3:1이었다).
function luminance(hex: string) {
  const channel = (index: number) => {
    const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}
function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

test("'오늘 쓰면 N일!' 말풍선은 크림 바탕·진갈색 선·진갈색 글자이고 꼬리도 같은 색이며 대비가 4.5:1을 넘는다", async () => {
  const pending = buildStreakHero({ date: "2026-12-03", completed: false, streakDays: 2 }, new Date("2026-12-03T03:00:00Z"));
  await render(<StreakHero hero={pending} playing={false} width={STREAK_HERO_WIDTH_FULL} showWeek />);
  const text = screen.getByText("오늘 쓰면 3일!");
  const textStyle = StyleSheet.flatten(text.props.style);
  const bubble = StyleSheet.flatten(text.parent?.props.style);
  const tail = StyleSheet.flatten(text.parent?.children.map((child) => (typeof child === "object" ? child.props.style : null)).find(Boolean));
  expect(textStyle.color).toBe(colors.ink);
  expect(bubble).toMatchObject({ backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 2 });
  expect(tail).toMatchObject({ backgroundColor: colors.panel, borderColor: colors.line });
  expect(contrast(textStyle.color as string, bubble.backgroundColor as string)).toBeGreaterThan(4.5);
});
