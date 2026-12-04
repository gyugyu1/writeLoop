// 로비 맨 윗줄(연속 칩 + 룹 잔액 알약)의 자리 계산: 좁은 화면에서 잔액을 줄이거나 칩의 요일 줄을 숨겨 둘이 겹치지 않게 한다.
import {
  BALANCE_PILL_SMALL,
  ENV_PILL_WIDTH,
  STREAK_HERO_WIDTH_FULL,
  STREAK_HERO_WIDTH_NARROW,
  TOP_ROW_GAP,
  TOP_ROW_SIDE,
  balancePillWidth,
  balanceTextWidth,
  compactBalanceText,
  fittedBalanceText,
  formatBalance,
  fullBalanceText,
  lobbyHeaderLayout,
  lobbyTopRowLayout,
  smallBalancePillWidth,
  smallBalanceText
} from "@/lib/lobby-top-row";

test("잔액 글은 천 단위 쉼표, 줄인 글은 1만부터 '1.2만룹'(소수 한 자리 내림, .0 뺌), 10만부터 '12만룹'", () => {
  expect([0, 120, 1234, 12345].map(fullBalanceText)).toEqual(["0룹", "120룹", "1,234룹", "12,345룹"]);
  expect([9999, 10000, 12345, 19999, 99999, 123456, 999999, 1234567].map(compactBalanceText)).toEqual([
    "9,999룹",
    "1만룹",
    "1.2만룹",
    "1.9만룹",
    "9.9만룹",
    "12만룹",
    "99만룹",
    "123만룹"
  ]);
});

test("잔액을 모르거나 알약을 두지 않으면 칩은 넓은 모양(요일 줄 있음)이다", () => {
  expect(lobbyTopRowLayout(360, null)).toEqual({ heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, balanceText: null , balanceFontScale: 1 });
});

test("390폭: 9,999룹까지는 그대로, 1만 넘으면 '1.2만룹'으로 줄이고 요일 줄은 둔다", () => {
  expect(lobbyTopRowLayout(390, 1234)).toEqual({ heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, balanceText: "1,234룹" , balanceFontScale: 1 });
  expect(lobbyTopRowLayout(390, 12345)).toEqual({ heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, balanceText: "1.2만룹" , balanceFontScale: 1 });
});

test("360폭: 알약이 들어가게 칩의 요일 줄을 숨기고 좁힌다. 1만 넘으면 잔액도 줄인다", () => {
  expect(lobbyTopRowLayout(360, 120)).toEqual({ heroWidth: STREAK_HERO_WIDTH_NARROW, showWeek: false, balanceText: "120룹" , balanceFontScale: 1 });
  expect(lobbyTopRowLayout(360, 9999)).toEqual({ heroWidth: STREAK_HERO_WIDTH_NARROW, showWeek: false, balanceText: "9,999룹" , balanceFontScale: 1 });
  expect(lobbyTopRowLayout(360, 55555)).toEqual({ heroWidth: STREAK_HERO_WIDTH_NARROW, showWeek: false, balanceText: "5.5만룹" , balanceFontScale: 1 });
  expect(lobbyTopRowLayout(360, 123456)).toEqual({ heroWidth: STREAK_HERO_WIDTH_NARROW, showWeek: false, balanceText: "12만룹" , balanceFontScale: 1 });
});

test("412폭 이상이면 큰 잔액도 줄이지 않는다", () => {
  expect(lobbyTopRowLayout(412, 12345)).toEqual({ heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, balanceText: "12,345룹" , balanceFontScale: 1 });
});

test("360~430폭, 0~9,999,999룹에서 칩과 알약은 겹치지 않는다", () => {
  const found: string[] = [];
  for (let width = 360; width <= 430; width += 2) {
    for (const balance of [0, 7, 95, 120, 999, 1234, 8888, 9999, 10000, 55555, 99999, 123456, 999999, 9999999]) {
      const layout = lobbyTopRowLayout(width, balance);
      const used = layout.heroWidth + TOP_ROW_GAP + balancePillWidth(layout.balanceText!);
      if (used > width - TOP_ROW_SIDE * 2) found.push(`${width}폭 ${balance}룹: ${used}`);
    }
  }
  expect(found).toEqual([]);
});

// 2026-11-30 폰에서 본 문제: 잔액이 1억이면 '10,000만룹'으로 줄여도 길어 알약이 화면 밖으로 나갔다. 억 단위로 줄인다
test("1억 이상은 억으로 줄인다: '1억룹', '1.2억룹', '12억룹', '1,234억룹'", () => {
  expect(compactBalanceText(100_000_000)).toBe("1억룹");
  expect(compactBalanceText(123_456_789)).toBe("1.2억룹");
  expect(compactBalanceText(999_999_999)).toBe("9.9억룹");
  expect(compactBalanceText(1_234_567_890)).toBe("12억룹");
  expect(compactBalanceText(123_456_789_012)).toBe("1,234억룹");
  expect(compactBalanceText(99_999_999)).toBe("9,999만룹");
});

