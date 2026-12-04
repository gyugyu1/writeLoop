// 로비 맨 윗줄(왼쪽 연속 칩, 오른쪽 룹 잔액 알약)의 자리 계산. 글자 폭은 앱 글꼴(WriteLoop Sans Bold)의 글자 너비로 미리 잰다
// (React Native는 글을 그리기 전에 폭을 알 수 없어서다). 좁은 화면에서는 잔액을 '1.2만룹'처럼 줄이고, 그래도 모자라면
// 칩의 요일 도장 줄을 숨기고 칩을 좁힌다(제목은 두 줄까지).

/** 칩 전체 폭: 요일 도장 줄이 있을 때와 숨겼을 때 */
export const STREAK_HERO_WIDTH_FULL = 269;
export const STREAK_HERO_WIDTH_NARROW = 238;
/** 맨 윗줄 좌우 여백(로비 머리 줄의 left·right)과 칩·알약 사이 */
export const TOP_ROW_SIDE = 12;
export const TOP_ROW_GAP = 6;

/** 알약 모양(pt): 동전 13, 동전과 글 사이 4, 좌우 안쪽 8, 테두리 2 */
export const BALANCE_PILL = { fontSize: 14, coin: 13, gap: 4, paddingHorizontal: 8, border: 2, height: 34 } as const;
const PILL_OVERHEAD = BALANCE_PILL.coin + BALANCE_PILL.gap + BALANCE_PILL.paddingHorizontal * 2 + BALANCE_PILL.border * 2;

/** WriteLoop Sans Bold의 글자 너비(1em = 2048). 알약에 쓰는 글자만 */
const BOLD_ADVANCE: Record<string, number> = {
  "0": 1352,
  "1": 960,
  "2": 1250,
  "3": 1308,
  "4": 1346,
  "5": 1284,
  "6": 1316,
  "7": 1178,
  "8": 1318,
  "9": 1316,
  ",": 588,
  ".": 578,
  룹: 1770,
  만: 1770,
  억: 1770
};
const UNITS_PER_EM = 2048;

export function balanceTextWidth(text: string, fontSize: number = BALANCE_PILL.fontSize) {
  let units = 0;
  for (const ch of text) units += BOLD_ADVANCE[ch] ?? 1770;
  return (units / UNITS_PER_EM) * fontSize;
}

/** 자리가 끝내 모자랄 때 알약 글자를 줄이는 비율(마지막 단계) */
export const BALANCE_FONT_SCALE_SMALL = 0.8;

/** 알약 폭. 글자 사이 간격·반올림 차이로 글이 잘리지 않게 2pt를 더 둔다. fontScale은 글자 크기 비율 */
export function balancePillWidth(text: string, fontScale = 1) {
  return Math.ceil(balanceTextWidth(text, BALANCE_PILL.fontSize * fontScale) + PILL_OVERHEAD + 2);
}

/** 잔액 글: '1,234룹'(천 단위 쉼표) */
export function fullBalanceText(balance: number) {
  return `${balance.toLocaleString("ko-KR")}룹`;
}

/**
 * 줄인 잔액 글(모두 내림, 소수 한 자리이고 .0은 뺌). 1만 아래는 그대로, 1만 이상이면 '1.2만룹', 10만 이상이면 '12만룹',
 * 1억 이상이면 '1.2억룹', 10억 이상이면 '12억룹'. 억 단위가 없으면 1억이 '10,000만룹'이 되어 줄여도 길다
 */
export function compactBalanceText(balance: number) {
  if (balance < 10_000) return fullBalanceText(balance);
  if (balance < 100_000_000) {
    const man = balance < 100_000 ? Math.floor(balance / 1_000) / 10 : Math.floor(balance / 10_000);
    return `${man.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}만룹`;
  }
  const eok = balance < 1_000_000_000 ? Math.floor(balance / 10_000_000) / 10 : Math.floor(balance / 100_000_000);
  return `${eok.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}억룹`;
}

/**
 * 앱 어디서나 룹 잔액을 보이는 규칙 하나: 자리(maxTextWidth, pt)에 들어가면 '1,234룹', 모자라면 줄인 '1.2만룹'.
 * 로비 알약(lobbyTopRowLayout)과 연습·완료 화면 위 알약 줄(TopPillBar)이 같이 쓴다. fontSize는 그 자리 글자 크기다
 */
export function fittedBalanceText(balance: number, maxTextWidth: number, fontSize: number = BALANCE_PILL.fontSize) {
  const full = fullBalanceText(balance);
  return balanceTextWidth(full, fontSize) <= maxTextWidth ? full : compactBalanceText(balance);
}

export interface LobbyTopRowLayout {
  heroWidth: number;
  /** 칩의 요일 도장 줄을 보일지 */
  showWeek: boolean;
  /** 알약에 보일 글. 알약을 두지 않으면 null */
  balanceText: string | null;
  /** 알약 글자 크기 비율(보통 1, 끝내 모자라면 BALANCE_FONT_SCALE_SMALL) */
  balanceFontScale: number;
}

/**
 * 맨 윗줄 자리. balance가 null이면 알약을 두지 않는다(칩은 넓은 모양).
 * 알약을 둘 때는 (잔액 그대로, 요일 줄) → (줄인 잔액, 요일 줄) → (잔액 그대로, 좁은 칩) → (줄인 잔액, 좁은 칩) 차례로 들어가는 첫 모양을 쓰고,
 * 다 모자라면 좁은 칩에 줄인 잔액을 작은 글자(0.8배)로 둔다.
 */