test("360~430폭, 1억~1조 룹에서도 칩과 알약은 겹치지 않고 화면 안에 든다", () => {
  const found: string[] = [];
  for (let width = 360; width <= 430; width += 2) {
    for (const balance of [99_999_999, 100_000_000, 123_456_789, 999_999_999, 1_234_567_890, 99_999_999_999, 999_999_999_999]) {
      const layout = lobbyTopRowLayout(width, balance);
      const used = layout.heroWidth + TOP_ROW_GAP + balancePillWidth(layout.balanceText!, layout.balanceFontScale);
      if (used > width - TOP_ROW_SIDE * 2) found.push(`${width}폭 ${balance}룹: ${used}`);
    }
  }
  expect(found).toEqual([]);
});

test("룹 표기 규칙 하나: 자리에 들어가면 쉼표 표기, 모자라면 줄인 표기", () => {
  const full = "99,999,680룹";
  const fullWidth = balanceTextWidth(full, 16);
  expect(fittedBalanceText(99_999_680, fullWidth, 16)).toBe(full);
  expect(fittedBalanceText(99_999_680, fullWidth - 1, 16)).toBe("9,999만룹");
  // 1만 아래는 줄여도 같은 글이다
  expect(fittedBalanceText(1234, 0, 16)).toBe("1,234룹");
});

test("화면 폭에 따라 잔액을 줄여도 읽기 이름은 전체 금액이다", () => {
  expect(formatBalance(12345, 390)).toEqual({ text: "1.2만룹", full: "12,345룹", accessibilityLabel: "12,345룹 있어요" });
  expect(formatBalance(12345, 430).text).toBe("12,345룹");
  expect(formatBalance(12345, 430, 40, 16).text).toBe("1.2만룹");
});

// 2026-12-04 상단 재배치: 칩 오른쪽 옆 시각·날짜·날씨 HUD, 칩 밑 작은 룹
describe("맨 윗줄 새 배치 자리 계산", () => {
  it("389폭부터 요일 줄이 있는 넓은 칩, 360~388폭은 요일 줄을 숨긴 좁은 칩이다. HUD 폭은 90", () => {
    expect(lobbyHeaderLayout(430)).toEqual({ heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, envWidth: ENV_PILL_WIDTH });
    expect(lobbyHeaderLayout(390)).toEqual({ heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, envWidth: 90 });
    expect(lobbyHeaderLayout(389)).toEqual({ heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, envWidth: 90 });
    expect(lobbyHeaderLayout(388)).toEqual({ heroWidth: STREAK_HERO_WIDTH_NARROW, showWeek: false, envWidth: 90 });
    expect(lobbyHeaderLayout(360)).toEqual({ heroWidth: STREAK_HERO_WIDTH_NARROW, showWeek: false, envWidth: 90 });
  });

  it("320~600폭에서 칩과 HUD는 겹치지 않고 화면 좌우 여백 12pt 안에 든다(358폭 아래는 HUD를 남는 만큼으로 줄인다)", () => {
    const found: string[] = [];
    for (let width = 320; width <= 600; width += 1) {
      const layout = lobbyHeaderLayout(width);
      const used = TOP_ROW_SIDE + layout.heroWidth + TOP_ROW_GAP + layout.envWidth + TOP_ROW_SIDE;
      if (used > width) found.push(`${width}폭: ${used}`);
      if (width >= 358 && layout.envWidth !== ENV_PILL_WIDTH) found.push(`${width}폭 HUD 폭 ${layout.envWidth}`);
    }
    expect(found).toEqual([]);
    expect(lobbyHeaderLayout(320).envWidth).toBe(320 - 24 - 6 - STREAK_HERO_WIDTH_NARROW);
  });

  it("작은 룹 알약: 큰 알약보다 작고, 6~8자리 큰 수도 쉼표 전체 금액이 칩 폭(좁은 칩 238) 안에 들어 줄이지 않는다", () => {
    expect(BALANCE_PILL_SMALL.height).toBeLessThan(34);
    expect(BALANCE_PILL_SMALL.fontSize).toBeLessThan(14);
    for (const balance of [0, 120, 1234, 12345, 123_456, 999_999, 12_345_678, 99_999_999]) {
      const text = smallBalanceText(balance, STREAK_HERO_WIDTH_NARROW);
      expect(text).toBe(fullBalanceText(balance));
      expect(smallBalancePillWidth(text)).toBeLessThanOrEqual(STREAK_HERO_WIDTH_NARROW);
    }
    // 끝내 모자랄 만큼 큰 수만 줄인 글로 바뀐다
    expect(smallBalanceText(123_456_789_012, 120)).toBe("1,234억룹");
    expect(smallBalancePillWidth("1,234룹")).toBeLessThan(balancePillWidth("1,234룹"));
  });
});