export function lobbyTopRowLayout(screenWidth: number, balance: number | null): LobbyTopRowLayout {
  if (balance === null) {
    return { heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, balanceText: null, balanceFontScale: 1 };
  }
  const room = screenWidth - TOP_ROW_SIDE * 2 - TOP_ROW_GAP;
  const full = fullBalanceText(balance);
  const compact = compactBalanceText(balance);
  const tries: [number, boolean, string][] = [
    [STREAK_HERO_WIDTH_FULL, true, full],
    [STREAK_HERO_WIDTH_FULL, true, compact],
    [STREAK_HERO_WIDTH_NARROW, false, full],
    [STREAK_HERO_WIDTH_NARROW, false, compact]
  ];
  for (const [heroWidth, showWeek, text] of tries) {
    if (heroWidth + balancePillWidth(text) <= room) {
      return { heroWidth, showWeek, balanceText: text, balanceFontScale: 1 };
    }
  }
  // 그래도 모자라면(좁은 폰에 네 자리 '9,999만룹'·'9,999억룹') 좁은 칩에 줄인 잔액을 작은 글자로 둔다
  return { heroWidth: STREAK_HERO_WIDTH_NARROW, showWeek: false, balanceText: compact, balanceFontScale: BALANCE_FONT_SCALE_SMALL };
}

// ---------- 로비 맨 윗줄 새 배치(2026-12-04) ----------
// 왼쪽 연속 칩 옆(오른쪽)에 시각·날짜·날씨 HUD, 칩 바로 밑 왼쪽에 작은 룹 잔액 알약을 둔다.
// 위 lobbyTopRowLayout은 칩과 큰 알약이 한 줄을 나누던 때의 계산이다(formatBalance가 시트·홈쇼핑의 줄인 잔액 글에 아직 쓴다).

/** 칩 옆 시각·날짜·날씨 HUD 폭(pt). 윗줄 'AM 12:59' 약 85, 가운데 '12월 30일 금' 약 82, 아랫줄 '해 6° 맑음' 약 80 */
export const ENV_PILL_WIDTH = 90;

/** 칩 밑의 작은 룹 알약 모양(pt). 큰 알약(BALANCE_PILL)보다 한 단계 작다 */
export const BALANCE_PILL_SMALL = { fontSize: 12, lineHeight: 16, coin: 11, gap: 3, paddingHorizontal: 7, border: 2, height: 26 } as const;
const SMALL_PILL_OVERHEAD = BALANCE_PILL_SMALL.coin + BALANCE_PILL_SMALL.gap + BALANCE_PILL_SMALL.paddingHorizontal * 2 + BALANCE_PILL_SMALL.border * 2;

/** 작은 알약 폭. 글자 사이 간격·반올림 차이로 글이 잘리지 않게 2pt를 더 둔다 */
export function smallBalancePillWidth(text: string) {
  return Math.ceil(balanceTextWidth(text, BALANCE_PILL_SMALL.fontSize) + SMALL_PILL_OVERHEAD + 2);
}

/** 작은 알약의 글: 칩 폭 안에 들어가면 '123,456룹'처럼 쉼표 전체 금액, 끝내 모자랄 때만 줄인 글 */
export function smallBalanceText(balance: number, maxPillWidth: number) {
  return fittedBalanceText(balance, maxPillWidth - SMALL_PILL_OVERHEAD - 2, BALANCE_PILL_SMALL.fontSize);
}

export interface LobbyHeaderLayout {
  heroWidth: number;
  /** 칩의 요일 도장 줄을 보일지 */
  showWeek: boolean;
  /** 칩 오른쪽 시각·날짜·날씨 HUD가 쓸 폭 */
  envWidth: number;
}

/**
 * 맨 윗줄 자리: 칩(넓은 모양 → 요일 줄을 숨긴 좁은 모양 차례)과 오른쪽 HUD가 화면 안에서 겹치지 않는 첫 모양.
 * 389폭부터 넓은 칩, 358~388폭(360 포함)은 좁은 칩이다. 그보다 좁은 화면은 좁은 칩을 두고 HUD 폭을 남는 만큼으로 줄인다.
 */
export function lobbyHeaderLayout(screenWidth: number): LobbyHeaderLayout {
  const room = screenWidth - TOP_ROW_SIDE * 2 - TOP_ROW_GAP;
  if (STREAK_HERO_WIDTH_FULL + ENV_PILL_WIDTH <= room) return { heroWidth: STREAK_HERO_WIDTH_FULL, showWeek: true, envWidth: ENV_PILL_WIDTH };
  return { heroWidth: STREAK_HERO_WIDTH_NARROW, showWeek: false, envWidth: Math.max(0, Math.min(ENV_PILL_WIDTH, room - STREAK_HERO_WIDTH_NARROW)) };
}

/** 화면에 보이는 잔액은 로비 알약을 기준으로 줄이고, 화면 읽기는 언제나 전체 금액을 사용한다. */
export function formatBalance(balance: number, screenWidth: number, maxTextWidth = Infinity, fontSize: number = BALANCE_PILL.fontSize) {
  const full = fullBalanceText(balance);
  const lobbyText = lobbyTopRowLayout(screenWidth, balance).balanceText ?? full;
  const text = lobbyText === full && Number.isFinite(maxTextWidth) ? fittedBalanceText(balance, maxTextWidth, fontSize) : lobbyText;
  return { text, full, accessibilityLabel: `${full} 있어요` };
}
